// DEV/TEST ONLY. Preloaded via NODE_OPTIONS=--require for the pixel-guard dev servers;
// never imported by app code. Shifts Date to the instant in FAKE_DATE_FILE (re-read live).
const fs = require("fs");
const Real = Date, t0 = Real.now(), file = process.env.FAKE_DATE_FILE;
let off = 0, last = 0;
function now() {
  const n = Real.now();
  if (n - last > 100) { last = n; try { off = Real.parse(fs.readFileSync(file, "utf8").trim()) - t0; } catch {} }
  return n + off;
}
class FD extends Real { constructor(...a) { if (a.length === 0) super(now()); else super(...a); } static now() { return now(); } }
globalThis.Date = FD;
