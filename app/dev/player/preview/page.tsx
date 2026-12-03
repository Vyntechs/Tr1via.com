// Full-viewport preview of a single player surface. Unlike the
// /dev/player gallery — which renders inside a fixed 380×780 phone frame —
// this route fills the actual browser viewport so a device-emulation tool
// (Playwright with viewport={iPhone SE 375×667}) sees exactly what the
// player sees on their phone.
//
// Why this exists: validating that the question text fits without
// truncation on iPhone SE requires rendering inside an *actual* 667px-tall
// viewport, not a 780px gallery frame. Without this route we'd be testing
// the wrong layout.
//
// Query params (`?variant=long-image&theme=september&state=question`):
//   variant — short | long | image | long-image | long-category (default: short)
//   theme   — any ThemeKey                                    (default: house)
//   state   — lobby | question | locked | recap               (default: question)
//             also: join | question-locked | correct | wrong | timeup |
//             join-game-2 | between | winner | finale | finale-won (the reveal
//             and finale screens,
//             added for November's phone looks)
//   s       — seconds left on the question screen (default 14); 0 = time's up
//             (December: the waiting strand topples)
//   game    — 1 | 2: the room's game, for December's sky (night in game 1,
//             deep in game 2; default: no room, as game 1)
//
// Not linked from anywhere — accessed directly from validation scripts and
// the dev gallery footer. Excluded from production builds via the `/dev`
// route group's existing convention.

"use client";

import { useSearchParams } from "next/navigation";
import {
  PlayerBetweenGames,
  PlayerFinaleView,
  PlayerJoin,
  PlayerJoinGame2,
  PlayerLobby,
  PlayerLocked,
  PlayerQuestion,
  PlayerRecap,
  PlayerRevealCorrect,
  PlayerRevealWrong,
  PlayerWinnerCard,
} from "@/components/player";
import { ThemeProvider } from "@/components/system";
import { THEME_KEYS, type ThemeKey } from "@/lib/theme/tokens";
import { Suspense } from "react";
import { DecemberGameNoContext } from "@/components/experience/december/phoneContext";

const SAMPLE_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='72' height='72' viewBox='0 0 72 72'%3E%3Crect width='72' height='72' fill='%2372B8B0'/%3E%3Cpath d='M8 54 27 31l12 14 9-10 16 19Z' fill='%23F3E4C3'/%3E%3C/svg%3E";

// Same 163-char worst-case prompt the prod DB carries.
const LONG_PROMPT =
  "Which work boot company, still operating in Chippewa Falls, Wisconsin, is known for making custom boots to order for specific trades like firefighting and logging?";

const LONG_CATEGORY = "World History: Revolutions and Resistance";

function PreviewBody() {
  const params = useSearchParams();
  const variant = (params.get("variant") ?? "short").toLowerCase();
  const state = (params.get("state") ?? "question").toLowerCase();
  const themeKeyRaw = params.get("theme") ?? "house";
  const themeKey: ThemeKey = (THEME_KEYS as readonly string[]).includes(themeKeyRaw)
    ? (themeKeyRaw as ThemeKey)
    : "house";
  const secondsRaw = params.get("s");
  const seconds = secondsRaw !== null && Number.isFinite(Number(secondsRaw)) ? Number(secondsRaw) : undefined;
  const gameRaw = params.get("game");
  const gameNo = gameRaw === "1" ? 1 : gameRaw === "2" ? 2 : null;

  let prompt: string;
  let imageUrl: string | undefined;
  let category = "Geography";
  if (variant === "long" || variant === "long-image") {
    prompt = LONG_PROMPT;
    imageUrl = variant === "long-image" ? SAMPLE_IMAGE : undefined;
  } else if (variant === "image") {
    prompt = "Which U.S. state has the largest land area?";
    imageUrl = SAMPLE_IMAGE;
  } else if (variant === "long-category") {
    prompt = "Which revolution began in 1789?";
    category = LONG_CATEGORY;
  } else {
    prompt = "Which U.S. state has the largest land area?";
  }

  return (
    <DecemberGameNoContext.Provider value={gameNo}>
      <ThemeProvider themeKey={themeKey}>
        <div
          data-player-layout="true"
          style={{
            // Match the real player layout exactly — 100dvh on the device
            // viewport, no gallery chrome.
            width: "100vw",
            height: "100dvh",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {state === "join" ? (
            <PlayerJoin />
          ) : state === "question-locked" ? (
            <PlayerQuestion
              prompt={prompt}
              imageUrl={imageUrl}
              category={category}
              pick={{ chosenSlot: 2, sendState: "locked", msToLock: 2300 }}
            />
          ) : state === "correct" ? (
            <PlayerRevealCorrect />
          ) : state === "wrong" ? (
            <PlayerRevealWrong />
          ) : state === "timeup" ? (
            <PlayerRevealWrong chosenSlot={null} />
          ) : state === "join-game-2" ? (
            <PlayerJoinGame2 />
          ) : state === "between" ? (
            <PlayerBetweenGames
              playerName="You"
              top={[
                { rank: 1, name: "Alice", score: 12320, isYou: false },
                { rank: 2, name: "You", score: 9160, isYou: true },
                { rank: 3, name: "Carol", score: 8420, isYou: false },
              ]}
              you={null}
            />
          ) : state === "finale-won" || state === "finale" ? (
            // The real in-room finale (/room), won or not.
            <PlayerFinaleView
              won={state === "finale-won"}
              rank={state === "finale-won" ? 1 : 7}
              score={state === "finale-won" ? 2940 : 1860}
              correct={14}
              answered={20}
              fastestMs={1800}
              longestStreak={5}
              playerName="Maya"
              playerCount={24}
              winner={state === "finale-won" ? { name: "Maya", score: 2940 } : { name: "Linda", score: 2940 }}
            />
          ) : state === "winner" ? (
            <PlayerWinnerCard />
          ) : state === "recap" ? (
            <PlayerRecap />
          ) : state === "lobby" ? (
            <PlayerLobby playerName="Maya" inRoomCount={12} />
          ) : state === "locked" ? (
            <PlayerLocked category={category} />
          ) : (
            <PlayerQuestion prompt={prompt} imageUrl={imageUrl} category={category} seconds={seconds} />
          )}
        </div>
      </ThemeProvider>
    </DecemberGameNoContext.Provider>
  );
}

export default function PlayerQuestionPreview() {
  return (
    <Suspense fallback={null}>
      <PreviewBody />
    </Suspense>
  );
}
