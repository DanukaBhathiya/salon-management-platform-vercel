import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageProvider } from '../storage/storage-provider.js';

/** Longer than an upload address works, so nothing can arrive after its cleanup. */
export const UPLOAD_CLEANUP_MS = 3 * 3_600_000;
const BATCH = 100;

/** Removes abandoned uploads and deleted files from storage. Safe to repeat. */
export async function cleanUpFiles(prisma: PrismaService, storage: StorageProvider, now = new Date()): Promise<number> {
  let cleaned = 0;
  for (;;) {
    const files = await prisma.fileObject.findMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - UPLOAD_CLEANUP_MS) },
        OR: [{ status: { not: 'READY' } }, { uploadCleared: false }],
      },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    if (files.length === 0) return cleaned;
    const unused = files.filter((f) => f.status !== 'READY');
    // Storage first: if it fails, the rows remain and the next run tries again.
    await storage.remove('uploads', files.map((f) => f.objectKey));
    await storage.remove('public', unused.map((f) => f.objectKey));
    await prisma.fileObject.deleteMany({ where: { id: { in: unused.map((f) => f.id) }, status: { not: 'READY' } } });
    await prisma.fileObject.updateMany({ where: { id: { in: files.map((f) => f.id) } }, data: { uploadCleared: true } });
    cleaned += files.length;
  }
}
