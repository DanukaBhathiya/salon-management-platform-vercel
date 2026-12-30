import sharp from 'sharp';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Enough for phone cameras. Stops a small file from unpacking into a huge picture. */
const MAX_PIXELS = 60_000_000;
const MAX_SIDE = 1600;

/** Checks the first bytes, so that no other decoder ever sees the file. */
function hasImageSignature(content: Buffer): boolean {
  return (
    content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (content.toString('latin1', 0, 4) === 'RIFF' && content.toString('latin1', 8, 12) === 'WEBP')
  );
}

/**
 * Draws the picture again at a sensible size. The result has no hidden data from
 * the original, such as the place where a photo was taken. Null if it is not an image.
 */
export async function toPublicImage(content: Buffer): Promise<Buffer | null> {
  if (content.length > MAX_IMAGE_BYTES || !hasImageSignature(content)) return null;
  try {
    return await sharp(content, { limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return null;
  }
}
