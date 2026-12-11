import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CardContent from "@/app/components/recap/CardContent";
import NightBackground from "@/app/components/recap/NightBackground";
import RecapDeck from "@/app/components/recap/RecapDeck";
import { LEGACY_CARDS } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, twitch, yearDocument } from "../fixtures/recap";
import { GLOBALS_CSS, allDeclarationsOf, declarationsOf, selectorsContaining } from "./css";

// The share panel draws an image when it opens, with an engine that needs a real browser: here it draws a blob at once.
vi.mock("@/lib/recap/share-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recap/share-image")>()),
  renderToPng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
  loadShareFonts: vi.fn(async () => true),
  warmShareEngine: vi.fn(),
  // The avatar the panel fetches for its images: none here, so the images draw the initial.
  inlinePicture: vi.fn(async () => null),
}));

// The deck of a recap (UI §5.2 to §5.4, and spec §6 for its look): one full-height card at a time, snapped into place, with a bar of
// progress and the VTuber's name over it, and the buttons for sharing and for the next card under it. jsdom lays nothing out, so the
// tests give the scroller the height of the visible part of an iPhone's Safari, 660 px (UI §5.2), and read its position back as
// card = scrollTop / 660.

const CARD = 660;
// The year's twelve cards and the tease that follows the cover (spec §7.1), and the records card as two, the longest stream and the late night
// (Task 10): 14 in all. The cover is the first, the totals the third, and the summary the last.
const YEAR_LABELS = [
  "封面", "猜猜看", "直播時數", "作息", "年曆", "最長的一場", "深夜", "第一場和最後一場", "招牌節目", "YouTube 和 Twitch", "里程碑", "型態", "成就", "收藏卡",
];
/** The month's: the cover, the tease, the totals, the stamp card (the calendar), the longest stream, the late night, the first and last streams, the highlight, and the summary. */
const MONTH_LABELS = ["封面", "猜猜看", "直播時數", "集點卡", "最長的一場", "深夜", "第一場和最後一場", "紀念章", "收藏卡"];
/** The index of the last card of the year's deck, and of the month's. */
const YEAR_LAST = 13;
const MONTH_LAST = 8;
/** The cards that Tasks 8, 10, 11 and 12 redrew, which lie on their own surfaces whatever the night's list says. */
const REDRAWN_LABELS = ["封面", "猜猜看", "直播時數", "最長的一場", "深夜", "第一場和最後一場", "收藏卡"];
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

/** The surface that a card is painted on: the one that its section's paper names in a class. */
const surfaceOfSection = (label: string) =>
  /(?:^|\s)recap-surface-(\w+)(?:\s|$)/.exec(screen.getByRole("region", { name: label }).firstElementChild!.className)?.[1];

/**
 * Takes the cards off the list of those still drawn in the night (P15), so that each of them is on the surface of its own, as it will be
 * once its task has redrawn it. The year's calendar has no `variant` and stays in the night whatever the list says.
 */
const redrawEveryCard = () => vi.spyOn(LEGACY_CARDS, "has").mockReturnValue(false);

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

  it("is a column 440 px wide at most, and on a wide screen at most 900 px tall", () => {
    const { scroller } = renderDeck();
    const column = screen.getByRole("main");
    expect(column).toHaveClass("h-dvh", "w-full", "max-w-[440px]", "md:h-[min(100dvh,900px)]");
    expect(column).toContainElement(scroller);
    for (const section of screen.getAllByRole("region")) expect(section).toHaveClass("md:h-[min(100dvh,900px)]");
  });

  // Spec §6: the progress bar at the top takes the place of the dots down the side.
  it("has no dots down its side", () => {
    renderDeck();
    expect(screen.queryByTestId("recap-dots")).toBeNull();
  });

  it("puts a month's own cards in the deck", () => {
    renderDeck({ ctx: recapContext(monthDocument()) });
    expect(labelsOf()).toEqual(MONTH_LABELS);
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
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

// Spec §6: the page behind the cards is the VTuber's light with a dot every 18 px, and each card is painted on one surface of its own.
describe("the deck's surfaces", () => {
  it("lays the deck on the light surface with dots, the whole screen of it", () => {
    renderDeck();
    const deck = screen.getByRole("main").closest(".recap-surface-light");
    expect(deck).not.toBeNull();
    expect(deck).toHaveClass("fixed", "inset-0");
    expect(deck).not.toHaveClass("recap-night");
    expect(screen.getByRole("main").parentElement).toBe(deck);
  });

  it("lays each card on a paper of its own, filling its section, and the night while the card has not been redrawn", () => {
    renderDeck();
    // The cover, the tease and the totals, which Task 8 redrew, are on the light, the soft and the base, the longest stream and the late
    // night, which Task 10 did, on the soft and the sky, the first and last streams, which Task 11 did, on the light, and the collector's card,
    // which Task 12 did, on the light: no night under them.
    const own: Record<string, string> = {
      封面: "light", 猜猜看: "soft", 直播時數: "base", 最長的一場: "soft", 深夜: "sky", 第一場和最後一場: "light", 收藏卡: "light",
    };
    expect(REDRAWN_LABELS).toEqual(Object.keys(own));
    for (const section of screen.getAllByRole("region")) {
      const label = section.getAttribute("aria-label")!;
      const paper = section.firstElementChild!;
      expect(paper, label).toHaveClass(`recap-surface-${own[label] ?? "night"}`, "absolute", "inset-0");
      expect(paper.classList.contains("recap-night"), label).toBe(own[label] === undefined);
      expect(paper.querySelector("[data-overflow]")).not.toBeNull();
    }
  });

  // R26: the sky paints a city on the bottom of its paper, and the late night's card stands on it, so it is given the whole of its area (CardContent
  // `fill`) and puts its window on the bottom itself. Every other card stays in the middle of its area.
  it("gives the card on the sky the whole of its area, and every other card the middle of it", () => {
    renderDeck();
    for (const section of screen.getAllByRole("region")) {
      const label = section.getAttribute("aria-label")!;
      const wrapper = section.querySelector<HTMLElement>("[data-overflow]")!.firstElementChild!;
      if (label === "深夜") {
        expect(wrapper, label).toHaveClass("flex", "flex-1", "flex-col");
        expect(wrapper, label).not.toHaveClass("my-auto");
      } else {
        expect(wrapper, label).toHaveClass("my-auto");
        expect(wrapper, label).not.toHaveClass("flex-1");
      }
    }
  });

  it("lays each card on the surface of its own once it is no longer one of the night's, and the year's calendar on the night still", () => {
    redrawEveryCard();
    renderDeck();
    expect(YEAR_LABELS.map(surfaceOfSection)).toEqual([
      "light", "soft", "base", "soft", "night", "soft", "sky", "light", "base", "soft", "deep", "light", "base", "light",
    ]);
    // Only the night's paper carries the night's own look.
    for (const section of screen.getAllByRole("region")) {
      expect(section.firstElementChild!.classList.contains("recap-night")).toBe(surfaceOfSection(section.getAttribute("aria-label")!) === "night");
    }
  });

  it("lays a month's cards on their surfaces too", () => {
    redrawEveryCard();
    renderDeck({ ctx: recapContext(monthDocument()) });
    expect(MONTH_LABELS.map(surfaceOfSection)).toEqual([
      "light", "soft", "base", "light", "soft", "sky", "light", "base", "light",
    ]);
  });

  // Task 9 redrew a month's calendar as the stamp card, Task 10 the records as the longest stream and the late night, Task 11 the first and last
  // streams and added the highlight, and Task 12 the summary as the collector's card: each is on its own surface with no night under it, whatever
  // the list of the night's says, and a month has no card left on the night.
  it("lays each of a month's cards on its own surface, with no card of the month left on the night", () => {
    renderDeck({ ctx: recapContext(monthDocument()) });
    expect(MONTH_LABELS.map(surfaceOfSection)).toEqual(["light", "soft", "base", "light", "soft", "sky", "light", "base", "light"]);
    expect(screen.getByRole("region", { name: "集點卡" }).firstElementChild!.classList.contains("recap-night")).toBe(false);
    expect(within(screen.getByRole("region", { name: "集點卡" })).getByTestId("stamp-card")).toBeInTheDocument();
  });
});

describe("the deck's bars", () => {
  // Spec §6: the number of the card is for whoever cannot see the bar of progress.
  it("counts the card in view for a screen reader only, and politely, out of the cards shown", () => {
    const { scroller } = renderDeck();
    const counter = screen.getByText("1 / 14");
    expect(counter).toHaveAttribute("aria-live", "polite");
    expect(counter).toHaveClass("sr-only");
    scrollToCard(scroller, 2);
    expect(counter).toHaveTextContent("3 / 14");
  });

  it("counts the cards of a month out of its own", () => {
    const { scroller } = renderDeck({ ctx: recapContext(monthDocument()) });
    const counter = screen.getByText("1 / 9");
    expect(counter).toHaveClass("sr-only");
    expect(counter).toHaveAttribute("aria-live", "polite");
    scrollToCard(scroller, MONTH_LAST);
    expect(counter).toHaveTextContent("9 / 9");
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
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "關閉回顧" })).toBeInTheDocument();
  });

  // Spec §6: a segment 3 px tall for each card, 3 px apart; the cards seen and the one in view are lit.
  it("shows one progress segment per card, for the eye only, the cards seen and the one in view lit", () => {
    const { scroller } = renderDeck();
    const progress = screen.getByTestId("recap-progress");
    expect(progress).toHaveAttribute("aria-hidden", "true");
    expect(progress.children).toHaveLength(14);
    const lit = () => [...progress.children].map((segment) => segment.getAttribute("data-lit"));
    expect(lit()).toEqual(["true", ...Array<string>(13).fill("false")]);
    scrollToCard(scroller, 4);
    expect(lit()).toEqual([...Array<string>(5).fill("true"), ...Array<string>(9).fill("false")]);
    // Back up the deck, the cards that are ahead of the one in view go dark again.
    scrollToCard(scroller, 1);
    expect(lit()).toEqual(["true", "true", ...Array<string>(12).fill("false")]);
    scrollToCard(scroller, YEAR_LAST);
    expect(lit()).toEqual(Array<string>(14).fill("true"));
    // Nothing in it can be pressed or tabbed to.
    expect(within(progress).queryAllByRole("button")).toHaveLength(0);
  });

  it("draws the segments 3 px tall and 3 px apart, in the colours that the surface in view gives them", () => {
    const { scroller } = renderDeck();
    const progress = screen.getByTestId("recap-progress");
    expect(progress).toHaveClass("flex", "gap-[3px]", "pointer-events-none");
    for (const segment of progress.children) expect(segment).toHaveClass("h-[3px]", "flex-1", "rounded-full");
    expect(progress.children[0]).toHaveClass("bg-surface-progress-on");
    expect(progress.children[0]).not.toHaveClass("bg-surface-progress-off");
    expect(progress.children[1]).toHaveClass("bg-surface-progress-off");
    expect(progress.children[1]).not.toHaveClass("bg-surface-progress-on");
    scrollToCard(scroller, 1);
    expect(progress.children[1]).toHaveClass("bg-surface-progress-on");
  });

  it("gives every control a name and the size of a thumb", () => {
    renderDeck();
    expect(screen.getByRole("button", { name: "關閉回顧" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "下一張" })).toHaveClass("h-12", "w-12", "rounded-full");
  });

  // Spec §6 and the mockups: the progress bar is 10 px from the top and 14 px from each side, and the row of who it is, 44 px tall to
  // hold the close button, starts 18 px from the top, under it.
  it("sits the progress bar 10 px from the top, the identity row under it 44 px tall, and the bottom bar 16 px from the bottom", () => {
    renderDeck();
    const progress = screen.getByTestId("recap-progress");
    expect(progress).toHaveClass("absolute", "top-2.5", "inset-x-3.5");
    const identity = screen.getByRole("button", { name: "關閉回顧" }).parentElement!;
    expect(identity).toHaveClass("absolute", "top-[18px]", "h-11", "pl-3.5", "pr-1");
    expect(progress.compareDocumentPosition(identity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "下一張" }).parentElement).toHaveClass("bottom-4", "h-12");
  });

  it("draws who it is in the colour of the surface in view: a 26 px avatar, the name and the period, and the close button", () => {
    renderDeck();
    const close = screen.getByRole("button", { name: "關閉回顧" });
    const identity = close.parentElement!;
    // A circle of 26 px in the palette (PaletteAvatar): without its picture, the initial is the palette's, and not the brand gradient's.
    const avatar = within(identity).getByTestId("palette-avatar");
    expect(avatar).toHaveClass("h-[26px]", "w-[26px]", "rounded-full", "bg-recap-soft");
    fireEvent.error(avatar.querySelector("img")!);
    expect(avatar).toHaveTextContent("汐");
    expect(avatar.firstElementChild).toHaveClass("text-recap-strong");
    expect(topBar().getByText("汐月ミナ").closest("p")).toHaveClass("text-[13px]", "text-surface-fg");
    expect(topBar().getByText("· 2026 回顧").closest("p")).toBe(topBar().getByText("汐月ミナ").closest("p"));
    expect(close).toHaveClass("text-surface-fg", "pointer-events-auto");
    // It has no button drawn around the X, but its focus ring is as round as the other buttons' are.
    expect(close).toHaveClass("rounded-full");
    expect(close).not.toHaveClass("border", "bg-[rgba(255,255,255,0.10)]");
  });

  it("themes the bars by the card in view: the column takes the surface's tokens, and follows the scroll", () => {
    redrawEveryCard();
    const { scroller } = renderDeck();
    const column = screen.getByRole("main");
    expect(column).toHaveAttribute("data-surface", "light");
    expect(column).toHaveClass("recap-tokens-light");
    scrollToCard(scroller, 1);
    expect(column).toHaveAttribute("data-surface", "soft");
    expect(column).toHaveClass("recap-tokens-soft");
    scrollToCard(scroller, 2);
    expect(column).toHaveAttribute("data-surface", "base");
    expect(column).toHaveClass("recap-tokens-base");
    expect(column).not.toHaveClass("recap-tokens-light");
    scrollToCard(scroller, 10);
    expect(column).toHaveAttribute("data-surface", "deep");
    expect(column).toHaveClass("recap-tokens-deep");
    // The late night's card is in the sky, which has the tokens of the deep surface and its own colour.
    scrollToCard(scroller, 6);
    expect(column).toHaveAttribute("data-surface", "sky");
    expect(column).toHaveClass("recap-tokens-sky");
    // The year's calendar is still in the night, which has the tokens of the deep surface.
    scrollToCard(scroller, 4);
    expect(column).toHaveAttribute("data-surface", "night");
    expect(column).toHaveClass("recap-tokens-night");
    scrollToCard(scroller, 0);
    expect(column).toHaveAttribute("data-surface", "light");
    expect(column.className.match(/recap-tokens-\w+/g)).toEqual(["recap-tokens-light"]);
  });

  it("themes the bars as the night while the card in view is one of the night's", () => {
    // The cover is redrawn (Task 8), so the deck opens on the light; the rhythm, the first card that is still the night's, is the fourth.
    const { scroller } = renderDeck();
    expect(screen.getByRole("main")).toHaveAttribute("data-surface", "light");
    scrollToCard(scroller, 3);
    expect(screen.getByRole("main")).toHaveAttribute("data-surface", "night");
    expect(screen.getByRole("main")).toHaveClass("recap-tokens-night");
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
    expect(screen.getByText("3 / 14")).toBeInTheDocument();
    // Short of halfway between two cards is the one it is leaving; past halfway is the one it is going to.
    scroller.scrollTop = CARD * 3 + 329;
    fireEvent.scroll(scroller);
    expect(screen.getByText("4 / 14")).toBeInTheDocument();
    scroller.scrollTop = CARD * 3 + 331;
    fireEvent.scroll(scroller);
    expect(screen.getByText("5 / 14")).toBeInTheDocument();
  });

  it("stays on a card of the deck however far the page is pulled past either end", () => {
    const { scroller } = renderDeck();
    scroller.scrollTop = -80;
    fireEvent.scroll(scroller);
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    scroller.scrollTop = YEAR_LAST * CARD + 120;
    fireEvent.scroll(scroller);
    expect(screen.getByText("14 / 14")).toBeInTheDocument();
  });

  it("writes the card into the address with replaceState, so Back does not step through the cards", () => {
    const { scroller, replaceState } = renderDeck();
    expect(replaceState).not.toHaveBeenCalled();
    scrollToCard(scroller, 3);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina#rhythm");
    scrollToCard(scroller, 0);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina");
    expect(window.location.pathname + window.location.hash).toBe("/recap/2026/mina");
  });

  it("writes the main slug and the month, whichever address the page was reached by", () => {
    const { scroller, replaceState } = renderDeck({ url: "/recap/2026/someAlias?month=11", ctx: recapContext(monthDocument()) });
    scrollToCard(scroller, 3);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina?month=11#calendar");
  });

  it("writes the address once for a card, however many scroll events it took to get there", () => {
    const { scroller, replaceState } = renderDeck();
    scrollToCard(scroller, 2);
    scrollToCard(scroller, 2);
    scroller.scrollTop = 2 * CARD + 5;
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
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    act(() => frames.shift()!(0));
    expect(screen.getByText("2 / 14")).toBeInTheDocument();
    // The next event, in a later frame, gets its own read.
    scroller.scrollTop = CARD * 2;
    fireEvent.scroll(scroller);
    expect(frames).toHaveLength(1);
    act(() => frames.shift()!(0));
    expect(screen.getByText("3 / 14")).toBeInTheDocument();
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
    expect(scroller.scrollTop).toBe(4 * CARD);
    expect(screen.getByText("5 / 14")).toBeInTheDocument();
    // The address already says so.
    expect(replaceState).not.toHaveBeenCalled();
  });

  it.each(["#nope", "#", "", "#__proto__", "#constructor", "#toString", "#songs", "#CALENDAR"])("opens on the cover when the address ends in %j", (hash) => {
    const { scroller, replaceState } = renderDeck({ url: `/recap/2026/mina${hash}` });
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("opens a month on the cover when the address names a card only a year has", () => {
    const { scroller } = renderDeck({ url: "/recap/2026/mina?month=11#rhythm", ctx: recapContext(monthDocument()) });
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
  });

  // Review Focus 2: a card was shared as `#records` before the redesign split it, and the link must still land where it was meant to. The
  // longest stream is the card that the old one began with, so a link to #records opens on it, and the address becomes its own.
  describe("a link that was shared before the redesign", () => {
    it("opens #records on the longest stream's card, and writes #longest in the address", () => {
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina?month=11#records", ctx: recapContext(monthDocument()) });
      expect(scroller.scrollTop).toBe(4 * CARD);
      expect(screen.getByText("5 / 9")).toBeInTheDocument();
      expect(replaceState).toHaveBeenCalledTimes(1);
      expect(replaceState).toHaveBeenCalledWith(null, "", "/recap/2026/mina?month=11#longest");
      expect(window.location.pathname + window.location.search + window.location.hash).toBe("/recap/2026/mina?month=11#longest");
    });

    it("does the same for a year, which has the longest stream's card after its calendar", () => {
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina#records" });
      expect(scroller.scrollTop).toBe(5 * CARD);
      expect(screen.getByText("6 / 14")).toBeInTheDocument();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/recap/2026/mina#longest");
    });

    it("writes the main slug, whichever address the page was reached by", () => {
      const { replaceState } = renderDeck({ url: "/recap/2026/someAlias?month=11#records", ctx: recapContext(monthDocument()) });
      expect(replaceState).toHaveBeenCalledWith(null, "", "/recap/2026/mina?month=11#longest");
    });

    it("writes the address once, and the deck goes on from there as it does from any card", () => {
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina?month=11#records", ctx: recapContext(monthDocument()) });
      fireEvent.scroll(scroller);
      expect(replaceState).toHaveBeenCalledTimes(1);
      scrollToCard(scroller, 5);
      expect(replaceState).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina?month=11#night");
    });

    it("opens #records on the cover, as an unknown address, when the recap has no longest stream's card", () => {
      const few = monthDocument(); few.records = null; few.cards = few.cards.filter((id) => id !== "records");
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina?month=11#records", ctx: recapContext(few) });
      expect(scroller.scrollTop).toBe(0);
      expect(screen.getByText("1 / 7")).toBeInTheDocument();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("does not read #records as a card of its own, which no deck has any more", () => {
      renderDeck({ url: "/recap/2026/mina#records" });
      expect(labelsOf()).not.toContain("紀錄");
    });
  });

  describe("the late night's address", () => {
    it("opens #night on the late night's card, which the address already says", () => {
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina?month=11#night", ctx: recapContext(monthDocument()) });
      expect(scroller.scrollTop).toBe(5 * CARD);
      expect(screen.getByText("6 / 9")).toBeInTheDocument();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("opens #night on the cover when the recap has no late night, as it does for any card it does not have", () => {
      const early = monthDocument();
      // 19:30 to 23:30: the latest sign-off was before midnight, so there is no card for it.
      early.records!.latestSignOff = twitch("twitch:1201", "x", "2026-11-14T11:30:00Z", "2026-11-14T15:30:00Z");
      const { scroller, replaceState } = renderDeck({ url: "/recap/2026/mina?month=11#night", ctx: recapContext(early) });
      expect(labelsOf()).not.toContain("深夜");
      expect(scroller.scrollTop).toBe(0);
      expect(screen.getByText("1 / 8")).toBeInTheDocument();
      expect(replaceState).not.toHaveBeenCalled();
    });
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
    expect(scrollTo).toHaveBeenLastCalledWith({ top: YEAR_LAST * CARD, behavior: "smooth" });
  });

  it("stays on the first and the last card, however far a key goes past them", async () => {
    const { scroller, scrollTo } = renderDeck();
    await userEvent.keyboard("{ArrowUp}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
    scrollToCard(scroller, YEAR_LAST);
    await userEvent.keyboard("{PageDown}");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: YEAR_LAST * CARD, behavior: "smooth" });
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
    scrollToCard(scroller, YEAR_LAST - 1);
    await userEvent.click(screen.getByRole("button", { name: "下一張" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: YEAR_LAST * CARD, behavior: "smooth" });
    scrollToCard(scroller, YEAR_LAST);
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
    expect(scrollTo).toHaveBeenLastCalledWith({ top: YEAR_LAST * CARD, behavior: "auto" });
  });

  it("asks for the reduced-motion setting when it scrolls, not once at the start", async () => {
    let reduce = false;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: reduce && query === "(prefers-reduced-motion: reduce)", media: query, addEventListener() {}, removeEventListener() {},
    }));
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

  // At 320 px a card's decoration (a star, the plate of the collector's card) can reach past the area, which cuts it at its edge, as it cuts
  // whatever reaches past it. What reaches past the right must not make the card scroll sideways either: the release before the redesign fixed
  // such a scroll at 320 px.
  it("never scrolls sideways: what reaches past its sides is cut at its edge", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    expect(container.querySelector("[data-overflow]")).toHaveClass("overflow-y-auto", "overflow-x-hidden");
  });

  it("centers what is short and scrolls what is long, both from the top", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveClass("flex", "h-full", "flex-col", "overflow-y-auto");
    expect(area.firstElementChild).toHaveClass("my-auto");
    expect(within(area).getByText("內容")).toBeInTheDocument();
  });

  // R26: a card that stands on something at the bottom of its paper has the whole of the area, and puts its parts at the top and the bottom of it
  // itself. The area scrolls for it as for any card when it is taller, and is flagged as running on in the same way.
  it("gives a card that asks for it the whole of the area, a column that stretches, with its parts at the top and the bottom", () => {
    const { container } = render(<CardContent fill><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    expect(area).toHaveClass("flex", "h-full", "flex-col", "overflow-y-auto");
    expect(area.firstElementChild).toHaveClass("flex", "flex-1", "flex-col");
    expect(area.firstElementChild).not.toHaveClass("my-auto");
    expect(within(area).getByText("內容")).toBeInTheDocument();
    sized(area, { scrollHeight: 900, clientHeight: 500 });
    fireEvent.scroll(area);
    expect(area).toHaveAttribute("data-overflow", "true");
    expect(area).toHaveAttribute("tabindex", "0");
  });

  // Fix round 1: a focus ring is 2 px wide and 2 px off what it is on, and `overflow` clips whatever goes past the padding
  // box, so the area holds the 4 px that a link or button against its edge needs to keep the whole ring. The wrapper gives up
  // the same 4 px, which leaves the content where the spec puts it: 350 x 518 at 390 x 660, 66 px under the top (the progress bar
  // at 10, the identity row from 18 to 62, and 4 px of air) and 76 px above the bottom (the bottom bar from 16 to 64, and 12).
  it("sits between the bars: its content 66 px under the top and 76 px above the bottom, 20 px in from the sides", () => {
    const { container } = render(<CardContent><p>內容</p></CardContent>);
    const area = container.querySelector<HTMLElement>("[data-overflow]")!;
    // 16 + 4 at the sides, 62 + 4 under the progress bar and the identity row, 72 + 4 above the bottom bar.
    expect(area.parentElement).toHaveClass("absolute", "inset-0", "px-4", "pt-[62px]", "pb-[72px]");
    expect(area).toHaveClass("p-1");
  });

  it("clears the bars of the deck it is in: the identity row ends 4 px above its content, and the bottom bar 12 px under it", () => {
    renderDeck();
    const identity = screen.getByRole("button", { name: "關閉回顧" }).parentElement!;
    const bottom = screen.getByRole("button", { name: "下一張" }).parentElement!;
    // top-[18px] + h-11 = 62 px, and bottom-4 + h-12 = 64 px: the wrapper's padding is 62 and 72, and the area's 4 px come on top of both.
    expect(identity).toHaveClass("top-[18px]", "h-11");
    expect(bottom).toHaveClass("bottom-4", "h-12");
    expect(areaOf("封面").parentElement).toHaveClass("pt-[62px]", "pb-[72px]");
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

  // Spec §6: 2 px wide and 2 px out, in the colour that the surface it is on gives it (ink on the light ones, white on the dark ones).
  it("draws the ring of what is on a surface 2 px wide and 2 px out, in the surface's own colour", () => {
    expect(declarationsOf(".recap-type :focus-visible")).toBe("outline: 2px solid var(--surface-focus); outline-offset: 2px;");
  });

  // Both rules are as specific as each other and neither is in a layer, so the one that comes later in the file is the one that wins where
  // they meet: in the night, which is inside the page's own `.recap-type`, and has no surface tokens of its own to take a colour from.
  it("lets the night's ring win where the night is inside a surface's, by coming after it in the file", () => {
    const surfaces = GLOBALS_CSS.search(/\.recap-type :focus-visible\s*\{/);
    const night = GLOBALS_CSS.search(/\.recap-night :focus-visible\s*\{/);
    expect(surfaces).toBeGreaterThan(-1);
    expect(night).toBeGreaterThan(surfaces);
  });

  it("draws its own ring 2 px inside its edge, where the fade at the bottom does not cut it off, on every surface", () => {
    // `mask-image` clips an element's outline to its border box, so a ring that is 2 px out never shows while the fade is on.
    expect(declarationsOf(".recap-night [data-overflow]:focus-visible")).toBe("outline-offset: -2px;");
    expect(declarationsOf(".recap-type [data-overflow]:focus-visible")).toBe("outline-offset: -2px;");
  });

  // The review of Task 15, M3: the dismiss button of a share link (useShareLink) is the site's, and it draws a ring of its own, a box-shadow,
  // when the keyboard focuses it. Inside the night the outline above comes with it, which made two rings. A utility in a layer cannot undo the
  // outline, since the rule above is in none, so the button's own ring goes by its attribute, and the night's outline is the ring that stays.
  // The toast is now outside the night, in its scope, which has the same ring.
  it("draws one ring on the dismiss button of a share link: the night's outline, with none of the button's own", () => {
    expect(declarationsOf(".recap-night [data-share-dismiss]:focus-visible")).toBe("box-shadow: none;");
    expect(declarationsOf(".recap-night-scope [data-share-dismiss]:focus-visible")).toBe("box-shadow: none;");
  });

  it("leaves the rest of the site its ring: nothing outside the night and its scope is told to take one off", () => {
    expect(selectorsContaining("data-share-dismiss")).toEqual([
      ".recap-night [data-share-dismiss]:focus-visible",
      ".recap-night-scope [data-share-dismiss]:focus-visible",
    ]);
  });

  it("draws no ring on the share panel's sheet itself, in the night or in its scope: its buttons and links have theirs", () => {
    expect(declarationsOf(".recap-night .share-sheet:focus-visible")).toBe("outline: none;");
    expect(declarationsOf(".recap-night-scope .share-sheet:focus-visible")).toBe("outline: none;");
    expect(selectorsContaining(".share-sheet:focus-visible")).toEqual([
      ".recap-night .share-sheet:focus-visible",
      ".recap-night-scope .share-sheet:focus-visible",
    ]);
  });

  // The share panel and the copy toast are the site's own, in its dark theme, and sit in the deck's light page: the scope gives them the
  // night's tokens, its type and its colour of text and its ring, and paints nothing.
  it("is the night without its paint, for what the night's tokens and ring are wanted: the share panel and the copy toast", () => {
    const scope = allDeclarationsOf(".recap-night-scope").join(" ");
    expect(scope).toContain("color-scheme: dark;");
    expect(scope).toContain("color: #F8FAFC;");
    expect(scope).toContain("--surface-focus: #F9A8D4;");
    expect(scope).toMatch(/font-family: var\(--font-dm-sans\), "DM Sans", "PingFang TC"/);
    expect(scope).not.toMatch(/background/);
    // The tokens of the dark theme, which the rule of `html.dark` and the night has, are the scope's as well.
    expect(selectorsContaining("recap-night-scope")).toContain(".recap-night-scope");
    expect(allDeclarationsOf(".recap-night-scope").join(" ")).toContain("--bg-surface: #1A1B2E;");
    expect(allDeclarationsOf(".recap-night-scope").join(" ")).toContain("--text-primary: #E8EAF0;");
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
    expect(scrollTo).toHaveBeenLastCalledWith({ top: YEAR_LAST * CARD, behavior: "smooth" });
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

  it("puts 「分享這張」 in the bottom bar as a capsule that fills it, in the colours of the surface in view, beside the round 「下一張」", () => {
    renderDeck();
    const share = screen.getByRole("button", { name: "分享這張" });
    const next = screen.getByRole("button", { name: "下一張" });
    expect(share.parentElement).toBe(next.parentElement);
    expect(share.parentElement).toHaveClass("gap-2.5", "h-12", "bottom-4", "px-4", "pointer-events-none");
    expect(share).toHaveClass("pointer-events-auto", "h-12", "min-w-0", "flex-1", "rounded-full", "bg-surface-share-bg", "text-surface-share-fg");
    // The pink of the night and the shadow under it are gone with the night.
    expect(share.className).not.toMatch(/DB2777|rgba\(219/);
    expect(share.querySelector("svg")).toHaveClass("lucide-share-2");
    // The share is the main thing to do, so it comes first; the round button for the next card is at the end of the bar.
    expect(share.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("points the next button down with a chevron, in the colours of the surface in view", () => {
    renderDeck();
    const next = screen.getByRole("button", { name: "下一張" });
    expect(next).toHaveClass(
      "pointer-events-auto", "h-12", "w-12", "rounded-full", "border-[1.5px]", "border-surface-next-border", "bg-surface-next-bg", "text-surface-next-fg",
    );
    const icon = next.querySelector("svg")!;
    expect(icon).toHaveClass("lucide-chevron-down");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(next.querySelector(".lucide-arrow-down")).toBeNull();
  });

  it("leaves the next button off the last card, and keeps the share capsule there", () => {
    const { scroller } = renderDeck();
    scrollToCard(scroller, YEAR_LAST - 1);
    expect(screen.getByRole("button", { name: "下一張" })).toBeInTheDocument();
    scrollToCard(scroller, YEAR_LAST);
    expect(screen.queryByRole("button", { name: "下一張" })).toBeNull();
    expect(screen.getByRole("button", { name: "分享收藏卡" })).toBeInTheDocument();
  });

  it("says 「分享這張」 on every card but the summary, which says 「分享收藏卡」 and has 「複製連結」", () => {
    const { scroller } = renderDeck();
    for (let card = 0; card < 14; card++) {
      scrollToCard(scroller, card);
      const summary = card === YEAR_LAST;
      expect(screen.queryByRole("button", { name: "分享這張" }) !== null, `card ${card + 1}`).toBe(!summary);
      expect(screen.queryByRole("button", { name: "分享收藏卡" }) !== null, `card ${card + 1}`).toBe(summary);
      expect(screen.queryByRole("button", { name: "複製連結" }) !== null, `card ${card + 1}`).toBe(summary);
      // The old words are not left on any card.
      expect(screen.queryByRole("button", { name: "分享圖片" }), `card ${card + 1}`).toBeNull();
    }
  });

  it("opens the share panel for the card in view", async () => {
    const user = userEvent.setup();
    const { scroller } = renderDeck();
    scrollToCard(scroller, 3);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    const dialog = screen.getByRole("dialog", { name: "分享這張卡" });
    expect(within(dialog).getByText("作息 · 第 4 張，共 14 張")).toBeInTheDocument();
    expect(dialog).toHaveFocus();
    expect(await screen.findByRole("img", { name: "作息的分享圖" })).toBeInTheDocument();
  });

  it("opens it for another card when another card is in view", async () => {
    const user = userEvent.setup();
    const { scroller } = renderDeck();
    scrollToCard(scroller, 4);
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    expect(within(screen.getByRole("dialog")).getByText("年曆 · 第 5 張，共 14 張")).toBeInTheDocument();
    await screen.findByRole("img", { name: "年曆的分享圖" });
  });

  it("opens it in the night's scope, as a sibling of the column, so that the focus ring and the colours are the night's and the column can be left as it is", async () => {
    const user = userEvent.setup();
    renderDeck();
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    const dialog = screen.getByRole("dialog");
    const scope = dialog.closest(".recap-night-scope");
    expect(scope).not.toBeNull();
    expect(dialog.closest("main")).toBeNull();
    // The scope is on the page of the deck, beside the column, and paints nothing: the page behind the panel is still the VTuber's.
    expect(scope!.parentElement).toBe(screen.getByRole("main").parentElement);
    expect(scope).not.toHaveClass("recap-night");
    expect([...scope!.classList].filter((name) => name.startsWith("recap-surface-"))).toEqual([]);
    await screen.findByRole("img", { name: "封面的分享圖" });
  });

  it("puts the copy toast of the summary in the night's scope too, outside the column", async () => {
    const user = userEvent.setup();
    clipboard();
    const { scroller } = renderDeck();
    scrollToCard(scroller, YEAR_LAST);
    await user.click(screen.getByRole("button", { name: "複製連結" }));
    const toast = await screen.findByText("已複製分享連結");
    expect(toast.closest(".recap-night-scope")).not.toBeNull();
    expect(toast.closest("main")).toBeNull();
    expect(screen.getByRole("status").closest(".recap-night-scope")).not.toBeNull();
  });

  it("has the night's scope on the page the whole time, so that nothing of it is drawn anew when the panel or the toast comes", () => {
    renderDeck();
    const scopes = document.querySelectorAll(".recap-night-scope");
    expect(scopes).toHaveLength(1);
    expect(scopes[0]!.parentElement).toBe(screen.getByRole("main").parentElement);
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
    scrollToCard(scroller, 5);
    await user.click(screen.getByRole("button", { name: "分享這張" }));
    expect(within(screen.getByRole("dialog")).getByText("最長的一場 · 第 6 張，共 14 張")).toBeInTheDocument();
    await screen.findByRole("img", { name: "最長的一場的分享圖" });
  });

  describe("on the summary", () => {
    it("has 「分享收藏卡」 and 「複製連結」 in the bar, in place of 「分享這張」 and 「下一張」", () => {
      const { scroller } = renderDeck();
      scrollToCard(scroller, YEAR_LAST);
      expect(screen.queryByRole("button", { name: "分享這張" })).toBeNull();
      expect(screen.queryByRole("button", { name: "下一張" })).toBeNull();
      const share = screen.getByRole("button", { name: "分享收藏卡" });
      const copy = screen.getByRole("button", { name: "複製連結" });
      expect(share.parentElement).toBe(copy.parentElement);
      expect(share.parentElement).toHaveClass("gap-2.5", "h-12", "bottom-4", "pointer-events-none");
      expect(share).toHaveClass("pointer-events-auto", "h-12", "min-w-0", "flex-1", "rounded-full", "bg-surface-share-bg", "text-surface-share-fg");
      expect(share.querySelector("svg")).toHaveClass("lucide-share-2");
      // 「複製連結」 is styled like the next button of the other cards: an outline in the surface's colours, as wide as its words.
      expect(copy).toHaveClass(
        "pointer-events-auto", "h-12", "rounded-full", "border-[1.5px]", "border-surface-next-border", "bg-surface-next-bg", "text-surface-next-fg",
      );
      expect(copy).not.toHaveClass("bg-surface-share-bg");
      expect(copy).not.toHaveClass("flex-1");
    });

    it("opens the share panel for the summary, which has the landscape image too", async () => {
      const user = userEvent.setup();
      const { scroller } = renderDeck();
      scrollToCard(scroller, YEAR_LAST);
      await user.click(screen.getByRole("button", { name: "分享收藏卡" }));
      const dialog = screen.getByRole("dialog", { name: "分享這張卡" });
      expect(within(dialog).getByText("收藏卡 · 第 14 張，共 14 張")).toBeInTheDocument();
      expect(within(within(dialog).getByRole("radiogroup", { name: "圖片尺寸" })).getAllByRole("radio")).toHaveLength(3);
      await screen.findByRole("img", { name: "收藏卡的分享圖" });
      await user.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "分享收藏卡" })).toHaveFocus();
    });

    it("copies the summary's address with 「複製連結」, and says so", async () => {
      const user = userEvent.setup();
      const writeText = clipboard();
      const { scroller } = renderDeck();
      scrollToCard(scroller, YEAR_LAST);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina#summary`);
      expect(await screen.findByText("已複製分享連結")).toBeInTheDocument();
    });

    it("copies a month's with its month", async () => {
      const user = userEvent.setup();
      const writeText = clipboard();
      const ctx = recapContext(monthDocument());
      const { scroller } = renderDeck({ ctx, url: "/recap/2026/mina?month=11" });
      scrollToCard(scroller, MONTH_LAST);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/recap/2026/mina?month=11#summary`);
      await screen.findByText("已複製分享連結");
    });

    it("clears what the copy said when the deck moves to another card", async () => {
      const user = userEvent.setup();
      clipboard();
      const { scroller } = renderDeck();
      scrollToCard(scroller, YEAR_LAST);
      await user.click(screen.getByRole("button", { name: "複製連結" }));
      await screen.findByText("已複製分享連結");
      scrollToCard(scroller, YEAR_LAST - 1);
      expect(screen.queryByText("已複製分享連結")).toBeNull();
    });
  });
});
