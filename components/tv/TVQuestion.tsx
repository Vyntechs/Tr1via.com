// TV — question reveal. Bold category banner across the top, big editorial
// question text, four chunky cards underneath showing the scrambled order.
// The TV always shows numbers — each phone gets its own private order
// (scramble enforced server-side).
//
// Live lock-ins are summarized as one stationary count and progress bar. The
// room can feel active without making distant players chase moving names.

"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { TVStage, TVHeader } from "@/components/shells";
import { useStageWorld } from "@/components/experience/StageWorld";
import {
  Eyebrow,
  Numeric,
  PointTag,
  ThemeProvider,
  TVTimerArc,
  useTheme,
} from "@/components/system";
import { TVHouseLights } from "@/components/tv/TVHouseLights";
import type { MarqueeChip } from "@/components/tv/TVScoreboardMarquee";
import { useAutoFitText } from "@/lib/hooks/useAutoFitText";
import { questionDurationFor } from "@/lib/theme/lockInCeremony";
import { NOV, NOV_QUESTION_SIZES, novTimerColor } from "@/lib/experience/november/tvLook";
import { DEC, DEC_QUESTION_SIZES, decTimerColor } from "@/lib/experience/december/tvLook";
import { categoryColor } from "@/lib/theme/categories";
import type { ThemeKey } from "@/lib/theme/tokens";

// Candidate font sizes for the question prompt — picked so that the longest
// real-world prompts (the AI generator caps around 200 chars) still fit inside
// the question region while short prompts get the full editorial hero size.
// The image variant has less horizontal room because the 260px thumbnail
// claims its column, so its ceiling is a notch lower.
const QUESTION_SIZES_NO_IMAGE = [48, 54, 60, 66, 72] as const;
const QUESTION_SIZES_WITH_IMAGE = [48, 54, 60, 66, 72] as const;
// A living world (October) gives the question the top part of the TV only,
// so a very long prompt may step down further rather than be cut off. Short
// prompts still get the full hero size.
const QUESTION_SIZES_IN_WORLD = [32, 36, 40, 44, 48, 54, 60, 66, 72] as const;

/** A month that restyles this screen on its quiet panel (same content). */
interface PanelLook {
  /** Test-id prefix: "november-timer", "december-timer". */
  id: "november" | "december";
  paper: string;
  ink: string;
  /** The category label, point tag, progress bar and timer ring. */
  accent: string;
  red: string;
  tile: string;
  tileEdge: string;
  cream: (a: number) => string;
  sizes: readonly number[];
  timerColor: (seconds: number) => string;
}

const PANEL_LOOKS: Record<PanelLook["id"], PanelLook> = {
  november: {
    id: "november",
    paper: NOV.paper,
    ink: NOV.ink,
    accent: NOV.burnt,
    red: NOV.red,
    tile: NOV.tile,
    tileEdge: NOV.tileEdge,
    cream: NOV.cream,
    sizes: NOV_QUESTION_SIZES,
    timerColor: novTimerColor,
  },
  // December uses November's sizes and ring, in warm bulb amber.
  december: {
    id: "december",
    paper: DEC.paper,
    ink: DEC.ink,
    accent: DEC.warm,
    red: DEC.red,
    tile: DEC.tile,
    tileEdge: DEC.tileEdge,
    cream: DEC.cream,
    sizes: DEC_QUESTION_SIZES,
    timerColor: decTimerColor,
  },
};

export interface TVQuestionOption {
  n: number;
  text: string;
}

export interface TVQuestionTile {
  id: string;
  name: string;
  /** Lock-in time, e.g. "1.2s". Optional. */
  t?: string;
  /** True for the local viewer (highlighted with an outline). */
  isYou?: boolean;
}

export interface TVQuestionProps {
  themeKey?: ThemeKey;
  seconds?: number;
  category?: string;
  value?: number;
  question?: string;
  options?: TVQuestionOption[];
  /** Live lock-ins. Only the count is shown publicly during the question. */
  tiles?: TVQuestionTile[];
  /** Total number of joined players (denominator for "X of Y locked in"). */
  totalPlayers?: number;
  /** Room Magic House Lights are cosmetic aggregate lock-in presence. */
  roomMagicEnabled?: boolean;
  /** Optional deduped count from live answers. House Lights hides when absent. */
  houseLightsLockedCount?: number;
  /** Pexels photo attached during generation. Rendered below the category
   *  banner as a wide thumbnail when present. */
  imageUrl?: string | null;
  // Retained for caller compatibility; Original mode deliberately does not
  // render moving player chips while a question must be read across a venue.
  /** @deprecated Player chips are no longer shown during a question. */
  marqueeChips?: MarqueeChip[];
  /** Player whose chip is spotlighted (just locked in). */
  spotlightedPlayerId?: string | null;
  /** Screen-reader announcement for the latest lock-in event. */
  lockInAnnouncement?: string;
}

export function TVQuestion(props: TVQuestionProps) {
  if (props.themeKey) {
    return (
      <ThemeProvider themeKey={props.themeKey}>
        <TVQuestionInner {...props} />
      </ThemeProvider>
    );
  }
  return <TVQuestionInner {...props} />;
}

function TVQuestionInner({
  seconds = 14,
  category = "Geography",
  value = 100,
  question = "Which U.S. state has the longest coastline?",
  options,
  tiles,
  totalPlayers,
  imageUrl,
  lockInAnnouncement,
  roomMagicEnabled = false,
  houseLightsLockedCount,
}: TVQuestionProps) {
  const { t } = useTheme();
  // October's world says "TIME'S UP" when the clock hits zero (the Horseman
  // is riding through the patch right then). The clock itself is unchanged.
  const pack = useStageWorld()?.pack;
  const octoberWorld = pack === "october";
  // November and December restyle this same screen on their quiet panel
  // (same content). `nov` is "a panel look is on" (the layout is shared).
  const look = pack === "november" || pack === "december" ? PANEL_LOOKS[pack] : null;
  const nov = look !== null;
  const cc = categoryColor(category, t.accent);
  const [imageFailed, setImageFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const showImage = !!imageUrl && !imageFailed;

  useEffect(() => {
    setImageFailed(false);
  }, [imageUrl]);

  useEffect(() => {
    const image = imageRef.current;
    if (!showImage || !image) return;
    if (image.complete && image.naturalWidth === 0) {
      setImageFailed(true);
    }
  }, [imageUrl, showImage]);

  // Shrink the prompt only as much as needed to keep the answer cards on
  // screen — the host's HDMI'd laptop drives the venue TV, so the actual
  // pixel viewport varies night to night. Measurement (not media queries) is
  // what guarantees fit.
  const { frameRef, textRef, fontSize: questionFontSize } = useAutoFitText({
    sizes: look
      ? look.sizes
      : octoberWorld
      ? QUESTION_SIZES_IN_WORLD
      : showImage
        ? QUESTION_SIZES_WITH_IMAGE
        : QUESTION_SIZES_NO_IMAGE,
  });
  // Panel looks only: a long question WITH a photo and long answers can leave
  // the top row shorter than the timer ring + its label, and the row's
  // overflow: hidden cut the label off. When that happens the answers go
  // compact (smaller type, tighter cards) so the row gets its height back;
  // the question auto-fit then re-measures the taller frame.
  const novRowRef = useRef<HTMLDivElement | null>(null);
  const novTimerRef = useRef<HTMLDivElement | null>(null);
  const [novTight, setNovTight] = useState(false);
  const novContentKey = `${question}|${showImage}|${(options ?? []).map((o) => o.text).join("|")}`;
  useEffect(() => {
    setNovTight(false);
  }, [novContentKey]);
  useLayoutEffect(() => {
    if (!nov || novTight) return;
    const row = novRowRef.current;
    const timer = novTimerRef.current;
    if (!row || !timer) return;
    const check = () => {
      const room = row.clientHeight - parseFloat(getComputedStyle(row).paddingTop || "0");
      if (room > 0 && timer.offsetHeight > room + 1) setNovTight(true);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    return () => ro.disconnect();
  }, [nov, novTight, novContentKey]);
  const opts: TVQuestionOption[] = options ?? [
    { n: 1, text: "Florida" },
    { n: 2, text: "Alaska" },
    { n: 3, text: "California" },
    { n: 4, text: "Maine" },
  ];

  const lockedIn = tiles?.length ?? 21;
  const denominator = totalPlayers ?? 32;
  const houseLightsLockedIn = houseLightsLockedCount ?? null;
  const houseLightsTotalPlayers = totalPlayers ?? null;
  const progress = denominator > 0 ? Math.min(1, lockedIn / denominator) : 0;

  return (
    <TVStage page="question" data-testid="tv-question">
      <TVHouseLights
        roomMagicEnabled={roomMagicEnabled}
        lockedCount={houseLightsLockedIn}
        totalPlayers={houseLightsTotalPlayers}
        accent={cc}
      />
      <TVHeader
        accent={cc}
        left="GAME · LIVE"
        right="EVERY PHONE: SCRAMBLED · YOUR # IS YOURS"
      />

      {/* Category banner */}
      <div
        style={{
          margin: nov ? "14px 56px 0" : "24px 56px 0",
          padding: nov ? "0" : "16px 24px",
          borderRadius: 14,
          background: nov ? "transparent" : cc,
          color: look ? look.ink : "#0E0805",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Eyebrow color={look ? look.accent : "rgba(14,8,5,.65)"} size={11}>CATEGORY</Eyebrow>
          <span style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.015em" }}>
            {category}
          </span>
        </div>
        <PointTag value={value} color={look ? look.accent : "#0E0805"} ink={look ? look.paper : cc} size="md" />
      </div>

      <div
        ref={novRowRef}
        style={{
          flex: 1,
          minHeight: 0,
          padding: nov ? "18px 56px 0" : "28px 56px 0",
          display: "grid",
          gridTemplateColumns: showImage ? `260px 1fr ${nov ? 150 : 180}px` : `1fr ${nov ? 150 : 180}px`,
          // Lock the one grid row to the container's height. Without this,
          // the image's intrinsic 260px (with alignSelf: flex-start) bullies
          // the row taller than the container in short viewports — the frame
          // then reports a clientHeight larger than what's visible, and the
          // auto-fit hook picks a font size that overflows into the answer
          // cards below. minmax(0, 1fr) forces the row to exactly the flex
          // share, clipping any oversized children via overflow: hidden.
          gridTemplateRows: "minmax(0, 1fr)",
          gap: 32,
          alignItems: "stretch",
          position: "relative",
          zIndex: 1,
          overflow: "hidden",
        }}
      >
        {showImage ? (
          <div
            style={{
              width: 260,
              height: 260,
              // Cap height to the grid row so the image doesn't get cropped
              // when the viewport is tight. The image still tries for its
              // design 260px but shrinks to whatever the row actually has.
              maxHeight: "100%",
              borderRadius: 16,
              overflow: "hidden",
              background: t.surface,
              border: `1px solid ${t.line}`,
              flexShrink: 0,
              alignSelf: "flex-start",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imageRef}
              src={imageUrl}
              alt=""
              data-testid="tv-question-image"
              onError={() => setImageFailed(true)}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </div>
        ) : null}
        <div
          ref={frameRef as RefObject<HTMLDivElement>}
          data-testid="tv-question-prompt"
          style={{
            minWidth: 0,
            minHeight: 0,
            overflow: "hidden",
            display: "flex",
            alignItems: "flex-start",
          }}
        >
          <div
            ref={textRef as RefObject<HTMLDivElement>}
            style={{
              // Match Display's "Bricolage Grotesque hero" voice so the prompt
              // keeps the editorial feel — useAutoFitText drives the size.
              fontFamily: "var(--font-display)",
              fontOpticalSizing: "auto",
              fontStretch: nov ? "100%" : "85%",
              fontWeight: nov ? 600 : 500,
              fontSize: `${questionFontSize}px`,
              letterSpacing: nov ? "-0.01em" : "-0.025em",
              lineHeight: nov ? 1.12 : 0.92,
              color: t.ink,
            }}
          >
            {question}
          </div>
        </div>
        <div ref={novTimerRef} data-testid={look ? `${look.id}-timer-column` : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, alignSelf: "flex-start" }}>
          {look ? (
            <PanelTimerRing seconds={seconds} look={look} />
          ) : (
            <TVTimerArc accent={cc} seconds={seconds} />
          )}
          <Eyebrow color={look ? look.timerColor(seconds) : seconds <= 5 ? t.wrong : cc} size={nov ? 12 : 10}>
            {(octoberWorld || nov) && seconds <= 0 ? "TIME'S UP" : seconds <= 5 ? "FINAL SECONDS" : "SPEED BONUS < 5s"}
          </Eyebrow>
        </div>
      </div>

      <div
        style={{
          padding: nov ? (novTight ? "14px 56px 0" : "22px 56px 0") : "36px 56px 0",
          display: "grid",
          gridTemplateColumns: nov ? "repeat(2, 1fr)" : "repeat(4, 1fr)",
          gap: nov ? 16 : 18,
          position: "relative",
          zIndex: 1,
          flexShrink: 0,
        }}
      >
        {opts.map((o) => (
          <div
            key={o.n}
            style={{
              background: look ? look.tile : t.dark ? "rgba(244,230,196,.06)" : "#FFF",
              border: look ? `1px solid ${look.tileEdge}` : `1.5px solid ${t.line}`,
              borderRadius: nov ? 18 : 16,
              display: "flex",
              alignItems: "center",
              gap: 18,
              padding: nov ? (novTight ? "10px 20px" : "16px 20px") : "20px 24px",
              minHeight: nov ? (novTight ? 72 : 88) : 110,
            }}
          >
            {look ? (
              <span
                style={{
                  width: 52,
                  height: 52,
                  flexShrink: 0,
                  borderRadius: 99,
                  border: `2px solid ${look.cream(0.55)}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 700,
                  fontSize: 26,
                  color: look.ink,
                }}
              >
                {o.n}
              </span>
            ) : (
              <Numeric size={84} weight={700} color={cc} tracking={-0.05} style={{ lineHeight: 1 }}>
                {o.n}
              </Numeric>
            )}
            <span
              data-testid="tv-question-option-text"
              style={{
                fontSize: nov ? (novTight ? 28 : 36) : "clamp(32px, 4vmin, 44px)",
                color: t.ink,
                fontWeight: nov ? 600 : 650,
                lineHeight: 1.08,
                letterSpacing: "-0.012em",
              }}
            >
              {o.text}
            </span>
          </div>
        ))}
      </div>

      {/* One stationary status for every theme. Player names and scores do not
          move while the room is trying to read the question from a distance. */}
      <div
        data-testid="tv-question-pile"
        style={{
          padding: nov ? "16px 56px 22px" : "18px 56px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 32,
          marginTop: "auto",
          position: "relative",
          zIndex: 1,
          flexShrink: 0,
        }}
      >
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            data-testid="tv-question-lock-status"
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 24,
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: nov ? 22 : "clamp(24px, 1.8vw, 30px)",
                fontWeight: 750,
                letterSpacing: "0.025em",
                color: t.ink,
              }}
            >
              {lockedIn} OF {denominator} LOCKED IN
            </span>
            <Eyebrow color={look ? look.cream(0.7) : t.inkMute} size={nov ? 13 : 11}>READ HERE · TAP ON YOUR PHONE</Eyebrow>
          </div>
          <div
            style={{
              width: "100%",
              height: nov ? 6 : 10,
              background: look ? look.cream(0.12) : t.line,
              borderRadius: 99,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.round(progress * 100)}%`,
                height: "100%",
                background: look ? look.accent : cc,
                borderRadius: 99,
                transition: "width .25s ease",
              }}
            />
          </div>
        </div>
        {lockInAnnouncement ? (
          <span
            aria-live="polite"
            style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}
          >
            {lockInAnnouncement}
          </span>
        ) : null}
      </div>
    </TVStage>
  );
}

/** The panel looks' timer: a thin ring in the month's accent (November's
 *  burnt orange, December's bulb amber) that turns red at 5 s and under. */
function PanelTimerRing({ seconds, look }: { seconds: number; look: PanelLook }) {
  const max = questionDurationFor(look.id);
  const size = 132;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, seconds / max));
  const color = look.timerColor(seconds);
  return (
    <div
      data-testid={`${look.id}-timer`}
      style={{ position: "relative", width: size, height: size }}
      role="timer"
      aria-label={`${seconds} seconds remaining`}
    >
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={look.cream(0.14)} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 1s linear, stroke .25s" }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-mono)",
          fontSize: 56,
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: seconds <= 5 ? look.red : look.ink,
        }}
      >
        {seconds}
      </div>
    </div>
  );
}
