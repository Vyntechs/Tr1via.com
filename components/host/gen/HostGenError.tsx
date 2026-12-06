// HOST · GENERATE · failure state
//
// Rendered when a question build didn't finish. Shows the owner-approved
// copy for one cause (lib/host/generationFailureMessages.ts) and exactly the
// buttons that copy names:
//   • Try again          → onRetry (re-POST /api/categories/[id]/generate)
//   • Type them myself   → onEnterManually (manual entry)
//   • Keep these N + write M more → onKeep (manual entry pre-filled with
//                          the questions the build already made)
//   • Try a bigger topic → onBack (back to setup to pick another topic)
//   • OK                 → onBack
// Plus a quiet "Back to setup" exit (onBack) on every screen, when given.
//
// Purely presentational: it never receives raw error text. Polling /
// timeout logic lives in the parent client.

"use client";

import type { CSSProperties } from "react";
import { Display, ThemeProvider, useTheme } from "@/components/system";
import { LaptopShell } from "@/components/shells";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import { categoryColor } from "@/lib/theme/categories";
import type { ThemeKey } from "@/lib/theme/tokens";
import type { FailureCopy } from "@/lib/host/generationFailureMessages";

export interface HostGenErrorProps {
  themeKey?: ThemeKey;
  /** LaptopShell title. Defaults to "questions · {topic}". */
  shellTitle?: string;
  /** Topic / category name — drives accent color. */
  topic?: string;
  /** The approved copy for this failure's cause (headline, lines, buttons). */
  copy: FailureCopy;
  /** Called when the host taps "Try again". */
  onRetry?: () => void;
  /** Called when the host taps "Type them myself". */
  onEnterManually?: () => void;
  /** Called when the host taps "Keep these N + write M more". */
  onKeep?: () => void;
  /** Called when the host taps "Try a bigger topic", "OK" or "Back to setup". */
  onBack?: () => void;
  /** True while the retry POST is in flight (disables Try again). */
  isRetrying?: boolean;
}

export function HostGenError(props: HostGenErrorProps) {
  const { themeKey, ...rest } = props;
  if (themeKey) {
    return (
      <ThemeProvider themeKey={themeKey}>
        <HostGenErrorInner {...rest} />
      </ThemeProvider>
    );
  }
  return <HostGenErrorInner {...rest} />;
}

function HostGenErrorInner({
  shellTitle,
  topic = "Pixar Movies",
  copy,
  onRetry,
  onEnterManually,
  onKeep,
  onBack,
  isRetrying = false,
}: Omit<HostGenErrorProps, "themeKey">) {
  const { t } = useTheme();
  const mobile = useMediaQuery("(max-width: 860px)");
  const cc = categoryColor(topic, t.accent);
  // The shell has no title bar today; kept for API parity with the other
  // generate screens.
  void (shellTitle ?? `questions · ${topic.toLowerCase()}`);

  const primaryStyle = (disabled: boolean): CSSProperties => ({
    flex: mobile ? "1 1 100%" : "1 1 220px",
    minHeight: mobile ? 52 : undefined,
    padding: "14px 22px",
    borderRadius: 12,
    border: "none",
    background: t.accent,
    color: "#FFF",
    fontSize: 14,
    fontWeight: 700,
    fontFamily: "var(--font-sans)",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.7 : 1,
    boxShadow: `0 12px 26px -12px ${t.accent}88`,
  });
  const secondaryStyle: CSSProperties = {
    flex: mobile ? "1 1 100%" : "1 1 220px",
    minHeight: mobile ? 48 : undefined,
    padding: "14px 22px",
    borderRadius: 12,
    border: `1px solid ${t.ink}`,
    background: "transparent",
    color: t.ink,
    fontSize: 14,
    fontWeight: 700,
    fontFamily: "var(--font-sans)",
    cursor: "pointer",
  };

  const tryAgain = (
    <button
      key="retry"
      type="button"
      onClick={onRetry}
      disabled={isRetrying}
      style={primaryStyle(isRetrying)}
    >
      Try again
    </button>
  );
  const typeThem = (
    <button key="type" type="button" onClick={onEnterManually} style={secondaryStyle}>
      Type them myself
    </button>
  );
  const biggerTopic = (
    <button key="bigger" type="button" onClick={onBack} style={primaryStyle(false)}>
      Try a bigger topic
    </button>
  );
  const buttons =
    copy.buttons === "bigger_topic_or_type"
      ? [biggerTopic, typeThem]
      : copy.buttons === "keep_or_bigger_topic"
        ? [
            biggerTopic,
            <button key="keep" type="button" onClick={onKeep} style={secondaryStyle}>
              {copy.keepLabel}
            </button>,
          ]
      : copy.buttons === "retry_only"
        ? [tryAgain]
        : copy.buttons === "ok_only"
          ? [
              <button key="ok" type="button" onClick={onBack} style={primaryStyle(false)}>
                OK
              </button>,
            ]
          : [tryAgain, typeThem];

  return (
    <LaptopShell>
      <div
        data-host-mobile-surface="true"
        style={{
          flex: 1,
          padding: mobile ? "24px 16px max(24px, env(safe-area-inset-bottom))" : "56px 56px 40px",
          display: "flex",
          alignItems: mobile ? "flex-start" : "center",
          justifyContent: "center",
          overflow: mobile ? "visible" : "hidden",
        }}
      >
        <div
          role="alert"
          aria-live="assertive"
          data-testid="host-gen-error"
          style={{
            width: "100%",
            maxWidth: 720,
            display: "flex",
            flexDirection: "column",
            gap: 18,
            animation: "tr1via-rise .45s cubic-bezier(.2,.7,.3,1) both",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 12,
              height: 12,
              borderRadius: 99,
              background: cc,
            }}
          />

          <Display
            size={mobile ? 30 : 40}
            color={t.ink}
            tracking={-0.03}
            style={{ display: "block" }}
          >
            {copy.headline}
          </Display>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              color: t.ink,
              fontSize: 15,
              lineHeight: 1.55,
              fontWeight: 500,
            }}
          >
            {copy.lines.map((line) => (
              <p key={line} style={{ margin: 0 }}>
                {line}
              </p>
            ))}
          </div>

          <div
            style={{
              marginTop: 8,
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            {buttons}
            {onBack && (
              // Quiet navigation exit, not one of the cause's action buttons.
              <button
                type="button"
                onClick={onBack}
                style={{
                  flex: "0 0 auto",
                  padding: "14px 18px",
                  borderRadius: 12,
                  border: `1px solid ${t.line}`,
                  background: "transparent",
                  color: t.inkMid,
                  fontSize: 13,
                  fontWeight: 600,
                  fontFamily: "var(--font-sans)",
                  cursor: "pointer",
                }}
              >
                Back to setup
              </button>
            )}
          </div>
        </div>
      </div>
    </LaptopShell>
  );
}
