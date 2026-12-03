interface MotifProps { size?: number; color?: string; }

/** C9 Christmas bulb: a small cap and a teardrop glass. Soft, glowing fill. */
export function Bulb({ size = 12, color = "#FFC857" }: MotifProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 14"
      style={{ display: "block", filter: `drop-shadow(0 0 ${Math.max(2, size / 3)}px ${color})` }}
    >
      <rect x="4.2" y="0.5" width="3.6" height="3" rx="0.8" fill={color} fillOpacity="0.55" />
      <path d="M6 3.2c2.6 0 4 2.1 4 4.6 0 2.5-1.6 5.7-4 5.7S2 10.3 2 7.8c0-2.5 1.4-4.6 4-4.6Z" fill={color} />
    </svg>
  );
}
