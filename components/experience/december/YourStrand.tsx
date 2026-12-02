// December · "your strand": the player's own string of C9 lights on their
// phone, the same idea as their strand on the block on the venue TV.
//
//   arrive   lobby: a small house, the lights come on bulb by bulb, then twinkle
//   waiting  unlit glass on a dark wire, faintly catching the light
//   lit      flickers on the moment the answer locks in, then glows
//   blaze    right answer: a chase runs along the strand
//   smoke    wrong answer: the bulbs pop out one by one with a small spark
//   toppled  no answer: dark, the plug hangs loose
//   winner   gold and warm white, with a star
//
// Inline SVG drawn in code: no picture is downloaded. Motion is CSS keyframes;
// reduced motion shows the mood's settled still frame. The colours are the
// multicolour C9 set, never the player's colour (the phone's player id is not
// the TV's key, so a colour would point at the wrong strand).
// Pure decoration with its own crash guard: if it fails it disappears and
// the screen it sits on carries on.

"use client";

import type { CSSProperties } from "react";
import { ThemeLayerBoundary } from "@/components/system/ThemeLayerBoundary";
import { usePrefersReducedMotion } from "@/lib/hooks/usePrefersReducedMotion";
import { STRAND_MOODS, strandLayout, type StrandMood, type StrandVariant } from "@/lib/experience/december/phone";

export interface YourStrandProps {
  mood: StrandMood;
  /** Width of the box in px (the height follows the variant's shape). */
  width: number;
  /** "house": the lobby's small house with the strand along its roof. */
  variant?: StrandVariant;
  /** Tonight's winner: gold bulbs and a star. */
  winner?: boolean;
  style?: CSSProperties;
}

export function YourStrand(props: YourStrandProps) {
  return (
    <ThemeLayerBoundary name="december:your-strand">
      <YourStrandArt {...props} />
    </ThemeLayerBoundary>
  );
}

const KEYFRAMES = `
@keyframes tr1via-dec-on { 0% { opacity: 0; } 30% { opacity: .9; } 45% { opacity: .2; } 70% { opacity: 1; } 82% { opacity: .55; } 100% { opacity: 1; } }
@keyframes tr1via-dec-twinkle { 0%, 100% { opacity: 1; } 50% { opacity: .62; } }
@keyframes tr1via-dec-chase { 0%, 100% { opacity: .42; } 35% { opacity: 1; } }
@keyframes tr1via-dec-pop { 0%, 40% { opacity: 1; } 100% { opacity: 0; } }
@keyframes tr1via-dec-spark { 0% { opacity: 0; transform: scale(.3); } 25% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(1.6); } }`;

/** How lit each mood's bulbs are when nothing moves (0 dark, 1 full). */
const STILL: Record<StrandMood, number> = { arrive: 1, waiting: 0.1, lit: 1, blaze: 1, smoke: 0, toppled: 0 };

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
/** a mixed toward b by t (0 = a, 1 = b). */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return "#" + x.map((c, i) => Math.round(c + (y[i] - c) * t).toString(16).padStart(2, "0")).join("");
}

const INK = "#0B0712";
const WIRE = "#1E2A22";
const GLASS = "M7 19.6C4.6 17.2 2.6 13.6 2.9 10.2C3.1 7.9 4.6 6.6 7 6.6C9.4 6.6 10.9 7.9 11.1 10.2C11.4 13.6 9.4 17.2 7 19.6Z";

function animationFor(mood: StrandMood, i: number): string | undefined {
  switch (mood) {
    case "arrive":
      return `tr1via-dec-on .6s linear ${0.2 + i * 0.16}s both, tr1via-dec-twinkle 3.4s ease-in-out ${1.6 + i * 0.41}s infinite`;
    case "lit":
      return `tr1via-dec-on .45s linear ${i * 0.04}s both, tr1via-dec-twinkle 3.8s ease-in-out ${1 + i * 0.53}s infinite`;
    case "blaze":
      return `tr1via-dec-chase 1.05s ease-in-out ${-1.05 + i * 0.15}s infinite`;
    case "smoke":
      return `tr1via-dec-pop .3s ease-out ${0.5 + i * 0.14}s both`;
    default:
      return undefined;
  }
}

function YourStrandArt({ mood: requested, width, variant = "strand", winner = false, style }: YourStrandProps) {
  const reduced = usePrefersReducedMotion();
  const mood: StrandMood = STRAND_MOODS.includes(requested) ? requested : "waiting";
  const L = strandLayout(variant, width, { winner });
  const colors = [...new Set(L.bulbs.map((b) => b.color))];
  const id = (hex: string, kind: string) => `tr1via-dec-${kind}-${hex.slice(1)}`;
  const dark = mood === "toppled" || mood === "smoke";
  const loose = mood === "toppled";

  return (
    <span
      aria-hidden
      data-testid="your-strand"
      data-strand-mood={mood}
      data-strand-variant={variant}
      data-strand-winner={winner ? "true" : undefined}
      style={{ position: "relative", display: "inline-block", width: L.width, height: L.height, flexShrink: 0, ...style }}
    >
      <style href="tr1via-dec-strand" precedence="default">
        {KEYFRAMES}
      </style>
      <svg
        width={L.width}
        height={L.height}
        viewBox={`0 0 ${L.viewW} ${L.viewH}`}
        style={{ display: "block", overflow: "visible" }}
      >
        <defs>
          {colors.map((c) => (
            <g key={c}>
              <radialGradient id={id(c, "lit")} cx=".5" cy=".55" r=".62">
                <stop offset="0" stopColor={mix(c, "#FFFFFF", 0.78)} />
                <stop offset=".45" stopColor={mix(c, "#FFFFFF", 0.25)} />
                <stop offset="1" stopColor={c} />
              </radialGradient>
              <radialGradient id={id(c, "glow")} cx=".5" cy=".5" r=".5">
                <stop offset="0" stopColor={c} stopOpacity=".7" />
                <stop offset=".4" stopColor={c} stopOpacity=".26" />
                <stop offset="1" stopColor={c} stopOpacity="0" />
              </radialGradient>
            </g>
          ))}
        </defs>

        {variant === "house" ? <House lit={!dark && mood !== "waiting"} /> : null}

        {/* the wire (and, unplugged, the loose cord with its plug) */}
        <path d={L.wire} stroke={WIRE} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {loose ? (
          <g>
            <path
              d={`M${L.plug.x} ${L.plug.y}C${L.plug.x + 4} ${L.plug.y + 9} ${L.plug.x + 2} ${L.plug.y + 18} ${L.plug.x - 3} ${L.plug.y + 24}`}
              stroke={WIRE}
              strokeWidth={1.4}
              fill="none"
              strokeLinecap="round"
            />
            <rect x={L.plug.x - 7} y={L.plug.y + 23} width={8} height={6} rx={1.2} fill="#2F4134" />
            <path d={`M${L.plug.x - 5.5} ${L.plug.y + 29}v3M${L.plug.x - 1.5} ${L.plug.y + 29}v3`} stroke="#8E7FAE" strokeWidth={0.9} />
          </g>
        ) : null}

        {L.bulbs.map((b, i) => {
          const anim = reduced ? undefined : animationFor(mood, i);
          return (
            <g key={i} transform={`translate(${b.x} ${b.y}) scale(${b.scale}) translate(-7 -1)`}>
              {/* unlit glass: dark coloured, still catching the moon */}
              <path d={GLASS} fill={mix(b.color, INK, 0.62)} stroke={mix(b.color, INK, 0.4)} strokeWidth={0.6} />
              <g
                className={anim ? "tr1via-dec-strand-anim" : undefined}
                style={{ opacity: STILL[mood], animation: anim }}
              >
                <circle cx={7} cy={13} r={13} fill={`url(#${id(b.color, "glow")})`} />
                <path d={GLASS} fill={`url(#${id(b.color, "lit")})`} />
              </g>
              <path d="M9.1 9.2C9.9 10.6 9.9 12.6 9.2 14.4" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1.1} strokeLinecap="round" fill="none" />
              <rect x={4.3} y={0.4} width={5.4} height={7} rx={1.2} fill="#2F4134" />
              <path d="M4.3 2.8H9.7M4.3 5H9.7" stroke={INK} strokeOpacity={0.45} strokeWidth={0.6} />
              {mood === "smoke" && !reduced ? (
                <circle
                  cx={7}
                  cy={12}
                  r={4}
                  fill="#FFF3D6"
                  style={{
                    opacity: 0,
                    transformBox: "fill-box",
                    transformOrigin: "center",
                    animation: `tr1via-dec-spark .4s ease-out ${0.62 + i * 0.14}s both`,
                  }}
                />
              ) : null}
            </g>
          );
        })}

        {winner ? <Star x={variant === "house" ? 60 : 70} y={variant === "house" ? 5 : 2} /> : null}
      </svg>
    </span>
  );
}

function Star({ x, y }: { x: number; y: number }) {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? 5.5 : 2.3;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${Math.round((x + r * Math.cos(a)) * 100) / 100},${Math.round((y + r * Math.sin(a)) * 100) / 100}`);
  }
  return (
    <g>
      <circle cx={x} cy={y} r={9} fill="#FFE9B8" opacity={0.22} />
      <polygon points={pts.join(" ")} fill="#FFE9B8" stroke="#FFC857" strokeWidth={0.6} />
    </g>
  );
}

/** The lobby's small ranch house (120x96 view): moon upper right, so the
 *  right roof slope and wall edge catch the light. */
function House({ lit }: { lit: boolean }) {
  return (
    <g>
      <ellipse cx={60} cy={91} rx={52} ry={3.5} fill={INK} opacity={0.55} />
      <rect x={84} y={18} width={9} height={20} fill="#2C2139" />
      <rect x={84} y={18} width={9} height={2.5} fill="#4A3B55" />
      <rect x={18} y={44} width={84} height={46} fill="#30243D" />
      <rect x={99} y={44} width={3} height={46} fill="#4A3B55" />
      <path d="M4 49L60 12L116 49Z" fill="#211A2C" />
      <path d="M60 12L116 49" stroke="#6E5C80" strokeWidth={1.4} />
      <path d="M4 49L60 12" stroke="#3A2D45" strokeWidth={1.4} />
      <rect x={53} y={63} width={14} height={27} rx={1} fill="#1C1427" />
      <circle cx={64} cy={77} r={0.9} fill="#8E7FAE" />
      {[26, 78].map((x) => (
        <g key={x}>
          <rect x={x} y={58} width={16} height={14} rx={1} fill={lit ? "#FFB862" : "#3A2D45"} opacity={lit ? 0.9 : 1} />
          <path d={`M${x + 8} 58v14M${x} 65h16`} stroke="#1C1427" strokeWidth={1.2} />
        </g>
      ))}
    </g>
  );
}
