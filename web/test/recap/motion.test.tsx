import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { CountUp } from "@/app/components/recap/CountUp";
import {
  BOOK_ROW_MS,
  COUNT_UP_MS,
  POP_MS,
  POP_STAGGER_MS,
  STAMP_MS,
  bookRowDelays,
  easeOutCubic,
  popDelays,
  stampDelays,
  useMotionAllowed,
  useMotionPhase,
} from "@/app/components/recap/motion";
import { GLOBALS_CSS, declarationsOf } from "./css";

// The three motions of the redrawn cards (spec §10): a number that counts up, stamps and a pop. A motion plays on a page, once, when
// 60% of its card is in view, and never under reduced motion; these are the pieces that make that possible. jsdom has no matchMedia,
// no IntersectionObserver and no layout, so each test says what the browser would.

afterEach(() => {
  // The cards go first: what they undo when they go (an observer, a frame) is undone through the stubs that are still in place.
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const NO_PREFERENCE = "(prefers-reduced-motion: no-preference)";

/**
 * The reader's setting, as `matchMedia` answers for it: motion is wanted while `allowed`. It answers only for the query that the
 * hook should ask, so that a hook that asked the other way round (`reduce`) would find motion wanted where it is not.
 * `change` is the reader flipping the setting while the page is open.
 */
function stubSetting(allowed: boolean) {
  let matches = allowed;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === NO_PREFERENCE && matches;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    listeners,
    change(next: boolean) {
      matches = next;
      act(() => listeners.forEach((listener) => listener()));
    },
  };
}

/** The height of the viewport that the observers report on: the visible part of a phone's browser. */
const VIEWPORT = 700;

/** An IntersectionObserver that remembers what it was asked and who it watches, and reports what the test says is in view. */
class FakeObserver {
  static made: FakeObserver[] = [];
  readonly watched: Element[] = [];
  disconnected = false;

  constructor(private readonly callback: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) {
    FakeObserver.made.push(this);
  }

  observe(element: Element) {
    this.watched.push(element);
  }

  unobserve() {}

  disconnect() {
    this.disconnected = true;
  }

  /**
   * The report that a browser makes when the share of the element in view crosses a threshold, and when it first watches one. `shown` is
   * the height of the part of the element that is in view, and `viewport` the height of the viewport, or null where the browser cannot
   * say (a frame of another origin). Unless the test says otherwise the element is as tall as the viewport, so that `ratio` of it shows.
   */
  see(ratio: number, { shown = ratio * VIEWPORT, viewport = VIEWPORT }: { shown?: number; viewport?: number | null } = {}) {
    const entries = this.watched.map(
      (target) =>
        ({
          target,
          intersectionRatio: ratio,
          isIntersecting: ratio > 0,
          intersectionRect: { height: shown },
          rootBounds: viewport === null ? null : { height: viewport },
        }) as IntersectionObserverEntry,
    );
    act(() => this.callback(entries, this as unknown as IntersectionObserver));
  }

  /** A report on each watched element from what `geometry` says of it: its share in view, the height of that part, and the viewport's. */
  report(geometry: (target: Element) => { ratio: number; shown: number; viewport: number }) {
    const entries = this.watched.map((target) => {
      const { ratio, shown, viewport } = geometry(target);
      return {
        target,
        intersectionRatio: ratio,
        isIntersecting: ratio > 0,
        intersectionRect: { height: shown },
        rootBounds: { height: viewport },
      } as IntersectionObserverEntry;
    });
    act(() => this.callback(entries, this as unknown as IntersectionObserver));
  }

  /** A report that carries nothing but the ratio, which is all that a hand-made stub gives. */
  seeOnlyTheRatio(ratio: number) {
    const entries = this.watched.map((target) => ({ target, intersectionRatio: ratio }) as IntersectionObserverEntry);
    act(() => this.callback(entries, this as unknown as IntersectionObserver));
  }
}

/** Puts the fake in place of the page's IntersectionObserver, and gives the observers that the page makes, in the order it makes them. */
function stubObserver() {
  FakeObserver.made = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return FakeObserver.made;
}

/** A card as the redrawn ones use the hook: the ref on its root, and the phase where the stylesheet reads it, `data-motion`. */
function Card({ enabled = true }: { enabled?: boolean }) {
  const [ref, phase] = useMotionPhase<HTMLElement>(enabled);
  return <section ref={ref} data-testid="card" data-motion={phase} />;
}

const phaseOf = () => screen.getByTestId("card").getAttribute("data-motion");

function Allowed() {
  return <output>{useMotionAllowed() ? "yes" : "no"}</output>;
}

const answer = () => screen.getByRole("status").textContent;

describe("the durations of the spec", () => {
  it("count to the number in 800 ms, land a stamp in 180 ms, pop in 400 ms and start the next medal 80 ms later", () => {
    expect([COUNT_UP_MS, STAMP_MS, POP_MS, POP_STAGGER_MS]).toEqual([800, 180, 400, 80]);
  });
});

describe("useMotionAllowed", () => {
  it("follows the reader's setting, also while the page is open", () => {
    const setting = stubSetting(true);
    render(<Allowed />);
    expect(answer()).toBe("yes");
    setting.change(false);
    expect(answer()).toBe("no");
    setting.change(true);
    expect(answer()).toBe("yes");
    cleanup();
    expect(setting.listeners.size).toBe(0);
  });

  it("says no where there is no matchMedia, which is jsdom and an old browser", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Allowed />);
    expect(answer()).toBe("no");
  });
});

describe("useMotionPhase", () => {
  it("is still without matchMedia, under reduced motion, and when not enabled", () => {
    const observers = stubObserver();

    vi.stubGlobal("matchMedia", undefined);
    render(<Card />);
    expect(phaseOf()).toBe("still");
    cleanup();

    stubSetting(false);
    render(<Card />);
    expect(phaseOf()).toBe("still");
    cleanup();

    // A share image draws the card with its motion off, whatever the reader's setting.
    stubSetting(true);
    render(<Card enabled={false} />);
    expect(phaseOf()).toBe("still");

    // A card that stays still is not watched either.
    expect(observers).toHaveLength(0);
  });

  it("waits until 60% of the element is in view, then plays, and keeps playing after it leaves", () => {
    stubSetting(true);
    const observers = stubObserver();
    render(<Card />);
    expect(phaseOf()).toBe("pending");

    expect(observers).toHaveLength(1);
    const [observer] = observers;
    // The browser reports at every 5%, and 60% is one of them.
    expect(observer!.options?.threshold).toContain(0.6);
    expect(observer!.watched).toEqual([screen.getByTestId("card")]);

    observer!.see(0.3);
    expect(phaseOf()).toBe("pending");
    observer!.see(0.6);
    expect(phaseOf()).toBe("play");

    // It has played, and it is not asked to play again: it leaves the view, and nothing watches it any more.
    observer!.see(0);
    expect(phaseOf()).toBe("play");
    expect(observer!.disconnected).toBe(true);
    expect(observers).toHaveLength(1);
  });

  // Ruling R10. A card whose body is taller than the area that clips it (CardContent's scroll area) shows less than 60% of itself even
  // when the whole card is on the screen, and waiting for 60% of it would leave its stamps and its medal at opacity 0 for good.
  describe("with a card that is taller than the part of it that can show", () => {
    function watchedCard() {
      stubSetting(true);
      const observers = stubObserver();
      render(<Card />);
      return observers[0]!;
    }

    it("plays when the part in view is 60% of the viewport, though it is less than 60% of the card", () => {
      // A card of 1000 px with 490 px of it in view: 40% of the card and 70% of a viewport of 700 px.
      watchedCard().see(0.4, { shown: 0.7 * VIEWPORT });
      expect(phaseOf()).toBe("play");
    });

    it("keeps waiting while the part in view is less than 60% of the viewport", () => {
      // 40% of the card again, and now 50% of the viewport.
      watchedCard().see(0.4, { shown: 0.5 * VIEWPORT });
      expect(phaseOf()).toBe("pending");
    });

    it("keeps waiting where the browser cannot say how tall the viewport is", () => {
      // The part in view would be more than the viewport of any phone, but without the viewport's height there is nothing to compare it to.
      watchedCard().see(0.4, { shown: VIEWPORT, viewport: null });
      expect(phaseOf()).toBe("pending");
    });

    it("sees the card scroll in, and plays at the report that makes 60% of the viewport its own", () => {
      const observer = watchedCard();
      // A card of 1000 px: 60% of a viewport of 700 px is 420 px of it, which is 42% of the card.
      observer.see(0.3, { shown: 300 });
      expect(phaseOf()).toBe("pending");
      observer.see(0.41, { shown: 410 });
      expect(phaseOf()).toBe("pending");
      observer.see(0.42, { shown: 420 });
      expect(phaseOf()).toBe("play");
    });

    it("asks the browser for a report at every 5% of the card, from 0 to 100%, so that it sees the card scroll in", () => {
      expect(watchedCard().options).toEqual({
        threshold: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1],
      });
    });

    it("reads a report that carries only the ratio by the ratio", () => {
      const observer = watchedCard();
      observer.seeOnlyTheRatio(0.3);
      expect(phaseOf()).toBe("pending");
      observer.seeOnlyTheRatio(0.6);
      expect(phaseOf()).toBe("play");
    });
  });

  // PR #8. The deck puts each card on a page of its own, a section as tall as the screen, and a card whose body is taller than its
  // CardContent area shows only as much of itself as the area does: the screen's height less 138 px at most. On a screen under about
  // 345 px tall, a phone on its side, that is less than 60% of the screen as well as of the card, and its stamps and its medal stayed at
  // opacity 0. The page shows whole when it is the one on the screen.
  describe("with a card on a page of the deck", () => {
    function CardOnPage() {
      const [ref, phase] = useMotionPhase<HTMLDivElement>(true);
      return (
        <section data-testid="page">
          <div>
            <div ref={ref} data-testid="card" data-motion={phase} />
          </div>
        </section>
      );
    }

    function watchedPage() {
      stubSetting(true);
      const observers = stubObserver();
      render(<CardOnPage />);
      return observers[0]!;
    }

    it("watches the page that the card is on, and not the card", () => {
      expect(watchedPage().watched).toEqual([screen.getByTestId("page")]);
    });

    /**
     * A screen 320 px tall, with the page `share` of the way onto it: the page, as tall as the screen, shows that share of itself, and
     * the card, 600 px tall, shows no more than the 182 px of its area (320 less 138), which is 30% of the card and 57% of the screen.
     */
    function scrollIn(observer: FakeObserver, share: number) {
      const page = screen.getByTestId("page");
      observer.report((target) => {
        const shown = target === page ? share * 320 : Math.min(182, share * 320);
        return { ratio: target === page ? share : shown / 600, shown, viewport: 320 };
      });
    }

    it("plays when 60% of the page is in view, however little of the card that shows", () => {
      const observer = watchedPage();
      scrollIn(observer, 0.55);
      expect(phaseOf()).toBe("pending");
      scrollIn(observer, 0.6);
      expect(phaseOf()).toBe("play");
      scrollIn(observer, 1);
      expect(phaseOf()).toBe("play");
    });
  });

  it("plays at once where there is no IntersectionObserver", () => {
    stubSetting(true);
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<Card />);
    expect(phaseOf()).toBe("play");
  });

  it("draws the final state on the server, and a page drawn there hydrates without a mismatch and then waits for its card", () => {
    stubSetting(true);
    stubObserver();
    const errors = vi.spyOn(console, "error");
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(<Card />);
    expect(container.innerHTML).toContain('data-motion="still"');

    render(<Card />, { container, hydrate: true });
    expect(phaseOf()).toBe("pending");
    expect(errors).not.toHaveBeenCalled();
  });

  it("stops watching when its card goes away", () => {
    stubSetting(true);
    const observers = stubObserver();
    render(<Card />);
    expect(observers[0]!.disconnected).toBe(false);
    cleanup();
    expect(observers[0]!.disconnected).toBe(true);
  });

  it("goes still when the reader asks for less motion while the page is open, and waits again when they allow it", () => {
    const setting = stubSetting(true);
    const observers = stubObserver();
    render(<Card />);
    expect(phaseOf()).toBe("pending");

    setting.change(false);
    expect(phaseOf()).toBe("still");
    expect(observers[0]!.disconnected).toBe(true);

    setting.change(true);
    expect(phaseOf()).toBe("pending");
    expect(observers).toHaveLength(2);
    expect(observers[1]!.disconnected).toBe(false);
  });
});

describe("stampDelays", () => {
  it("spaces stamps 30 ms apart, and closer when there are many, so the last one starts by 720 ms", () => {
    expect(stampDelays(0)).toEqual([]);
    expect(stampDelays(1)).toEqual([0]);
    expect(stampDelays(3)).toEqual([0, 30, 60]);
    expect(stampDelays(17).at(-1)).toBe(480);
    expect(stampDelays(31)[1]).toBe(24);
    expect(stampDelays(31).at(-1)).toBe(720);
  });

  it("has every stamp landed within 900 ms, whatever the count", () => {
    for (let count = 1; count <= 100; count++) {
      const delays = stampDelays(count);
      expect(delays).toHaveLength(count);
      expect(delays[0]).toBe(0);
      expect(delays.at(-1)! + STAMP_MS).toBeLessThanOrEqual(900 + 1e-9);
      // One after the other, never further than 30 ms apart.
      for (let at = 1; at < count; at++) {
        const gap = delays[at]! - delays[at - 1]!;
        expect(gap).toBeGreaterThan(0);
        expect(gap).toBeLessThanOrEqual(30 + 1e-9);
      }
    }
  });
});

// Spec §10: the year's stamp book stamps a row at a time, a month to a row, 60 ms after the row before, and has stamped them all within 900 ms.
describe("bookRowDelays", () => {
  it("starts each row 60 ms after the one before, so that the 12th starts at 660 ms and has landed by 840", () => {
    expect(BOOK_ROW_MS).toBe(60);
    expect(bookRowDelays(0)).toEqual([]);
    expect(bookRowDelays(1)).toEqual([0]);
    expect(bookRowDelays(12)).toEqual([0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660]);
    expect(bookRowDelays(12).at(-1)! + STAMP_MS).toBe(840);
    expect(bookRowDelays(12).at(-1)! + STAMP_MS).toBeLessThanOrEqual(900);
  });
});

// Spec §10: the year's medals pop one after another, each 80 ms after the one before (POP_STAGGER_MS), so that the third of a row has popped by 560 ms.
describe("popDelays", () => {
  it("starts each medal 80 ms after the one before", () => {
    expect(popDelays(0)).toEqual([]);
    expect(popDelays(1)).toEqual([0]);
    expect(popDelays(2)).toEqual([0, 80]);
    expect(popDelays(3)).toEqual([0, 80, 160]);
    expect(popDelays(3).at(-1)! + POP_MS).toBe(560);
  });
});

describe("easeOutCubic", () => {
  it("starts fast and slows down: 0 at the start, 1 at the end, and each quarter gives less than the one before", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBe(0.875);
    expect(easeOutCubic(1)).toBe(1);
    const gains = [0, 0.25, 0.5, 0.75, 1].map(easeOutCubic).flatMap((value, at, all) => (at === 0 ? [] : [value - all[at - 1]!]));
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
  });
});

/** The page's frames, which the test delivers one at a time: `step(ms)` moves the clock on and draws the frame that was waiting. */
function stubFrames() {
  // A page's clock does not start at 0.
  let clock = 1000;
  let lastId = 0;
  const waiting = new Map<number, FrameRequestCallback>();
  const cancel = vi.fn((id: number) => waiting.delete(id));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    waiting.set(++lastId, callback);
    return lastId;
  });
  vi.stubGlobal("cancelAnimationFrame", cancel);
  return {
    cancel,
    get waiting() {
      return waiting.size;
    },
    get lastId() {
      return lastId;
    },
    step(ms: number) {
      clock += ms;
      const due = [...waiting.values()];
      waiting.clear();
      act(() => due.forEach((callback) => callback(clock)));
    },
  };
}

/** The digits that the eye reads, and the text that a screen reader reads. The text of a still number is neither. */
const digits = (container: HTMLElement) => container.querySelector('[aria-hidden="true"]');
const forReaders = (container: HTMLElement) => container.querySelector(".sr-only");

describe("CountUp", () => {
  it("shows only the final value when still", () => {
    const { container } = render(<CountUp value={60} format={String} phase="still" />);
    expect(container.textContent).toBe("60");
    // One text node, and nothing for a reader to skip over.
    expect(container.childNodes).toHaveLength(1);
    expect(container.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(container.querySelector("[aria-hidden]")).toBeNull();
  });

  it("keeps the final value for a screen reader while it counts", () => {
    const frames = stubFrames();
    const { container, rerender } = render(<CountUp value={60} format={String} phase="pending" className="digits" />);
    // Pending: the number waits at 0, for the eye only, and a reader is told the value.
    expect(digits(container)?.textContent).toBe("0");
    expect(digits(container)).toHaveClass("digits");
    expect(forReaders(container)?.textContent).toBe("60");
    expect(screen.getByText("60")).toBe(forReaders(container));
    // It asks for no frame before it plays.
    expect(frames.waiting).toBe(0);

    // It plays: the digits count, and the reader's text is the same text all along.
    const readerText = forReaders(container);
    rerender(<CountUp value={60} format={String} phase="play" className="digits" />);
    frames.step(0);
    frames.step(400);
    expect(digits(container)?.textContent).toBe("53");
    expect(forReaders(container)).toBe(readerText);
    expect(readerText?.textContent).toBe("60");
  });

  it("counts up over 800 ms, slowing down, and ends on the value", () => {
    const frames = stubFrames();
    const { container } = render(<CountUp value={60} format={String} phase="play" />);
    const counted: Array<string | null | undefined> = [];

    // The first frame is the start of the count; then a frame every 200 ms.
    frames.step(0);
    counted.push(digits(container)?.textContent);
    for (let elapsed = 0; elapsed < 800; elapsed += 200) {
      frames.step(200);
      counted.push(digits(container)?.textContent);
    }
    // At the middle: 60 × (1 − (1 − 0.5)³) = 52.5, which rounds up. Each quarter adds less than the one before.
    expect(counted).toEqual(["0", "35", "53", "59", "60"]);

    // It is done: no frame is asked for, and the reader's text has said 60 all along.
    expect(frames.waiting).toBe(0);
    expect(forReaders(container)?.textContent).toBe("60");
  });

  it("writes every step as the card writes the number", () => {
    const frames = stubFrames();
    const { container } = render(<CountUp value={1620} format={(value) => `${value.toLocaleString("en-US")} 小時`} phase="play" />);
    frames.step(0);
    expect(digits(container)?.textContent).toBe("0 小時");
    frames.step(400);
    // 1620 × 0.875 = 1417.5, which rounds up.
    expect(digits(container)?.textContent).toBe("1,418 小時");
    frames.step(400);
    expect(digits(container)?.textContent).toBe("1,620 小時");
    expect(forReaders(container)?.textContent).toBe("1,620 小時");
  });

  it("lands on the value when a frame comes late, with no frame to follow", () => {
    const frames = stubFrames();
    const { container } = render(<CountUp value={60} format={String} phase="play" />);
    frames.step(0);
    frames.step(5000);
    expect(digits(container)?.textContent).toBe("60");
    expect(frames.waiting).toBe(0);
  });

  it("ends on the value itself, a fraction included, where the steps were whole numbers", () => {
    const frames = stubFrames();
    const { container } = render(<CountUp value={11.6} format={(value) => value.toFixed(1)} phase="play" />);
    frames.step(0);
    frames.step(400);
    // 11.6 × 0.875 = 10.15, which rounds to 10.
    expect(digits(container)?.textContent).toBe("10.0");
    frames.step(400);
    expect(digits(container)?.textContent).toBe("11.6");
  });

  // Ledger L129, which R34 needs: a total can be a fraction now (「5.9」, 「0.7」), and the whole steps rounded past it near the end. 11.6 at 640
  // ms is 11.6 × (1 − 0.2³) = 11.51, which rounds to 12: the count read 「12.0」 and then fell back to 「11.6」. No step is more than the value.
  it("never counts past a fraction on its way to it", () => {
    const frames = stubFrames();
    const { container } = render(<CountUp value={11.6} format={(value) => value.toFixed(1)} phase="play" />);
    frames.step(0);
    const counted: string[] = [];
    for (let elapsed = 0; elapsed < 800; elapsed += 80) {
      frames.step(80);
      counted.push(digits(container)!.textContent!);
    }
    expect(counted[7]).toBe("11.6"); // 640 ms
    expect(Math.max(...counted.map(Number))).toBe(11.6);
    expect(counted.at(-1)).toBe("11.6");
    expect(frames.waiting).toBe(0);
  });

  it("stops counting when it goes away", () => {
    const frames = stubFrames();
    const { unmount } = render(<CountUp value={60} format={String} phase="play" />);
    frames.step(0);
    frames.step(200);
    // The frame that is waiting is the one that is cancelled.
    const waitingId = frames.lastId;
    expect(frames.waiting).toBe(1);
    unmount();
    expect(frames.cancel).toHaveBeenCalledWith(waitingId);
    expect(frames.waiting).toBe(0);
  });

  it("stops counting, and shows the final value, when the motion is taken away", () => {
    const frames = stubFrames();
    const { container, rerender } = render(<CountUp value={60} format={String} phase="play" />);
    frames.step(0);
    frames.step(200);
    rerender(<CountUp value={60} format={String} phase="still" />);
    expect(container.textContent).toBe("60");
    expect(container.querySelector("[aria-hidden]")).toBeNull();
    expect(frames.waiting).toBe(0);
  });
});

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** What is between the braces of each block that starts with `header`, with the braces inside it balanced. */
function blocksOf(header: string): string[] {
  const blocks: string[] = [];
  for (let at = GLOBALS_CSS.indexOf(header); at !== -1; at = GLOBALS_CSS.indexOf(header, at + header.length)) {
    const open = GLOBALS_CSS.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < GLOBALS_CSS.length; end++) {
      if (GLOBALS_CSS[end] === "{") depth++;
      else if (GLOBALS_CSS[end] === "}" && --depth === 0) break;
    }
    blocks.push(GLOBALS_CSS.slice(open + 1, end));
  }
  if (blocks.length === 0) throw new Error(`No ${header} in globals.css`);
  return blocks;
}

/** The rules in a block as selector -> declarations on one line, for a block of rules that hold no block of their own. */
function rulesOf(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, declarations]) => [oneLine(selector!), oneLine(declarations!)]));
}

describe("the stamp and the pop, in globals.css", () => {
  it("draws nothing for a stamp or a pop before its card plays, and the final state under reduced motion", () => {
    expect(declarationsOf('[data-motion="pending"] :is(.recap-stamp, .recap-pop)')).toBe("opacity: 0;");
    // The durations are the ones motion.ts says; the delay of each is an inline `animation-delay`.
    expect(declarationsOf('[data-motion="play"] .recap-stamp')).toBe(`animation: recap-stamp ${STAMP_MS}ms ease-out both;`);
    expect(declarationsOf('[data-motion="play"] .recap-pop')).toBe(`animation: recap-pop ${POP_MS}ms ease-out both;`);

    // Reduced motion: no animation and the final opacity, by a rule as specific as the ones above and after them, so that it wins.
    const reduced = blocksOf("@media (prefers-reduced-motion: reduce)").map(rulesOf);
    const rule = "[data-motion] :is(.recap-stamp, .recap-pop)";
    expect(reduced.find((rules) => rule in rules)?.[rule]).toBe("animation: none; opacity: 1;");
    expect(GLOBALS_CSS.lastIndexOf("@media (prefers-reduced-motion: reduce)")).toBeGreaterThan(GLOBALS_CSS.indexOf('[data-motion="play"] .recap-pop'));
    expect(GLOBALS_CSS.lastIndexOf("@media (prefers-reduced-motion: reduce)")).toBeGreaterThan(GLOBALS_CSS.indexOf('[data-motion="pending"]'));
  });

  it("stamps from big and tilted down onto the page, and pops from small to a little too big and back", () => {
    expect(rulesOf(blocksOf("@keyframes recap-stamp")[0]!)).toEqual({
      from: "opacity: 0; transform: scale(1.6) rotate(-10deg);",
      to: "opacity: 1; transform: none;",
    });
    expect(rulesOf(blocksOf("@keyframes recap-pop")[0]!)).toEqual({
      "0%": "opacity: 0; transform: scale(0.6);",
      "70%": "opacity: 1; transform: scale(1.05);",
      "100%": "transform: scale(1);",
    });
  });
});
