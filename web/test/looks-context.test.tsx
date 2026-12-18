import "./next-navigation";
import { useContext, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { LooksContext, useChannelPalette } from "@/app/components/LooksContext";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import TimelinePage from "@/app/components/TimelinePage";
import { NO_LOOKS, type TimelineLooks } from "@/lib/channel-looks";
import { BRIGHT, PASTEL } from "./fixtures/timeline";
import { stubFetch } from "./recap/fetch-stub";

// How a card is given its VTuber's palette: the page puts the looks that the build handed it in a context, and a card asks the context for the
// palette of its channel. No card reads the context yet, so the page's header is replaced here by a probe that does what a card will do: it asks
// for the palettes of two channels, c01 and c02, and keeps the looks that it finds in the context.
const seen = vi.hoisted(() => ({ looks: [] as unknown[] }));
vi.mock("@/app/components/Header", async () => {
  const { LooksContext, useChannelPalette } = await import("@/app/components/LooksContext");
  const { createElement, useContext } = await import("react");
  return {
    default: () => {
      seen.looks.push(useContext(LooksContext));
      return createElement("p", { "data-testid": "probe" }, `${useChannelPalette("c01").base} ${useChannelPalette("c02").base}`);
    },
  };
});

// A page asks the data host for its snapshot and its indexes as soon as it is drawn, so `fetch` is a stand-in that answers each of them with a 404, as
// the data host does for what it does not have: no test asks anyone. The navigation stand-in of the tests spies on the history again before each
// test. Both stand-ins must be told to undo after each.
beforeEach(() => {
  stubFetch({});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const looks = (palettes: TimelineLooks["palettes"]): TimelineLooks => ({ names: {}, palettes, font: null });
/** Lets the reads that the page started when it was drawn come back, and what it does with their answers, before the test goes on: its updates are then made in `act`, as React asks. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe("useChannelPalette", () => {
  const within = (value: TimelineLooks) => ({
    wrapper: ({ children }: { children: ReactNode }) => <LooksContext.Provider value={value}>{children}</LooksContext.Provider>,
  });

  it("hands a card the palette that the build listed for its VTuber", () => {
    const { result } = renderHook(() => useChannelPalette("c01"), within(looks({ c01: BRIGHT, c02: PASTEL })));
    expect(result.current).toBe(BRIGHT);
  });

  it("hands a card the neutral palette when the build listed none for its VTuber", () => {
    const { result } = renderHook(() => useChannelPalette("c03"), within(looks({ c01: BRIGHT })));
    expect(result.current).toBe(NEUTRAL_PALETTE);
  });

  it("hands the neutral palette to a card in no page at all", () => {
    expect(renderHook(() => useChannelPalette("c01")).result.current).toBe(NEUTRAL_PALETTE);
    expect(renderHook(() => useContext(LooksContext)).result.current).toBe(NO_LOOKS);
  });
});

describe("the page's context", () => {
  it("gives what is drawn in the page the palettes that the build listed, and the neutral one to a VTuber it did not", async () => {
    render(<TimelinePage looks={looks({ c01: BRIGHT })} />);
    await settle();
    expect(screen.getByTestId("probe")).toHaveTextContent(`${BRIGHT.base} ${NEUTRAL_PALETTE.base}`);
  });

  it("gives every VTuber the neutral palette to a page that was handed no looks", async () => {
    render(<TimelinePage />);
    await settle();
    expect(screen.getByTestId("probe")).toHaveTextContent(`${NEUTRAL_PALETTE.base} ${NEUTRAL_PALETTE.base}`);
  });

  // The archive month is asked for again when the names change, so the looks must be the object the page was handed, and not a copy made at each
  // render: a page that is drawn again, because the clock ticked or a snapshot came, must not make the month come twice.
  it("gives the looks it was handed, as that same object, however often the page is drawn again", async () => {
    seen.looks.length = 0;
    const handed = looks({ c01: BRIGHT });
    const view = render(<TimelinePage looks={handed} />);
    view.rerender(<TimelinePage looks={handed} />);
    view.rerender(<TimelinePage looks={handed} name="c01" />);
    await settle();
    expect(seen.looks.length).toBeGreaterThanOrEqual(3);
    expect(seen.looks.every((value) => value === handed)).toBe(true);

    seen.looks.length = 0;
    const bare = render(<TimelinePage />);
    bare.rerender(<TimelinePage />);
    await settle();
    expect(seen.looks.every((value) => value === NO_LOOKS)).toBe(true);
  });
});
