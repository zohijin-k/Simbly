// Minimal PNG decoder/encoder in pure Node (zlib) for verifying Blender render output.
//
// Supported on purpose (what the BLD-1 scene writes): 8-bit RGB (color type 2) and 8-bit RGBA (color type 6),
// non-interlaced, all five scanline filters. Everything else is REJECTED with an explicit error (16-bit, grayscale,
// palette, interlaced, unknown critical chunks, CRC mismatch, truncated data) — never silently approximated.
//
// Two different checks are provided and must not be confused:
//   * identity (same device, same Blender version): file SHA256 and decoded-pixel SHA256 must be exactly equal.
//   * tolerance (cross-device / cross-version comparison): compareImages() → max abs diff, mean abs diff, PSNR.
//     A tolerance pass means "visually equivalent within the stated threshold", NOT "the same output".
//
// Self-contained (Node stdlib only) so it can be copied byte-identically into the Windows workload kit.
import { inflateSync, deflateSync, crc32 } from "node:zlib";
import { createHash } from "node:crypto";

export const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 2: 3, 6: 4 };
const COLOR_NAMES = { 0: "grayscale", 2: "RGB", 3: "palette", 4: "grayscale+alpha", 6: "RGBA" };
export const MAX_DIMENSION = 16384;

/** Cross-device / cross-version tolerance (documented, exploratory — not an identity claim). */
export const IMAGE_TOLERANCE = Object.freeze({
  minPsnrDb: 40,
  note: "PSNR >= 40 dB over RGB channels → '허용 오차 안에서 같은 이미지(비교)'. 같은 기기·같은 버전의 결정성은 정확한 해시 일치로만 판단한다.",
});

/** Decode a PNG buffer to raw 8-bit pixels. Throws on anything outside the supported subset. */
export function decodePng(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw Error("not a PNG file (bad signature)");
  let off = 8;
  let ihdr = null;
  let ended = false;
  const idat = [];
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) throw Error(`invalid chunk type at byte ${off}`);
    if (off + 12 + len > buf.length) throw Error(`truncated ${type} chunk`);
    const data = buf.subarray(off + 8, off + 8 + len);
    const crc = buf.readUInt32BE(off + 8 + len);
    if (crc32(buf.subarray(off + 4, off + 8 + len)) !== crc) throw Error(`CRC mismatch in ${type} chunk`);
    if (type === "IHDR") {
      if (ihdr) throw Error("duplicate IHDR");
      if (len !== 13) throw Error("bad IHDR length");
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === "IDAT") {
      if (!ihdr) throw Error("IDAT before IHDR");
      idat.push(data);
    } else if (type === "IEND") {
      ended = true;
      break;
    } else if (type === "PLTE") {
      throw Error("palette PNG (color type 3) is not supported");
    } else if (type[0] === type[0].toUpperCase()) {
      throw Error(`unsupported critical chunk ${type}`);
    } // ancillary chunks (tEXt, pHYs, gAMA, sRGB, iCCP, ...) are skipped
    off += 12 + len;
  }
  if (!ihdr) throw Error("missing IHDR");
  if (!ended) throw Error("missing IEND (truncated file)");
  const { width, height, bitDepth, colorType, compression, filter, interlace } = ihdr;
  if (bitDepth !== 8) throw Error(`unsupported bit depth ${bitDepth} (only 8-bit is supported)`);
  if (!CHANNELS[colorType]) throw Error(`unsupported color type ${colorType} (${COLOR_NAMES[colorType] ?? "unknown"}); only 8-bit RGB/RGBA`);
  if (compression !== 0 || filter !== 0) throw Error("unsupported compression/filter method");
  if (interlace !== 0) throw Error("interlaced (Adam7) PNG is not supported");
  if (!width || !height || width > MAX_DIMENSION || height > MAX_DIMENSION) throw Error(`unsupported dimensions ${width}x${height}`);
  const channels = CHANNELS[colorType];
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length !== height * (stride + 1)) throw Error(`decompressed size ${raw.length} != expected ${height * (stride + 1)}`);
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= channels ? prev[i - channels] : 0;
      let v;
      switch (ft) {
        case 0: v = src[i]; break;
        case 1: v = src[i] + a; break;
        case 2: v = src[i] + b; break;
        case 3: v = src[i] + ((a + b) >> 1); break;
        case 4: v = src[i] + paeth(a, b, c); break;
        default: throw Error(`invalid filter type ${ft} in row ${y}`);
      }
      row[i] = v & 0xff;
    }
  }
  return { width, height, bitDepth, colorType, channels, data: out };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Encode 8-bit RGB/RGBA pixels. `filter` (0-4) is applied to every row (used by tests and the test stub). */
export function encodePng({ width, height, channels, data }, { filter = 0 } = {}) {
  const colorType = channels === 3 ? 2 : channels === 4 ? 6 : null;
  if (!colorType) throw Error("encodePng supports 3 (RGB) or 4 (RGBA) channels");
  if (![0, 1, 2, 3, 4].includes(filter)) throw Error("filter must be 0-4");
  const stride = width * channels;
  if (data.length !== height * stride) throw Error("pixel data length mismatch");
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = filter;
    for (let i = 0; i < stride; i++) {
      const x = data[y * stride + i];
      const a = i >= channels ? data[y * stride + i - channels] : 0;
      const b = y > 0 ? data[(y - 1) * stride + i] : 0;
      const c = y > 0 && i >= channels ? data[(y - 1) * stride + i - channels] : 0;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      raw[y * (stride + 1) + 1 + i] = (x - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([PNG_SIGNATURE, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** SHA256 of decoded pixels (independent of PNG compression level / ancillary chunks). */
export function pixelSha256(img) {
  return createHash("sha256").update(`${img.width}x${img.height}x${img.channels}\n`).update(img.data).digest("hex");
}

/**
 * Tolerance comparison of two decoded images (RGB channels; alpha also when both have it).
 * Returns null fields and sameSize:false when dimensions differ (no comparison is made).
 */
export function compareImages(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { sameSize: false, identical: false, maxAbsDiff: null, meanAbsDiff: null, psnrDb: null, differingPixels: null, pixels: null };
  const n = a.width * a.height;
  const ch = a.channels === 4 && b.channels === 4 ? 4 : 3;
  let max = 0,
    sum = 0,
    sq = 0,
    differing = 0;
  for (let p = 0; p < n; p++) {
    let pixDiff = false;
    for (let k = 0; k < ch; k++) {
      const d = Math.abs(a.data[p * a.channels + k] - b.data[p * b.channels + k]);
      if (d) pixDiff = true;
      if (d > max) max = d;
      sum += d;
      sq += d * d;
    }
    if (pixDiff) differing++;
  }
  const samples = n * ch;
  const mse = sq / samples;
  return {
    sameSize: true,
    identical: max === 0,
    channelsCompared: ch,
    maxAbsDiff: max,
    meanAbsDiff: sum / samples,
    psnrDb: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse),
    differingPixels: differing,
    pixels: n,
  };
}

/** Tolerance verdict (comparison only). */
export function withinTolerance(cmp, tol = IMAGE_TOLERANCE) {
  return Boolean(cmp?.sameSize) && (cmp.psnrDb === Infinity || cmp.psnrDb >= tol.minPsnrDb);
}
