export const P = (...a) => a.map(([x, y]) => ({ x, y }));
export const ngon = (n, r = 1000) => Array.from({ length: n }, (_, i) => ({ x: 2000 + r * Math.cos(2 * Math.PI * i / n), y: 2000 + r * Math.sin(2 * Math.PI * i / n) }));
export const close = (assert, a, b, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${a} != ${b}`);
