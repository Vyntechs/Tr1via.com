// December · the night street behind a phone screen (sky + far skyline),
// drawn in code, so nothing is downloaded. Its own chunk: PhoneScreen loads
// it only on a December screen, so phones of other months never load the
// December art.
//
// It emits the rule that paints the screen carrying data-block-sky (the
// scroller itself, so the street stays put while a long screen scrolls).
// PhoneScreen keeps it inside its "december:phone-field" crash guard.

"use client";

import { SKY_ART, SKYLINE_ART, artUrl } from "@/components/experience/december/art";
import { phoneFieldCss, type BlockSky } from "@/lib/experience/december/phone";

// Each picture is encoded once, on first use, never per render (the question
// screen re-renders every second).
const skyUrls: Partial<Record<BlockSky, string>> = {};
let skylineUrl: string | null = null;
function streetUrls(sky: BlockSky): { sky: string; skyline: string } {
  skylineUrl ??= artUrl(SKYLINE_ART);
  return { sky: (skyUrls[sky] ??= artUrl(SKY_ART[sky])), skyline: skylineUrl };
}

export default function DecemberPhoneField({ sky }: { sky: BlockSky }) {
  return (
    <style href={`tr1via-dec-field-${sky}`} precedence="default">
      {phoneFieldCss(sky, streetUrls(sky))}
    </style>
  );
}
