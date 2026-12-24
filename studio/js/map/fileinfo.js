/** Reads type, pixel size and declared DPI from the file header, before any decoding. */
export function inspect(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = bytes.length;
  const text = (o, l) => String.fromCharCode(...bytes.subarray(o, o + l));
  if (text(0, 5) === '%PDF-') return { type: 'application/pdf' };
  if (n > 24 && text(1, 3) === 'PNG' && bytes[0] === 0x89) {
    const info = { type: 'image/png', width: v.getUint32(16), height: v.getUint32(20), dpi: null };
    for (let o = 8; o + 12 <= n; o += 12 + v.getUint32(o)) {
      const kind = text(o + 4, 4);
      if (kind === 'IDAT') break;
      if (kind === 'pHYs' && o + 17 <= n && bytes[o + 16] === 1) info.dpi = dpiPair(v.getUint32(o + 8) * 0.0254, v.getUint32(o + 12) * 0.0254);
    }
    return info;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const info = { type: 'image/jpeg', width: null, height: null, dpi: null };
    for (let o = 2; o + 9 < n && bytes[o] === 0xff;) {
      const marker = bytes[o + 1], length = v.getUint16(o + 2);
      if (marker === 0xe0 && o + 16 <= n && text(o + 4, 4) === 'JFIF') {
        const unit = bytes[o + 11], k = unit === 1 ? 1 : unit === 2 ? 2.54 : 0;
        if (k) info.dpi = dpiPair(v.getUint16(o + 12) * k, v.getUint16(o + 14) * k);
      }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) { info.height = v.getUint16(o + 5); info.width = v.getUint16(o + 7); break; }
      if (marker === 0xda) break;
      o += 2 + length;
    }
    return info;
  }
  return null;
}
// Unequal horizontal and vertical DPI means the pixels are not square: report no DPI rather than guess.
const dpiPair = (x, y) => x > 0 && y > 0 && Math.abs(x - y) / x < 0.01 ? Math.round(x * 100) / 100 : null;
export const MAX_PDF_PIXELS = 16e6, MAX_SIDE = 8192, MAX_IMAGE_PIXELS = 80e6;
export const MAX_PDF_PIXELS_HIGH = 40e6; // opt-in only; needs far more memory
export function renderDpi(widthIn, heightIn, wanted, maxPixels = MAX_PDF_PIXELS) {
  return Math.min(wanted, Math.sqrt(maxPixels / (widthIn * heightIn)) * 0.999, MAX_SIDE / Math.max(widthIn, heightIn));
}
