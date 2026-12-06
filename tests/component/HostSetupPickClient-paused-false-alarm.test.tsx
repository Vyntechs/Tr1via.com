// A host saw "Generation paused" for ~4 minutes while the build was healthy.
//
// Oct 14 2026, topic "movies from 2026": attempt 1 ended with too few certified
// questions, the page restarted the job on its own 8 seconds later (attempt 2,
// fresh heartbeat), but attempt 1's error text stayed in page memory, so the
// paused screen sat on top of a live build until it finished.
//
// These tests drive the real pick screen and the real status hook with a fake
// network (fake database reads, fake live channel, fake generate route).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: routerPush }) }));

type Handler = (msg: { payload: unknown }) => unknown;

const world = vi.hoisted(() => ({
  categoryState: "generating",
  job: null as null | Record<string, unknown>,
  questions: [] as unknown[],
  handlers: {} as Record<string, (msg: { payload: unknown }) => unknown>,
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowser: () => ({
    channel: () => {
      const channel = {
        on: (_type: string, filter: { event: string }, cb: Handler) => {
          world.handlers[filter.event] = cb;
          return channel;
        },
        subscribe: vi.fn(),
      };
      return channel;
    },
    removeChannel: vi.fn(),
    from: (table: string) => {
      const read = () => {
        if (table === "categories") {
          return { data: { state: world.categoryState }, error: null };
        }
        if (table === "question_generation_jobs") {
          return { data: world.job, error: null };
        }
        if (table === "questions") return { data: world.questions, error: null };
        return { data: null, error: null };
      };
      const chain: Record<string, unknown> = {
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
          Promise.resolve(read()).then(res, rej),
      };
      for (const m of ["select", "eq", "in", "order", "limit", "single"]) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () => Promise.resolve(read());
      return chain;
    },
  }),
}));

import { HostSetupPickClient } from "@/app/host/setup/[nightId]/pick/[categoryId]/HostSetupPickClient";

// Legacy free text an older server left in last_error / the error broadcast.
// It is not a cause code, so it must never reach the screen.
const PAUSED_TEXT = "The question builder paused before it finished.";

function jobRow(over: Record<string, unknown>, heartbeatAgeMs = 1_000) {
  return {
    id: "job-1",
    category_id: "category-1",
    game_id: "g",
    night_id: "night-1",
    host_id: "h",
    phase: "writing",
    target_count: 20,
    written_count: 12,
    certified_count: 5,
    image_count: 0,
    attempt: 1,
    last_error: null,
    heartbeat_at: new Date(Date.now() - heartbeatAgeMs).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...over,
  };
}

function questionRow(n: number) {
  return {
    id: `q${n}`,
    category_id: "category-1",
    point_value: null,
    prompt: `Question number ${n}?`,
    options: ["One", "Two", "Three", "Four"],
    correct_index: 0,
    image_url: null,
    image_attribution: null,
    image_source: null,
    difficulty: 2,
    source: "ai",
    is_picked: false,
    fact_blurb: null,
    played_at: null,
    finished_at: null,
    photo_query: null,
  };
}

function renderScreen(
  initialQuestions: unknown[] = [],
  initialState: "generating" | "review" = "generating",
) {
  return render(
    <HostSetupPickClient
      nightId="night-1"
      categoryId="category-1"
      categoryName="Movies from 2026"
      categoryTopic="movies from 2026"
      initialState={initialState}
      initialQuestions={initialQuestions as never}
      themeKey="house"
    />,
  );
}

/** Let the 5-second poll (and everything it triggers) run. */
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

async function pollOnce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5_100);
    await settle();
    await vi.advanceTimersByTimeAsync(50);
    await settle();
  });
}

async function flush() {
  // A few short rounds: poll -> state change -> queued effect -> next render.
  for (let round = 0; round < 3; round++) {
    await act(async () => {
      await settle();
      await vi.advanceTimersByTimeAsync(50);
      await settle();
    });
  }
}

/** The failure screen (any cause) is on screen. */
const pausedShown = () => screen.queryByTestId("host-gen-error") !== null;

/** Exactly these action buttons on the failure screen, plus the quiet
 *  "Back to setup" exit every failure screen has. Nothing more. */
function expectFailureButtons(names: string[]) {
  const shown = Array.from(
    screen.getByTestId("host-gen-error").querySelectorAll("button"),
  ).map((b) => (b.textContent ?? "").trim());
  expect(shown.sort()).toEqual([...names, "Back to setup"].sort());
}

beforeEach(() => {
  vi.useFakeTimers();
  world.categoryState = "generating";
  world.job = null;
  world.questions = [];
  world.handlers = {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("pick screen: paused screen only for a build that is really stopped", () => {
  it("(a) attempt 1 fails, the server restarts it as attempt 2: no paused screen, calm text, then the pick list", async () => {
    // The restart request is slow, so attempt 1's error broadcast lands while
    // it is still in flight (the order the host hit).
    let answerRestart: (r: Response) => void = () => {};
    const restart = new Promise<Response>((resolve) => {
      answerRestart = resolve;
    });
    const fetchMock = vi.fn(() => restart);
    vi.stubGlobal("fetch", fetchMock);

    world.job = jobRow({
      attempt: 1,
      phase: "needs_attention",
      last_error: PAUSED_TEXT,
    });
    renderScreen();
    await flush();
    // First poll: failed attempt 1 -> the page restarts the job by itself.
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Attempt 1's error broadcast arrives: the stuck message gets stored.
    await act(async () => {
      await world.handlers["error"]({ payload: { attempt: 1, error: PAUSED_TEXT } });
    });
    expect(pausedShown()).toBe(true); // sanity: this is the screen the host saw
    // Unknown text is never shown: it reads as "the AI stopped".
    expect(screen.queryByText(PAUSED_TEXT)).not.toBeInTheDocument();
    expect(
      screen.getByText("The AI stopped answering partway through, so we stopped waiting."),
    ).toBeInTheDocument();

    // The server starts attempt 2 and answers the restart request.
    world.job = jobRow({ attempt: 2, phase: "writing", certified_count: 5 });
    await act(async () => {
      answerRestart(
        new Response(JSON.stringify({ attempt: 2 }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    await pollOnce();

    expect(pausedShown()).toBe(false);
    expect(screen.queryByText(/question builder paused/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("host-gen-loading-layout")).toBeInTheDocument();

    // Still healthy a few polls later (fresh heartbeat each time).
    world.job = jobRow({ attempt: 2, phase: "checking", certified_count: 6 });
    await pollOnce();
    expect(pausedShown()).toBe(false);

    // Attempt 2 finishes: the page flips to the pick list on its own.
    world.job = jobRow({ attempt: 2, phase: "ready", certified_count: 7, image_count: 7 });
    world.categoryState = "review";
    world.questions = Array.from({ length: 7 }, (_, i) => questionRow(i + 1));
    await pollOnce();
    await flush();

    expect(screen.getByTestId("host-gen-pick-layout")).toBeInTheDocument();
    expect(pausedShown()).toBe(false);
  });

  it("(b) a job that really stopped (no heartbeat for minutes) shows the paused screen", async () => {
    vi.stubGlobal("fetch", vi.fn());
    // Attempt 3 has no automatic restart left; heartbeat is 6 minutes old.
    world.job = jobRow(
      { attempt: 3, phase: "writing", certified_count: 5 },
      6 * 60_000,
    );
    renderScreen();
    await flush();
    await flush();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(pausedShown()).toBe(true);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expectFailureButtons(["Try again"]);
  });

  it("(c) attempt 1 failed and nothing newer started: the paused screen still shows", async () => {
    // The automatic restart is refused, so there is no newer attempt.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "Could not restart." }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    world.job = jobRow({ attempt: 1, phase: "needs_attention", last_error: PAUSED_TEXT });
    renderScreen();
    await flush();
    await pollOnce();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(pausedShown()).toBe(true);
    expect(screen.queryByText(PAUSED_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  // Review should-fix #1: a build that goes silent while the calm text shows.

  /** A job row whose heartbeat is always one second old, like a live worker. */
  function liveJob(over: Record<string, unknown>) {
    const row = jobRow(over);
    Object.defineProperty(row, "heartbeat_at", {
      enumerable: true,
      get: () => new Date(Date.now() - 1_000).toISOString(),
    });
    return row;
  }

  async function minutes(n: number) {
    // Poll-sized steps so every 5-second check runs, like real time.
    const steps = Math.round((n * 60_000) / 5_000);
    for (let i = 0; i < steps; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
        await settle();
      });
    }
    await flush();
  }

  async function reachCalmAttempt2() {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    world.job = liveJob({ attempt: 2, phase: "writing", certified_count: 5 });
    // Certified questions are already on screen, so the status hook's own
    // "nothing landed" timeout can never fire: only the new guard can.
    world.questions = Array.from({ length: 5 }, (_, i) => questionRow(i + 1));
    renderScreen(world.questions);
    await flush();
    await pollOnce();
    expect(screen.getByTestId("host-gen-loading-layout")).toBeInTheDocument();
    expect(pausedShown()).toBe(false);
  }

  it("(d) the job row goes missing for 6 minutes while calm text shows: the paused screen comes back", async () => {
    await reachCalmAttempt2();

    world.job = null; // row deleted / unreadable from now on
    await minutes(6);

    expect(pausedShown()).toBe(true);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expectFailureButtons(["Try again"]);
    expect(screen.queryByTestId("host-gen-loading-layout")).not.toBeInTheDocument();
  });

  it("(e) not too early: 3 minutes of a missing row is still calm", async () => {
    await reachCalmAttempt2();

    world.job = null;
    await minutes(3);

    expect(pausedShown()).toBe(false);
    expect(screen.getByTestId("host-gen-loading-layout")).toBeInTheDocument();
  });

  it("(f) a healthy attempt 2 with fresh heartbeats for 8 minutes never shows the paused screen", async () => {
    await reachCalmAttempt2();

    for (let minute = 0; minute < 8; minute++) {
      await minutes(1);
      expect(pausedShown()).toBe(false);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
    expect(screen.getByTestId("host-gen-loading-layout")).toBeInTheDocument();
  });

  it("(g) the row comes back after the silence alarm: the paused screen goes away again", async () => {
    await reachCalmAttempt2();
    world.job = null;
    await minutes(6);
    expect(pausedShown()).toBe(true);

    world.job = liveJob({ attempt: 2, phase: "checking", certified_count: 9 });
    await minutes(0.2);

    expect(pausedShown()).toBe(false);
    expect(screen.getByTestId("host-gen-loading-layout")).toBeInTheDocument();
  });
  // ── the approved screen for each failure cause ──────────────────────

  it("(h) a not-enough broadcast with 4 found: the not-enough screen with the count", async () => {
    vi.stubGlobal("fetch", vi.fn());
    // Attempt 3: no automatic restart left, so the screen must show.
    world.job = jobRow({
      attempt: 3,
      phase: "needs_attention",
      certified_count: 4,
      last_error: "not_enough_good_questions",
    });
    renderScreen();
    await flush();
    await act(async () => {
      await world.handlers["error"]({
        payload: {
          serverNow: new Date().toISOString(),
          attempt: 3,
          error: "not_enough_good_questions",
          cause: "not_enough_good_questions",
        },
      });
    });
    await flush();

    expect(
      screen.getByText('We only found 4 good questions about "Movies from 2026."'),
    ).toBeInTheDocument();
    expectFailureButtons(["Try a bigger topic", "Keep these 4 + write 3 more"]);
    expect(screen.queryByText("not_enough_good_questions")).not.toBeInTheDocument();

    routerPush.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Keep these 4 + write 3 more" }));
    expect(routerPush).toHaveBeenCalledWith(
      "/host/setup/night-1/pick/category-1/manual?keep=1",
    );
  });

  it("(i) a stopped job whose row says ai_busy, no broadcast: the busy screen", async () => {
    vi.stubGlobal("fetch", vi.fn());
    world.job = jobRow({
      attempt: 3,
      phase: "needs_attention",
      certified_count: 2,
      last_error: "ai_busy",
    });
    renderScreen();
    await flush();
    await pollOnce();

    expect(
      screen.getByText("The AI company we use was too busy to answer."),
    ).toBeInTheDocument();
    expectFailureButtons(["Try again"]);
  });

  async function startReroll() {
    world.categoryState = "review";
    world.questions = Array.from({ length: 20 }, (_, i) => questionRow(i + 1));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ attempt: 2 }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    renderScreen(world.questions, "review");
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /another 20/i }));
    });
    await flush();
    world.job = jobRow({ attempt: 2, phase: "needs_attention", last_error: "new_set_failed" });
  }

  it("(j) a reroll that came up short: banner says the current questions are still here", async () => {
    await startReroll();
    await act(async () => {
      await world.handlers["error"]({
        payload: { attempt: 2, error: "new_set_failed", cause: "new_set_failed" },
      });
    });
    await flush();

    expect(
      screen.getByText(/Your current questions are still here and ready to play\./),
    ).toBeInTheDocument();
    expect(screen.getByTestId("host-gen-pick-layout")).toBeInTheDocument();
    expect(pausedShown()).toBe(false);
  });

  it("(j2) a reroll error with raw text and no code: raw text is never shown", async () => {
    await startReroll();
    await act(async () => {
      await world.handlers["error"]({
        payload: { attempt: 2, error: "TypeError: secret-ish internals at line 9" },
      });
    });
    await flush();

    expect(screen.queryByText(/secret-ish internals/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Your current questions are still here and ready to play\./),
    ).toBeInTheDocument();
  });

  it("(k) the build goes silent while the host is offline: the internet screen", async () => {
    await reachCalmAttempt2();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

    world.job = null;
    await minutes(6);

    expect(pausedShown()).toBe(true);
    expect(screen.getByText("Your internet dropped.")).toBeInTheDocument();
    expectFailureButtons(["Try again"]);
  });

  it("(k2) the same silence while online: the AI-stopped screen, not the internet one", async () => {
    await reachCalmAttempt2();

    world.job = null;
    await minutes(6);

    expect(screen.queryByText("Your internet dropped.")).not.toBeInTheDocument();
    expect(
      screen.getByText("The AI stopped answering partway through, so we stopped waiting."),
    ).toBeInTheDocument();
  });

  it("(l) Try again fails to reach the server while offline: the internet screen", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch: raw network detail");
    });
    vi.stubGlobal("fetch", fetchMock);
    world.job = jobRow({ attempt: 3, phase: "writing", certified_count: 5 }, 6 * 60_000);
    renderScreen();
    await flush();
    await flush();
    expect(pausedShown()).toBe(true);
    expect(screen.queryByText("Your internet dropped.")).not.toBeInTheDocument();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Your internet dropped.")).toBeInTheDocument();
    expect(screen.queryByText(/raw network detail/)).not.toBeInTheDocument();
  });

  // ── a reroll / first build that never started ───────────────────────

  async function tapAnother20(
    fetchImpl: () => Promise<Response>,
    initialState: "review" | "draft" = "review",
  ) {
    world.categoryState = initialState;
    world.questions = Array.from({ length: 20 }, (_, i) => questionRow(i + 1));
    vi.stubGlobal("fetch", vi.fn(fetchImpl));
    render(
      <HostSetupPickClient
        nightId="night-1"
        categoryId="category-1"
        categoryName="Movies from 2026"
        categoryTopic="movies from 2026"
        initialState={initialState}
        initialQuestions={world.questions as never}
        themeKey="house"
      />,
    );
    await flush();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /another 20/i }));
    });
    await flush();
  }

  const AI_STOPPED = "The AI stopped answering partway through, so we stopped waiting.";
  const dbError = async () =>
    new Response(JSON.stringify({ error: 'relation "x" does not exist' }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });

  it("(m) the reroll request fails on the server: no raw database text, the AI-stopped banner", async () => {
    await tapAnother20(dbError);

    expect(screen.queryByText(/relation/)).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(AI_STOPPED))).toBeInTheDocument();
    expect(screen.getByTestId("host-gen-pick-layout")).toBeInTheDocument();
  });

  it("(m2) the reroll request can't reach the server while offline: the internet banner", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await tapAnother20(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your internet dropped\./)).toBeInTheDocument();
  });
});
