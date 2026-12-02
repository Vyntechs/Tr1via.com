// December · true inside a player phone screen dressed as the block (set by
// PhoneScreen). Lets shared pieces such as AnswerCard take the street look on
// phones only; the TV and every other month never see it.

"use client";

import { createContext, useContext } from "react";
import { phoneGameSky, type BlockSky } from "@/lib/experience/december/phone";

export const DecemberPhoneContext = createContext(false);

export function useDecemberPhone(): boolean {
  return useContext(DecemberPhoneContext);
}

// Which game the room is in (1 or 2), set by the player room page, so the
// question, locked and wrong-answer screens show the TV's sky for that game:
// night in game 1, deep in game 2. No room (dev gallery, tests) = game 1.
// PhoneScreen ignores the sky on every month but December.
export const DecemberGameNoContext = createContext<number | null>(null);

export function useDecemberGameSky(): BlockSky {
  return phoneGameSky(useContext(DecemberGameNoContext));
}
