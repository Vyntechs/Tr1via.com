import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HostTopicHistory } from "@/components/host/HostTopicHistory";
import type { TopicHistoryEntry } from "@/lib/host/topicHistory";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false, media: "", onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const entries: TopicHistoryEntry[] = [
  {
    name: "Sharks", topic: "Shark facts", keys: ["shark", "great white"],
    runs: [
      { date: "Sep 16", playedAt: "2026-09-16T00:00:00Z", percentRight: 58 },
      { date: "Jun 17", playedAt: "2026-06-17T00:00:00Z", percentRight: 64 },
    ],
  },
  {
    name: "Pizza", topic: "Pizza", keys: ["pizza"],
    runs: [{ date: "Oct 21", playedAt: "2025-10-21T00:00:00Z", percentRight: null }],
  },
  {
    name: "The Office", topic: "The Office", keys: ["the office"],
    runs: [{ date: "Jan 5", playedAt: "2025-01-05T00:00:00Z", percentRight: 70 }],
  },
];

describe("HostTopicHistory", () => {
  it("lists entries in the given order with meta, badge and count", () => {
    render(<HostTopicHistory themeKey="house" entries={entries} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Sharks");
    expect(rows[0].textContent).toContain("Sep 16 · 58% right · Jun 17 · 64% right");
    expect(rows[0].textContent).toContain("Ran 2×");
    expect(rows[1].textContent).toContain("Pizza");
    expect(rows[1].textContent).toContain("Oct 21");
    expect(rows[1].textContent).not.toContain("%");
    expect(rows[1].textContent).not.toContain("Ran");
    expect(rows[2].textContent).toContain("The Office");
    expect(screen.getByText("3 topics. 1 ran more than once.")).toBeDefined();
    expect(screen.getByText("Topics you've used")).toBeDefined();
  });

  it("filters by name and by a past typed topic key", () => {
    render(<HostTopicHistory themeKey="house" entries={entries} />);
    const box = screen.getByLabelText("Search your topics");
    fireEvent.change(box, { target: { value: "shark" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("1 topic matches")).toBeDefined();
    fireEvent.change(box, { target: { value: "great white" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("Sharks");
  });

  it("shows the no-match state and Clear search restores rows", () => {
    render(<HostTopicHistory themeKey="house" entries={entries} />);
    fireEvent.change(screen.getByLabelText("Search your topics"), { target: { value: "zzz" } });
    expect(screen.getByText("No topics match “zzz”.")).toBeDefined();
    expect(screen.getByText("If the spelling is right, you haven't run it yet.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("shows the empty state without a search box", () => {
    render(<HostTopicHistory themeKey="house" entries={[]} />);
    expect(screen.getByText("No topics yet.")).toBeDefined();
    expect(screen.getByText("They show up here after your first night.")).toBeDefined();
    expect(screen.queryByLabelText("Search your topics")).toBeNull();
  });

  it("Back links to /host", () => {
    render(<HostTopicHistory themeKey="house" entries={entries} />);
    expect(screen.getByRole("link", { name: /back/i }).getAttribute("href")).toBe("/host");
  });
});
