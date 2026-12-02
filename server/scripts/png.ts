import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer): number => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** Tiny RGB PNG encoder for demo/test images; pixel(x, y) returns [r, g, b]. */
export function makePng(width: number, height: number, pixel: (x: number, y: number) => number[] = () => [200, 200, 200]): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(x, y);
      raw[row + 1 + x * 3] = r;
      raw[row + 2 + x * 3] = g;
      raw[row + 3 + x * 3] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export const demoImages = {
  photo: () => makePng(200, 250, (x, y) => ((x - 100) ** 2 / 55 ** 2 + (y - 95) ** 2 / 70 ** 2 < 1 ? [224, 186, 150] : y > 170 && Math.abs(x - 100) < 90 ? [40, 70, 140] : [235, 240, 248])),
  signature: () => makePng(300, 100, (x, y) => (Math.abs(y - (50 + 20 * Math.sin(x / 18))) < 2 && x > 20 && x < 280 ? [20, 30, 120] : [255, 255, 255])),
  thumb: () => makePng(200, 240, (x, y) => ((x - 100) ** 2 / 70 ** 2 + (y - 120) ** 2 / 100 ** 2 < 1 && Math.floor(Math.hypot(x - 100, y - 150) / 5) % 2 ? [60, 60, 160] : [255, 255, 255])),
  marksheet: () => Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'),
};
