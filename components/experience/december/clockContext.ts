// December · a pinned wall clock for the New Year touches (Dec 26-31).
//
// Only the dev previews provide it (/dev/tv/world?now=YYYY-MM-DD or
// clock=…), so a screenshot of the New Year look is repeatable on any day.
// Production never provides it: the value stays null and the world and the
// between-games screen read the real clock, exactly as before. A `now` prop
// passed straight to either still wins.

"use client";

import { createContext } from "react";

export const DecemberClockContext = createContext<(() => Date) | null>(null);
