// One night she already ran, as a link to its read-only page. Used by the
// home dashboard and the full /host/nights list, so both look and behave the
// same: date, venue, each game's topics on its own labelled line, players.

"use client";

import Link from "next/link";

import { Numeric, useTheme } from "@/components/system";
import { useMediaQuery } from "@/components/system/useMediaQuery";

export interface PastNightRowProps {
  nightId: string;
  /** Formatted display label (e.g. "Wed Dec 2"). */
  date: string;
  venue: string;
  /** Topic names, game 1 then game 2. */
  topicsByGame: [string[], string[]];
  /** null = the count could not be loaded; the cell is then left empty. */
  players: number | null;
  /** Where the row sits in its group, for the rounded corners. */
  position: "first" | "middle" | "last" | "only";
}

const RADIUS: Record<PastNightRowProps["position"], string> = {
  first: "11px 11px 0 0",
  middle: "0",
  last: "0 0 11px 11px",
  only: "11px",
};

export function PastNightRow({
  nightId,
  date,
  venue,
  topicsByGame,
  players,
  position,
}: PastNightRowProps) {
  const { t } = useTheme();
  const compact = useMediaQuery("(max-width: 860px)");

  return (
    <Link
      href={`/host/nights/${nightId}`}
      data-testid={`past-night-${nightId}`}
      style={{
        display: "grid",
        gridTemplateColumns: compact ? "1fr" : "120px 200px 1fr 100px auto",
        alignItems: compact ? "start" : "center",
        gap: compact ? 6 : 18,
        padding: "16px 18px",
        background: t.paper,
        borderRadius: RADIUS[position],
        color: "inherit",
        textDecoration: "none",
        cursor: "pointer",
      }}
    >
      <Numeric size={13} color={t.inkMid}>
        {date}
      </Numeric>
      <span style={{ fontSize: 15, color: t.ink, fontWeight: 500, overflowWrap: "anywhere" }}>
        {venue}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        {topicsByGame.map((names, i) => (
          <div key={i} style={{ fontSize: 12, color: t.inkMid, overflowWrap: "anywhere" }}>
            <span
              style={{
                color: t.inkMute,
                fontSize: 11,
                fontWeight: 600,
                marginRight: 8,
              }}
            >
              Game {i + 1}
            </span>
            {names.length > 0 ? names.join(" · ") : "No topics"}
          </div>
        ))}
      </div>
      <div style={{ textAlign: compact ? "left" : "right" }}>
        {players !== null && (
          <>
            <Numeric size={15} color={t.ink}>
              {players}
            </Numeric>
            <span style={{ color: t.inkMute, fontSize: 11 }}>
              {" "}
              {players === 1 ? "player" : "players"}
            </span>
          </>
        )}
      </div>
      {!compact && (
        <span aria-hidden="true" style={{ color: t.accent, fontSize: 13, fontWeight: 600 }}>
          View →
        </span>
      )}
    </Link>
  );
}
