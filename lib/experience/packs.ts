// Experience packs: themes that are a living world, not just a palette.
//
// A pack draws a world behind the venue TV (and a matching layer on phones)
// that reacts to the moments of the night. It only READS what the screens
// already receive — it never writes game state, never drives a timer, and
// never calls the server. Themes without a pack are untouched: they render
// exactly as they always have.
//
// October ("Sleepy Hollow Night") is the first pack; November ("Harvest
// Field") the second.

import type { CSSProperties } from "react";
import type { ThemeKey } from "@/lib/theme/tokens";
import { NOV_PANEL_INSET, NOV_PANEL_STYLE } from "@/lib/experience/november/tvLook";
import { DEC_PANEL_INSET, DEC_PANEL_STYLE } from "@/lib/experience/december/tvLook";

export type WorldPackId = "october" | "november" | "december";

export interface TVWorldSpec {
  pack: WorldPackId;
  /** Share of the TV's height the game screens keep (top part). The rest,
   *  along the bottom, belongs to the world's foreground (the pumpkin patch).
   *  0.755 = 680 of 900, from the October design. */
  contentHeight: number;
  /** A quiet panel the world draws behind the screens so they read on a
   *  bright scene (November). Leave out for none: the reveal then keeps its
   *  dark scrim instead. */
  panel?: {
    inset: { top: number; side: number; bottom: number };
    style: CSSProperties;
    testId: string;
  };
}

const TV_WORLDS: Partial<Record<ThemeKey, TVWorldSpec>> = {
  october: { pack: "october", contentHeight: 680 / 900 },
  // November ("Harvest Field"): same split, the turkey row has the bottom strip.
  november: {
    pack: "november",
    contentHeight: 680 / 900,
    panel: { inset: NOV_PANEL_INSET, style: NOV_PANEL_STYLE, testId: "november-panel" },
  },
  // December ("Light the Block"): same split, the block has the bottom strip.
  december: {
    pack: "december",
    contentHeight: 680 / 900,
    panel: { inset: DEC_PANEL_INSET, style: DEC_PANEL_STYLE, testId: "december-panel" },
  },
};

/** The world a TV surface wears for this theme, or null for a plain theme. */
export function tvWorldFor(themeKey: ThemeKey | undefined): TVWorldSpec | null {
  if (!themeKey || !Object.prototype.hasOwnProperty.call(TV_WORLDS, themeKey)) return null;
  return TV_WORLDS[themeKey] ?? null;
}

/** True when phones get the pack's personal layer ("your pumpkin"). */
export function hasPhoneLayer(themeKey: ThemeKey | undefined): boolean {
  return themeKey === "october";
}
