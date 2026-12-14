// Internal gallery for the host's question-generation flow. Each of the 10
// screens renders inside a 1280×780 laptop-sized box (the production target
// for the host's MacBook viewport). A single theme picker controls all
// screens at once, driven by the root <ThemeProvider> in app/layout.tsx.
//
// Also pins the chosen lock-in choreography below for cross-referencing
// against the host flow.

"use client";

import type { ReactNode } from "react";
import { useTheme, Wordmark, Eyebrow } from "@/components/system";
import { TR1VIA_THEMES, THEME_KEYS, type ThemeKey } from "@/lib/theme/tokens";
import { generationFailureCopy } from "@/lib/host/generationFailureMessages";
import {
  HostGenOverview,
  HostGenTopicEntry,
  HostGenLoading,
  HostGenPick,
  HostGenEdit,
  HostGenError,
  HostGenImageSwap,
  HostGenImageUpload,
  HostGenImageUploadReady,
  HostGenFlavor,
  HostGenLaunch,
  HostGenManualEntry,
} from "@/components/host/gen";
import { LockInPileUp } from "@/components/tv/lockin";
import {
  DEMO_EDIT_EYEBROW,
  DEMO_RECENT_PHOTOS,
  DEMO_RECENT_TOPICS,
  DEMO_TOPIC_HISTORY,
  DEMO_TOPIC_IDEAS,
  DEMO_UPLOAD_FILENAME,
  DEMO_UPLOAD_PERCENT,
} from "../hostGenDemo";

interface Screen {
  step: string;
  title: string;
  note: string;
  render: () => ReactNode;
}

export default function HostGenGallery() {
  const { themeKey, setThemeKey, t } = useTheme();

  // Each screen mirrors a step in Linda's loop. Workflow order matches the
  // build plan's Phase 2.5/2.6 sequence.
  const screens: Screen[] = [
    {
      step: "1",
      title: "Overview",
      note: "Both games at a glance. 5 of 12 categories locked.",
      render: () => <HostGenOverview />,
    },
    {
      step: "2",
      title: "Topic entry",
      note: "Typing a topic. Repeat heads-up, idea cards + difficulty settings.",
      render: () => <HostGenTopicEntry recent={DEMO_RECENT_TOPICS} history={DEMO_TOPIC_HISTORY} ideas={DEMO_TOPIC_IDEAS} topicsHref="/host/topics" initialTopic="pixar movies" />,
    },
    {
      step: "3",
      title: "Loading",
      note: "Pulling 20 questions; photos match in a second stream.",
      render: () => <HostGenLoading />,
    },
    {
      step: "3·live",
      title: "Loading, mid-build",
      note: "Real counts: 20 written, 26 of 40 checks done (both passes at once), no photos yet.",
      render: () => (
        <HostGenLoading
          topic="Pixar Movies"
          loaded={[]}
          progress={{
            phase: "checking",
            target: 20,
            written: 20,
            certified: 0,
            photos: 0,
            checked: 26,
            checkTotal: 40,
            startedAt: Date.now() - 84_000,
            lastSignalAt: Date.now() - 2_000,
          }}
        />
      ),
    },
    {
      step: "3·quiet",
      title: "Loading, server quiet",
      note: "No sign of life for 40s: the pulse stops and says so.",
      render: () => (
        <HostGenLoading
          topic="Pixar Movies"
          loaded={[]}
          progress={{
            phase: "writing",
            target: 20,
            written: 9,
            certified: 0,
            photos: 0,
            startedAt: Date.now() - 70_000,
            lastSignalAt: Date.now() - 40_000,
          }}
        />
      ),
    },
    {
      step: "3·err",
      title: "Generation failed",
      note: "Anthropic down / timeout. Retry or fall back to manual entry.",
      render: () => (
        <HostGenError
          topic="Pixar Movies"
          shellTitle="questions · pixar movies"
          copy={generationFailureCopy({
            cause: "ai_stopped",
            topic: "Pixar Movies",
            found: 0,
          })}
        />
      ),
    },
    {
      step: "4",
      title: "Pick 7 of 20",
      note: "Picking the seven for the board; sidebar fills as she picks. Drag the grip to reorder a slot, pencil to edit, × to unpick.",
      // Empty noops wire the sidebar affordances in the preview: × unpick,
      // the grip drag handle, and the per-card edit pencil. Real callers pass
      // the real onTogglePick / onReorder / onEdit handlers.
      render: () => (
        <HostGenPick
          onTogglePick={() => {}}
          onReorder={() => {}}
          onEdit={() => {}}
        />
      ),
    },
    {
      step: "5",
      title: "Edit",
      note: "Inline panel for editing a single question.",
      render: () => <HostGenEdit eyebrow={DEMO_EDIT_EYEBROW} imageSource="pexels" />,
    },
    {
      step: "6",
      title: "Image swap",
      note: "12 alternative photos to swap from the library.",
      render: () => <HostGenImageSwap />,
    },
    {
      step: "6b",
      title: "Image upload · idle",
      note: "Drop zone or paste-URL — empty state.",
      render: () => <HostGenImageUpload state="idle" recent={DEMO_RECENT_PHOTOS} />,
    },
    {
      step: "6b",
      title: "Image upload · uploading",
      note: "Same surface, mid-upload. Shimmer + progress.",
      render: () => (
        <HostGenImageUpload
          state="uploading"
          recent={DEMO_RECENT_PHOTOS}
          uploadFilename={DEMO_UPLOAD_FILENAME}
          uploadPercent={DEMO_UPLOAD_PERCENT}
        />
      ),
    },
    {
      step: "6c",
      title: "Image upload · ready",
      note: "Uploaded photo, crop frame + use.",
      render: () => <HostGenImageUploadReady />,
    },
    {
      step: "7",
      title: "Flavor re-pull",
      note: "Sharper applied. Picks kept, others dissolving.",
      render: () => <HostGenFlavor />,
    },
    {
      step: "8",
      title: "Launch",
      note: "Both boards ready, room about to open.",
      render: () => <HostGenLaunch />,
    },
    {
      step: "M",
      title: "Manual entry · fallback",
      note: "Type 7 questions by hand. Order entered = 100..700 in the board.",
      render: () => (
        <HostGenManualEntry
          topic="Pixar Movies"
          shellTitle="type 7 · pixar movies · manual"
          eyebrow="PIXAR MOVIES · MANUAL ENTRY · 7 QUESTIONS"
        />
      ),
    },
  ];

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "32px 48px 96px",
        background: t.paper,
        color: t.ink,
        fontFamily: "var(--font-sans)",
      }}
    >
      <div style={{ maxWidth: 1440, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Wordmark size={36} />
            <span style={{ width: 1, height: 22, background: t.line }} />
            <Eyebrow color={t.inkMid} size={12}>HOST · QUESTION GENERATION FLOW</Eyebrow>
          </div>
          <select
            value={themeKey}
            onChange={(e) => setThemeKey(e.target.value as ThemeKey)}
            style={{
              padding: "10px 14px",
              borderRadius: 8,
              border: `1px solid ${t.line}`,
              background: t.surface,
              color: t.ink,
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {THEME_KEYS.map((k) => (
              <option key={k} value={k} style={{ background: t.paper, color: t.ink }}>
                {TR1VIA_THEMES[k].name}
              </option>
            ))}
          </select>
        </div>

        <p style={{ maxWidth: 720, fontSize: 14, color: t.inkMid, lineHeight: 1.5, marginTop: 0, marginBottom: 36 }}>
          Linda&apos;s most-frequent loop: open the app, type 6 topics, pick 7 questions per topic.
          Target: 60 seconds total, zero prep beforehand. Each frame below is the laptop&apos;s
          1280×780 viewport.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 56 }}>
          {screens.map((s, i) => (
            <ScreenCard key={`${s.step}-${i}`} step={s.step} title={s.title} note={s.note}>
              {s.render()}
            </ScreenCard>
          ))}
        </div>

        <div style={{ marginTop: 96 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
            <Eyebrow color={t.inkMid} size={12}>TV · LOCK-IN CHOREOGRAPHY · CHOSEN VARIANT</Eyebrow>
          </div>
          <p style={{ maxWidth: 720, fontSize: 14, color: t.inkMid, lineHeight: 1.5, marginTop: 0, marginBottom: 24 }}>
            The pile-up. Each name tile drops in like a card on a table — weighty, not bouncy.
            Driven by a <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>tiles</code> prop so
            it&apos;ll later read from live data; the gallery uses the 21-name demo roster.
          </p>
          <ScreenCard step="LIVE" title="Lock-in · pile-up" note="A · NAMES STACK UP" widescreen>
            <LockInPileUp />
          </ScreenCard>
        </div>
      </div>
    </main>
  );
}

function ScreenCard({
  step,
  title,
  note,
  children,
  widescreen = false,
}: {
  step: string;
  title: string;
  note: string;
  children: ReactNode;
  widescreen?: boolean;
}) {
  const { t } = useTheme();
  // Host laptop: 1280×780. TV: 16:9 (1280×720). Both honored by the wrapper.
  const width = 1280;
  const height = widescreen ? 720 : 780;
  return (
    <section>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
          <Eyebrow color={t.accent} size={11}>STEP {step}</Eyebrow>
          <span style={{ fontSize: 15, color: t.ink, fontWeight: 600, letterSpacing: "-0.005em" }}>{title}</span>
        </div>
        <span style={{ fontSize: 12, color: t.inkMute }}>{note}</span>
      </div>
      <div
        style={{
          width,
          height,
          maxWidth: "100%",
          margin: "0 auto",
          borderRadius: 16,
          overflow: "hidden",
          border: `1px solid ${t.line}`,
          boxShadow: t.dark
            ? "0 20px 60px -20px rgba(0,0,0,.6)"
            : "0 20px 60px -20px rgba(27,19,12,.18)",
          background: t.paper,
        }}
      >
        {children}
      </div>
    </section>
  );
}
