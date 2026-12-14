// HOST · GENERATE · 2. TOPIC ENTRY
// Typing into an empty slot. A soft heads-up shows when the topic was run
// before, and weekly idea cards fill the box on a tap. Difficulty + Flavor
// settings ride in the right rail.
//
// Wired form: controlled topic text + difficulty + flavor selections. The
// setup route owns the state and submits to POST /api/categories. The
// "your last topics" chips come only from the caller (the host's real past
// topics); with none, the row is hidden. The /dev/host/gen gallery passes
// its demo list explicitly.

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Display,
  Eyebrow,
  ThemeProvider,
  useTheme,
} from "@/components/system";
import { LaptopShell } from "@/components/shells";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import type { ThemeKey } from "@/lib/theme/tokens";
import { findRepeat, repeatHeadsUp, type TopicHistoryEntry } from "@/lib/host/topicHistory";
import type { IdeaCard } from "@/lib/host/pickTopicIdeas";

const IDEAS_PER_PAGE = 6;

export type DifficultyTarget = "easy" | "normal" | "hard";

export interface RecentTopic {
  /** The name on her board. It's both the chip label and what tapping the
   *  chip puts in the box (her renames fix her typos, so this is the clean
   *  version). */
  name: string;
  /** Display label (e.g. "Apr 2"). */
  date: string;
  /** True if Linda has already used this exact topic. Fills the chip. */
  used?: boolean;
}

export interface HostGenTopicEntryProps {
  themeKey?: ThemeKey;
  /** Title shown in the LaptopShell chrome (e.g. "set up tonight · slot 5"). */
  shellTitle?: string;
  /** Eyebrow over the headline (e.g. "GAME 1 · SLOT 5 OF 6"). */
  eyebrow?: string;
  /** The host's real recent topics, shown as the "your last topics" chips.
   *  Omitted or empty → the row (and its heading) is hidden. */
  recent?: RecentTopic[];
  /** Initial topic value. */
  initialTopic?: string;
  /** Session-storage key used to restore an unfinished phone draft. */
  draftKey?: string;
  /** Initial difficulty target. */
  initialDifficulty?: DifficultyTarget;
  /** Initial flavor selections. */
  initialFlavor?: string[];
  /** The host's past topics; typing one of them shows the soft heads-up. */
  history?: TopicHistoryEntry[];
  /** Idea cards, shown 6 at a time. Empty → no ideas section. */
  ideas?: IdeaCard[];
  /** Where "See all your topics" goes. Omitted → no links. */
  topicsHref?: string;
  /** Submit handler: receives the board name, the fuller topic, difficulty and
   *  flavor. Name and topic are the same words unless an idea was used as is. */
  onSubmit?: (input: {
    name: string;
    topic: string;
    difficulty: DifficultyTarget;
    flavor: string[];
  }) => void;
  /** True while the underlying POST is in flight. */
  isSubmitting?: boolean;
}

function restoreTopicDraft(draftKey: string | undefined, fallback: string): string {
  if (!draftKey || typeof window === "undefined") return fallback;
  try {
    return window.sessionStorage.getItem(draftKey) ?? fallback;
  } catch {
    return fallback;
  }
}

function restoreIdeaKey(draftKey: string | undefined): string | null {
  if (!draftKey || typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(`${draftKey}:idea`);
  } catch {
    return null;
  }
}

export function HostGenTopicEntry(props: HostGenTopicEntryProps) {
  const { themeKey, ...rest } = props;
  if (themeKey) {
    return (
      <ThemeProvider themeKey={themeKey}>
        <HostGenTopicEntryInner {...rest} />
      </ThemeProvider>
    );
  }
  return <HostGenTopicEntryInner {...rest} />;
}

function HostGenTopicEntryInner({
  eyebrow = "GAME 1 · SLOT 5 OF 6",
  recent = [],
  initialTopic = "",
  draftKey,
  initialDifficulty = "normal",
  initialFlavor = [],
  onSubmit,
  isSubmitting = false,
  history = [],
  ideas = [],
  topicsHref,
}: Omit<HostGenTopicEntryProps, "themeKey">) {
  const { t } = useTheme();
  const mobile = useMediaQuery("(max-width: 860px)");
  const [topic, setTopic] = useState(() =>
    restoreTopicDraft(draftKey, initialTopic),
  );
  const [difficulty, setDifficulty] = useState<DifficultyTarget>(initialDifficulty);
  const [flavor] = useState<string[]>(initialFlavor);
  const [pickedKey, setPickedKey] = useState<string | null>(() => restoreIdeaKey(draftKey));
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [page, setPage] = useState(0);

  // A card counts as picked only while the box still holds its name.
  const picked = ideas.find((c) => c.key === pickedKey && c.name === topic.trim()) ?? null;
  const repeat = picked?.bringBack ? null : findRepeat(topic, history);
  const pageCount = Math.max(1, Math.ceil(ideas.length / IDEAS_PER_PAGE));
  const visibleIdeas = ideas.slice(
    (page % pageCount) * IDEAS_PER_PAGE,
    (page % pageCount) * IDEAS_PER_PAGE + IDEAS_PER_PAGE,
  );

  function pickIdea(c: IdeaCard) {
    updateTopic(c.name);
    savePickedKey(c.key);
    if (mobile) {
      setIdeasOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function savePickedKey(key: string | null) {
    setPickedKey(key);
    if (!draftKey) return;
    try {
      if (key) window.sessionStorage.setItem(`${draftKey}:idea`, key);
      else window.sessionStorage.removeItem(`${draftKey}:idea`);
    } catch {
      // Draft recovery is best-effort and must never block typing.
    }
  }

  function updateTopic(value: string) {
    setTopic(value);
    // A trailing space must not un-pick; any other change does.
    if (value.trim() !== ideas.find((c) => c.key === pickedKey)?.name) savePickedKey(null);
    if (!draftKey) return;
    try {
      window.sessionStorage.setItem(draftKey, value);
    } catch {
      // Draft recovery is best-effort and must never block typing.
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = topic.trim();
    if (!trimmed) return;
    onSubmit?.(
      picked
        ? { name: picked.name, topic: picked.topic, difficulty, flavor }
        : { name: trimmed, topic: trimmed, difficulty, flavor },
    );
  }

  return (
    <LaptopShell>
      <form
        data-testid="host-gen-topic-layout"
        data-layout={mobile ? "mobile" : "desktop"}
        data-host-mobile-surface="true"
        onSubmit={handleSubmit}
        style={{ padding: mobile ? "20px 16px max(24px, env(safe-area-inset-bottom))" : "40px 56px", flex: 1, display: "grid", gridTemplateColumns: mobile ? "minmax(0, 1fr)" : "1fr 300px", gap: mobile ? 24 : 40, minWidth: 0 }}
      >
        <div>
          <Eyebrow color={t.accent} size={11}>{eyebrow}</Eyebrow>
          <Display size={mobile ? 36 : 48} color={t.ink} style={{ marginTop: 8, display: "block" }} tracking={-0.025}>
            What&apos;s the topic?
          </Display>
          <div style={{ marginTop: 8, color: t.inkMid, fontSize: 14, lineHeight: 1.45, maxWidth: 540 }}>
            Anything. A movie franchise, a sports league, your town, a decade. The more specific, the sharper the questions.
          </div>

          <div style={{ marginTop: mobile ? 28 : 36, paddingBottom: 18, borderBottom: `2px solid ${t.accent}` }}>
            <input
              type="text"
              autoFocus
              value={topic}
              onChange={(e) => updateTopic(e.target.value)}
              placeholder="Pixar Movies"
              disabled={isSubmitting}
              style={{
                width: "100%",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: mobile ? 42 : 64,
                color: t.ink,
                letterSpacing: "-0.035em",
                lineHeight: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                padding: 0,
              }}
            />
          </div>

          {picked && (
            <div data-testid="topic-covers" style={{ marginTop: 12, fontSize: 14, lineHeight: 1.45, color: t.inkMid }}>
              {`Questions on: ${picked.topic.replace(", include ", ", including ")}`}
            </div>
          )}

          {repeat && (
            <div
              role="status"
              data-testid="topic-heads-up"
              style={{ marginTop: 16, padding: "14px 16px", borderRadius: 10, background: `${t.pop}14`, border: `1px solid ${t.pop}66`, display: "flex", gap: 12, alignItems: "flex-start" }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={t.pop} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none", marginTop: 1 }}>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, color: t.ink, fontWeight: 600 }}>{repeatHeadsUp(repeat)}</div>
                <div style={{ marginTop: 4, fontSize: 14, lineHeight: 1.45, color: t.inkMid }}>You can still use it. The app writes new questions each time.</div>
                {topicsHref && (
                  <Link href={topicsHref} style={{ marginTop: 6, display: "inline-flex", alignItems: "center", minHeight: mobile ? 44 : undefined, fontSize: 14, fontWeight: 600, color: t.ink, textDecoration: "underline" }}>
                    See all your topics
                  </Link>
                )}
              </div>
            </div>
          )}

          {recent.length > 0 && (
            <div style={{ marginTop: 32 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <Eyebrow color={t.inkMute} size={10}>YOUR LAST TOPICS</Eyebrow>
                {topicsHref && (
                  <Link href={topicsHref} style={{ display: "inline-flex", alignItems: "center", minHeight: mobile ? 44 : undefined, fontSize: 13, fontWeight: 600, color: t.inkMid, textDecoration: "underline" }}>
                    All topics you&apos;ve used
                  </Link>
                )}
              </div>
              <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8 }}>
                {recent.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => updateTopic(c.name)}
                    style={{
                      padding: "6px 12px", borderRadius: 99, minHeight: mobile ? 44 : undefined,
                      background: c.used ? t.accent : "transparent",
                      color: c.used ? "#0E0805" : t.ink,
                      border: `1px solid ${c.used ? t.accent : t.line}`,
                      fontSize: 12, fontWeight: 600, fontFamily: "var(--font-sans)",
                      display: "flex", alignItems: "center", gap: 6,
                      cursor: "pointer",
                    }}
                  >
                    {c.name}
                    <span style={{ fontFamily: "var(--font-mono)", fontWeight: 500, fontSize: 10, opacity: c.used ? 0.7 : 0.55 }}>{c.date}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {ideas.length > 0 && (
            <div style={{ marginTop: 32 }}>
              {mobile && (
                <button
                  type="button"
                  data-testid="topic-ideas-toggle"
                  aria-expanded={ideasOpen}
                  onClick={() => setIdeasOpen((o) => !o)}
                  style={{
                    width: "100%", minHeight: 44, padding: "10px 16px", borderRadius: 12,
                    border: `1px solid ${t.line}`, background: "transparent", color: t.ink,
                    fontSize: 14, fontWeight: 600, fontFamily: "var(--font-sans)", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                  }}
                >
                  {ideasOpen ? "Hide ideas" : "Ideas for this week"}
                  <span aria-hidden="true">{ideasOpen ? "\u2212" : "+"}</span>
                </button>
              )}
              {(!mobile || ideasOpen) && (
                <div style={{ marginTop: mobile ? 16 : 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                    <Eyebrow color={t.inkMute} size={10}>IDEAS FOR THIS WEEK</Eyebrow>
                    <span style={{ fontSize: 13, color: t.inkMid }}>Tap one to use it</span>
                  </div>
                  <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: mobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                    {visibleIdeas.map((c) => {
                      const on = picked?.key === c.key;
                      const dot = c.tag.kind === "season" ? t.pop : c.tag.kind === "back" ? t.correct : t.inkMute;
                      return (
                        <button
                          key={c.key}
                          type="button"
                          data-testid="topic-idea-card"
                          aria-pressed={on}
                          disabled={isSubmitting}
                          onClick={() => pickIdea(c)}
                          style={{
                            textAlign: "left", padding: 16, borderRadius: 12, minHeight: mobile ? 44 : undefined,
                            border: `1px solid ${on ? t.accent : t.line}`,
                            background: on ? `${t.accent}1A` : t.surface,
                            color: t.ink, fontFamily: "var(--font-sans)", cursor: "pointer",
                            display: "flex", flexDirection: "column", gap: 6, minWidth: 0,
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: t.inkMid }}>
                            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: dot, flex: "none" }} />
                            {c.tag.label}
                            {on && <span style={{ marginLeft: "auto", fontWeight: 700, color: t.ink }}>Picked</span>}
                          </span>
                          <span data-idea-name style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, lineHeight: 1.15, overflowWrap: "anywhere" }}>{c.name}</span>
                          <span style={{ fontSize: 14, lineHeight: 1.45, color: t.inkMid }}>{c.hook}</span>
                        </button>
                      );
                    })}
                  </div>
                  {ideas.length > IDEAS_PER_PAGE && (
                    <button
                      type="button"
                      data-testid="topic-ideas-more"
                      onClick={() => setPage((p) => (p + 1) % pageCount)}
                      style={{
                        marginTop: 12, minHeight: 44, padding: "10px 18px", borderRadius: 99,
                        border: `1px solid ${t.line}`, background: "transparent", color: t.ink,
                        fontSize: 14, fontWeight: 600, fontFamily: "var(--font-sans)", cursor: "pointer",
                      }}
                    >
                      More ideas
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ padding: "18px 20px", borderRadius: 14, background: t.surface }}>
            <Eyebrow color={t.inkMute} size={10}>SETTINGS · APPLIED TO THIS BATCH</Eyebrow>
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, color: t.inkMid, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>Difficulty</div>
              <div style={{ marginTop: 6, display: "flex", gap: 4 }}>
                {(["easy", "normal", "hard"] as const).map((d) => {
                  const active = d === difficulty;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-mobile-touch-target={mobile ? "true" : undefined}
                      onClick={() => setDifficulty(d)}
                      style={{
                        flex: 1, padding: "8px 0", borderRadius: 8,
                        border: `1px solid ${active ? t.ink : t.line}`,
                        background: active ? t.ink : "transparent",
                        color: active ? t.paper : t.ink,
                        fontSize: 12, fontWeight: 600, fontFamily: "var(--font-sans)", cursor: "pointer",
                        textTransform: "capitalize",
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || topic.trim().length === 0}
            style={{
              marginTop: "auto",
              background: t.accent, color: "#FFF", border: "none", borderRadius: 12,
              padding: "18px 0", fontSize: 16, fontWeight: 700, fontFamily: "var(--font-sans)",
              cursor: isSubmitting ? "default" : "pointer", opacity: isSubmitting || !topic.trim() ? 0.7 : 1,
              letterSpacing: "-0.005em",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
              boxShadow: `0 12px 24px -10px ${t.accent}77`,
              minHeight: mobile ? 52 : undefined,
              position: mobile ? "sticky" : undefined,
              bottom: mobile ? "max(12px, env(safe-area-inset-bottom))" : undefined,
              zIndex: mobile ? 4 : undefined,
            }}
          >
            {isSubmitting ? "Saving…" : "Pull 20 questions  →"}
          </button>
          <div style={{ fontSize: 11, color: t.inkMute, textAlign: "center", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}>TAKES A COUPLE OF MINUTES</div>
        </div>
      </form>
    </LaptopShell>
  );
}
