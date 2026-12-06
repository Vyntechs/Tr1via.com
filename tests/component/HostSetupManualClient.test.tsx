import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/components/host/gen", () => ({
  HostGenManualEntry: (p: {
    onSubmit: (q: unknown[]) => void;
    errorMessage: string | null;
  }) => (
    <div>
      <button onClick={() => p.onSubmit([])}>submit</button>
      <p data-testid="err">{p.errorMessage}</p>
    </div>
  ),
}));

import { HostSetupManualClient } from "@/app/host/setup/[nightId]/pick/[categoryId]/manual/HostSetupManualClient";

const COPY = {
  game_started: "The game already started, so these questions weren't saved.",
  build_running: "Questions are still being written for this category. Wait for it to finish, then try again.",
  not_editable: "This category is already locked. Go back to setup to change it.",
  save_failed: "We couldn't save your questions. Nothing was changed. Try again.",
};

function setup() {
  render(
    <HostSetupManualClient nightId="n" categoryId="c" categoryName="Cat" categoryTopic="t" themeKey="house" />,
  );
  fireEvent.click(screen.getByText("submit"));
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HostSetupManualClient errors", () => {
  it.each(Object.entries(COPY))("shows plain copy for %s", async (code, copy) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      json: async () => ({ code, error: 'relation "x" does not exist' }),
    })));
    setup();
    await waitFor(() => expect(screen.getByTestId("err").textContent).toBe(copy));
  });

  it("unknown or missing code falls back to save_failed, never raw error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: 'relation "x" does not exist' }),
    })));
    setup();
    await waitFor(() => expect(screen.getByTestId("err").textContent).toBe(COPY.save_failed));
  });

  it("fetch rejection shows save_failed copy, not the error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("boom internal");
    }));
    setup();
    await waitFor(() => expect(screen.getByTestId("err").textContent).toBe(COPY.save_failed));
  });
});
