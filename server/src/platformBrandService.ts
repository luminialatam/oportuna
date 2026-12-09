import pool from './db.js';
import { randomUUID } from 'node:crypto';

export const DEFAULT_BRAND_SIZE = Object.freeze({ maxWidthPx: 180, maxHeightPx: 56 });
export const MAX_BRAND_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_BRAND_DIMENSION_PX = 8000;
export const MAX_BRAND_PIXEL_COUNT = 20_000_000;

export type BrandImage = { mime: 'image/png' | 'image/jpeg' | 'image/webp'; width: number; height: number };

const isAllowedDimensions = (width: number, height: number) =>
  Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
  && width <= MAX_BRAND_DIMENSION_PX && height <= MAX_BRAND_DIMENSION_PX
  && width * height <= MAX_BRAND_PIXEL_COUNT;

function jpegDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return null;
    if (startOfFrame.has(marker)) {
      if (length < 7) return null;
      return { height: bytes.readUInt16BE(offset + 3), width: bytes.readUInt16BE(offset + 5) };
    }
    offset += length;
  }
  return null;
}

function webpDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const riffEnd = Math.min(bytes.length, bytes.readUInt32LE(4) + 8);
  let offset = 12;
  while (offset + 8 <= riffEnd) {
    const chunk = bytes.toString('ascii', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (data + length > riffEnd) return null;
    if (chunk === 'VP8X' && length >= 10) {
      return { width: bytes.readUIntLE(data + 4, 3) + 1, height: bytes.readUIntLE(data + 7, 3) + 1 };
    }
    if (chunk === 'VP8 ' && length >= 10 && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
      return { width: bytes.readUInt16LE(data + 6) & 0x3fff, height: bytes.readUInt16LE(data + 8) & 0x3fff };
    }
    if (chunk === 'VP8L' && length >= 5 && bytes[data] === 0x2f) {
      const b1 = bytes[data + 1], b2 = bytes[data + 2], b3 = bytes[data + 3], b4 = bytes[data + 4];
      return { width: 1 + ((b2 & 0x3f) << 8) + b1, height: 1 + ((b4 & 0x0f) << 10) + (b3 << 2) + ((b2 & 0xc0) >> 6) };
    }
    offset = data + length + (length % 2);
  }
  return null;
}

export function inspectBrandImage(bytes: Buffer): BrandImage | null {
  let mime: BrandImage['mime'] | null = null;
  let dimensions: { width: number; height: number } | null = null;
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(pngSignature) && bytes.toString('ascii', 12, 16) === 'IHDR') {
    mime = 'image/png'; dimensions = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  } else {
    dimensions = jpegDimensions(bytes);
    if (dimensions) mime = 'image/jpeg';
    else { dimensions = webpDimensions(bytes); if (dimensions) mime = 'image/webp'; }
  }
  if (!mime || !dimensions || !isAllowedDimensions(dimensions.width, dimensions.height)) return null;
  return { mime, ...dimensions };
}

export function validateBrandBounds(maxWidthPx: unknown, maxHeightPx: unknown) {
  const width = Number(maxWidthPx), height = Number(maxHeightPx);
  if (!Number.isInteger(width) || width < 24 || width > 1000 || !Number.isInteger(height) || height < 16 || height > 600) {
    throw new Error('Las medidas máximas deben ser de 24–1000 px de ancho y 16–600 px de alto.');
  }
  return { maxWidthPx: width, maxHeightPx: height };
}

export async function getPlatformBrandSettings() {
  const [rows] = await pool.query<any[]>('SELECT logo_mime AS logoMime, max_width_px AS maxWidthPx, max_height_px AS maxHeightPx, logo_version AS version FROM platform_brand_settings WHERE singleton_id=1 LIMIT 1');
  const row = rows[0];
  if (!row) return { isCustom: false, logoUrl: null, ...DEFAULT_BRAND_SIZE, version: 'default' };
  const version = String(row.version ?? Date.now());
  return { isCustom: true, logoUrl: `/api/brand/logo?v=${encodeURIComponent(version)}`, maxWidthPx: Number(row.maxWidthPx), maxHeightPx: Number(row.maxHeightPx), version };
}

export async function getPlatformBrandImage() {
  const [rows] = await pool.query<any[]>('SELECT logo_data AS logoData, logo_mime AS logoMime FROM platform_brand_settings WHERE singleton_id=1 LIMIT 1');
  const row = rows[0];
  if (!row || !Buffer.isBuffer(row.logoData)) return null;
  return { data: row.logoData as Buffer, mime: row.logoMime as BrandImage['mime'] };
}

export async function savePlatformBrandImage(data: Buffer, mime: BrandImage['mime'], maxWidthPx: number, maxHeightPx: number) {
  await pool.execute(`INSERT INTO platform_brand_settings(singleton_id,logo_data,logo_mime,max_width_px,max_height_px,logo_version)
    VALUES(1,?,?,?,?,?) ON DUPLICATE KEY UPDATE logo_data=VALUES(logo_data),logo_mime=VALUES(logo_mime),max_width_px=VALUES(max_width_px),max_height_px=VALUES(max_height_px),logo_version=VALUES(logo_version),updated_at=CURRENT_TIMESTAMP`,
  [data, mime, maxWidthPx, maxHeightPx, randomUUID()]);
  return getPlatformBrandSettings();
}

export async function restoreDefaultPlatformBrand() {
  await pool.execute('DELETE FROM platform_brand_settings WHERE singleton_id=1');
}
