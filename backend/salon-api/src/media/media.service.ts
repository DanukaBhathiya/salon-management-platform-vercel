import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { TenantContext } from '../access/access.types.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../common/exceptions/api.exception.js';
import type { FileObject, Prisma } from '../generated/prisma/client.js';
import type { FilePurpose } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageProvider } from '../storage/storage-provider.js';
import { lockTenant } from '../tenants/lock-tenant.js';
import { toPublicImage } from './image.js';
import type { ImageDto, StartUploadDto, UploadDto } from './media.dto.js';

/** Must end well before the cleanup job looks at the file. See UPLOAD_CLEANUP_MS. */
const COMPLETE_WITHIN_MS = 2 * 3_600_000;
const MAX_GALLERY = 20;

/** What the files belong to. Callers check access to it first. */
export type FileOwner = { purposes: FilePurpose[]; employeeId?: string };

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageProvider,
  ) {}

  urlOf(file: Pick<FileObject, 'objectKey'>): string {
    return this.storage.publicUrl(file.objectKey);
  }

  async start(
    { tenantId }: TenantContext,
    purpose: FilePurpose,
    { contentType, sizeBytes }: StartUploadDto,
    employeeId?: string,
  ): Promise<UploadDto> {
    if (purpose === 'SALON_GALLERY') await this.assertGalleryHasRoom(this.prisma, tenantId);
    const id = randomUUID();
    const objectKey = `${tenantId}/${id}.webp`;
    await this.prisma.fileObject.create({ data: { id, tenantId, purpose, employeeId, objectKey, contentType, sizeBytes } });
    return { id, uploadUrl: await this.storage.createUploadUrl(objectKey) };
  }

  /** Checks the uploaded file, and publishes a clean copy of it. */
  async complete({ tenantId }: TenantContext, actorUserId: string, id: string, owner: FileOwner): Promise<ImageDto> {
    const pending = {
      ...this.owned(tenantId, id, owner),
      status: 'PENDING',
      createdAt: { gt: new Date(Date.now() - COMPLETE_WITHIN_MS) },
    } as const;
    const file = await this.prisma.fileObject.findFirst({ where: pending });
    if (!file) throw this.notFound();
    // Before the expensive work, and again when saving.
    if (file.purpose === 'SALON_GALLERY') await this.assertGalleryHasRoom(this.prisma, tenantId);
    const upload = await this.storage.readUpload(file.objectKey);
    if (!upload) throw new ApiException(HttpStatus.CONFLICT, 'UPLOAD_MISSING', 'The file has not been uploaded yet.');

    const image = await toPublicImage(upload);
    if (!image) {
      await this.prisma.fileObject.updateMany({ where: pending, data: { status: 'DELETED' } });
      await this.removeQuietly('uploads', [file.objectKey]);
      throw new ApiException(HttpStatus.BAD_REQUEST, 'INVALID_IMAGE', 'This file is not a usable image. Choose another one.');
    }
    await this.storage.publish(file.objectKey, image, 'image/webp');

    const replaced = await this.prisma.$transaction(async (tx) => {
      await lockTenant(tx, tenantId);
      const single = file.purpose !== 'SALON_GALLERY';
      if (!single) await this.assertGalleryHasRoom(tx, tenantId);
      const current = { tenantId, purpose: file.purpose, employeeId: file.employeeId, status: 'READY' } as const;
      const previous = single ? await tx.fileObject.findMany({ where: current }) : [];
      const { count } = await tx.fileObject.updateMany({
        where: pending,
        data: { status: 'READY', contentType: 'image/webp', sizeBytes: image.length },
      });
      if (count === 0) throw this.notFound();
      await tx.fileObject.updateMany({ where: { tenantId, id: { in: previous.map((f) => f.id) } }, data: { status: 'DELETED' } });
      await this.record(tx, 'file.published', tenantId, actorUserId, file);
      return previous;
    });
    await Promise.all([
      this.removeQuietly('uploads', [file.objectKey]),
      this.removeQuietly('public', replaced.map((f) => f.objectKey)),
    ]);
    return { id, url: this.urlOf(file) };
  }

  async remove({ tenantId }: TenantContext, actorUserId: string, id: string, owner: FileOwner): Promise<void> {
    const file = await this.prisma.$transaction(async (tx) => {
      const where = { ...this.owned(tenantId, id, owner), status: 'READY' } as const;
      const found = await tx.fileObject.findFirst({ where });
      if (!found || (await tx.fileObject.updateMany({ where, data: { status: 'DELETED' } })).count === 0) throw this.notFound();
      await this.record(tx, 'file.deleted', tenantId, actorUserId, found);
      return found;
    });
    await this.removeQuietly('public', [file.objectKey]);
  }

  private owned(tenantId: string, id: string, { purposes, employeeId }: FileOwner) {
    return { id, tenantId, purpose: { in: purposes }, employeeId: employeeId ?? null };
  }

  private async assertGalleryHasRoom(db: Prisma.TransactionClient, tenantId: string): Promise<void> {
    if ((await db.fileObject.count({ where: { tenantId, purpose: 'SALON_GALLERY', status: 'READY' } })) >= MAX_GALLERY) {
      throw new ApiException(HttpStatus.CONFLICT, 'GALLERY_FULL', `The gallery can have up to ${MAX_GALLERY} images.`);
    }
  }

  /** The database already says the file is gone, and the cleanup job tries again. */
  private async removeQuietly(area: 'uploads' | 'public', keys: string[]): Promise<void> {
    try {
      await this.storage.remove(area, keys);
    } catch (error) {
      this.logger.warn(error instanceof Error ? error.message : 'Storage removal failed');
    }
  }

  private notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, 'FILE_NOT_FOUND', 'The image was not found.');
  }

  private record(tx: Prisma.TransactionClient, action: string, tenantId: string, actorUserId: string, file: FileObject) {
    return this.audit.record(tx, {
      action,
      tenantId,
      actorUserId,
      targetType: 'file',
      targetId: file.id,
      metadata: { purpose: file.purpose, employeeId: file.employeeId },
    });
  }
}
