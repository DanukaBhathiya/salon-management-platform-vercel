import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { toPublicImage } from './image.js';

const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#c33' } });

describe('toPublicImage', () => {
  it('removes hidden data, including the location, and applies the rotation', async () => {
    const photo = await picture(400, 200)
      .withExif({ IFD0: { Artist: 'SECRET-ARTIST' }, IFD3: { GPSLatitude: '6/1 55/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const result = await sharp((await toPublicImage(photo))!).metadata();
    expect(result).toMatchObject({ format: 'webp', width: 200, height: 400 });
    expect(result.exif).toBeUndefined();
  });

  it('limits the size without enlarging small pictures', async () => {
    const [large, small] = [await picture(4000, 1000).png().toBuffer(), await picture(20, 10).webp().toBuffer()];
    expect(await sharp((await toPublicImage(large))!).metadata()).toMatchObject({ width: 1600, height: 400 });
    expect(await sharp((await toPublicImage(small))!).metadata()).toMatchObject({ width: 20, height: 10 });
  });

  it('rejects anything that is not a complete picture', async () => {
    const png = await picture(300, 300).png().toBuffer();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>');
    const fake = Buffer.concat([png.subarray(0, 8), Buffer.from('<script>alert(1)</script>')]);
    for (const content of [svg, fake, Buffer.from('MZ'), Buffer.alloc(0), png.subarray(0, 60)]) {
      expect(await toPublicImage(content)).toBeNull();
    }
  });

  it('rejects a small file that unpacks into a huge picture', async () => {
    const bomb = await picture(9000, 9000).png().toBuffer();
    expect(bomb.length).toBeLessThan(2_000_000);
    expect(await toPublicImage(bomb)).toBeNull();
  });
});
