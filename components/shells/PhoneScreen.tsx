// Full-height phone container with the active theme's weather layered
// behind. Most player + host-phone screens nest inside this.
//
// `fill={true}` is used for high-energy reveal screens that paint the whole
// background with the accent color (and switch ink contrast accordingly);
// in that mode weather is suppressed so it doesn't compete.

"use client";

import { useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { useTheme } from "@/components/system/ThemeProvider";
import { ThemeTokensOverride } from "@/components/system/ThemeProvider";
import { Weather, type WeatherProps } from "@/components/system/Weather";
import { NovemberPhoneContext } from "@/components/experience/november/phoneContext";
import {
  NOVEMBER_PHONE_PANEL,
  NOVEMBER_PHONE_PANEL_STRONG,
  isNovemberPhone,
  phoneWorldUrl,
  type HarvestSky,
} from "@/lib/experience/november/phone";
import { ThemeLayerBoundary } from "@/components/system/ThemeLayerBoundary";
import { DecemberPhoneContext } from "@/components/experience/december/phoneContext";
import { SKY_ART, SKYLINE_ART, artUrl } from "@/components/experience/december/art";
import { DEC_PHONE, isDecemberPhone, phoneFieldCss, type BlockSky } from "@/lib/experience/december/phone";

// November's field panels: cards that use the theme's surface tokens sit on
// dark paper instead of a faint tint, so they read over the field picture.
const NOVEMBER_PANELS = { surface: NOVEMBER_PHONE_PANEL, surfaceH: NOVEMBER_PHONE_PANEL_STRONG };
// Darkens the field where the text sits: strong under the header, lighter
// through the middle where the turkey stands, strong again at the bottom.
const NOVEMBER_VEIL =
  "linear-gradient(180deg, rgba(30,18,8,.86) 0%, rgba(30,18,8,.5) 34%, rgba(30,18,8,.42) 58%, rgba(30,18,8,.8) 100%)";
// The golden lobby light is the brightest, so its veil is a little stronger.
// December's street panels, the same idea on the plum-night paper.
const DECEMBER_PANELS = { surface: DEC_PHONE.panel, surfaceH: DEC_PHONE.panelStrong };

// December's night street is drawn in code (sky + far skyline as inline SVG),
// so nothing is downloaded. Each picture is encoded once, on first use, never
// per render (the question screen re-renders every second).
const skyUrls: Partial<Record<BlockSky, string>> = {};
let skylineUrl: string | null = null;
function streetUrls(sky: BlockSky): { sky: string; skyline: string } {
  skylineUrl ??= artUrl(SKYLINE_ART);
  return { sky: (skyUrls[sky] ??= artUrl(SKY_ART[sky])), skyline: skylineUrl };
}

/** Emits the rule that paints the screen carrying data-block-sky. It sits in
 *  its own crash guard: if it fails, the screen keeps the everyday paper. */
function DecemberPhoneField({ sky }: { sky: BlockSky }) {
  return (
    <style href={`tr1via-dec-field-${sky}`} precedence="default">
      {phoneFieldCss(sky, streetUrls(sky))}
    </style>
  );
}

const NOVEMBER_VEIL_GOLDEN =
  "linear-gradient(180deg, rgba(30,18,8,.9) 0%, rgba(30,18,8,.64) 34%, rgba(30,18,8,.56) 58%, rgba(30,18,8,.84) 100%)";

export interface PhoneScreenProps {
  children: ReactNode;
  /** Paint the whole background with `accent` (or a passed color) instead of
   *  paper. Used by the correct-answer takeover screen. */
  fill?: boolean;
  /** Color override when fill=true (defaults to current theme accent). */
  fillColor?: string;
  weather?: boolean;
  /** Weather intensity 0-2.2 (>1 for the finale). */
  weatherIntensity?: number;
  /** Lets state-aware monthly weather quiet itself on timed reading screens. */
  weatherPage?: WeatherProps["page"];
  /** Dense states scroll on short phones; timed question input stays locked. */
  scroll?: "auto" | "locked";
  style?: CSSProperties;
  /** Optional handle to the measured phone surface for responsive children. */
  screenRef?: Ref<HTMLDivElement>;
  /** Forwarded data-testid for E2E tests. Applied to the outer container so
   *  Playwright can target any phone screen by its top-level id. */
  "data-testid"?: string;
  /** November only: which light of the Harvest Field shows behind the screen
   *  (golden lobby, dusk game 1, night between games and the finale). Ignored
   *  on every other month and on fill screens. */
  harvestSky?: HarvestSky;
  /** December only: which sky of the night street shows behind the screen
   *  (dusk lobby, night game 1, deep game 2 and after). Ignored on every
   *  other month and on fill screens. */
  blockSky?: BlockSky;
}

export function PhoneScreen({
  children,
  fill = false,
  fillColor,
  weather = true,
  weatherIntensity = 0.5,
  weatherPage,
  scroll = "auto",
  style,
  screenRef,
  "data-testid": dataTestId,
  harvestSky,
  blockSky,
}: PhoneScreenProps) {
  const { t, themeKey } = useTheme();
  const field = !fill && !!harvestSky && isNovemberPhone(themeKey) ? harvestSky : null;
  // A December street that failed once stays off: the everyday screen shows.
  const [streetFailed, setStreetFailed] = useState(false);
  const street = !fill && !!blockSky && isDecemberPhone(themeKey) && !streetFailed ? blockSky : null;
  const bg = fill ? fillColor ?? t.accent : t.paper;
  const fg = fill ? (t.dark ? "#0E0805" : t.paper) : t.ink;
  return (
    <div
      ref={screenRef}
      data-testid={dataTestId}
      data-harvest-sky={field ?? undefined}
      data-block-sky={street ?? undefined}
      style={{
        width: "100%",
        height: "100%",
        // Grow to fill a flex-column parent (the player layout) so short
        // screens still cover the viewport. height:100% alone doesn't resolve
        // through a min-height-only chain; flexGrow does. Harmless in fixed-
        // size embeds (dev gallery / host-phone), where it's simply ignored.
        flexGrow: 1,
        minHeight: 0,
        // December: the street rule paints background-image, which the inline
        // shorthand would reset, so only the colour is set inline there.
        ...(street ? { backgroundColor: bg } : { background: bg }),
        // The field stays put while a long screen scrolls over it.
        ...(field
          ? {
              backgroundImage: `${field === "golden" ? NOVEMBER_VEIL_GOLDEN : NOVEMBER_VEIL}, url(${phoneWorldUrl(field)})`,
              backgroundSize: "100% 100%, cover",
              backgroundPosition: "center, center bottom",
              backgroundRepeat: "no-repeat",
            }
          : null),
        color: fg,
        fontFamily: "var(--font-sans)",
        display: "flex",
        flexDirection: "column",
        paddingTop: 14,
        paddingRight: 22,
        paddingBottom: "max(26px, env(safe-area-inset-bottom))",
        paddingLeft: 22,
        boxSizing: "border-box",
        overflowX: "hidden",
        overflowY: scroll === "auto" ? "auto" : "hidden",
        overscrollBehaviorY: scroll === "auto" ? "contain" : "none",
        WebkitOverflowScrolling: scroll === "auto" ? "touch" : undefined,
        position: "relative",
        // Player typography can size against the actual phone surface (cqw),
        // not the browser/TV viewport that happens to contain it.
        containerType: "inline-size",
        ...style,
      }}
    >
      {street ? (
        <ThemeLayerBoundary name="december:phone-field" onFail={() => setStreetFailed(true)}>
          <DecemberPhoneField sky={street} />
        </ThemeLayerBoundary>
      ) : null}
      {weather && !fill && (
        <Weather themeKey={themeKey} intensity={weatherIntensity} compact page={weatherPage} />
      )}
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
        {field ? (
          <NovemberPhoneContext.Provider value>
            <ThemeTokensOverride patch={NOVEMBER_PANELS}>{children}</ThemeTokensOverride>
          </NovemberPhoneContext.Provider>
        ) : street ? (
          <DecemberPhoneContext.Provider value>
            <ThemeTokensOverride patch={DECEMBER_PANELS}>{children}</ThemeTokensOverride>
          </DecemberPhoneContext.Provider>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
