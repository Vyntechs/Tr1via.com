// Player phone — LOBBY.
// After joining, before the host starts. Personal greeting + room population
// count + newest joiners list. Bottom strip shows "host is setting up" with a
// pulsing dot so it feels like a real live room.

"use client";

import { useTheme, Display, Eyebrow } from "@/components/system";
import { PhoneScreen, PhoneHeader } from "@/components/shells";
import { hasPhoneLayer } from "@/lib/experience/packs";
import { YourPumpkin } from "@/components/experience/october/YourPumpkin";
import { NovemberLobby } from "@/components/experience/november/NovemberLobby";
import { ThemeLayerBoundary } from "@/components/system/ThemeLayerBoundary";
import { isNovemberPhone } from "@/lib/experience/november/phone";
import { YourStrand } from "@/components/experience/december/YourStrand";
import { STRAND_SIZES, isDecemberPhone, phoneStrandCopy } from "@/lib/experience/december/phone";
import { categoryColor } from "@/lib/theme/categories";
import type { LobbyTopic } from "@/lib/tv/lobbyTopics";
import type { ThemeKey } from "@/lib/theme/tokens";

export interface PlayerLobbyProps {
  themeKey?: ThemeKey;
  /** This player's display name — shown in the headline. */
  playerName?: string;
  /** Total players currently in the game. */
  inRoomCount?: number;
  /**
   * Newest joiners (display strings). First entry is rendered as "you" — the
   * caller can suffix " · you" on the player's own row before passing in.
   */
  newestNames?: string[];
  /** Host's first name — used in the "Linda is setting up" strip. */
  hostName?: string;
  /** Venue name (currently unused inline but kept for parity / future copy). */
  venueName?: string;
  /** Upcoming game's ready topics — the same "Tonight's Topics" the venue TV
   *  shows. Renders a panel in the otherwise-empty waiting space so a player
   *  who just joined can see what tonight is about. Empty/omitted → no panel
   *  (the screen looks as it did before). */
  topics?: LobbyTopic[];
}

export function PlayerLobby({
  themeKey: _themeKey,
  playerName = "Maya",
  inRoomCount = 27,
  newestNames = ["Maya · you", "Cole", "Theo", "Devon", "Marcus"],
  hostName = "Linda",
  venueName: _venueName,
  topics = [],
}: PlayerLobbyProps = {}) {
  const { t, themeKey } = useTheme();
  const yourPumpkin = hasPhoneLayer(themeKey);
  const yourTurkey = isNovemberPhone(themeKey);
  // December: a small house with your strand on its roof, lights coming on.
  const yourStrand = isDecemberPhone(themeKey);
  const strandCopy = phoneStrandCopy("lobby", "arrive", { won: false });
  const plainLobby = (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", paddingTop: 18 }}>
        <Display size={64} color={t.ink}>
          You&apos;re in,
          <br />
          <span style={{ color: t.accent }}>{playerName}.</span>
        </Display>
        <div style={{ marginTop: 14, color: t.inkMid, fontSize: 15, lineHeight: 1.45, maxWidth: 280 }}>
          {hostName} will start the first game when the room is settled.
        </div>

        <div style={{ marginTop: 38 }}>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 18,
              padding: "20px 0",
              borderTop: `1px solid ${t.line}`,
              borderBottom: `1px solid ${t.line}`,
            }}
          >
            <div style={{ flex: 1 }}>
              <Eyebrow color={t.inkMid} size={10}>IN THE GAME</Eyebrow>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: "var(--font-mono)",
                  fontWeight: 600,
                  color: t.pop,
                  fontSize: 56,
                  letterSpacing: "-0.04em",
                  lineHeight: 1,
                }}
              >
                {inRoomCount}
              </div>
            </div>
            <div style={{ flex: 1.4, paddingBottom: 8 }}>
              <Eyebrow color={t.inkMid} size={10}>NEWEST</Eyebrow>
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                {newestNames.map((n, i) => (
                  <span
                    key={`${n}-${i}`}
                    style={{
                      fontSize: 14,
                      fontWeight: i === 0 ? 700 : 500,
                      color: i === 0 ? t.accent : t.ink,
                      opacity: 1 - i * 0.12,
                    }}
                  >
                    {n}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {topics.length > 0 && (
          <div
            data-testid="player-lobby-topics"
            style={{
              // Sits in the previously-empty waiting space. flexShrink + a
              // scrollable inner list means a small phone with many topics
              // scrolls this panel instead of clipping the roster or pushing
              // the "setting up" pill off-screen; a tall phone just shows the
              // list at its natural height.
              marginTop: 28,
              minHeight: 0,
              flexShrink: 1,
              overflowY: "auto",
            }}
          >
            <Eyebrow color={t.inkMid} size={10}>TONIGHT&apos;S TOPICS</Eyebrow>
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              {topics.map((topic, i) => {
                const bar = topic.color ?? categoryColor(topic.name);
                return (
                  <div
                    key={`${topic.position}-${topic.label}`}
                    data-testid="player-lobby-topic"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      // Staggered fade-in only — no infinite loop, so the
                      // phone stays calm and easy on the battery.
                      animation: `tr1via-rise .5s cubic-bezier(.2,.7,.3,1) ${i * 0.06}s both`,
                    }}
                  >
                    <span
                      aria-hidden
                      style={{ flex: "none", width: 6, height: 22, borderRadius: 99, background: bar }}
                    />
                    <span
                      style={{
                        // minWidth:0 lets a long topic ellipsize instead of
                        // bullying the row wider than the phone column.
                        minWidth: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: 16,
                        fontWeight: 600,
                        letterSpacing: "-0.01em",
                        color: t.ink,
                      }}
                    >
                      {topic.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div
          style={{
            marginTop: "auto",
            padding: "20px 22px",
            borderRadius: 14,
            background: t.surface,
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          {yourPumpkin ? (
            // October: your own pumpkin, already glowing in the TV's patch.
            <>
              <YourPumpkin mood="lit" size={64} style={{ margin: "-22px -4px -10px -8px" }} />
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ color: t.pop, fontSize: 15, fontWeight: 700 }}>Your pumpkin is in the patch.</span>
                <span style={{ color: t.ink, fontSize: 14, fontWeight: 500 }}>{hostName} is setting up.</span>
              </span>
            </>
          ) : yourStrand ? (
            <>
              <YourStrand
                mood="arrive"
                variant="house"
                width={STRAND_SIZES.lobby.width}
                style={{ margin: "-26px -4px -12px -10px" }}
              />
              <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <span style={{ color: t.pop, fontSize: 15, fontWeight: 700 }}>{strandCopy.head}</span>
                <span style={{ color: t.ink, fontSize: 14, fontWeight: 500 }}>{strandCopy.line}</span>
                <span style={{ color: t.inkMid, fontSize: 13, fontWeight: 500 }}>{hostName} is setting up.</span>
              </span>
            </>
          ) : (
            <>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 99,
                  background: t.pop,
                  animation: "tr1via-pulse 1.8s ease-in-out infinite",
                }}
              />
              <span style={{ color: t.ink, fontSize: 14, fontWeight: 500 }}>{hostName} is setting up.</span>
            </>
          )}
        </div>
      </div>
  );
  return (
    <PhoneScreen data-testid="player-lobby" harvestSky="golden" blockSky="dusk">
      <PhoneHeader eyebrow="IN THE GAME" />

      {yourTurkey ? (
        // November: Figma P1. Your turkey walks into the field as the hero,
        // standing on your name plate; who's in and the topics sit below.
        // A throw anywhere in it falls back to the everyday lobby, never a
        // blank phone.
        <ThemeLayerBoundary name="november:lobby" fallback={plainLobby}>
        <NovemberLobby
          playerName={playerName}
          hostName={hostName}
          inRoomCount={inRoomCount}
          newestNames={newestNames}
          topics={topics}
        />
        </ThemeLayerBoundary>
      ) : (
        plainLobby
      )}
    </PhoneScreen>
  );
}
