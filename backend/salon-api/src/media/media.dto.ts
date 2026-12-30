import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from './image.js';

export const SALON_IMAGE_KINDS = ['LOGO', 'GALLERY'] as const;

export class StartUploadDto {
  @ApiProperty({ enum: IMAGE_TYPES })
  @IsIn(IMAGE_TYPES, { message: 'Choose a JPEG, PNG or WebP image' })
  contentType!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_IMAGE_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_IMAGE_BYTES, { message: 'Choose an image smaller than 10 MB' })
  sizeBytes!: number;
}

export class StartSalonUploadDto extends StartUploadDto {
  @ApiProperty({ enum: SALON_IMAGE_KINDS })
  @IsIn(SALON_IMAGE_KINDS)
  kind!: (typeof SALON_IMAGE_KINDS)[number];
}

export class UploadDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Send the file here with PUT and its Content-Type, then call "complete"' }) uploadUrl!: string;
}

export class ImageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() url!: string;
}
