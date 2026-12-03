// Decides whether a TV surface wears a living world tonight.
//
// Wraps the TV's screen switcher. For a plain theme it renders the screens
// exactly as before (no wrapper element, no context). For a theme with a
// world (October, November, December) it mounts that world once, around the screens, so the
// world survives every screen change. If the world ever fails it switches
// off for the rest of the night and the plain screens carry on, without
// remounting (so nothing in the game screen restarts).

"use client";

import { useState, type ReactNode } from "react";
import { tvWorldFor, type TVWorldSpec } from "@/lib/experience/packs";
import type { TVSnapshot } from "@/lib/hooks/useTVRoom";
import type { ThemeKey } from "@/lib/theme/tokens";
import { ThemeLayerBoundary } from "@/components/system/ThemeLayerBoundary";
import { OctoberTVWorld } from "./october/OctoberTVWorld";
import { NovemberTVWorld } from "./november/NovemberTVWorld";
import { DecemberTVWorld } from "./december/DecemberTVWorld";

export interface TVWorldLayerProps {
  themeKey?: ThemeKey;
  snapshot: TVSnapshot;
  /** "still" never animates (the host's phone preview saves its battery). */
  tier?: "full" | "still";
  children: ReactNode;
}

function assertNever(x: never): never {
  throw new Error(`Unhandled world pack: ${String(x)}`);
}

function renderWorld(
  spec: TVWorldSpec,
  snapshot: TVSnapshot,
  tier: "full" | "still",
  off: boolean,
  fail: () => void,
  children: ReactNode,
): ReactNode {
  switch (spec.pack) {
    case "october":
      return (
        <OctoberTVWorld spec={spec} snapshot={snapshot} tier={tier} off={off} onFail={fail}>
          {children}
        </OctoberTVWorld>
      );
    case "november":
      return (
        <NovemberTVWorld spec={spec} snapshot={snapshot} tier={tier} off={off} onFail={fail}>
          {children}
        </NovemberTVWorld>
      );
    case "december":
      return (
        <DecemberTVWorld spec={spec} snapshot={snapshot} tier={tier} off={off} onFail={fail}>
          {children}
        </DecemberTVWorld>
      );
    default:
      return assertNever(spec.pack);
  }
}

export function TVWorldLayer({ themeKey, snapshot, tier = "full", children }: TVWorldLayerProps) {
  const spec = tvWorldFor(themeKey);
  const [failedPack, setFailedPack] = useState<string | null>(null);

  if (!spec) return <>{children}</>;

  const off = failedPack === spec.pack;
  const fail = () => setFailedPack(spec.pack);
  return (
    // Last line of defence: if the world's own wrapper ever throws while
    // drawing, the plain screens render instead.
    <ThemeLayerBoundary name={`${spec.pack}:world`} onFail={fail} fallback={children}>
      {/* Once failed, the world stays mounted but "off" (draws nothing, steps
          aside), so the game screens inside never remount. */}
      {renderWorld(spec, snapshot, tier, off, fail, children)}
    </ThemeLayerBoundary>
  );
}
