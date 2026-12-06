// Plain-language copy for manual-save failures. Client-safe: no imports.
// The route returns a code; the client shows this copy, never raw server text.

export type ManualSaveErrorCode =
  | "game_started"
  | "build_running"
  | "not_editable"
  | "save_failed";

const COPY: Record<ManualSaveErrorCode, string> = {
  game_started: "The game already started, so these questions weren't saved.",
  build_running:
    "Questions are still being written for this category. Wait for it to finish, then try again.",
  not_editable:
    "This category is already locked. Go back to setup to change it.",
  save_failed: "We couldn't save your questions. Nothing was changed. Try again.",
};

export function manualSaveErrorCopy(code: ManualSaveErrorCode): string {
  return COPY[code] ?? COPY.save_failed;
}
