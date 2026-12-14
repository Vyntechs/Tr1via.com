// HOST LAPTOP — TOPICS SHE HAS RUN. Newest first, with the date(s) and how her
// room scored. Search is client-side only; entries arrive already ordered.

"use client";

import { useState } from "react";
import Link from "next/link";

import { LaptopShell } from "@/components/shells";
import { Display, ThemeProvider, useTheme } from "@/components/system";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import { topicKey, type TopicHistoryEntry } from "@/lib/host/topicHistory";
import type { ThemeKey } from "@/lib/theme/tokens";

export interface HostTopicHistoryProps {
  themeKey: ThemeKey;
  entries: TopicHistoryEntry[];
}

export function HostTopicHistory({ themeKey, entries }: HostTopicHistoryProps) {
  return (
    <ThemeProvider themeKey={themeKey}>
      <Inner entries={entries} />
    </ThemeProvider>
  );
}

function runMeta(e: TopicHistoryEntry): string {
  return e.runs
    .map((r) => (r.percentRight === null ? r.date : `${r.date} · ${r.percentRight}% right`))
    .join(" · ");
}

function Inner({ entries }: { entries: TopicHistoryEntry[] }) {
  const { t } = useTheme();
  const compact = useMediaQuery("(max-width: 860px)");
  const [query, setQuery] = useState("");

  const q = topicKey(query);
  const searching = q !== "";
  const shown = searching
    ? entries.filter((e) => topicKey(e.name).includes(q) || e.keys.some((k) => k.includes(q)))
    : entries;
  const repeats = entries.filter((e) => e.runs.length > 1).length;

  const count = searching
    ? `${shown.length} ${shown.length === 1 ? "topic matches" : "topics match"}`
    : `${entries.length} ${entries.length === 1 ? "topic" : "topics"}.${
        repeats > 0 ? ` ${repeats} ran more than once.` : ""
      }`;

  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 44,
    padding: 0,
    background: "none",
    border: "none",
    color: t.accent,
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  } as const;

  return (
    <LaptopShell>
      <div
        data-testid="host-topic-history"
        data-host-mobile-surface="true"
        style={{
          padding: compact ? "20px 16px max(24px, env(safe-area-inset-bottom))" : "40px 56px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
          flex: 1,
          maxWidth: 720,
          width: "100%",
          margin: "0 auto",
          boxSizing: "border-box",
        }}
      >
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
            ← Back
          </Link>
          <h1 style={{ margin: "8px 0 0" }}>
            <Display size={compact ? 36 : 48} color={t.ink}>
              Topics you&apos;ve used
            </Display>
          </h1>
          <p style={{ margin: "8px 0 0", color: t.inkMid, fontSize: 15, lineHeight: 1.4 }}>
            Every topic from your past nights, newest first, with how your room did.
          </p>
        </div>

        {entries.length === 0 ? (
          <div
            style={{
              padding: "32px 18px",
              background: t.paper,
              borderRadius: 12,
              textAlign: "center",
            }}
          >
            <div style={{ color: t.ink, fontSize: 16, fontWeight: 600 }}>No topics yet.</div>
            <div style={{ color: t.inkMute, fontSize: 14, marginTop: 4 }}>
              They show up here after your first night.
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label htmlFor="topic-search" style={{ color: t.inkMid, fontSize: 13, fontWeight: 600 }}>
                Search your topics
              </label>
              <input
                id="topic-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Sharks, pizza, Texas"
                style={{
                  minHeight: 44,
                  padding: "0 14px",
                  fontSize: 16,
                  color: t.ink,
                  background: t.paper,
                  border: `1px solid ${t.line}`,
                  borderRadius: 10,
                  boxSizing: "border-box",
                  width: "100%",
                }}
              />
            </div>
            <div style={{ color: t.inkMute, fontSize: 13 }}>{count}</div>

            {shown.length === 0 ? (
              <div style={{ padding: "8px 0" }}>
                <div style={{ color: t.ink, fontSize: 16, fontWeight: 600 }}>
                  No topics match “{query.trim()}”.
                </div>
                <div style={{ color: t.inkMute, fontSize: 14, marginTop: 4 }}>
                  If the spelling is right, you haven&apos;t run it yet.
                </div>
                <button type="button" onClick={() => setQuery("")} style={buttonStyle}>
                  Clear search
                </button>
              </div>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {shown.map((e) => (
                  <li
                    key={e.keys[0] ?? e.name}
                    style={{ padding: "14px 0", borderBottom: `1px solid ${t.line}` }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ color: t.ink, fontSize: 17, fontWeight: 600 }}>{e.name}</span>
                      {e.runs.length > 1 && (
                        <span
                          style={{
                            border: `1px solid ${t.pop}73`,
                            color: t.ink,
                            borderRadius: 999,
                            padding: "2px 10px",
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          {`Ran ${e.runs.length}×`}
                        </span>
                      )}
                    </div>
                    <div style={{ color: t.inkMid, fontSize: 14, marginTop: 4 }}>{runMeta(e)}</div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </LaptopShell>
  );
}
