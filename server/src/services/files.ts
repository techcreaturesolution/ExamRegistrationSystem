import crypto from 'node:crypto';
import { imageSize } from 'image-size';
import { env } from '../config/env.js';
import type { DocKind } from '../models/constants.js';
import { HttpError } from '../utils/httpError.js';

type Mime = 'image/jpeg' | 'image/png' | 'application/pdf';
interface Rule {
  mimes: Mime[];
  maxKb: () => number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  ratio?: [number, number];
  hint: string;
}

const sniff = (buf: Buffer): Mime | null => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
};

// Pixel bounds and aspect ratio (w/h) per image kind. OJAS asks for a passport photo (~3.6x5 cm),
// a wide signature (~7.5x2.5 cm) and a thumb impression; the client resizes to these before upload.
export const RULES: Record<DocKind, Rule> = {
  photo: { mimes: ['image/jpeg', 'image/png'], maxKb: () => env.limits.photoKb, minW: 100, minH: 120, maxW: 1000, maxH: 1200, ratio: [0.6, 0.9], hint: 'passport size, portrait (width:height ≈ 3.5:4.5)' },
  signature: { mimes: ['image/jpeg', 'image/png'], maxKb: () => env.limits.signatureKb, minW: 140, minH: 40, maxW: 1200, maxH: 500, ratio: [2, 4.5], hint: 'landscape strip (width:height ≈ 3:1)' },
  thumb: { mimes: ['image/jpeg', 'image/png'], maxKb: () => env.limits.thumbKb, minW: 100, minH: 100, maxW: 1000, maxH: 1200, ratio: [0.6, 1.2], hint: 'left thumb impression, roughly square/portrait' },
  marksheet: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], maxKb: () => env.limits.marksheetKb, hint: 'JPG, PNG or PDF' },
  certificate: { mimes: ['image/jpeg', 'image/png', 'application/pdf'], maxKb: () => env.limits.marksheetKb, hint: 'JPG, PNG or PDF' },
};

/** Validates by magic bytes (not the client-sent type), size and image dimensions. */
export function inspectUpload(kind: string, file: { buffer?: Buffer } | undefined) {
  const rule = RULES[kind as DocKind] as Rule | undefined;
  if (!rule) throw new HttpError(400, 'Unknown document type');
  if (!file?.buffer?.length) throw new HttpError(400, 'No file uploaded');
  const buffer = file.buffer;
  const mime = sniff(buffer);
  if (!mime || !rule.mimes.includes(mime)) throw new HttpError(400, `Invalid file type for ${kind}; allowed: ${rule.hint}`);
  const maxKb = rule.maxKb();
  if (buffer.length > maxKb * 1024) throw new HttpError(400, `${kind} must be at most ${maxKb} KB (got ${Math.ceil(buffer.length / 1024)} KB)`);
  let width: number | undefined;
  let height: number | undefined;
  if (mime !== 'application/pdf') {
    try {
      ({ width, height } = imageSize(buffer));
    } catch {
      throw new HttpError(400, 'Image could not be read');
    }
    if (rule.minW && rule.minH && (width! < rule.minW || height! < rule.minH)) throw new HttpError(400, `${kind} is too small (${width}x${height}px); minimum ${rule.minW}x${rule.minH}px`);
    if (rule.maxW && rule.maxH && (width! > rule.maxW || height! > rule.maxH)) throw new HttpError(400, `${kind} is too large (${width}x${height}px); maximum ${rule.maxW}x${rule.maxH}px`);
    if (rule.ratio) {
      const r = width! / height!;
      if (r < rule.ratio[0] || r > rule.ratio[1]) throw new HttpError(400, `${kind} has the wrong shape (${width}x${height}px); expected ${rule.hint}`);
    }
  }
  return { mime, size: buffer.length, width, height, sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
}

export function publicRules() {
  return Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, { mimes: r.mimes, maxKb: r.maxKb(), minW: r.minW, minH: r.minH, maxW: r.maxW, maxH: r.maxH, ratio: r.ratio, hint: r.hint }]));
}
