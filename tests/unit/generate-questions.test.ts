import { describe, it, expect, vi, beforeEach } from "vitest";

import {
  DEFAULT_MODEL,
  generateQuestions,
} from "@/lib/ai/generate-questions";

// Small fixture builders to keep tests readable.
function validQuestion(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    prompt:
      "Which U.S. state has more tidal coastline than all the others combined?",
    options: ["Florida", "Alaska", "California", "Maine"],
    correctIndex: 1,
    difficulty: 4,
    factBlurb:
      "33,904 miles of tidal coastline — more than all other states put together.",
    photoQuery: "alaska coastline aerial",
    ...overrides,
  };
}

interface MockClientCall {
  params: Record<string, unknown>;
  options: Record<string, unknown> | undefined;
}

type Listener = (...args: unknown[]) => void;

/**
 * Fake of the SDK's MessageStream: listeners attach with
 * `on`, then `finalMessage()` replays the `inputJson` snapshots (partial tool
 * input, as the real stream emits them) before resolving with the message.
 * `neverFinish` leaves the stream silent so the idle guard has to abort it.
 * `connect: false` never emits `connect` (response headers never arrive), so
 * only the SDK's own timeout and retries apply.
 */
function makeFakeStream(
  message: unknown,
  snapshots: unknown[] = [],
  neverFinish = false,
  { connect = true }: { connect?: boolean } = {},
) {
  const listeners = new Map<string, Listener[]>();
  let aborted = false;
  let rejectPending: ((err: Error) => void) | undefined;
  const emit = (event: string, ...args: unknown[]) => {
    for (const fn of listeners.get(event) ?? []) fn(...args);
  };
  return {
    on: vi.fn((event: string, fn: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), fn]);
      return undefined;
    }),
    abort: vi.fn(() => {
      aborted = true;
      rejectPending?.(new Error("Request was aborted."));
    }),
    finalMessage: vi.fn(async () => {
      if (connect) emit("connect");
      if (neverFinish) {
        await new Promise<void>((_resolve, reject) => {
          rejectPending = reject;
        });
      }
      for (const snapshot of snapshots) {
        if (aborted) break;
        emit("streamEvent", { type: "content_block_delta" }, {});
        emit("inputJson", "{", snapshot);
      }
      return message;
    }),
  };
}

function makeMessage(toolInput: unknown) {
  return {
    id: "msg_test",
    type: "message" as const,
    role: "assistant" as const,
    model: DEFAULT_MODEL,
    stop_reason: "tool_use" as const,
    stop_sequence: null,
    content: [
      {
        type: "tool_use" as const,
        id: "toolu_test",
        name: "emit_questions",
        input: toolInput,
      },
    ],
    usage: {
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      input_tokens: 10,
      output_tokens: 20,
    },
  };
}

function makeMockClient(
  toolInput: unknown,
  capture: MockClientCall[],
  snapshots: unknown[] = [],
) {
  return {
    messages: {
      stream: vi.fn(
        (
          params: Record<string, unknown>,
          options?: Record<string, unknown>,
        ) => {
          capture.push({ params, options });
          return makeFakeStream(makeMessage(toolInput), snapshots);
        },
      ),
    },
  };
}

describe("generateQuestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns only schema-valid questions and drops the rest (does not throw on bad items)", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      {
        questions: [
          validQuestion(),
          validQuestion({
            prompt: "Second valid question on the same topic",
            options: ["alpha", "bravo", "charlie", "delta"],
            correctIndex: 0,
          }),
          // INVALID: only 3 options
          validQuestion({
            prompt: "Bad item three options total",
            options: ["alpha", "bravo", "charlie"],
          }),
          // INVALID: difficulty out of range
          validQuestion({
            prompt: "Bad item difficulty out of range",
            difficulty: 9,
          }),
          // INVALID: duplicate options
          validQuestion({
            prompt: "Bad item duplicated option text",
            options: ["alpha", "alpha", "bravo", "charlie"],
          }),
          // INVALID: empty fact blurb
          validQuestion({
            prompt: "Bad item empty fact blurb",
            factBlurb: "",
          }),
        ],
      },
      capture,
    );

    const out = await generateQuestions({
      topic: "US states",
      // @ts-expect-error — narrowing to the Pick<Anthropic,...> shape in tests
      client,
    });

    // Only the two valid items survive.
    expect(out).toHaveLength(2);
    expect(out[0]?.prompt).toMatch(/tidal coastline/);
    expect(out[1]?.prompt).toMatch(/Second valid question/);
    // Strict tuple typing held:
    expect(out[0]?.options).toHaveLength(4);
  });

  it("reports invalid schema candidates through the optional callback", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      {
        questions: [
          validQuestion(),
          // INVALID: only 3 options, but prompt is still available for tracing.
          validQuestion({
            prompt: "Bad item three options total",
            options: ["alpha", "bravo", "charlie"],
          }),
          // INVALID: no string prompt, so tracing should omit prompt.
          validQuestion({
            prompt: 42,
            difficulty: 9,
          }),
        ],
      },
      capture,
    );
    const onRejectedCandidate = vi.fn();

    const out = await generateQuestions({
      topic: "US states",
      onRejectedCandidate,
      // @ts-expect-error — narrowing to the Pick<Anthropic,...> shape in tests
      client,
    });

    expect(out).toHaveLength(1);
    expect(onRejectedCandidate).toHaveBeenCalledTimes(2);
    expect(onRejectedCandidate).toHaveBeenNthCalledWith(1, {
      index: 1,
      reason: "invalid_schema",
      prompt: "Bad item three options total",
      issues: expect.arrayContaining([expect.any(String)]),
    });
    expect(onRejectedCandidate).toHaveBeenNthCalledWith(2, {
      index: 2,
      reason: "invalid_schema",
      issues: expect.arrayContaining([expect.any(String)]),
    });
  });

  it("includes flavor and difficulty in the user prompt forwarded to Claude", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      { questions: [validQuestion()] },
      capture,
    );

    await generateQuestions({
      topic: "US states",
      flavor: ["sharper", "more local"],
      difficulty: "hard",
      // @ts-expect-error — narrowing
      client,
    });

    expect(capture).toHaveLength(1);
    const messages = capture[0]!.params.messages as Array<{
      role: string;
      content: string;
    }>;
    const userContent = messages.find((m) => m.role === "user")?.content;
    expect(userContent).toMatch(/Topic: US states/);
    expect(userContent).toMatch(/Difficulty target: hard/);
    expect(userContent).toMatch(/Flavor: sharper, more local/);
  });

  it("requests prompt caching on the system prompt (cache_control ephemeral)", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      { questions: [validQuestion()] },
      capture,
    );

    await generateQuestions({
      topic: "anything",
      // @ts-expect-error — narrowing
      client,
    });

    expect(capture).toHaveLength(1);
    const system = capture[0]!.params.system as Array<{
      type: string;
      text: string;
      cache_control?: { type: string };
    }>;
    expect(Array.isArray(system)).toBe(true);
    expect(system[0]?.cache_control).toEqual({ type: "ephemeral" });
    expect(system[0]?.text.length).toBeGreaterThan(500);
  });

  it("forces the emit_questions tool via tool_choice and ships the tool schema", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      { questions: [validQuestion()] },
      capture,
    );

    await generateQuestions({
      topic: "anything",
      // @ts-expect-error — narrowing
      client,
    });

    const params = capture[0]!.params;
    expect(params.tool_choice).toEqual({
      type: "tool",
      name: "emit_questions",
    });
    const tools = params.tools as Array<{ name: string }>;
    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe("emit_questions");
    expect(params.model).toBe(DEFAULT_MODEL);
  });

  it("disables thinking mode and omits Anthropic-only tool flags for DeepSeek compatibility", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient({ questions: [validQuestion()] }, capture);

    // @ts-expect-error — narrowing
    await generateQuestions({ topic: "anything", client });

    const params = capture[0]!.params;
    expect(params.thinking).toEqual({ type: "disabled" });
    const tools = params.tools as Array<Record<string, unknown>>;
    expect(tools[0]).not.toHaveProperty("eager_input_streaming");
  });

  it("drops the possibly cut-off last question when the reply hit max_tokens", async () => {
    const capture: MockClientCall[] = [];
    const message = {
      ...makeMessage({
        questions: [
          validQuestion({ prompt: "First complete question about a coastline?" }),
          // Parses fine but its fact note stopped mid-sentence.
          validQuestion({ prompt: "Second question that was cut off?", factBlurb: "The fact note stopped mid" }),
        ],
      }),
      stop_reason: "max_tokens" as const,
    };
    const client = {
      messages: {
        stream: vi.fn((params: Record<string, unknown>, options?: Record<string, unknown>) => {
          capture.push({ params, options });
          return makeFakeStream(message);
        }),
      },
    };

    // @ts-expect-error — narrowing
    const out = await generateQuestions({ topic: "anything", client });

    expect(out.map((q) => q.prompt)).toEqual(["First complete question about a coastline?"]);
  });

  it("respects a custom request timeout option", async () => {
    const capture: MockClientCall[] = [];
    const client = makeMockClient(
      { questions: [validQuestion()] },
      capture,
    );

    await generateQuestions({
      topic: "x",
      timeoutMs: 12_345,
      // @ts-expect-error — narrowing
      client,
    });

    expect(capture[0]!.options).toEqual({ timeout: 12_345, maxRetries: 1 });
  });

  it("throws when Claude responds without a tool_use block", async () => {
    const noToolClient = {
      messages: {
        stream: vi.fn(() =>
          makeFakeStream({
            id: "msg_test",
            type: "message" as const,
            role: "assistant" as const,
            model: DEFAULT_MODEL,
            stop_reason: "end_turn" as const,
            stop_sequence: null,
            content: [{ type: "text" as const, text: "no tool call" }],
            usage: {
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 0,
              input_tokens: 10,
              output_tokens: 5,
            },
          }),
        ),
      },
    };

    await expect(
      generateQuestions({
        topic: "x",
        // @ts-expect-error — narrowing
        client: noToolClient,
      }),
    ).rejects.toThrow(/no emit_questions tool call/);
  });

  it("throws when the tool input is missing the questions array", async () => {
    const capture: MockClientCall[] = [];
    const badShapeClient = makeMockClient({ wrongKey: [] }, capture);

    await expect(
      generateQuestions({
        topic: "x",
        // @ts-expect-error — narrowing
        client: badShapeClient,
      }),
    ).rejects.toThrow(/missing `questions` array/);
  });

  it("defaults to deepseek-flash as the writer model", () => {
    expect(DEFAULT_MODEL).toBe("deepseek-flash");
  });

  it("throws a clear Missing env: DEEPSEEK_API_KEY error when no client or key is set", async () => {
    delete process.env.DEEPSEEK_API_KEY;
    await expect(generateQuestions({ topic: "x" })).rejects.toThrow(
      /Missing env: DEEPSEEK_API_KEY/,
    );
  });

  it("reports a rising written count from streamed tool input, then the final batch size", async () => {
    const capture: MockClientCall[] = [];
    const batch = [
      validQuestion({ prompt: "First question written for the stream test?" }),
      validQuestion({ prompt: "Second question written for the stream test?" }),
      validQuestion({ prompt: "Third question written for the stream test?" }),
    ];
    // Partial-parser snapshots: the last item is still mid-write each time.
    const snapshots = [
      { questions: [{ prompt: "Fir" }] },
      { questions: [batch[0], { prompt: "Sec" }] },
      { questions: [batch[0], { prompt: "Second question wr" }] },
      { questions: [batch[0], batch[1], { prompt: "Thi" }] },
    ];
    const client = makeMockClient({ questions: batch }, capture, snapshots);
    const seen: number[] = [];

    const out = await generateQuestions({
      topic: "Streams",
      // @ts-expect-error — narrowing
      client,
      onWritten: (count) => seen.push(count),
    });

    // Only rises: 0 for the first snapshot is never reported, repeats are skipped.
    expect(seen).toEqual([1, 2, 3]);
    expect(out).toHaveLength(3);
    expect(out.map((q) => q.prompt)).toEqual(batch.map((q) => q.prompt));
    expect(capture[0]!.params.tool_choice).toEqual({
      type: "tool",
      name: "emit_questions",
    });
  });

  it("returns the same result when no onWritten listener is given", async () => {
    const capture: MockClientCall[] = [];
    const batch = [validQuestion()];
    const client = makeMockClient({ questions: batch }, capture, [
      { questions: [batch[0], { prompt: "x" }] },
    ]);
    const out = await generateQuestions({
      topic: "Quiet",
      // @ts-expect-error — narrowing
      client,
    });
    expect(out).toHaveLength(1);
  });

  it("aborts a silent stream after timeoutMs (idle guard) and fails like a timeout", async () => {
    const streams: ReturnType<typeof makeFakeStream>[] = [];
    const client = {
      messages: {
        stream: vi.fn(() => {
          const s = makeFakeStream(makeMessage({ questions: [] }), [], true);
          streams.push(s);
          return s;
        }),
      },
    };
    await expect(
      generateQuestions({
        topic: "Silent",
        timeoutMs: 20,
        retryDelayMs: 0,
        // @ts-expect-error — narrowing
        client,
      }),
    ).rejects.toThrow(/timed out.*idle/i);
    // One retry of our own after the idle abort, then it gives up.
    expect(streams).toHaveLength(2);
    for (const s of streams) expect(s.abort).toHaveBeenCalledTimes(1);
  });

  it("leaves a stalled connection to the SDK's own timeout and retries", async () => {
    const stream = makeFakeStream(makeMessage({ questions: [] }), [], true, {
      connect: false,
    });
    const client = {
      messages: { stream: vi.fn(() => stream) },
    };
    const pending = generateQuestions({
      topic: "No headers yet",
      timeoutMs: 20,
      // @ts-expect-error — narrowing
      client,
    });
    pending.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 80));
    // Our guard never fired: aborting here would cancel the SDK's retries.
    expect(stream.abort).not.toHaveBeenCalled();
    stream.abort(); // tidy up the pending fake
  });

  it("keeps a slow but steady stream alive (every event re-arms the guard)", async () => {
    const listeners = new Map<string, Listener[]>();
    const emit = (event: string, ...args: unknown[]) => {
      for (const fn of listeners.get(event) ?? []) fn(...args);
    };
    const message = makeMessage({ questions: [validQuestion()] });
    const stream = {
      on: vi.fn((event: string, fn: Listener) => {
        listeners.set(event, [...(listeners.get(event) ?? []), fn]);
        return undefined;
      }),
      abort: vi.fn(),
      finalMessage: vi.fn(async () => {
        emit("connect");
        // 8 events 10ms apart = 80ms total, well past the 25ms guard.
        for (let i = 0; i < 8; i++) {
          await new Promise((resolve) => setTimeout(resolve, 10));
          emit("streamEvent", { type: "content_block_delta" }, {});
        }
        return message;
      }),
    };
    const client = {
      messages: { stream: vi.fn(() => stream) },
    };
    const out = await generateQuestions({
      topic: "Steady",
      timeoutMs: 25,
      // @ts-expect-error — narrowing
      client,
    });
    expect(stream.abort).not.toHaveBeenCalled();
    expect(out).toHaveLength(1);
  });
});
