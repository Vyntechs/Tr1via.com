import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { HostGenTopicEntry } from "@/components/host/gen";
import type { IdeaCard } from "@/lib/host/pickTopicIdeas";
import type { TopicHistoryEntry } from "@/lib/host/topicHistory";

function setPhone(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: phone && query.includes("max-width"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

const SHARKS: TopicHistoryEntry = {
  name: "Sharks",
  topic: "Sharks",
  keys: ["shark"],
  runs: [
    { date: "Sep 16", playedAt: "2026-09-16T23:00:00Z", percentRight: 58 },
    { date: "Jun 17", playedAt: "2026-06-17T23:00:00Z", percentRight: 61 },
  ],
};

function card(n: number, over: Partial<IdeaCard> = {}): IdeaCard {
  return {
    key: `k${n}`,
    name: `Idea ${n}`,
    topic: `Idea ${n}, include things ${n}`,
    hook: `Hook ${n}`,
    lane: "everyday",
    tag: { kind: "lane", label: "Everyday" },
    bringBack: false,
    ...over,
  };
}

const MAVERICKS = card(0, {
  key: "mav",
  name: "Mavericks",
  topic: "Mavericks, include the Dallas Mavericks, cattle and Mav Mix",
  hook: "Two meanings.",
  lane: "double",
  tag: { kind: "lane", label: "Double meaning" },
});

beforeEach(() => {
  window.sessionStorage.clear();
  setPhone(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("HostGenTopicEntry · repeat heads-up", () => {
  it("shows a soft heads-up with a link, never disables submit, and clears when she types something else", () => {
    render(
      <HostGenTopicEntry
        themeKey="house"
        initialTopic="sharks"
        history={[SHARKS]}
        topicsHref="/host/topics"
      />,
    );
    const note = screen.getByTestId("topic-heads-up");
    expect(note).toHaveTextContent("You ran Sharks on Jun 17 and Sep 16.");
    expect(note).toHaveTextContent("You can still use it. The app writes new questions each time.");
    expect(screen.getByRole("link", { name: "See all your topics" })).toHaveAttribute("href", "/host/topics");
    expect(screen.getByRole("button", { name: /pull 20 questions/i })).toBeEnabled();
    fireEvent.change(screen.getByPlaceholderText("Pixar Movies"), { target: { value: "Tacos" } });
    expect(screen.queryByTestId("topic-heads-up")).not.toBeInTheDocument();
  });

  it("shows no heads-up with no history", () => {
    render(<HostGenTopicEntry themeKey="house" initialTopic="sharks" />);
    expect(screen.queryByTestId("topic-heads-up")).not.toBeInTheDocument();
  });

  it("chips header links to all topics only when there are chips", () => {
    const { rerender } = render(
      <HostGenTopicEntry themeKey="house" topicsHref="/host/topics" recent={[{ name: "Frogs", date: "Sep 23" }]} />,
    );
    expect(screen.getByRole("link", { name: "All topics you've used" })).toHaveAttribute("href", "/host/topics");
    rerender(<HostGenTopicEntry themeKey="house" topicsHref="/host/topics" recent={[]} />);
    expect(screen.queryByRole("link", { name: "All topics you've used" })).not.toBeInTheDocument();
  });
});

describe("HostGenTopicEntry · idea cards", () => {
  const eight = Array.from({ length: 8 }, (_, i) => card(i + 1));

  it("shows 6 at a time and More ideas pages through, wrapping to the start", () => {
    render(<HostGenTopicEntry themeKey="house" ideas={eight} />);
    expect(screen.getByText("IDEAS FOR THIS WEEK")).toBeInTheDocument();
    expect(screen.getByText("Tap one to use it")).toBeInTheDocument();
    const names = () => screen.getAllByTestId("topic-idea-card").map((c) => c.querySelector("[data-idea-name]")?.textContent);
    expect(names()).toEqual(["Idea 1", "Idea 2", "Idea 3", "Idea 4", "Idea 5", "Idea 6"]);
    fireEvent.click(screen.getByTestId("topic-ideas-more"));
    expect(names()).toEqual(["Idea 7", "Idea 8"]);
    fireEvent.click(screen.getByTestId("topic-ideas-more"));
    expect(names()).toEqual(["Idea 1", "Idea 2", "Idea 3", "Idea 4", "Idea 5", "Idea 6"]);
  });

  it("has no More ideas with 6 or fewer, and no section at all with none", () => {
    const { rerender } = render(<HostGenTopicEntry themeKey="house" ideas={eight.slice(0, 6)} />);
    expect(screen.queryByTestId("topic-ideas-more")).not.toBeInTheDocument();
    rerender(<HostGenTopicEntry themeKey="house" ideas={[]} />);
    expect(screen.queryByText("IDEAS FOR THIS WEEK")).not.toBeInTheDocument();
    expect(screen.queryByTestId("topic-ideas-toggle")).not.toBeInTheDocument();
  });

  it("tapping a card fills the box, marks it Picked, shows what it covers, and submits name + fuller topic", () => {
    const onSubmit = vi.fn();
    render(<HostGenTopicEntry themeKey="house" ideas={[MAVERICKS, ...eight]} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
    expect(screen.getByPlaceholderText("Pixar Movies")).toHaveValue("Mavericks");
    const picked = screen.getByRole("button", { name: /Mavericks/ });
    expect(picked).toHaveAttribute("aria-pressed", "true");
    expect(picked).toHaveTextContent("Picked");
    expect(screen.getByText("Questions on: Mavericks, including the Dallas Mavericks, cattle and Mav Mix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /pull 20 questions/i }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Mavericks",
      topic: "Mavericks, include the Dallas Mavericks, cattle and Mav Mix",
      difficulty: "normal",
      flavor: [],
    });
  });

  it("typing one more character un-picks it and sends the typed text for both", () => {
    const onSubmit = vi.fn();
    render(<HostGenTopicEntry themeKey="house" ideas={[MAVERICKS]} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
    fireEvent.change(screen.getByPlaceholderText("Pixar Movies"), { target: { value: "Mavericks!" } });
    expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mavericks/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: /pull 20 questions/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Mavericks!", topic: "Mavericks!" }));
  });

  it("a picked bring-back card shows no heads-up, but typing the same name by hand does", () => {
    const back = card(9, {
      key: "back",
      name: "Sharks",
      topic: "Sharks",
      lane: "back",
      bringBack: true,
      tag: { kind: "back", label: "Bring back · last run Sep 16" },
    });
    render(<HostGenTopicEntry themeKey="house" ideas={[back]} history={[SHARKS]} />);
    fireEvent.click(screen.getByRole("button", { name: /Sharks/ }));
    expect(screen.getByPlaceholderText("Pixar Movies")).toHaveValue("Sharks");
    expect(screen.queryByTestId("topic-heads-up")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Pixar Movies"), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText("Pixar Movies"), { target: { value: "Sharks" } });
    expect(screen.getByTestId("topic-heads-up")).toBeInTheDocument();
  });
});

describe("HostGenTopicEntry · phone fold", () => {
  const ideas = [MAVERICKS, card(1), card(2)];

  it("folds the cards behind a toggle; picking a card closes it and scrolls up", () => {
    setPhone(true);
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    render(<HostGenTopicEntry themeKey="house" ideas={ideas} />);
    const toggle = screen.getByTestId("topic-ideas-toggle");
    expect(toggle).toHaveTextContent("Ideas for this week");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryAllByTestId("topic-idea-card")).toHaveLength(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("Hide ideas");
    expect(screen.getAllByTestId("topic-idea-card")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
    expect(screen.getByPlaceholderText("Pixar Movies")).toHaveValue("Mavericks");
    expect(screen.queryAllByTestId("topic-idea-card")).toHaveLength(0);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("desktop has no toggle and shows the cards", () => {
    render(<HostGenTopicEntry themeKey="house" ideas={ideas} />);
    expect(screen.queryByTestId("topic-ideas-toggle")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("topic-idea-card")).toHaveLength(3);
  });

  describe("with a draftKey", () => {
    const input = () => screen.getByPlaceholderText("Pixar Movies");
    const submit = () => fireEvent.click(screen.getByRole("button", { name: /pull 20 questions/i }));

    it("keeps a picked idea after the screen is left and reopened", async () => {
      const onSubmit = vi.fn();
      const props = { themeKey: "house" as const, ideas: [MAVERICKS], draftKey: "draft1", onSubmit };
      const first = render(<HostGenTopicEntry {...props} />);
      fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
      first.unmount();
      render(<HostGenTopicEntry {...props} />);
      await waitFor(() => expect(input()).toHaveValue("Mavericks"));
      expect(screen.getByRole("button", { name: /Mavericks/ })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText(/Questions on:/)).toBeInTheDocument();
      submit();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Mavericks", topic: MAVERICKS.topic }));
    });

    it("the first render never reads storage, so server and client HTML match", () => {
      window.sessionStorage.setItem("draft0", "sharks");
      window.sessionStorage.setItem("draft0:idea", "mav");
      const html = renderToString(
        <HostGenTopicEntry
          themeKey="house"
          ideas={[{ ...MAVERICKS, name: "sharks" }]}
          history={[SHARKS]}
          draftKey="draft0"
        />,
      );
      expect(html).not.toContain("You ran Sharks");
      expect(html).not.toContain("Picked");
      expect(html).not.toContain("Questions on:");
    });

    it("ignores a restored key that is not in the ideas", async () => {
      const onSubmit = vi.fn();
      window.sessionStorage.setItem("draft2", "Mavericks");
      window.sessionStorage.setItem("draft2:idea", "gone");
      render(<HostGenTopicEntry themeKey="house" ideas={[MAVERICKS]} draftKey="draft2" onSubmit={onSubmit} />);
      await waitFor(() => expect(input()).toHaveValue("Mavericks"));
      expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
      submit();
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Mavericks", topic: "Mavericks" }));
    });

    it("does not restore a pick whose text was edited", async () => {
      window.sessionStorage.setItem("draft3", "Mavericks!");
      window.sessionStorage.setItem("draft3:idea", "mav");
      render(<HostGenTopicEntry themeKey="house" ideas={[MAVERICKS]} draftKey="draft3" />);
      await waitFor(() => expect(input()).toHaveValue("Mavericks!"));
      expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
    });

    it("typing a trailing space keeps it picked, and real edits un-pick for good", async () => {
      const props = { themeKey: "house" as const, ideas: [MAVERICKS], draftKey: "draft4" };
      const first = render(<HostGenTopicEntry {...props} />);
      fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
      fireEvent.change(input(), { target: { value: "Mavericks " } });
      expect(screen.getByText(/Questions on:/)).toBeInTheDocument();
      fireEvent.change(input(), { target: { value: "Mavericks!" } });
      expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
      fireEvent.change(input(), { target: { value: "Mavericks" } });
      expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
      first.unmount();
      render(<HostGenTopicEntry {...props} />);
      await waitFor(() => expect(input()).toHaveValue("Mavericks"));
      expect(screen.queryByText(/Questions on:/)).not.toBeInTheDocument();
    });
  });
});
