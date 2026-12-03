// December · Light the Block: the TV screens the design lays out anew.
//
// Lobby, board and between games, drawn at fixed pixels on the TV's top
// 1600×680 part (FitStage scales it to the panel), modelled on November's.
// Each screen draws its own quiet plum panels, ending where the shared panel
// ends (stage y 656) so the block's roofs and the tree's star read below.
// Same information, behavior and test ids as the everyday screens; only the
// look is new. From Dec 26 the world's "Countdown to …" sign stands whole
// under the lobby's QR; between games, where a panel covers it, carries a lit
// marquee of its own so the countdown always shows exactly once.

"use client";

import { useContext, type CSSProperties, type ReactNode } from "react";
import { TVStage } from "@/components/shells";
import { QRBlock, useTheme } from "@/components/system";
import type { TVLobbyProps } from "@/components/tv/TVLobby";
import type { TVIntermissionProps } from "@/components/tv/TVIntermission";
import type { TVGridProps } from "@/components/tv/TVGrid";
import { colorHexFromKey, playerColorHex } from "@/lib/player/playerColor";
import {
  DEC,
  DEC_BETWEEN_LAYOUT,
  DEC_BOARD_LAYOUT,
  DEC_LOBBY_LAYOUT,
  DEC_PANEL_STYLE,
  type Box,
} from "@/lib/experience/december/tvLook";
import { isNewYearWeek, newYearLabel } from "@/lib/experience/december/lights";
import { leaderKey } from "@/lib/experience/shared/scene";
import { FitStage } from "../../october/tv/FitStage";
import { DecemberClockContext } from "../clockContext";

const QR_PLATE = DEC.ink;

/** The TV's wall clock (tests inject their own). */
const WALL_CLOCK = () => new Date();

/** A score as the screen shows it (a missing score reads 0). */
const points = (score: number): string => (Number.isFinite(score) ? score : 0).toLocaleString();

const abs = (x: number, y: number, extra: CSSProperties = {}): CSSProperties => ({
  position: "absolute",
  left: x,
  top: y,
  ...extra,
});

/** Small spaced label (Geist SemiBold, 14% tracking). */
const label = (size: number, color: string, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
  fontSize: size,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  whiteSpace: "nowrap",
  color,
  ...extra,
});

const display = (size: number, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: "var(--font-display)",
  fontWeight: 800,
  fontSize: size,
  lineHeight: 1,
  letterSpacing: "-0.02em",
  color: DEC.ink,
  ...extra,
});

const mono = (size: number, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: "var(--font-mono)",
  fontWeight: 600,
  fontSize: size,
  lineHeight: 1.1,
  color: DEC.ink,
  whiteSpace: "nowrap",
  ...extra,
});

const ellipsis: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

/** Room inside a big one-line clip box for the glyphs' ink: descenders (the
 *  g in "Standings") and the last letter's edge overhang a line-height-1 box
 *  by a pixel or two, which the clip would shave off. The text doesn't move. */
const inkRoom: CSSProperties = { paddingBottom: "0.14em", paddingRight: "0.06em" };

/** Clamp a block of text to `lines` lines (the rest is cut with an ellipsis). */
const clamp = (lines: number): CSSProperties => ({
  overflow: "hidden",
  display: "-webkit-box",
  WebkitLineClamp: lines,
  WebkitBoxOrient: "vertical",
});

/** The row index of the one clear leader (same rule as the block's gold
 *  strand: a single top score above 0), or -1 on a tie or no scores. Rows
 *  carry no player key, so the position stands in for it. */
const leaderIndex = (rows: readonly { score: number }[], moment: "board" | "between-games"): number => {
  const key = leaderKey(moment, rows.map((r, i) => ({ player_key: String(i), score: r.score })));
  return key === null ? -1 : Number(key);
};

/** A board category name short enough for one 21 px line in its column. */
const fitsOneLine = (name: string): boolean => [...name].length <= 13;

function Panel({ box, testId }: { box: Box; testId?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      style={abs(box.x, box.y, { width: box.w, height: box.h, ...DEC_PANEL_STYLE })}
    />
  );
}

function QRPlate({ box, pad, testId, url }: { box: Box; pad: number; testId: string; url: string }) {
  return (
    <div
      data-testid={testId}
      style={abs(box.x, box.y, {
        width: box.w,
        height: box.h,
        borderRadius: 18,
        background: QR_PLATE,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 0 0 1px ${DEC.cream(0.12)}, 0 0 40px rgba(255,184,98,.18)`,
      })}
    >
      <QRBlock url={url} size={box.w - pad * 2} light />
    </div>
  );
}

/** One edge of the marquee: a row of lit bulbs. */
const BULB = "radial-gradient(circle, #FFF4DA 0 1.6px, rgba(255,217,138,.75) 2.4px, rgba(255,184,98,0) 5px)";
function BulbEdge({ side }: { side: "top" | "bottom" | "left" | "right" }) {
  const horizontal = side === "top" || side === "bottom";
  return (
    <span
      aria-hidden="true"
      style={{
        position: "absolute",
        [side]: 1,
        ...(horizontal ? { left: 6, right: 6, height: 10 } : { top: 12, bottom: 12, width: 10 }),
        backgroundImage: BULB,
        backgroundSize: horizontal ? "14px 10px" : "10px 14px",
        backgroundRepeat: horizontal ? "repeat-x" : "repeat-y",
        backgroundPosition: "center",
      }}
    />
  );
}

/**
 * The New Year marquee (Dec 26-31): a brass-framed plum board ringed with
 * lit bulbs, the same look as the sign on the far skyline (which the panel
 * covers), so the countdown always has a visible home.
 */
function NewYearBadge({ box, fontSize, text }: { box: Box; fontSize: number; text: string }) {
  return (
    <div
      style={abs(box.x, box.y, {
        width: box.w,
        height: box.h,
        boxSizing: "border-box",
        padding: 3,
        borderRadius: 12,
        background: "linear-gradient(135deg, #5A4226, #7A5C34 60%, #A8844A)",
        boxShadow: "0 0 28px rgba(255,184,98,.28)",
      })}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: 9,
          background: "linear-gradient(#1E1430, #150E22)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <BulbEdge side="top" />
        <BulbEdge side="bottom" />
        <BulbEdge side="left" />
        <BulbEdge side="right" />
        <span
          data-testid="december-newyear-badge"
          style={{
            fontFamily: "var(--font-display), var(--font-sans), sans-serif",
            fontWeight: 700,
            fontSize,
            lineHeight: 1,
            whiteSpace: "nowrap",
            color: "#FFE9B8",
            textShadow: "0 0 10px rgba(255,184,98,.75), 0 0 2px rgba(255,217,138,.9)",
          }}
        >
          {text}
        </span>
      </div>
    </div>
  );
}

function Screen({ page, testId, children }: { page: "lobby" | "board" | "intermission"; testId: string; children: ReactNode }) {
  return (
    <TVStage page={page} data-testid={testId} worldPanel={false} style={{ overflow: "visible" }}>
      <FitStage testId="december-fit-stage">{children}</FitStage>
    </TVStage>
  );
}

/** The clock a December screen reads for the New Year touch. */
export interface DecemberClockProps {
  now?: () => Date;
}

// ── Lobby ────────────────────────────────────────────────────────────────

export function DecemberLobby({
  venueName = "",
  scheduledDate = "",
  roomCode = "",
  inRoomCount = 0,
  roster = [],
  rosterPlayerIds,
  joinUrl = "",
  hostStatusLine = "",
  gameStatusLine = "GAME 1 OF 2 · WAITING",
  welcomeEvent = null,
  topics = [],
}: Omit<TVLobbyProps, "themeKey">) {
  const L = DEC_LOBBY_LAYOUT;
  const newest = welcomeEvent?.name ?? roster[0] ?? null;
  const newestColor = welcomeEvent
    ? welcomeEvent.color ??
      (welcomeEvent.colorKey !== undefined ? colorHexFromKey(welcomeEvent.colorKey) : playerColorHex(welcomeEvent.joinToken))
    : rosterPlayerIds?.[0]
      ? playerColorHex(rosterPlayerIds[0])
      : DEC.warm;
  const header = [venueName, scheduledDate, gameStatusLine].filter(Boolean).join(" · ");
  const statsY = L.stats.y;
  const topicsY = L.topics.y;

  return (
    <Screen page="lobby" testId="tv-lobby">
      <Panel box={L.panel} testId="december-panel" />
      <div style={abs(L.header.x, L.header.y, label(18, DEC.warm, { maxWidth: L.header.w, ...ellipsis }))}>{header}</div>
      <div style={abs(L.title.x, L.title.y, display(84, { width: L.title.w, whiteSpace: "nowrap" }))}>Light the block</div>
      <div
        style={abs(L.sub.x, L.sub.y, {
          width: L.sub.w,
          maxHeight: L.sub.h,
          fontSize: 26,
          lineHeight: 1.3,
          color: DEC.cream(0.8),
          ...clamp(2),
        })}
      >
        Join on your phone. Your lights go up the moment you&apos;re in.
      </div>

      <span style={abs(L.stats.x, statsY, label(15, DEC.cream(0.6), { maxWidth: 170, ...ellipsis }))}>Players joined</span>
      <span data-testid="december-lobby-count" style={abs(L.stats.x, statsY + 24, mono(48, { maxWidth: 170, ...ellipsis, ...inkRoom }))}>
        {inRoomCount}
      </span>

      <span style={abs(300, statsY, label(15, DEC.cream(0.6), { maxWidth: 250, ...ellipsis }))}>Just joined</span>
      <div
        data-testid="tv-lobby-roster"
        style={abs(300, statsY + 28, { width: 250, height: 42, display: "flex", alignItems: "center", gap: 12 })}
      >
        {newest ? (
          <>
            <span
              aria-hidden="true"
              style={{ width: 12, height: 12, borderRadius: 99, flexShrink: 0, background: newestColor }}
            />
            <span
              key={welcomeEvent?.joinToken ?? newest}
              data-testid="december-join-name"
              style={display(34, {
                fontWeight: 600,
                lineHeight: 1.2,
                minWidth: 0,
                ...ellipsis,
                animation:
                  welcomeEvent && !welcomeEvent.prefersReducedMotion
                    ? "tr1via-tick .6s cubic-bezier(.2,.7,.3,1) both"
                    : undefined,
              })}
            >
              {newest}
            </span>
          </>
        ) : (
          <span style={{ fontSize: 24, color: DEC.cream(0.6), lineHeight: "41px" }}>Be the first</span>
        )}
      </div>

      <span style={abs(580, statsY, label(15, DEC.cream(0.6), { maxWidth: 288, ...ellipsis }))}>Room code · tr1via.com</span>
      <span data-testid="tv-lobby-room-code" style={abs(580, statsY + 28, mono(40, { maxWidth: 288, ...ellipsis, ...inkRoom }))}>
        {roomCode}
      </span>

      {topics.length > 0 ? (
        <div
          data-testid="tv-lobby-topics"
          style={abs(L.topics.x, topicsY, { width: L.topics.w, height: L.topics.h, overflow: "hidden" })}
        >
          <span style={label(15, DEC.cream(0.6))}>Tonight&apos;s topics</span>
          {/* Every topic is listed; a long list wraps to two lines and the
              rest is cut with an ellipsis instead of running off the panel. */}
          <div
            data-testid="december-lobby-topic-list"
            style={{ marginTop: 10, fontSize: 21, fontWeight: 600, lineHeight: 1.3, color: DEC.ink, ...clamp(2) }}
          >
            {topics.map((topic, i) => (
              <span key={`${topic.position}-${topic.label}`}>
                {i > 0 ? <span style={{ color: DEC.cream(0.5) }}> · </span> : null}
                <span data-testid="tv-lobby-topic">{topic.label}</span>
              </span>
            ))}
          </div>
        </div>
      ) : hostStatusLine ? (
        <span style={abs(L.topics.x, topicsY + 20, label(15, DEC.cream(0.6), { maxWidth: L.topics.w, ...ellipsis }))}>
          {hostStatusLine}
        </span>
      ) : null}

      <QRPlate box={L.qr} pad={12} testId="tv-lobby-qr" url={joinUrl} />
    </Screen>
  );
}

// ── Board ────────────────────────────────────────────────────────────────

export function DecemberBoard({
  gameStatusLine = "",
  rightHeaderLine = "",
  categories = [],
  cells,
  values = [],
  leaders = [],
  boardLeft = 0,
  footerLeft = "",
  footerRight = "",
  upNext,
  onCellClick,
}: Omit<TVGridProps, "themeKey">) {
  const { t } = useTheme();
  const B = DEC_BOARD_LAYOUT;
  const board = cells ?? [];
  const cols = Math.max(1, categories.length);
  const footer = [footerLeft, footerRight].filter(Boolean).join("  ·  ");
  // One clear leader only (a tie at the top gets none): the same rule the
  // block uses for the gold strand. Rows carry no player key, so the
  // position stands in for it (names can repeat).
  const leaderAt = leaderIndex(leaders, "board");
  const oneLeader = leaderAt !== -1;

  return (
    <Screen page="board" testId="tv-grid">
      <Panel box={B.panel} testId="december-panel" />
      <div style={abs(B.header.x, B.header.y, label(18, DEC.warm, { maxWidth: 640, ...ellipsis }))}>{gameStatusLine}</div>
      <div style={abs(760, B.header.y, label(18, DEC.cream(0.7), { width: 340, textAlign: "right" }))}>
        <span data-testid="december-board-left">{boardLeft} left</span>
      </div>

      <div
        style={abs(B.grid.x, B.grid.y, {
          width: B.grid.w,
          height: B.grid.h,
          display: "grid",
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `40px repeat(${Math.max(1, values.length)}, minmax(0, 1fr))`,
          columnGap: 12,
          rowGap: 8,
        })}
      >
        {categories.map((c) => (
          <div
            key={c}
            data-testid="december-board-category"
            style={{
              alignSelf: "start",
              fontWeight: 700,
              color: DEC.ink,
              // Short names keep one 21 px line; longer ones wrap to two
              // smaller lines in the same 40 px row instead of losing their end.
              ...(fitsOneLine(c)
                ? { fontSize: 21, lineHeight: 1.2, ...ellipsis }
                : { fontSize: 17, lineHeight: 1.1, paddingTop: 3, overflowWrap: "anywhere", ...clamp(2) }),
            }}
          >
            {c}
          </div>
        ))}
        {values.map((v, rIdx) =>
          categories.map((c, cIdx) => {
            const cell = board[cIdx]?.[rIdx] ?? { played: false, selected: false, value: v };
            const isPlayed = cell.played;
            const isSelected = cell.selected;
            const clickable = !!onCellClick && !!cell.questionId && !isPlayed && !isSelected;
            const cellStyle: CSSProperties = {
              gridColumn: cIdx + 1,
              gridRow: rIdx + 2,
              borderRadius: 12,
              background: isSelected ? t.accent : isPlayed ? "transparent" : DEC.tile,
              border: isPlayed
                ? `1px dashed ${DEC.cream(0.14)}`
                : isSelected
                  ? `2px solid ${t.accent}`
                  : `1px solid ${DEC.tileEdge}`,
              boxShadow: isSelected ? `0 10px 36px -10px ${t.accent}aa, 0 0 0 4px ${t.accent}33` : "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              overflow: "hidden",
              transition: "all .3s cubic-bezier(.2,.7,.3,1)",
              transform: isSelected ? "scale(1.04)" : "scale(1)",
              cursor: clickable ? "pointer" : "default",
            };
            const value = (
              <span
                style={mono(34, {
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  color: isSelected ? DEC.paper : isPlayed ? DEC.cream(0.4) : DEC.ink,
                  textDecoration: isPlayed ? "line-through" : "none",
                  opacity: isPlayed ? 0.6 : 1,
                })}
              >
                {cell.value}
              </span>
            );
            if (clickable && cell.questionId) {
              const qid = cell.questionId;
              return (
                <button
                  key={`${cIdx}-${rIdx}`}
                  type="button"
                  data-testid={`host-question-${qid}`}
                  onClick={() => onCellClick?.(qid)}
                  style={{ ...cellStyle, padding: 0, appearance: "none", font: "inherit", color: "inherit" }}
                >
                  <span
                    data-testid={`tv-grid-cell-${cIdx}-${cell.value}`}
                    style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    {value}
                  </span>
                </button>
              );
            }
            return (
              <div key={`${cIdx}-${rIdx}`} data-testid={`tv-grid-cell-${cIdx}-${cell.value}`} style={cellStyle}>
                {value}
              </div>
            );
          }),
        )}
      </div>

      {/* Standings */}
      <div style={abs(B.standings.x, B.header.y, { width: B.standings.w })}>
        <span style={label(18, DEC.cream(0.7), { display: "block", textAlign: "right", ...ellipsis })}>
          {rightHeaderLine}
        </span>
      </div>
      {leaders.length > 0 ? (
        <div
          data-testid="tv-grid-standings"
          style={abs(B.standings.x, B.standings.y, { width: B.standings.w, height: B.standings.h, overflow: "hidden" })}
        >
          <span style={label(15, DEC.cream(0.6))}>Standings</span>
          <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 22 }}>
            {leaders.slice(0, 5).map((r, i) => {
              // Gold and the bigger type mark the one clear leader only.
              const top = i === leaderAt;
              return (
                <div
                  // Ties share a rank and can share a name; the index keeps it unique.
                  key={`${r.rank}-${r.name}-${i}`}
                  data-testid={`tv-grid-standing-${r.rank}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "32px minmax(0, 1fr) auto",
                    alignItems: "baseline",
                    gap: 10,
                  }}
                >
                  <span style={mono(20, { color: top ? DEC.gold : DEC.cream(0.6) })}>{r.rank}</span>
                  <span
                    data-testid="tv-grid-standing-name"
                    style={display(top ? 30 : 26, { fontWeight: 700, minWidth: 0, lineHeight: 1.2, ...ellipsis })}
                  >
                    {r.name}
                  </span>
                  <span style={mono(top ? 30 : 26, { fontWeight: 700, color: top ? DEC.gold : DEC.ink })}>
                    {points(r.score)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {upNext ? (
        <div
          data-testid="december-board-up-next"
          style={abs(B.upNext.x, B.upNext.y, {
            width: B.upNext.w,
            height: B.upNext.h,
            boxSizing: "border-box",
            padding: "10px 16px",
            borderRadius: 12,
            background: DEC.cream(0.08),
            border: `1px solid ${t.accent}`,
            overflow: "hidden",
          })}
        >
          <div style={label(13, DEC.cream(0.7))}>Up next · host&apos;s pick</div>
          <div style={{ marginTop: 4, fontSize: 20, fontWeight: 700, color: DEC.ink, ...ellipsis }}>
            {upNext.category} · {upNext.value} pts
          </div>
          {upNext.sub ? <div style={{ fontSize: 14, color: DEC.cream(0.7), ...ellipsis }}>{upNext.sub}</div> : null}
        </div>
      ) : oneLeader ? (
        <div
          data-testid="december-board-leader"
          style={abs(B.leader.x, B.leader.y, { width: B.leader.w, height: B.leader.h, fontSize: 21, lineHeight: 1.2, color: DEC.cream(0.75) })}
        >
          The leader&apos;s lights burn <span style={{ color: DEC.gold, fontWeight: 700 }}>gold</span>.
        </div>
      ) : null}
      {footer ? (
        <div style={abs(B.footer.x, B.footer.y, label(13, DEC.cream(0.55), { maxWidth: B.footer.w, ...ellipsis }))}>{footer}</div>
      ) : null}
    </Screen>
  );
}

// ── Between games ────────────────────────────────────────────────────────

export function DecemberBetweenGames({
  headerLeft = "GAME 1 · COMPLETE",
  headerRight = "GAME 2 LAUNCHES WHEN HOST SAYS GO",
  podium = [],
  readyCount = null,
  totalCount,
  roomCode = "",
  joinUrl = "",
  nightStats = [],
  now: nowProp,
}: Omit<TVIntermissionProps, "themeKey"> & DecemberClockProps) {
  const G = DEC_BETWEEN_LAYOUT;
  const pinnedClock = useContext(DecemberClockContext);
  const clock = (nowProp ?? pinnedClock ?? WALL_CLOCK)();
  const newYear = isNewYearWeek(clock);
  const leaderAt = leaderIndex(podium.slice(0, 6), "between-games");
  const stats = nightStats
    .slice(0, 3)
    .map((s) => `${s.v} ${s.l.toLowerCase()}`)
    .join(" · ");

  return (
    <Screen page="intermission" testId="tv-intermission">
      {/* Both panels end at the shared panel's line (656), above the block. */}
      <Panel box={G.left} testId="december-panel" />
      <Panel box={G.right} />

      {/* Left: standings */}
      <div style={abs(104, 64, label(18, DEC.warm, { maxWidth: newYear ? G.badge.x - 104 - 16 : 592, ...ellipsis }))}>
        {headerLeft}
      </div>
      {newYear ? <NewYearBadge box={G.badge} fontSize={19} text={newYearLabel(clock)} /> : null}
      <div style={abs(104, 108, display(60, { whiteSpace: "nowrap", maxWidth: 592, ...ellipsis, ...inkRoom }))}>Game 1. Standings.</div>
      {podium.slice(0, 6).map((p, i) => {
        const big = i < 3;
        const y = big ? G.rows.y + i * 62 : G.rows.y + 196 + (i - 3) * 38;
        return (
          <div
            // Position first: two tied players can share a name.
            key={`${i}-${p.rank}-${p.name}`}
            data-testid="tv-intermission-podium-row"
            style={abs(G.rows.x, y, {
              width: G.rows.w,
              display: "grid",
              gridTemplateColumns: "40px minmax(0, 1fr) auto",
              alignItems: "baseline",
              gap: 8,
            })}
          >
            <span style={mono(big ? 26 : 21, { color: i === leaderAt ? DEC.gold : DEC.cream(0.6) })}>{p.rank}</span>
            <span style={display(big ? 38 : 26, { fontWeight: big ? 800 : 600, lineHeight: 1.2, minWidth: 0, ...ellipsis })}>
              {p.name}
            </span>
            <span style={mono(big ? 40 : 26, { fontWeight: 700, color: i === leaderAt ? DEC.gold : DEC.ink })}>
              {points(p.score)}
            </span>
          </div>
        );
      })}
      {stats ? (
        <>
          <span style={abs(G.stats.x, G.stats.y, label(15, DEC.cream(0.6), { maxWidth: G.stats.w, ...ellipsis }))}>
            Game 1 in numbers
          </span>
          <div
            data-testid="december-intermission-stats"
            style={abs(G.stats.x, G.stats.y + 24, { width: G.stats.w, fontSize: 24, color: DEC.ink, ...ellipsis })}
          >
            {stats}
          </div>
        </>
      ) : null}
      <span style={abs(G.footer.x, G.footer.y, label(15, DEC.cream(0.6), { maxWidth: G.footer.w, ...ellipsis }))}>
        {headerRight}
      </span>

      {/* Right: game 2 + scan in */}
      <div style={abs(1104, 64, label(18, DEC.warm, { maxWidth: 392, ...ellipsis }))}>Ready for Game 2</div>
      {/* 36 px fits the line in the 392 px column (about 372 px set in the
          display face); the cap cuts it rather than let it reach the edge. */}
      <div style={abs(1104, 92, display(36, { maxWidth: 392, ...ellipsis, ...inkRoom }))}>Game 2 lights up soon.</div>
      <div style={abs(1104, 140, { width: 392, fontSize: 20, lineHeight: 1.3, color: DEC.cream(0.8) })}>
        Open your phone and tap <span style={{ fontWeight: 700, color: DEC.ink }}>Join Game 2</span>. Your name is
        already in. Everyone starts back at zero.
      </div>
      {readyCount != null ? (
        <div data-testid="december-intermission-ready" style={abs(1104, 224, label(14, DEC.cream(0.7), { maxWidth: 392, ...ellipsis }))}>
          {totalCount ? `${readyCount} of ${totalCount} back in` : `${readyCount} back in`}
        </div>
      ) : null}
      <div
        style={abs(1104, 252, {
          width: 392,
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
        })}
      >
        <span style={label(15, DEC.cream(0.6))}>New here?</span>
        <span data-testid="december-intermission-room" style={mono(20, { minWidth: 0, ...ellipsis })}>
          tr1via.com{roomCode ? ` · ${roomCode}` : ""}
        </span>
      </div>
      <div style={abs(1104, 278, { fontSize: 24, fontWeight: 600, color: DEC.ink })}>Scan to jump into Game 2.</div>
      <QRPlate box={G.qr} pad={12} testId="tv-intermission-qr" url={joinUrl} />
    </Screen>
  );
}
