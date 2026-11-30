import assert from 'node:assert/strict';
import { inspectBrandImage, MAX_BRAND_FILE_BYTES, MAX_BRAND_PIXEL_COUNT, validateBrandBounds } from '../src/platformBrandService.js';
import pool from '../src/db.js';

const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(bytes);
  bytes.write('IHDR', 12, 'ascii'); bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
};

const jpeg = (width: number, height: number) => {
  const bytes = Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x0b,0x08,0,0,0,0,0,0,0,0,0xff,0xd9]);
  bytes.writeUInt16BE(height, 7); bytes.writeUInt16BE(width, 9);
  return bytes;
};

const webp = (width: number, height: number) => {
  const bytes = Buffer.alloc(30);
  bytes.write('RIFF', 0, 'ascii'); bytes.writeUInt32LE(22, 4); bytes.write('WEBP', 8, 'ascii');
  bytes.write('VP8X', 12, 'ascii'); bytes.writeUInt32LE(10, 16);
  const w = width - 1, h = height - 1;
  bytes.writeUIntLE(w, 24, 3); bytes.writeUIntLE(h, 27, 3);
  return bytes;
};

assert.deepEqual(inspectBrandImage(png(640, 160)), { mime: 'image/png', width: 640, height: 160 });
assert.deepEqual(inspectBrandImage(jpeg(320, 120)), { mime: 'image/jpeg', width: 320, height: 120 });
assert.deepEqual(inspectBrandImage(webp(480, 96)), { mime: 'image/webp', width: 480, height: 96 });
assert.equal(inspectBrandImage(Buffer.from('<svg onload="alert(1)">')), null, 'SVG/HTML and unsupported content are rejected');
assert.equal(inspectBrandImage(png(10_000, 5_000)), null, 'excessive pixel dimensions are rejected');
assert.ok(MAX_BRAND_PIXEL_COUNT < 100_000_000);
assert.equal(MAX_BRAND_FILE_BYTES, 2 * 1024 * 1024);
assert.deepEqual(validateBrandBounds('240', '72'), { maxWidthPx: 240, maxHeightPx: 72 });
assert.throws(() => validateBrandBounds(0, 72), /24–1000 px/);
assert.throws(() => validateBrandBounds(240, 900), /16–600 px/);

console.log('PASS platform brand image signatures, dimensions, size policy, and display bounds.');
await pool.end();
