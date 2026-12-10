// HOST LAPTOP — A NIGHT SHE ALREADY RAN. Read-only: each game's topics (tap to
// open) with their questions in point order, the correct answer marked, and the
// game's top three. Nothing here changes anything; the only interactive parts
// are the back link and the native <details> summaries.

"use client";

import Link from "next/link";
import { useState } from "react";

import { LaptopShell } from "@/components/shells";
import { Numeric, ThemeProvider, useTheme } from "@/components/system";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import type { PastNight, PastNightGame, PastNightTopic } from "@/lib/host/loadPastNight";
import type { ThemeKey } from "@/lib/theme/tokens";

export interface HostPastNightProps {
  night: PastNight;
  themeKey: ThemeKey;
  /** Set right after the show ends, while the live console still has Undo
   *  and Close night: shows the way back to it. */
  consolePath?: string;
}

export function HostPastNight({ night, themeKey, consolePath }: HostPastNightProps) {
  return (
    <ThemeProvider themeKey={themeKey}>
      <HostPastNightInner night={night} consolePath={consolePath} />
    </ThemeProvider>
  );
}

const ORDINALS = ["1st", "2nd", "3rd"];

function HostPastNightInner({ night, consolePath }: { night: PastNight; consolePath?: string }) {
  const { t } = useTheme();
  const compact = useMediaQuery("(max-width: 860px)");
  const players = `${night.playerCount} ${night.playerCount === 1 ? "player" : "players"}`;

  return (
    <LaptopShell>
      <div
        data-testid="host-past-night"
        data-host-mobile-surface="true"
        style={{
          padding: compact ? "24px 20px" : "40px 56px",
          display: "flex",
          flexDirection: "column",
          gap: 28,
          flex: 1,
          maxWidth: 960,
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        {consolePath && (
          <div
            data-testid="just-ended-notice"
            style={{
              border: `1px solid ${t.line}`,
              borderRadius: 12,
              background: t.paper,
              padding: "14px 18px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 4,
            }}
          >
            <p style={{ margin: 0, fontSize: 15, color: t.ink }}>
              This night just ended. To undo the last step or close the night, go back to the live console.
            </p>
            <Link
              href={consolePath}
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 44,
                color: t.accent,
                fontSize: 14,
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Back to the live console
            </Link>
          </div>
        )}

        <div>
          <Link
            href="/host"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: 44,
              color: t.accent,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            ← Back to your nights
          </Link>
          <h1
            style={{
              margin: "8px 0 0",
              fontSize: compact ? 32 : 44,
              fontWeight: 500,
              letterSpacing: "-0.025em",
              color: t.ink,
              lineHeight: 1.05,
            }}
          >
            {night.venue}
          </h1>
          <div style={{ marginTop: 8, fontSize: 18, color: t.inkMid }}>
            {`${night.playedDay} · ${players}`}
          </div>
        </div>

        {night.games.map((game) => (
          <GameSection key={game.gameNo} game={game} />
        ))}
      </div>
    </LaptopShell>
  );
}

function GameSection({ game }: { game: PastNightGame }) {
  const { t } = useTheme();
  return (
    <section aria-labelledby={`game-${game.gameNo}`}>
      <h2
        id={`game-${game.gameNo}`}
        style={{ margin: 0, fontSize: 24, fontWeight: 500, color: t.ink }}
      >
        {`Game ${game.gameNo}`}
      </h2>
      {game.standings.length > 0 && (
        <div
          data-testid={`standings-${game.gameNo}`}
          style={{ marginTop: 6, fontSize: 14, color: t.inkMid }}
        >
          {game.standings
            .map((s, i) => `${ORDINALS[i]} ${s.displayName} ${s.score.toLocaleString("en-US")}`)
            .join(" · ")}
        </div>
      )}
      <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {game.topics.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: t.inkMid }}>
            No topics were built for this game.
          </p>
        ) : (
          game.topics.map((topic) => (
            <TopicDetails key={topic.id} topic={topic} />
          ))
        )}
      </div>
    </section>
  );
}

function TopicDetails({ topic }: { topic: PastNightTopic }) {
  const { t } = useTheme();
  const [open, setOpen] = useState(false);
  return (
      <details
        onToggle={(e) => setOpen(e.currentTarget.open)}
              style={{
                border: `1px solid ${t.line}`,
                borderRadius: 12,
                background: t.paper,
              }}
            >
              <summary
                style={{
                  minHeight: 44,
                  boxSizing: "border-box",
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  cursor: "pointer",
                  fontSize: 16,
                  fontWeight: 500,
                  color: t.ink,
                }}
              >
                <span
                  data-testid="topic-chevron"
                  aria-hidden="true"
                  style={{
                    display: "inline-block",
                    flex: "none",
                    marginRight: 10,
                    color: t.accent,
                    transform: open ? "rotate(90deg)" : "none",
                    transition: "transform 120ms",
                  }}
                >
                  ▸
                </span>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{topic.name}</span>
              </summary>
              <div style={{ padding: "4px 18px 18px", display: "flex", flexDirection: "column", gap: 18 }}>
                {topic.questions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 14, color: t.inkMid }}>
                    No questions were picked for this topic.
                  </p>
                ) : (
                  topic.questions.map((q) => (
                    <div key={q.id}>
                      <div style={{ display: "flex", gap: 12, alignItems: "baseline" }}>
                        <Numeric size={13} color={t.inkMute}>
                          {q.pointValue}
                        </Numeric>
                        <span style={{ fontSize: 15, color: t.ink, fontWeight: 500, minWidth: 0, overflowWrap: "anywhere" }}>
                          {q.prompt}
                        </span>
                      </div>
                      <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
                        {q.options.map((opt, i) => {
                          const correct = i === q.correctIndex;
                          return (
                            <li
                              key={i}
                              data-correct={correct ? "true" : undefined}
                              style={{
                                position: "relative",
                                minWidth: 0,
                                overflowWrap: "anywhere",
                                padding: "3px 0",
                                fontSize: 14,
                                color: correct ? t.accent : t.inkMid,
                                fontWeight: correct ? 700 : 400,
                              }}
                            >
                              {correct && (
                                <>
                                  <span aria-hidden="true">✓ </span>
                                  <span
                                    style={{
                                      position: "absolute",
                                      width: 1,
                                      height: 1,
                                      overflow: "hidden",
                                      clip: "rect(0 0 0 0)",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    Answer:{" "}
                                  </span>
                                </>
                              )}
                              {opt}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </div>
      </details>
  );
}
