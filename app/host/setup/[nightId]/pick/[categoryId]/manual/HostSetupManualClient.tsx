// Manual-entry client wrapper. Owns the submit handler that POSTs to
// /api/categories/[id]/manual and then returns the host to the setup
// overview when she's done.

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  HostGenManualEntry,
  type HostGenManualQuestionInput,
} from "@/components/host/gen";
import {
  manualSaveErrorCopy,
  type ManualSaveErrorCode,
} from "@/lib/host/manualSaveMessages";
import type { ThemeKey } from "@/lib/theme/tokens";

export interface HostSetupManualClientProps {
  nightId: string;
  categoryId: string;
  categoryName: string;
  categoryTopic: string;
  themeKey: string;
  /** Keep mode: the paused build's questions, pre-filled into rows 1..N. */
  initial?: HostGenManualQuestionInput[];
  /** Keep mode: ids of the kept questions, in the same order as `initial`. */
  keptIds?: string[];
}

export function HostSetupManualClient({
  nightId,
  categoryId,
  categoryName,
  categoryTopic,
  themeKey,
  initial,
  keptIds,
}: HostSetupManualClientProps) {
  const router = useRouter();
  // The editor reads a saved draft before `initial`, so keep mode uses its
  // own key (naming the kept ids): an old blank draft can't hide the pre-fill.
  const keepMode = keptIds !== undefined && keptIds.length > 0;
  const draftKey = keepMode
    ? `host-manual:${nightId}:${categoryId}:keep:${keptIds.join(",")}`
    : `host-manual:${nightId}:${categoryId}`;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(questions: HostGenManualQuestionInput[]) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/categories/${categoryId}/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: questions.map((q) => ({
            prompt: q.prompt,
            options: q.options,
            correctIndex: q.correctIndex,
            imageUrl: q.imageUrl,
          })),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          code?: ManualSaveErrorCode;
        };
        setError(manualSaveErrorCopy(body.code ?? "save_failed"));
        setSubmitting(false);
        return;
      }
      try {
        window.sessionStorage.removeItem(draftKey);
      } catch {
        // Draft persistence is best-effort; a successful save must still navigate.
      }
      router.push(`/host/setup/${nightId}`);
      router.refresh();
    } catch {
      setError(manualSaveErrorCopy("save_failed"));
      setSubmitting(false);
    }
  }

  return (
    <HostGenManualEntry
      themeKey={themeKey as ThemeKey}
      shellTitle={`type 7 · ${categoryName.toLowerCase()}`}
      topic={categoryTopic || categoryName}
      eyebrow={`${categoryName.toUpperCase()} · MANUAL ENTRY · 7 QUESTIONS`}
      onSubmit={(qs) => void handleSubmit(qs)}
      onCancel={() =>
        router.push(`/host/setup/${nightId}/pick/${categoryId}`)
      }
      isSubmitting={submitting}
      errorMessage={error}
      draftKey={draftKey}
      initial={keepMode ? initial : undefined}
    />
  );
}
