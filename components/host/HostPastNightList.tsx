// HOST LAPTOP — EVERY NIGHT SHE RAN. The home page shows the latest few; this
// is the full list, newest played first. Each row opens that night's
// read-only page.

"use client";

import Link from "next/link";

import { LaptopShell } from "@/components/shells";
import { Eyebrow, ThemeProvider, useTheme } from "@/components/system";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import { PastNightRow } from "@/components/host/PastNightRow";
import type { HostDashboardPastNight } from "@/components/host/HostDashboard";
import type { ThemeKey } from "@/lib/theme/tokens";

export interface HostPastNightListProps {
  nights: HostDashboardPastNight[];
  themeKey: ThemeKey;
}

export function HostPastNightList({ nights, themeKey }: HostPastNightListProps) {
  return (
    <ThemeProvider themeKey={themeKey}>
      <HostPastNightListInner nights={nights} />
    </ThemeProvider>
  );
}

function HostPastNightListInner({ nights }: { nights: HostDashboardPastNight[] }) {
  const { t } = useTheme();
  const compact = useMediaQuery("(max-width: 860px)");

  return (
    <LaptopShell>
      <div
        data-testid="host-past-night-list"
        data-host-mobile-surface="true"
        style={{
          padding: compact ? "24px 20px" : "40px 56px",
          display: "flex",
          flexDirection: "column",
          gap: 24,
          flex: 1,
          maxWidth: 1100,
          width: "100%",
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
            ← Back to home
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
            Your nights
          </h1>
          <div style={{ marginTop: 8 }}>
            <Eyebrow color={t.inkMute} size={10}>
              {`${nights.length} ${nights.length === 1 ? "night" : "nights"}`}
            </Eyebrow>
          </div>
        </div>

        {nights.length === 0 ? (
          <div
            style={{
              padding: "32px 18px",
              background: t.paper,
              borderRadius: 12,
              color: t.inkMute,
              fontSize: 13,
              textAlign: "center",
            }}
          >
            Nights you run will show up here.
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 1,
              background: t.line,
              borderRadius: 12,
              padding: 1,
            }}
          >
            {nights.map((n, i) => (
              <PastNightRow
                key={n.nightId}
                {...n}
                position={
                  nights.length === 1
                    ? "only"
                    : i === 0
                      ? "first"
                      : i === nights.length - 1
                        ? "last"
                        : "middle"
                }
              />
            ))}
          </div>
        )}
      </div>
    </LaptopShell>
  );
}
