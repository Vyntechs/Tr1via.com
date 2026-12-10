// The only error boundary under /host, so it also catches the live console,
// phone, setup and admin: the copy names no one surface. Plain words, no technical detail: the error is logged, never shown.

"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LaptopShell } from "@/components/shells/LaptopShell";

export default function HostError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** Next 16.2+: re-fetches the segment. A server-side load failure needs
   *  this; reset() alone only re-renders with the same failed data. */
  unstable_retry?: () => void;
}) {
  useEffect(() => {
    console.error("[host] page failed to load", error);
  }, [error]);

  const focusRing = "2px solid var(--accent)";

  return (
    <LaptopShell>
      <div
        role="alert"
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: "0 32px",
          textAlign: "center",
          color: "var(--ink)",
        }}
      >
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 500, letterSpacing: "-0.02em" }}>
          We couldn&apos;t load this page
        </h1>
        <p style={{ margin: 0, maxWidth: 480, fontSize: 16, lineHeight: 1.5 }}>
          Your games and questions are safe. We had trouble reaching them just now. Try again,
          and if it keeps happening, text Brandon.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            onClick={() => (unstable_retry ?? reset)()}
            onFocus={(e) => (e.currentTarget.style.outline = focusRing)}
            onBlur={(e) => (e.currentTarget.style.outline = "")}
            style={{
              minHeight: 44,
              padding: "0 24px",
              borderRadius: 12,
              border: "none",
              background: "var(--accent)",
              color: "#FFF",
              fontWeight: 700,
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          <Link
            href="/host"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: 44,
              padding: "0 16px",
              color: "var(--accent)",
              fontWeight: 600,
              fontSize: 15,
              textDecoration: "none",
            }}
          >
            Back to home
          </Link>
        </div>
      </div>
    </LaptopShell>
  );
}
