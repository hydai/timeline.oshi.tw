import "../next-navigation";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import DeckTrial from "@/app/recap/trial/deck/DeckTrial";

// The fixture deck, where the cards are put next to their mockups before there is any real data: the deck of the fictional 汐月ミナ's
// November, or of her year with ?doc=year, ?doc=year-edge (the year at its edges) or ?doc=year-debut, in the palette of ?palette=. Release 2's
// Task 17 deletes it.

// The fonts of the page come from next/font, whose loaders only the build can run.
vi.mock("@/app/components/recap/fonts", () => ({ RECAP_FONT_VARIABLES: "huninn-variable nunito-variable" }));

const MONTH_LABELS = ["封面", "猜猜看", "直播時數", "集點卡", "最長的一場", "深夜", "第一場和最後一場", "紀念章", "收藏卡"];
const YEAR_COUNT = 14;
/** The year at its edges: the year's, without the two cards of the records card, which its VTuber hid. */
const YEAR_EDGE_LABELS = [
  "封面", "猜猜看", "直播時數", "作息", "集點冊", "第一場和最後一場", "招牌節目", "YouTube 和 Twitch", "里程碑", "型態", "成就", "收藏卡",
];
/** The debut year: the year's, without the platforms and archetype cards, which a debut year has no data for. */
const YEAR_DEBUT_LABELS = [
  "封面", "猜猜看", "直播時數", "作息", "集點冊", "最長的一場", "深夜", "第一場和最後一場", "招牌節目", "里程碑", "成就", "收藏卡",
];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  cleanup();
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

/** The trial page at `query`, and the element that holds the page's fonts, type and palette. */
function renderTrial(query = "") {
  window.history.replaceState(null, "", `/recap/trial/deck${query}`);
  const { container } = render(<DeckTrial />);
  return container.firstElementChild as HTMLElement;
}

const labelsOf = () => screen.getAllByRole("region").map((section) => section.getAttribute("aria-label"));

describe("the fixture deck", () => {
  it("is a month of the fictional 汐月ミナ by default, in the viewer's own root: the fonts, the type and the palette", () => {
    const root = renderTrial();
    expect(labelsOf()).toEqual(MONTH_LABELS);
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
    expect(root).toHaveClass("recap-type", "huninn-variable", "nunito-variable");
    expect(root).toContainElement(screen.getByRole("main"));
    expect(screen.getByRole("main").closest(".recap-surface-light")).not.toBeNull();
  });

  it("is her year with ?doc=year", () => {
    renderTrial("?doc=year");
    expect(labelsOf()).toHaveLength(YEAR_COUNT);
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
  });

  // Both decks are twelve cards, and they are not the same twelve: the year at its edges has no records cards, the debut year no platforms
  // and no archetype card.
  it("shows the year's edge and debut decks", () => {
    renderTrial("?doc=year-edge");
    expect(labelsOf()).toEqual(YEAR_EDGE_LABELS);
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
    cleanup();

    renderTrial("?doc=year-debut");
    expect(labelsOf()).toEqual(YEAR_DEBUT_LABELS);
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
  });

  it("is a month for any other ?doc=", () => {
    renderTrial("?doc=nothing");
    expect(labelsOf()).toEqual(MONTH_LABELS);
  });

  // Every hex is written out by hand from what Task 2's palette maths gives for the colour that the mockups are drawn in, #6A58E0.
  it("is in the palette of the mockups, a violet, by default", () => {
    const root = renderTrial();
    expect(root.style.getPropertyValue("--recap-base")).toBe("#715DEF");
    expect(root.style.getPropertyValue("--recap-light")).toBe("#F0F1FF");
    expect(root.style.getPropertyValue("--recap-ink")).toBe("#271E5F");
  });

  it.each([
    ["violet", "#715DEF", "#FFFFFF"],
    ["default", "#D33086", "#FFFFFF"],
    ["bright", "#EAC93E", "#292100"],
    ["pastel", "#F1B6DC", "#391A30"],
  ])("is in the %s palette with ?palette=%s", (name, base, onBase) => {
    const root = renderTrial(`?palette=${name}`);
    expect(root.style.getPropertyValue("--recap-base")).toBe(base);
    expect(root.style.getPropertyValue("--recap-on-base")).toBe(onBase);
  });

  it("is in the violet palette for a palette it does not know", () => {
    const root = renderTrial("?palette=nope");
    expect(root.style.getPropertyValue("--recap-base")).toBe("#715DEF");
  });

  it("takes the palette and the document together", () => {
    const root = renderTrial("?palette=bright&doc=year");
    expect(labelsOf()).toHaveLength(YEAR_COUNT);
    expect(root.style.getPropertyValue("--recap-base")).toBe("#EAC93E");
  });

  // The deck writes its own recap's address (`/recap/2026/mina#totals`) as it moves from card to card, and Next's router follows the
  // History API, so a page that kept reading `useSearchParams` lost ?palette= and ?doc= at the first scroll and became the default
  // month. Which document and which palette the page was opened with is read once.
  it("stays in the document and the palette it was opened with when the deck rewrites the address", () => {
    const root = renderTrial("?palette=bright&doc=year");
    act(() => window.history.replaceState(null, "", "/recap/2026/mina#totals"));
    expect(labelsOf()).toHaveLength(YEAR_COUNT);
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    expect(root.style.getPropertyValue("--recap-base")).toBe("#EAC93E");
  });

  // What the server sends has no address to read, and a first render in the browser that read one would not match it: `next dev`
  // sends the default deck, and React keeps what the server sent where the attributes differ, the palette's among them.
  it("is nothing until it has mounted, so that the first render in the browser is the one the server sent", () => {
    window.history.replaceState(null, "", "/recap/trial/deck?palette=bright&doc=year");
    expect(renderToString(<DeckTrial />)).toBe("");
  });
});
