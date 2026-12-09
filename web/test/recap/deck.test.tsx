import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CardContent from "@/app/components/recap/CardContent";
import NightBackground from "@/app/components/recap/NightBackground";
import RecapDeck from "@/app/components/recap/RecapDeck";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";

// The share panel draws an image when it opens, with an engine that needs a real browser: here it draws a blob at once.
vi.mock("@/lib/recap/share-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recap/share-image")>()),
  renderToPng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
  loadShareFonts: vi.fn(async () => true),
  warmShareEngine: vi.fn(),
  // The avatar the panel fetches for its images: none here, so the images draw the initial.
  inlinePicture: vi.fn(async () => null),
}));

// The deck of a recap (UI §5.2 to §5.4): one full-height card at a time, snapped into place, with a top bar, a row of
// dots and a 「下一張」 button over it. jsdom lays nothing out, so the tests give the scroller the height of the visible
// part of an iPhone's Safari, 660 px (UI §5.2), and read its position back as card = scrollTop / 660.

const CARD = 660;
const YEAR_LABELS = [
  "封面", "直播時數", "作息", "年曆", "紀錄", "第一場和最後一場", "招牌節目", "YouTube 和 Twitch", "里程碑", "型態", "成就", "總結",
];
const NAME_22 = "音魂ヒビク / Otodama Hibiku";

/** A frame that comes at once, so that a test sees the card it has scrolled to without waiting for one. */
const immediateFrames = (callback: FrameRequestCallback) => { callback(0); return 1; };

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", immediateFrames);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.getAttribute("data-testid") === "recap-scroller" ? CARD : 0;
  });
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy, its stubs or its stray nodes to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.querySelectorAll("[data-stray]").forEach((node) => node.remove());
  // No act() warning, no React error, no console noise from any of these tests.
  expect(errors).toEqual([]);
});

/** The deck of `ctx`, opened at `url`. `scrollTo` is a spy: jsdom has none, and a smooth scroll is not one it could do. */
function renderDeck({ url = "/recap/2026/mina", ctx = recapContext() }: { url?: string; ctx?: RecapContext } = {}) {
  window.history.replaceState(null, "", url);
  const replaceState = vi.spyOn(window.history, "replaceState");
  render(<RecapDeck ctx={ctx} views={cardViews(ctx)} />);
  const scroller = screen.getByTestId("recap-scroller");
  const scrollTo = vi.fn();
  scroller.scrollTo = scrollTo;
  return { scroller, scrollTo, replaceState };
}

/** The reader swiped, rolled the wheel or let a smooth scroll land: the scroller is at `card`. */
function scrollToCard(scroller: HTMLElement, card: number) {
  scroller.scrollTop = card * CARD;
  fireEvent.scroll(scroller);
}

const labelsOf = () => screen.getAllByRole("region").map((section) => section.getAttribute("aria-label"));

/** The scrolling content area of the card named `label`. */
const areaOf = (label: string) => screen.getByRole("region", { name: label }).querySelector<HTMLElement>("[data-overflow]")!;

/** jsdom gives a box no size, so this one is told how tall it is and how tall what is inside it is. */
function sized(area: Element, { scrollHeight, clientHeight }: { scrollHeight: number; clientHeight: number }) {
  Object.defineProperty(area, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(area, "clientHeight", { configurable: true, value: clientHeight });
}

/** The stylesheet of the site, without its comments. */
const GLOBALS_CSS = readFileSync(join(import.meta.dirname, "../../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** What the rule written with exactly `selector` declares, on one line. A missing rule fails the test that asks for it. */
function declarationsOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(GLOBALS_CSS)?.[1];
  if (body === undefined) throw new Error(`No rule for ${selector} in globals.css`);
  return body.replace(/\s+/g, " ").trim();
}

describe("the deck's cards", () => {
  it("is a section for each view, in order, named by the card's label", () => {
    renderDeck();
    expect(labelsOf()).toEqual(YEAR_LABELS);
  });

  it("is a snapping scroller, each card one screen tall", () => {
    const { scroller } = renderDeck();
    expect(scroller).toHaveClass("overflow-y-auto", "snap-y", "snap-mandatory");
    for (const section of screen.getAllByRole("region")) expect(section).toHaveClass("h-dvh", "snap-start", "snap-always");
  });

  it("keeps the deck from handing a swipe on to the page behind it", () => {
    const { scroller } = renderDeck();
    expect(scroller).toHaveClass("overscroll-y-contain");
  });

  it("is a column 440 px wide at most, and on a wide screen at most 900 px tall, with the dots 16 px outside it", () => {
    const { scroller } = renderDeck();
    const column = screen.getByRole("main");
    expect(column).toHaveClass("h-dvh", "w-full", "max-w-[440px]", "md:h-[min(100dvh,900px)]");
    expect(column).toContainElement(scroller);
    for (const section of screen.getAllByRole("region")) expect(section).toHaveClass("md:h-[min(100dvh,900px)]");
    expect(screen.getByTestId("recap-dots")).toHaveClass("right-[7px]", "md:right-auto", "md:left-[calc(100%+16px)]");
  });

  it("puts a month's own cards in the deck", () => {
    renderDeck({ ctx: recapContext(monthDocument()) });
    expect(labelsOf()).toEqual(["封面", "直播時數", "月曆", "紀錄", "第一場和最後一場", "總結"]);
    expect(screen.getByText("1 / 6")).toBeInTheDocument();
  });

  it("is the night, with nine stars that stay where they are", () => {
    const { container } = render(<NightBackground className="fixed inset-0">內容</NightBackground>);
    expect(container.firstElementChild).toHaveClass("recap-night", "fixed", "inset-0");
    expect(container.firstElementChild).toHaveTextContent("內容");
    const stars = [...container.querySelectorAll<HTMLElement>("[data-star]")];
    expect(stars).toHaveLength(9);
    for (const star of stars) {
      expect(star.className).not.toMatch(/animate|transition/);
      expect(parseFloat(star.style.width)).toBeGreaterThanOrEqual(1);
      expect(parseFloat(star.style.width)).toBeLessThanOrEqual(1.5);
      expect(Number(star.style.opacity)).toBeGreaterThanOrEqual(0.5);
      expect(Number(star.style.opacity)).toBeLessThanOrEqual(0.9);
    }
    // They are behind the content and give no hint to a screen reader or a finger.
    expect(stars[0]!.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(stars[0]!.parentElement).toHaveClass("pointer-events-none");
  });
});

describe("the deck's bars", () => {
  it("counts the card in view, politely, out of the cards shown", () => {
    const { scroller } = renderDeck();
    const counter = screen.getByText("1 / 12");
    expect(counter).toHaveAttribute("aria-live", "polite");
    scrollToCard(scroller, 2);
    expect(counter).toHaveTextContent("3 / 12");
  });

  // The cover names the VTuber too, so the bar is asked for what it holds.
  const topBar = () => within(screen.getByRole("button", { name: "關閉回顧" }).parentElement!);

  it("names the VTuber and the period in the top bar", () => {
    renderDeck();
    expect(topBar().getByText("汐月ミナ")).toBeInTheDocument();
    expect(topBar().getByText("· 2026 回顧")).toBeInTheDocument();
    cleanup();
    renderDeck({ ctx: recapContext(monthDocument()) });
    expect(topBar().getByText("· 2026 年 11 月")).toBeInTheDocument();
  });

  // Review Focus 1: a 22-character display name must not push the counter and the close button off the bar.
  it("cuts a long name short with an ellipsis, and keeps all of it in the title", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    renderDeck({ ctx: recapContext(doc) });
    const name = topBar().getByText(NAME_22);
    expect(name).toHaveClass("truncate");
    expect(name).toHaveAttribute("title", NAME_22);
    // The period stays whole beside it, and so do the counter and the close button.
    expect(topBar().getByText("· 2026 回顧")).not.toHaveClass("truncate");
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "關閉回顧" })).toBeInTheDocument();
  });

  it("shows one dot per card for orientation only, the one in view long and pink", () => {
    const { scroller } = renderDeck();
    const dots = screen.getByTestId("recap-dots");
    expect(dots).toHaveAttribute("aria-hidden", "true");
    expect(dots.children).toHaveLength(12);
    const current = () => [...dots.children].findIndex((dot) => dot.getAttribute("data-current") === "true");
    expect(current()).toBe(0);
    expect(dots.children[0]).toHaveClass("h-[18px]", "w-[5px]", "bg-[#F472B6]");
    expect(dots.children[1]).toHaveClass("h-[5px]", "w-[5px]");
    scrollToCard(scroller, 4);
    expect(current()).toBe(4);
    expect(dots.children[4]).toHaveClass("h-[18px]", "bg-[#F472B6]");
    expect(dots.children[0]).toHaveClass("h-[5px]");
    // Nothing in them can be pressed or tabbed to.
    expect(within(dots).queryAllByRole("button")).toHaveLength(0);
  });

  it("gives every control a name and the size of a thumb", () => {
    renderDeck();
    expect(screen.getByRole("button", { name: "關閉回顧" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "下一張" })).toHaveClass("h-12", "w-12", "rounded-full");
  });

  it("sits the top bar 12 px from the top, 44 px tall, and the bottom bar 16 px from the bottom", () => {
    renderDeck();
    expect(screen.getByRole("button", { name: "關閉回顧" }).parentElement).toHaveClass("top-3", "h-11");
    expect(screen.getByRole("button", { name: "下一張" }).parentElement).toHaveClass("bottom-4");
  });

  it("lets a swipe through the bars, so a card can be swiped from anywhere on it", () => {
    renderDeck();
    for (const name of ["關閉回顧", "下一張"]) {
      expect(screen.getByRole("button", { name }).parentElement).toHaveClass("pointer-events-none");
      expect(screen.getByRole("button", { name })).toHaveClass("pointer-events-auto");
    }
  });

  it("names the page for a screen reader with a heading of its own", () => {
    renderDeck();
    expect(screen.getByRole("heading", { level: 1, name: "汐月ミナ的 2026 直播回顧" })).toBeInTheDocument();
  });

  it("puts the way out first for a keyboard, ahead of the links in the cards", async () => {
    renderDeck();
    areaOf("封面").appendChild(Object.assign(document.createElement("a"), { href: "/recap/2026/mina?month=11", textContent: "11 月" }));
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "關閉回顧" })).toHaveFocus();
  });
});

describe("the deck's position", () => {
  it("follows the scroll: the card nearest the top is the one in view", () => {
    const { scroller } = renderDeck();
    scroller.scrollTop = 1320;
    fireEvent.scroll(scroller);
    expect(screen.getByText("3 / 12")).toBeInTheDocument();
    // Short of halfway between two cards is the one it is leaving; past halfway is the one it is going to.
    scroller.scrollTop = CARD * 3 + 329;
    fireEvent.scroll(scroller);
    expect(screen.getByText("4 / 12")).toBeInTheDocument();
    scroller.scrollTop = CARD * 3 + 331;
    fireEvent.scroll(scroller);
    expect(screen.getByText("5 / 12")).toBeInTheDocument();
  });

  it("stays on a card of the deck however far the page is pulled past either end", () => {
    const { scroller } = renderDeck();
    scroller.scrollTop = -80;
    fireEvent.scroll(scroller);
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
    scroller.scrollTop = 11 * CARD + 120;
    fireEvent.scroll(scroller);
    expect(screen.getByText("12 / 12")).toBeInTheDocument();
  });

  it("writes the card into the address with replaceState, so Back does not step through the cards", () => {
    const { scroller, replaceState } = renderDeck();
    expect(replaceState).not.toHaveBeenCalled();
    scrollToCard(scroller, 2);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina#rhythm");
    scrollToCard(scroller, 0);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina");
    expect(window.location.pathname + window.location.hash).toBe("/recap/2026/mina");
  });

  it("writes the main slug and the month, whichever address the page was reached by", () => {
    const { scroller, replaceState } = renderDeck({ url: "/recap/2026/someAlias?month=11", ctx: recapContext(monthDocument()) });
    scrollToCard(scroller, 2);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina?month=11#calendar");
  });

  it("writes the address once for a card, however many scroll events it took to get there", () => {
    const { scroller, replaceState } = renderDeck();
    scrollToCard(scroller, 1);
    scrollToCard(scroller, 1);
    scroller.scrollTop = CARD + 5;
    fireEvent.scroll(scroller);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/recap/2026/mina#totals");
  });

  it("reads the scroll once a frame, however many events come in the frame", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    const { scroller } = renderDeck();
    scroller.scrollTop = CARD;
    for (let event = 0; event < 5; event++) fireEvent.scroll(scroller);
    expect(frames).toHaveLength(1);
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
    act(() => frames.shift()!(0));
    expect(screen.getByText("2 / 12")).toBeInTheDocument();
    // The next event, in a later frame, gets its own read.
    scroller.scrollTop = CARD * 2;
    fireEvent.scroll(scroller);
    expect(frames).toHaveLength(1);
    act(() => frames.shift()!(0));
    expect(screen.getByText("3 / 12")).toBeInTheDocument();
  });

  it("drops the frame it was waiting for when it goes away", () => {
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", () => 42);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const { scroller } = renderDeck();
    fireEvent.scroll(scroller);
    cleanup();
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it("opens on the card the address names", () => {
    const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina#calendar" });
    expect(scroller.scrollTop).toBe(1980);
    expect(screen.getByText("4 / 12")).toBeInTheDocument();
    // The address already says so.
    expect(replaceState).not.toHaveBeenCalled();
  });

  it.each(["#nope", "#", "", "#__proto__", "#songs", "#CALENDAR"])("opens on the cover when the address ends in %j", (hash) => {
    const { scroller } = renderDeck({ url: `/recap/2026/mina${hash}` });
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByText("1 / 12")).toBeInTheDocument();
  });

  it("opens a month on the cover when the address names a card only a year has", () => {
    const { scroller } = renderDeck({ url: "/recap/2026/mina?month=11#rhythm", ctx: recapContext(monthDocument()) });
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByText("1 / 6")).toBeInTheDocument();
  });
});

describe("moving between the cards", () => {
  it("goes one card forward on ArrowDown, PageDown and Space", async () => {
    const { scrollTo } = renderDeck();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    await userEvent.keyboard("{PageDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    await userEvent.keyboard(" ");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    expect(scrollTo).toHaveBeenCalledTimes(3);
  });

  it("goes one card back on ArrowUp, PageUp and Shift+Space", async () => {
    const { scroller, scrollTo } = renderDeck();
    scrollToCard(scroller, 5);
    await userEvent.keyboard("{ArrowUp}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 4 * CARD, behavior: "smooth" });
    await userEvent.keyboard("{PageUp}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 4 * CARD, behavior: "smooth" });
    await userEvent.keyboard("{Shift>} {/Shift}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 4 * CARD, behavior: "smooth" });
    expect(scrollTo).toHaveBeenCalledTimes(3);
  });

  it("goes to the first card on Home and to the last on End", async () => {
    const { scroller, scrollTo } = renderDeck();
    scrollToCard(scroller, 5);
    await userEvent.keyboard("{Home}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
    await userEvent.keyboard("{End}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 11 * CARD, behavior: "smooth" });
  });

  it("stays on the first and the last card, however far a key goes past them", async () => {
    const { scroller, scrollTo } = renderDeck();
    await userEvent.keyboard("{ArrowUp}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
    scrollToCard(scroller, 11);
    await userEvent.keyboard("{PageDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 11 * CARD, behavior: "smooth" });
  });

  it("takes the keys' own scrolling away, so the page does not scroll as well", () => {
    renderDeck();
    for (const key of ["ArrowDown", "PageUp", " ", "End", "Home"]) {
      const press = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      document.body.dispatchEvent(press);
      expect(press.defaultPrevented, key).toBe(true);
    }
    const other = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    document.body.dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
  });

  it("moves forward on 「下一張」, and the button is gone on the last card", async () => {
    const { scroller, scrollTo } = renderDeck();
    await userEvent.click(screen.getByRole("button", { name: "下一張" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    scrollToCard(scroller, 10);
    await userEvent.click(screen.getByRole("button", { name: "下一張" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 11 * CARD, behavior: "smooth" });
    scrollToCard(scroller, 11);
    expect(screen.queryByRole("button", { name: "下一張" })).toBeNull();
  });

  it("scrolls without animation for a reader who asked for less motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)", media: query, addEventListener() {}, removeEventListener() {},
    }));
    const { scrollTo } = renderDeck();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "auto" });
    await userEvent.click(screen.getByRole("button", { name: "下一張" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "auto" });
    await userEvent.keyboard("{End}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 11 * CARD, behavior: "auto" });
  });

  it("asks for the reduced-motion setting when it scrolls, not once at the start", async () => {
    let reduce = false;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query === "(prefers-reduced-motion: reduce)" }));
    const { scrollTo } = renderDeck();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    reduce = true;
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "auto" });
  });

  it("does not turn a press on a focused button into two moves", async () => {
    const { scrollTo } = renderDeck();
    screen.getByRole("button", { name: "下一張" }).focus();
    await userEvent.keyboard(" ");
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Enter}");
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it("leaves the keys to a text field, a dialog and any shortcut that already means something", async () => {
    const { scrollTo } = renderDeck();
    const input = document.body.appendChild(Object.assign(document.createElement("input"), { type: "text" }));
    input.setAttribute("data-stray", "");
    input.focus();
    await userEvent.keyboard("{ArrowDown}{PageDown} {End}");
    expect(scrollTo).not.toHaveBeenCalled();
    input.blur();

    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-stray", "");
    const inside = dialog.appendChild(document.createElement("button"));
    inside.focus();
    await userEvent.keyboard("{ArrowDown}{PageDown}{Home}");
    expect(scrollTo).not.toHaveBeenCalled();
    inside.blur();

    await userEvent.keyboard("{Control>}{ArrowDown}{/Control}{Alt>}{ArrowDown}{/Alt}{Meta>}{ArrowDown}{/Meta}");
    expect(scrollTo).not.toHaveBeenCalled();

    // A key somebody else already handled is theirs.
    document.body.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(scrollTo).not.toHaveBeenCalled();

    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("stops listening for keys when the deck goes away", async () => {
    const { scrollTo } = renderDeck();
    cleanup();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("closing the recap", () => {
  const closeRecap = () => userEvent.click(screen.getByRole("button", { name: "關閉回顧" }));

  // A visit as the reader usually makes it has a page behind it. jsdom's history has none (its length is 1), so each test gets a
  // length of 2 unless it says otherwise. The getter spy is restored with the others after every test, so none of them leaks.
  beforeEach(() => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(2);
  });

  it("goes back when the reader came from this site and there is a page to go back to", async () => {
    vi.spyOn(document, "referrer", "get").mockReturnValue(`${window.location.origin}/recap`);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderDeck();
    const assign = vi.fn();
    vi.stubGlobal("location", { origin: window.location.origin, assign });
    await closeRecap();
    expect(back).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  // R12: a recap opened in a new tab (a middle click on a link of this site) has this site as its referrer and a history of one
  // page, where going back would do nothing.
  it("goes to the list of recaps when the reader came from this site but the tab has no page to go back to", async () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    vi.spyOn(document, "referrer", "get").mockReturnValue(`${window.location.origin}/recap`);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderDeck();
    const assign = vi.fn();
    vi.stubGlobal("location", { origin: window.location.origin, assign });
    await closeRecap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/recap");
    expect(back).not.toHaveBeenCalled();
  });

  it.each([
    ["nowhere", ""],
    ["another site", "https://x.com/someone/status/1"],
    ["a site that only starts like this one", "http://localhost:3000.example.com/recap"],
    ["something that is not an address", "not a url"],
  ])("goes to the list of recaps when the reader came from %s", async (_from, referrer) => {
    vi.spyOn(document, "referrer", "get").mockReturnValue(referrer);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderDeck();
    const assign = vi.fn();
    vi.stubGlobal("location", { origin: "http://localhost:3000", assign });
    await closeRecap();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/recap");
    expect(back).not.toHaveBeenCalled();
  });
});

describe("a card's content area", () => {
  // Review Focus 2: an iPhone SE shows about 550 px, less than a card's content.
  it("is flagged as running on while there is more below, and not once it is scrolled to the end", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveAttribute("data-overflow", "true");
    area.scrollTop = 200;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "true");
    area.scrollTop = 400;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "false");
    area.scrollTop = 399;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "false");
    area.scrollTop = 300;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "true");
  });

  it("is not flagged when everything fits, or when it is off by a pixel", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    for (const [scrollHeight, flag] of [[400, "false"], [500, "false"], [501, "false"], [503, "true"]] as const) {
      sized(area, { scrollHeight, clientHeight: 500 });
      fireEvent.scroll(area);
      expect(area, `scrollHeight ${scrollHeight}`).toHaveAttribute("data-overflow", flag);
    }
  });

  it("fades its last 24 px while there is more below, and not otherwise", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area.style.maskImage).toBe("");
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    // From transparent at the bottom edge to opaque 24 px up.
    expect(area.style.maskImage).toMatch(/^linear-gradient\(to top, transparent 0(px)?, .+ 24px\)$/);
    area.scrollTop = 400;
    fireEvent.scroll(area);
    expect(area.style.maskImage).toBe("");
  });

  it("measures itself when it is drawn, and when the window changes size", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
    const height = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveAttribute("data-overflow", "true");
    height.mockReturnValue(1000);
    fireEvent(window, new Event("resize"));
    expect(area).toHaveAttribute("data-overflow", "false");
  });

  it("measures itself again when the browser reports that its size changed", () => {
    let report: () => void = () => {};
    const observe = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { report = callback; }
      observe = observe;
      disconnect() {}
    });
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(observe).toHaveBeenCalledWith(area);
    expect(observe).toHaveBeenCalledWith(area.firstElementChild);
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    act(() => report());
    expect(area).toHaveAttribute("data-overflow", "true");
  });

  it("can be tabbed to, and scrolled with the keys, only while there is something to scroll", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).not.toHaveAttribute("tabindex");
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("tabindex", "0");
    // Scrolled to the end it is still a scrolling area, for the way back up.
    area.scrollTop = 400;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("tabindex", "0");
  });

  it("centers what is short and scrolls what is long, both from the top", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveClass("flex", "h-full", "flex-col", "overflow-y-auto");
    expect(area.firstElementChild).toHaveClass("my-auto");
    expect(within(area).getByText("內容")).toBeInTheDocument();
  });

  // Fix round 1: a focus ring is 2 px wide and 2 px off what it is on, and `overflow` clips whatever goes past the padding
  // box, so the area holds the 4 px that a link or button against its edge needs to keep the whole ring. The wrapper gives up
  // the same 4 px, which leaves the content where UI §5.2 puts it: 350 x 528 at 390 x 660.
  it("sits between the bars: its content 56 px under the top and 76 px above the bottom, 20 px in from the sides", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    // 16 + 4 at the sides, 52 + 4 under the top bar, 72 + 4 above the bottom bar.
    expect(area.parentElement).toHaveClass("absolute", "inset-0", "px-4", "pt-[52px]", "pb-[72px]");
    expect(area).toHaveClass("p-1");
  });

  // Seen in Chrome: a link that the keyboard brings into view from out of sight is scrolled to the edge of the area itself, and
  // the padding does not move it in from there, so the clip takes the ring on that side unless the scroll padding is the same 4 px.
  // At the bottom the fade is in the way too: a link left in it, ring and all, is dimmed.
  it("keeps what it scrolls into view 4 px in from its edge, which is room for a ring", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    expect(container.querySelector("[data-overflow]")).toHaveClass("scroll-p-1");
  });

  it("keeps what it scrolls into view up out of the fade at the bottom, ring and all", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveClass("scroll-pb-8");
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    const fade = Number(/(\d+)px\)$/.exec(area.style.maskImage)?.[1]);
    const clearance = 4 * Number(/(?:^|\s)scroll-pb-(\d+)(?:\s|$)/.exec(area.className)?.[1]);
    // What a ring reaches out to is 4 px, so a link that sits `clearance` up from the bottom keeps its ring out of the fade.
    expect(clearance).toBeGreaterThanOrEqual(fade + 4);
  });

  // jsdom reads no stylesheet, so the rules that put the ring on screen are read as text.
  it("draws the ring of what is in the night 2 px wide and 2 px out, in #F9A8D4", () => {
    expect(declarationsOf(".recap-night :focus-visible")).toBe("outline: 2px solid #F9A8D4; outline-offset: 2px;");
  });

  it("draws its own ring 2 px inside its edge, where the fade at the bottom does not cut it off", () => {
    // `mask-image` clips an element's outline to its border box, so a ring that is 2 px out never shows while the fade is on.
    expect(declarationsOf(".recap-night [data-overflow]:focus-visible")).toBe("outline-offset: -2px;");
  });

  // The review of Task 15, M3: the dismiss button of a share link (useShareLink) is the site's, and it draws a ring of its own, a box-shadow,
  // when the keyboard focuses it. Inside the night the outline above comes with it, which made two rings. A utility in a layer cannot undo the
  // outline, since the rule above is in none, so the button's own ring goes by its attribute, and the night's outline is the ring that stays.
  it("draws one ring on the dismiss button of a share link: the night's outline, with none of the button's own", () => {
    expect(declarationsOf(".recap-night [data-share-dismiss]:focus-visible")).toBe("box-shadow: none;");
  });

  it("leaves the rest of the site its ring: nothing outside the night is told to take one off", () => {
    expect(GLOBALS_CSS.match(/[^{}]*data-share-dismiss[^{]*\{/g)?.map((selector) => selector.trim())).toEqual([
      ".recap-night [data-share-dismiss]:focus-visible {",
    ]);
  });

  it("is in every card, and only one in each", () => {
    renderDeck();
    for (const section of screen.getAllByRole("region")) expect(section.querySelectorAll("[data-overflow]")).toHaveLength(1);
  });

  // Review Focus 2: only after the content reaches its end does the next move go to the next card.
  it("keeps a key for itself while it can still scroll that way, and gives it to the deck at its end", async () => {
    const { scrollTo } = renderDeck();
    const area = areaOf("封面");
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "true");
    area.focus();
    expect(area).toHaveFocus();

    // Not scrolled yet: down is the area's, up is the deck's.
    await userEvent.keyboard("{ArrowDown}{PageDown} {End}");
    expect(scrollTo).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowUp}");
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
    scrollTo.mockClear();

    // Scrolled halfway: both ways are the area's.
    area.scrollTop = 200;
    fireEvent.scroll(area);
    await userEvent.keyboard("{ArrowDown}{ArrowUp}{PageUp}{Home}");
    expect(scrollTo).not.toHaveBeenCalled();

    // At the end: down is the deck's, up is the area's.
    area.scrollTop = 400;
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "false");
    await userEvent.keyboard("{ArrowUp}{PageUp}{Home}");
    expect(scrollTo).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 660, behavior: "smooth" });
    await userEvent.keyboard("{End}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 11 * CARD, behavior: "smooth" });
  });

  it("keeps the key of a link inside it too, and gives it up when there is nothing to scroll", async () => {
    const { scrollTo } = renderDeck();
    const area = areaOf("封面");
    const link = area.appendChild(Object.assign(document.createElement("a"), { href: "/recap/2026/mina?month=11", textContent: "11 月" }));
    link.focus();
    // Everything fits: the deck takes the key.
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenCalledTimes(1);
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    link.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe("sharing from the deck", () => {
  beforeEach(() => {
    let blobs = 0;
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => `blob:deck-${++blobs}`) });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  });

  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    Reflect.deleteProperty(navigator, "clipboard");
  });

  const clipboard = () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    return writeText;
  };

  it("puts 「分享這張」 in the bottom bar as a pink capsule that fills it, beside the round 「下一張」", () => {
    renderDeck();
    const share = screen.getByRole("button", { name: "分享這張" });
    const next = screen.getByRole("button", { name: "下一張" });
    expect(share.parentElement).toBe(next.parentElement);
    expect(share.parentElement).toHaveClass("gap-3", "h-12", "bottom-4");
    expect(share).toHaveClass("pointer-events-auto", "h-12", "min-w-0", "flex-1", "rounded-[28px]", "bg-[#DB2777]", "text-white");
    expect(share).toHaveClass("shadow-[0_10px_30px_rgba(219,39,119,0.45)]");
    // The share is the main thing to do, so it comes first; the round button for the next card is at the end of the bar.
    expect(share.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens the share panel for the card in view", async () => {
    const user = userEvent.setup();
    const { scroller } = renderDeck();
    scrollToCard(scroller, 2);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    const dialog = screen.getByRole("dialog", { name: "分享這張卡" });
    expect(within(dialog).getByText("作息 · 第 3 張，共 12 張")).toBeInTheDocument();
    expect(dialog).toHaveFocus();
    expect(await screen.findByRole("img", { name: "作息的分享圖" })).toBeInTheDocument();
  });

  it("opens it for another card when another card is in view", async () => {
    const user = userEvent.setup();
    const { scroller } = renderDeck();
    scrollToCard(scroller, 3);
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    expect(within(screen.getByRole("dialog")).getByText("年曆 · 第 4 張，共 12 張")).toBeInTheDocument();
    await screen.findByRole("img", { name: "年曆的分享圖" });
  });

  it("opens it inside the night, as a sibling of the column, so that the focus ring is the night's and the column can be left as it is", async () => {
    const user = userEvent.setup();
    renderDeck();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.closest(".recap-night")).not.toBeNull();
    expect(dialog.closest("main")).toBeNull();
    await screen.findByRole("img", { name: "封面的分享圖" });
  });

  it.each([
    ["Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
    ["「關閉」", (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "關閉" }))],
    ["the backdrop", (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByTestId("share-backdrop"))],
  ])("gives the focus back to 「分享這張」 when %s closes the panel", async (_, close) => {
    const user = userEvent.setup();
    renderDeck();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    await screen.findByRole("img", { name: "封面的分享圖" });
    await close(user);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "分享這張" })).toHaveFocus();
  });

  it("gives the focus back to the button that was pressed even when the press did not focus it, as a tap in Safari does not", async () => {
    const user = userEvent.setup();
    renderDeck();
    const share = screen.getByRole("button", { name: "分享這張" });
    fireEvent.click(share);
    expect(share).not.toHaveFocus();
    await screen.findByRole("img", { name: "封面的分享圖" });
    await user.keyboard("{Escape}");
    expect(share).toHaveFocus();
  });

  it("leaves the keys to the panel while it is open", async () => {
    const user = userEvent.setup();
    const { scrollTo } = renderDeck();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    await user.keyboard("{ArrowDown}{PageDown}{End} ");
    expect(scrollTo).not.toHaveBeenCalled();
    await screen.findByRole("img", { name: "封面的分享圖" });
  });

  it("opens the panel again, for the card then in view, after it has been closed", async () => {
    const user = userEvent.setup();
    const { scroller } = renderDeck();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    await screen.findByRole("img", { name: "封面的分享圖" });
    await user.keyboard("{Escape}");
    scrollToCard(scroller, 4);
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    expect(within(screen.getByRole("dialog")).getByText("紀錄 · 第 5 張，共 12 張")).toBeInTheDocument();
    await screen.findByRole("img", { name: "紀錄的分享圖" });
  });

  describe("on the summary", () => {
    it("has 「分享圖片」 and 「複製連結」 in the bar, in place of 「分享這張」 and 「下一張」", () => {
      const { scroller } = renderDeck();
      scrollToCard(scroller, 11);
      expect(screen.queryByRole("button", { name: "分享這張" })).toBeNull();
      expect(screen.queryByRole("button", { name: "下一張" })).toBeNull();
      const share = screen.getByRole("button", { name: "分享圖片" });
      const copy = screen.getByRole("button", { name: "複製連結" });
      expect(share.parentElement).toBe(copy.parentElement);
      expect(share.parentElement).toHaveClass("gap-3", "h-12", "bottom-4", "pointer-events-none");
      expect(share).toHaveClass("pointer-events-auto", "h-12", "min-w-0", "flex-1", "rounded-[28px]", "bg-[#DB2777]", "text-white");
      expect(copy).toHaveClass("pointer-events-auto", "h-12", "min-w-0", "flex-1", "rounded-[28px]", "text-[#F8FAFC]");
      expect(copy).not.toHaveClass("bg-[#DB2777]");
    });

    it("opens the share panel for the summary, which has the landscape image too", async () => {
      const user = userEvent.setup();
      const { scroller } = renderDeck();
      scrollToCard(scroller, 11);
      await user.click(screen.getByRole("button", { name: "分享圖片" }));
      const dialog = screen.getByRole("dialog", { name: "分享這張卡" });
      expect(within(dialog).getByText("總結 · 第 12 張，共 12 張")).toBeInTheDocument();
      expect(within(within(dialog).getByRole("radiogroup", { name: "圖片尺寸" })).getAllByRole("radio")).toHaveLength(3);
      await screen.findByRole("img", { name: "總結的分享圖" });
      await user.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "分享圖片" })).toHaveFocus();
    });

    it("copies the summary's address with 「複製連結」, and says so", async () => {
      const user = userEvent.setup();
      const writeText = clipboard();
      const { scroller } = renderDeck();
      scrollToCard(scroller, 11);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina#summary`);
      expect(await screen.findByText("已複製分享連結")).toBeInTheDocument();
    });

    it("copies a month's with its month", async () => {
      const user = userEvent.setup();
      const writeText = clipboard();
      const ctx = recapContext(monthDocument());
      const { scroller } = renderDeck({ ctx, url: "/recap/2026/mina?month=11" });
      scrollToCard(scroller, 5);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina?month=11#summary`);
      await screen.findByText("已複製分享連結");
    });

    it("clears what the copy said when the deck moves to another card", async () => {
      const user = userEvent.setup();
      clipboard();
      const { scroller } = renderDeck();
      scrollToCard(scroller, 11);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      await screen.findByText("已複製分享連結");
      scrollToCard(scroller, 10);
      expect(screen.queryByText("已複製分享連結")).toBeNull();
    });
  });
});
