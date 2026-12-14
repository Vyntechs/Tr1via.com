import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HostSetupTopicClient } from "@/app/host/setup/[nightId]/topic/HostSetupTopicClient";
import type { IdeaCard } from "@/lib/host/pickTopicIdeas";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));

const MAV: IdeaCard = {
  key: "mav",
  name: "Mavericks",
  topic: "Mavericks, include the Dallas Mavericks, cattle and Mav Mix",
  hook: "Two meanings.",
  lane: "double",
  tag: { kind: "lane", label: "Double meaning" },
  bringBack: false,
};

function stubFetch() {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ category: { id: "cat-1" } }), { status: 200 }))
    .mockResolvedValueOnce(new Response("{}", { status: 202 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderIt() {
  return render(
    <HostSetupTopicClient
      nightId="night-1"
      gameId="game-1"
      gameNo={1}
      position={2}
      themeKey="july"
      ideas={[MAV]}
      history={[]}
      topicsHref="/host/topics"
    />,
  );
}

beforeEach(() => {
  replace.mockReset();
  window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("HostSetupTopicClient · idea cards", () => {
  it("an untouched idea posts its board name and fuller topic separately", async () => {
    const fetchMock = stubFetch();
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /Mavericks/ }));
    fireEvent.click(screen.getByRole("button", { name: /pull 20 questions/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/categories",
      expect.objectContaining({
        body: JSON.stringify({ gameId: "game-1", name: "Mavericks", topic: MAV.topic, position: 2 }),
      }),
    );
  });

  it("typed text posts the same words as name and topic", async () => {
    const fetchMock = stubFetch();
    renderIt();
    fireEvent.change(screen.getByPlaceholderText("Pixar Movies"), { target: { value: "Tacos" } });
    fireEvent.click(screen.getByRole("button", { name: /pull 20 questions/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/categories",
      expect.objectContaining({
        body: JSON.stringify({ gameId: "game-1", name: "Tacos", topic: "Tacos", position: 2 }),
      }),
    );
  });
});
