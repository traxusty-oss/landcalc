// SHA-256 (FIPS 180-4). Used where crypto.subtle is missing (plain HTTP).
const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
const frac = x => (x - Math.floor(x)) * 2 ** 32 >>> 0;
const K = primes.map(p => frac(Math.cbrt(p))), H = primes.slice(0, 8).map(p => frac(Math.sqrt(p)));
const r = (x, n) => x >>> n | x << 32 - n;
export function sha256js(bytes) {
  const n = bytes.length, size = (n + 72 >> 6) << 6, tail = new Uint8Array(size - (n - n % 64));
  tail.set(bytes.subarray(n - n % 64)); tail[n % 64] = 0x80;
  const t = new DataView(tail.buffer);
  t.setUint32(tail.length - 8, Math.floor(n / 2 ** 29)); t.setUint32(tail.length - 4, n * 8 >>> 0);
  const h = H.slice(), w = new Uint32Array(64);
  for (const v of [new DataView(bytes.buffer, bytes.byteOffset, n - n % 64), t]) for (let o = 0; o < v.byteLength; o += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? v.getUint32(o + i * 4)
      : w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10);
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const x = k + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] >>> 0;
      const y = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & b ^ a & c ^ b & c) >>> 0;
      k = g; g = f; f = e; e = d + x >>> 0; d = c; c = b; b = a; a = x + y >>> 0;
    }
    [a, b, c, d, e, f, g, k].forEach((x, i) => h[i] = h[i] + x >>> 0);
  }
  return h.map(x => x.toString(16).padStart(8, '0')).join('');
}
export async function sha256(bytes) {
  if (!globalThis.crypto?.subtle) return sha256js(bytes);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
}
