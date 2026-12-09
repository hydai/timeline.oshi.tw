import { createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RecapDeck from "@/app/components/recap/RecapDeck";
import { cardViews } from "@/lib/recap/views/labels";
import { monthDocument, recapContext } from "../fixtures/recap";

// A deck holds every card of a recap and re-renders each time the card in view changes (the counter, the dots and the button
// are its state). A card's body is a pure function of its view, so the cards that did not change must not be drawn again:
// the rhythm and the calendar cards hold their own state and draw hundreds of cells, which a swipe would otherwise redraw
// eleven times over. Two bodies are counted here, the totals card (before the one in view) and the rhythm card (after it).

const draws = vi.hoisted(() => ({ totals: 0, rhythm: 0 }));

vi.mock("@/app/components/recap/cards/TotalsCard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/recap/cards/TotalsCard")>();
  return {
    ...actual,
    TotalsCard: (props: ComponentProps<typeof actual.TotalsCard>) => {
      draws.totals += 1;
      return createElement(actual.TotalsCard, props);
    },
  };
});

vi.mock("@/app/components/recap/cards/RhythmCard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/recap/cards/RhythmCard")>();
  return {
    ...actual,
    RhythmCard: (props: ComponentProps<typeof actual.RhythmCard>) => {
      draws.rhythm += 1;
      return createElement(actual.RhythmCard, props);
    },
  };
});

/** The height of the visible part of an iPhone's Safari, which the deck's scroller is given (UI §5.2), and so one card. */
const CARD = 660;

beforeEach(() => {
  draws.totals = 0;
  draws.rhythm = 0;
  // The deck opens on the card that the address names, and a scroll of the test before this one wrote its card there.
  window.history.replaceState(null, "", "/recap/2026/mina");
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.getAttribute("data-testid") === "recap-scroller" ? CARD : 0;
  });
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy or its stubs to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(errors).toEqual([]);
});

function scrollToCard(card: number) {
  const scroller = screen.getByTestId("recap-scroller");
  scroller.scrollTop = card * CARD;
  fireEvent.scroll(scroller);
}

describe("the deck's card bodies", () => {
  it("draws each body once, and none again when the deck moves to another card", () => {
    const ctx = recapContext();
    render(<RecapDeck ctx={ctx} views={cardViews(ctx)} />);
    expect(draws).toEqual({ totals: 1, rhythm: 1 });
    scrollToCard(2);
    // The deck did move (its counter is state of its own), and still no card's body was drawn again.
    expect(screen.getByText("3 / 12")).toBeInTheDocument();
    scrollToCard(1);
    expect(screen.getByText("2 / 12")).toBeInTheDocument();
    scrollToCard(3);
    expect(screen.getByText("4 / 12")).toBeInTheDocument();
    expect(draws).toEqual({ totals: 1, rhythm: 1 });
  });

  it("draws a body again when its view is another one, which memoizing must not hide", () => {
    const ctx = recapContext();
    const { rerender } = render(<RecapDeck ctx={ctx} views={cardViews(ctx)} />);
    expect(draws).toEqual({ totals: 1, rhythm: 1 });
    const month = recapContext(monthDocument());
    rerender(<RecapDeck ctx={month} views={cardViews(month)} />);
    // A month has no rhythm card: its totals card is drawn again for the other document, and its deck has no rhythm card.
    expect(draws).toEqual({ totals: 2, rhythm: 1 });
    expect(screen.queryByRole("region", { name: "作息" })).toBeNull();
  });
});
