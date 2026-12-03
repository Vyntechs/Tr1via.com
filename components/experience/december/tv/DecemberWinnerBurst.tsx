// December · the winner moment: a soft burst of warm gold rays behind the
// winner's name, like the glow off the brightest house on the block. The
// confetti stays in the block's canvas. Decoration only: no text, nothing to
// click. It fades in and turns very slowly; with reduced motion (or a still
// world) it rests, fully drawn, without moving. One SVG, transform and
// opacity only, so a weak venue laptop keeps its frame rate.

"use client";

import { DEC_WINNER_RAYS_BOX } from "@/lib/experience/december/tvLook";

const { x: RX, y: RY, w: RW, h: RH } = DEC_WINNER_RAYS_BOX;
const SIZE = Math.min(RW, RH);
const RAYS = 18;

const CSS = `
@keyframes dec-rays-in { from { opacity: 0; transform: scale(.82) rotate(-8deg) } to { opacity: 1; transform: scale(1) rotate(0deg) } }
@keyframes dec-rays-turn { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
@media (prefers-reduced-motion: reduce) { [data-dec-burst] * { animation: none !important } }
[data-world-field="still"] [data-dec-burst] * { animation: none !important }
`;

/** Thin wedges round the centre, wide at the rim, fading outward. */
function rayPath(i: number): string {
  const c = SIZE / 2;
  const a = (i / RAYS) * Math.PI * 2;
  const half = Math.PI / RAYS / 2.4;
  const r0 = SIZE * 0.08;
  const r1 = SIZE / 2;
  const p = (ang: number, r: number) => `${(c + Math.cos(ang) * r).toFixed(1)} ${(c + Math.sin(ang) * r).toFixed(1)}`;
  return `M${p(a - half * 0.3, r0)} L${p(a - half, r1)} L${p(a + half, r1)} L${p(a + half * 0.3, r0)} Z`;
}

export function DecemberWinnerBurst() {
  return (
    <div
      data-dec-burst=""
      data-testid="december-winner-burst"
      aria-hidden="true"
      style={{
        position: "absolute",
        left: "50%",
        top: 0,
        width: 1600,
        height: 680,
        transform: "translateX(-50%)",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <style>{CSS}</style>
      <div
        style={{
          position: "absolute",
          left: RX + (RW - SIZE) / 2,
          top: RY + (RH - SIZE) / 2,
          width: SIZE,
          height: SIZE,
          animation: "dec-rays-in 1.6s cubic-bezier(.2,.8,.2,1) both",
        }}
      >
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          style={{ display: "block", animation: "dec-rays-turn 90s linear infinite" }}
        >
          <defs>
            {/* In stage units, so every ray shares one fade from the centre. */}
            <radialGradient id="dec-ray-fade" gradientUnits="userSpaceOnUse" cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2}>
              <stop offset="0" stopColor="#FFE9B8" stopOpacity={0.55} />
              <stop offset="0.45" stopColor="#FFD98A" stopOpacity={0.22} />
              <stop offset="1" stopColor="#FFB862" stopOpacity={0} />
            </radialGradient>
            <radialGradient id="dec-ray-core" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#FFE9B8" stopOpacity={0.35} />
              <stop offset="1" stopColor="#FFB862" stopOpacity={0} />
            </radialGradient>
          </defs>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE * 0.3} fill="url(#dec-ray-core)" />
          <g fill="url(#dec-ray-fade)">
            {Array.from({ length: RAYS }, (_, i) => (
              <path key={i} d={rayPath(i)} />
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}
