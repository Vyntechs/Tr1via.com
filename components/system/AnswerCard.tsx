// AnswerCard — the most important atom on the player phone. Five states:
//   idle           — default, tappable
//   locked-self    — this player just picked this answer
//   locked-other   — this player picked something else, so this fades
//   correct        — revealed correct after T+25
//   wrong          — this is what this player picked, but it's wrong
//   missed-correct — the right answer they didn't pick (shown after reveal)
//
// Numeral is in the colored left bar; option text is in the body. The card
// "feels physical" — chunky border, slight scale on lock, accent glow.

"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { useTheme } from "./ThemeProvider";
import { usePrefersReducedMotion } from "@/lib/hooks/usePrefersReducedMotion";
import { useNovemberPhone } from "@/components/experience/november/phoneContext";
import { NOVEMBER_PHONE_PICKED } from "@/lib/experience/november/phone";
import { useDecemberPhone } from "@/components/experience/december/phoneContext";
import { DEC_PHONE } from "@/lib/experience/december/phone";
import { Numeric } from "./Numeric";

export type AnswerCardState =
  | "idle"
  | "locked-self"
  | "locked-other"
  | "correct"
  | "wrong"
  | "missed-correct";

export interface AnswerCardProps {
  /** Slot number 1-4 shown to this player (NOT the canonical option index). */
  n: number;
  text: string;
  /** Accent color — usually the category color. */
  accent?: string;
  state?: AnswerCardState;
  /** Stagger entrance animation by ms (used for the initial 4-card cascade). */
  delay?: number;
  /**
   * Play the rise-in entrance on mount (default true). Pass false where the
   * card appears as the continuation of something the player just did (the
   * locked screen after a tap), so nothing fades or slides in again.
   * "backwards": play it, but let go of the card when it ends (the default
   * keeps the last frame's opacity, which would stop the card ever dimming).
   */
  entrance?: boolean | "backwards";
  /**
   * Move keyboard focus onto this card when it appears, but only if focus has
   * nowhere better to be (it fell to the page body because the button that was
   * just tapped turned into this card). Used for the player's chosen answer so
   * focus stays on it after the tap instead of dropping to nothing.
   */
  focusOnMount?: boolean;
  /**
   * Keep room for the "this is yours" dot even when it is not showing, so the
   * text wraps the same on every state and the card never changes height when
   * it becomes the chosen one.
   */
  reserveMark?: boolean;
  onTap?: () => void;
  disabled?: boolean;
  /** Forwarded data-testid for E2E targeting. */
  "data-testid"?: string;
}

export function AnswerCard({
  n,
  text,
  accent,
  state = "idle",
  delay = 0,
  entrance = true,
  focusOnMount = false,
  reserveMark = false,
  onTap,
  disabled,
  "data-testid": dataTestId,
}: AnswerCardProps) {
  const { t } = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  // November phone: the cards sit on the Harvest Field as dark panels.
  const field = useNovemberPhone();
  // December phone: the cards sit on the night street as dark panels.
  const street = useDecemberPhone();
  const a = accent ?? t.accent;
  const isLockedSelf = state === "locked-self";
  const isLockedOther = state === "locked-other";
  const isCorrect = state === "correct";
  const isWrong = state === "wrong";
  const isMissed = state === "missed-correct";

  let cardBg = t.dark ? "rgba(244,230,196,.04)" : "#FFFFFF";
  let cardBorder = t.line;
  let barBg: string = t.dark ? "rgba(244,230,196,.10)" : "rgba(27,19,12,.05)";
  let barInk: string = t.inkMid;
  let textColor: string = t.ink;
  let opacity = 1;
  let scale = 1;

  if (field) {
    cardBg = "rgba(30,18,8,.86)";
    cardBorder = "rgba(242,222,174,.16)";
    barBg = "rgba(242,222,174,.08)";
  }
  if (street) {
    cardBg = "rgba(22,15,34,.86)";
    cardBorder = DEC_PHONE.line;
    barBg = "rgba(247,237,223,.08)";
  }

  if (isLockedSelf) {
    cardBg = t.dark ? "rgba(255,106,61,.10)" : "#FFF1E8";
    cardBorder = a;
    barBg = a;
    barInk = "#FFF";
    scale = 1.0;
  }
  if (isLockedOther) {
    opacity = 0.32;
  }
  if (isCorrect) {
    cardBg = t.dark ? "rgba(200,226,94,.14)" : "#F1F7DC";
    cardBorder = t.correct;
    barBg = t.correct;
    barInk = "#0E0805";
    textColor = t.dark ? t.correct : "#2E4A0E";
  }
  if (isWrong) {
    cardBg = t.dark ? "rgba(229,90,79,.10)" : "#F8E8E5";
    cardBorder = t.wrong;
    barBg = t.wrong;
    barInk = "#FFF";
    textColor = t.dark ? t.wrong : "#7A1C14";
    opacity = 0.95;
  }
  if (isMissed) {
    cardBg = "transparent";
    cardBorder = t.correct;
    barBg = "transparent";
    barInk = t.correct;
    textColor = t.correct;
  }

  if (field) {
    // The Figma "Phone/Answer" states: chosen = burnt orange, right = solid
    // green (today's correct color), wrong = dark panel with the wrong edge.
    if (isLockedSelf) {
      // Solid and darker than the accent so the cream text reads at 4.9:1.
      cardBg = NOVEMBER_PHONE_PICKED;
      cardBorder = "rgba(242,222,174,.28)";
      barBg = "rgba(30,18,8,.55)";
      barInk = "#F2DEAE";
      textColor = "#F2DEAE";
    }
    if (isCorrect) {
      cardBg = t.correct;
      barBg = "rgba(30,18,8,.85)";
      barInk = t.correct;
      textColor = "#1E1208";
    }
    if (isWrong) cardBg = "rgba(30,18,8,.9)";
    if (isMissed) cardBg = "rgba(30,18,8,.86)";
  }
  if (street) {
    // Chosen = a solid deep bulb red (cream reads at 6:1+), right = solid
    // correct colour, wrong = a dark panel with the wrong edge.
    if (isLockedSelf) {
      cardBg = DEC_PHONE.picked;
      cardBorder = "rgba(247,237,223,.3)";
      barBg = "rgba(22,15,34,.5)";
      barInk = DEC_PHONE.ink;
      textColor = DEC_PHONE.ink;
    }
    if (isCorrect) {
      cardBg = t.correct;
      barBg = "rgba(22,15,34,.85)";
      barInk = t.correct;
      textColor = DEC_PHONE.paper;
    }
    if (isWrong) cardBg = "rgba(22,15,34,.9)";
    if (isMissed) cardBg = "rgba(22,15,34,.86)";
  }

  const isTappable = state === "idle" && !!onTap && !disabled;

  // A card that was given a tap handler stays a button in every state (it just
  // stops being pressable), so the tap changes how the card looks and nothing
  // else: the same element stays in place, keeps keyboard focus, and never
  // replays its entrance. Cards with no handler are plain boxes.
  const Tag = onTap && !disabled ? "button" : "div";

  const cardRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    cardRef.current?.focus({ preventScroll: true });
  }, [focusOnMount]);

  return (
    <Tag
      ref={cardRef as never}
      tabIndex={focusOnMount && !isTappable ? -1 : undefined}
      type={isTappable ? "button" : undefined}
      onClick={isTappable ? onTap : undefined}
      aria-disabled={Tag === "button" && !isTappable ? true : undefined}
      data-testid={dataTestId}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "stretch",
        background: cardBg,
        border: `1.5px solid ${cardBorder}`,
        borderRadius: field || street ? 18 : 14,
        overflow: "hidden",
        minHeight: 64,
        opacity,
        transform: `scale(${scale})`,
        // Reduced motion: the highlight and the dimming are simply there.
        transition: reducedMotion ? "none" : "all .35s cubic-bezier(.2,.7,.3,1)",
        animation: entrance
          ? `tr1via-rise .5s cubic-bezier(.2,.7,.3,1) ${delay}ms ${entrance === "backwards" ? "backwards" : "both"}`
          : "none",
        cursor: isTappable ? "pointer" : "default",
        textAlign: "left",
        font: "inherit",
        padding: 0,
        width: "100%",
      }}
    >
      <div
        style={{
          width: 52,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: barBg,
          borderRight: isMissed ? `1.5px dashed ${t.correct}` : "none",
        }}
      >
        <Numeric size={26} weight={600} color={barInk} tracking={-0.03}>
          {n}
        </Numeric>
      </div>
      <div style={{ flex: 1, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12 }}>
        <span
          style={{
            flex: 1,
            fontSize: 17,
            fontWeight: 600,
            color: textColor,
            letterSpacing: "-0.01em",
            lineHeight: 1.2,
          }}
        >
          {text}
        </span>
        {(isLockedSelf || reserveMark) && (
          <span
            style={{
              width: 9,
              height: 9,
              flexShrink: 0,
              borderRadius: 99,
              background: a,
              boxShadow: `0 0 0 5px ${a}22`,
              visibility: isLockedSelf ? "visible" : "hidden",
            }}
            aria-hidden="true"
          />
        )}
        {isCorrect && (
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3 8.5L6.5 12L13 4.5"
              stroke={t.correct}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {isWrong && (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M3 3L11 11M11 3L3 11"
              stroke={t.wrong}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>
    </Tag>
  );
}
