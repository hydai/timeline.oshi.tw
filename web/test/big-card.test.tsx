import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import BigStreamCard from "@/app/components/BigStreamCard";
import { LooksContext } from "@/app/components/LooksContext";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import { NO_LOOKS } from "@/lib/channel-looks";
import type { TimelineItem } from "@/lib/types";
import { channel, live, milestone, NOW, recent, upcoming, VIVID } from "./fixtures/timeline";

// The big card of a VTuber's page (site redesign §9.4): the first stream that the page lists, drawn large above the rest. jsdom lays nothing out and reads no
// stylesheet, so these tests pin what the card writes into the DOM: its class, the palette it carries, the words, the picture or what stands in its place, and
// the button with its colours as roles. What `.tl-card-big` makes of the roles is in look-css.test.ts, and how it looks and breaks is proved in a browser.

const LIVE_SINCE = "2026-12-15T20:04:00+08:00";
const IN_HALF_AN_HOUR = "2026-12-15T21:00:00+08:00";
const TOMORROW = "2026-12-16T22:00:00+08:00";

/** The card is drawn inside the page's context, which has the palette of c01 and none for any other VTuber. */
const looked = (ui: ReactElement) => <LooksContext.Provider value={{ ...NO_LOOKS, palettes: { c01: VIVID } }}>{ui}</LooksContext.Provider>;
const inLooks = (ui: ReactElement) => render(looked(ui));
/** The card that a render drew: its root. */
const root = (container: HTMLElement) => container.firstElementChild as HTMLElement;
/** The line under the title, which says when the stream starts or began: the one piece of text that is 13.5 px. */
const lineOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".text-\\[13\\.5px\\]")!;
/** The same item, of a channel that has an avatar. */
const withAvatar = (item: TimelineItem): TimelineItem => ({ ...item, channel: channel("c01", { avatar: "https://example.test/avatar.png" }) });

describe("BigStreamCard", () => {
  it("tells a live stream's start and time, with a way to it", () => {
    const { container } = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { title: "深夜雜談" })} nowMs={NOW} />);

    expect(lineOf(container).textContent).toBe("20:04 開台，已經播了 26 分");
    // The clock time and the minutes are Nunito's, and the minutes are held to their unit.
    expect([...lineOf(container).querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["20:04", "26"]);
    expect([...lineOf(container).querySelectorAll(".whitespace-pre")].map((held) => held.textContent)).toContain("26 分");
    const link = screen.getByRole("link", { name: "去看直播" });
    expect(link).toHaveAttribute("href", "https://example.test/c01");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // It is the one way to the stream: the card itself is not a link.
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(root(container).tagName).toBe("ARTICLE");
  });

  it("tells how long until the next stream, with a way to wait for it", () => {
    const { container } = inLooks(<BigStreamCard item={upcoming("c01", IN_HALF_AN_HOUR, { title: "晚上的歌枠" })} nowMs={NOW} />);

    expect(lineOf(container).textContent).toBe("今天 21:00 開台，還有 30 分");
    const link = screen.getByRole("link", { name: "先去等" });
    expect(link).toHaveAttribute("href", "https://example.test/c01");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByText("去看直播")).not.toBeInTheDocument();

    // Further off it says the day and the time alone, and there is no count to wait on.
    const later = inLooks(<BigStreamCard item={upcoming("c01", TOMORROW)} nowMs={NOW} />);
    expect(lineOf(later.container).textContent).toBe("明天 22:00 開台");
  });

  // The page may draw it at 00:10 for a stream that was due at 23:30 the evening before: that is the hour in which it is still thought to be due, and the
  // rail files it under today. The card says the day it was scheduled for, in the words that a day is written in, and has no 「昨天」 or count of its own.
  it("writes the day that a stream late from yesterday was scheduled for, as a day is written", () => {
    const afterMidnight = Date.parse("2026-12-16T00:10:00+08:00");
    const { container } = inLooks(<BigStreamCard item={upcoming("c01", "2026-12-15T23:30:00+08:00")} nowMs={afterMidnight} />);

    expect(lineOf(container).textContent).toBe("12/15 23:30 開台");
    expect(container).not.toHaveTextContent(/昨天|還有/);
    expect(screen.getByRole("link", { name: "先去等" })).toBeInTheDocument();
  });

  it("has no button without a url", () => {
    for (const item of [live("c01", LIVE_SINCE, { url: null }), upcoming("c01", IN_HALF_AN_HOUR, { url: null })]) {
      const { container, unmount } = inLooks(<BigStreamCard item={item} nowMs={NOW} />);
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(container.querySelector("a")).toBeNull();
      expect(container).not.toHaveTextContent(/去看直播|先去等/);
      // What the card tells is still there.
      expect(lineOf(container).textContent).toMatch(/開台/);
      unmount();
    }
  });

  it("draws the VTuber when there is no thumbnail", () => {
    const { container } = inLooks(<BigStreamCard item={withAvatar(live("c01", LIVE_SINCE, { thumbnail: null }))} nowMs={NOW} />);

    const blank = container.querySelector<HTMLElement>(".tl-thumb-blank")!;
    expect(blank).not.toBeNull();
    // The avatar, ringed, in the middle of the dotted soft, and no picture of a stream.
    expect(blank.querySelector("img")).toHaveAttribute("src", "https://example.test/avatar.png");
    expect(container.querySelectorAll("img")).toHaveLength(1);
    const avatar = blank.querySelector<HTMLElement>(".tl-avatar-ring")!;
    expect(avatar).not.toBeNull();
    // The box is a 16:9 one, a good deal bigger than the 104 px of a small card's, and the avatar is made to fit it. The tile centres the avatar and the LIVE
    // sticker is in the corner of the box, which is how the two stay clear of each other: the gap between them is for a browser to measure.
    expect(avatar.style.width).toBe("72px");
    expect(blank).toHaveClass("grid", "place-items-center");
    expect(screen.getByText("LIVE").parentElement).toBe(blank.parentElement);
    expect(screen.getByText("LIVE")).toHaveClass("absolute", "left-1.5", "top-1.5");
  });

  it("shows the picture of the stream in a 16:9 box, and the dotted soft in its place when it fails to load", () => {
    const { container } = inLooks(<BigStreamCard item={upcoming("c01", IN_HALF_AN_HOUR, { thumbnail: "https://example.test/t.jpg" })} nowMs={NOW} />);

    expect(container.querySelector(".tl-thumb-blank")).toBeNull();
    const picture = container.querySelector('img[src="https://example.test/t.jpg"]')!;
    expect(picture).toHaveAttribute("alt", "");
    expect(picture.parentElement).toHaveClass("aspect-video", "overflow-hidden", "relative");
    fireEvent.error(picture);
    expect(container.querySelector(".tl-thumb-blank")).not.toBeNull();
    expect(container.querySelector('img[src="https://example.test/t.jpg"]')).toBeNull();
  });

  // The box is 16:9, so `object-cover` crops away the black bands over and under the picture of YouTube's 4:3 hqdefault.jpg, but the row at the box's edge still
  // takes some of their black: a dark hairline along the top or the bottom. The picture is scaled as a small card's is (cards.test.tsx), and the box's overflow and
  // its rounded corners cut what the scale adds. jsdom lays nothing out, so this pins the classes.
  it("scales the thumbnail a little in its box, so that a letterboxed picture leaves no dark edge", () => {
    const { container } = inLooks(<BigStreamCard item={upcoming("c01", IN_HALF_AN_HOUR, { thumbnail: "https://example.test/t.jpg" })} nowMs={NOW} />);
    const picture = container.querySelector('img[src="https://example.test/t.jpg"]')!;
    expect(picture).toHaveClass("scale-[1.03]", "object-cover");
    expect(picture.parentElement).toHaveClass("overflow-hidden");
  });

  it("tries the picture of another stream afresh when the card is handed one, after a picture that failed", () => {
    const first = upcoming("c01", IN_HALF_AN_HOUR, { thumbnail: "https://example.test/first.jpg" });
    const { container, rerender } = inLooks(<BigStreamCard item={first} nowMs={NOW} />);
    fireEvent.error(container.querySelector('img[src="https://example.test/first.jpg"]')!);
    expect(container.querySelector(".tl-thumb-blank")).not.toBeNull();

    // The stream begins, and the page hands the card the live one, with a picture of its own.
    rerender(looked(<BigStreamCard item={live("c01", LIVE_SINCE, { thumbnail: "https://example.test/second.jpg" })} nowMs={NOW} />));
    expect(container.querySelector(".tl-thumb-blank")).toBeNull();
    expect(container.querySelector('img[src="https://example.test/second.jpg"]')).not.toBeNull();
  });

  it("puts a LIVE sticker on the picture of a live stream, and on no other", () => {
    const view = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { thumbnail: "https://example.test/t.jpg" })} nowMs={NOW} />);
    const sticker = screen.getByText("LIVE");
    // The base with its own text on it, over the picture, and the dot pulses where motion is welcome and nowhere else.
    expect(sticker).toHaveClass("bg-recap-base", "text-recap-on-base");
    expect(sticker.parentElement!.querySelector("img")).not.toBeNull();
    expect(sticker.firstElementChild).toHaveClass("motion-safe:animate-pulse");
    expect(sticker.firstElementChild!.className.split(/\s+/)).not.toContain("animate-pulse");
    view.unmount();

    const next = inLooks(<BigStreamCard item={upcoming("c01", IN_HALF_AN_HOUR)} nowMs={NOW} />);
    expect(next.queryByText("LIVE")).not.toBeInTheDocument();
  });

  it("is a card of its own class, in its VTuber's colours, and not a link that lifts", () => {
    const { container } = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE)} nowMs={NOW} />);
    expect(root(container)).toHaveClass("tl-card", "tl-card-big");
    // The class gives the colour, the border, the radius and the block behind the card, and is in no layer: nothing of those is asked for next to it.
    expect(root(container).className).not.toMatch(/\b(?:bg|border|rounded|text|shadow)-/);
    // The card is not a link, so a pointer over it lifts nothing.
    expect(root(container)).not.toHaveClass("tl-card-lift");
    expect(root(container).className).not.toMatch(/\bhover:/);
    expect(root(container).style.getPropertyValue("--recap-base")).toBe(VIVID.base);
    expect(root(container).style.getPropertyValue("--recap-ink")).toBe(VIVID.ink);
    expect(root(container).style.getPropertyValue("--recap-light-dots")).not.toBe("");

    const other = inLooks(<BigStreamCard item={upcoming("c02", IN_HALF_AN_HOUR)} nowMs={NOW} />);
    expect(root(other.container).style.getPropertyValue("--recap-base")).toBe(NEUTRAL_PALETTE.base);
    expect(root(other.container).style.getPropertyValue("--recap-ink")).toBe(NEUTRAL_PALETTE.ink);
  });

  it("sets the title in the font of the data, two lines at most and 15 px, and the stream with no title 直播紀錄", () => {
    const { container } = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { title: "一整串沒有空格的標題" })} nowMs={NOW} />);
    const title = screen.getByText("一整串沒有空格的標題");
    expect(title).toHaveClass("tl-data", "tl-card-title", "line-clamp-2", "text-[15px]");
    // It comes before the line and the button.
    expect(title.compareDocumentPosition(lineOf(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(screen.getByRole("link")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const untitled = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { title: "" })} nowMs={NOW} />);
    expect(untitled.getByText("直播紀錄")).toHaveClass("tl-data", "tl-card-title");
  });

  // The roles of the button are the VTuber's: ink with white text in light, and in dark their light with their ink on it. A target is 44 px high at least. The page
  // draws the ring of a focused control, so the button asks for none of its own, and it moves its colours alone: `transition-colors` would fade the ring in.
  it("sets the button in the VTuber's roles, 44 px high at least, with no ring and no fade of its own", () => {
    inLooks(<BigStreamCard item={live("c01", LIVE_SINCE)} nowMs={NOW} />);
    const button = screen.getByRole("link", { name: "去看直播" });

    expect(button).toHaveClass("bg-recap-ink", "text-white", "dark:bg-recap-light", "dark:text-recap-ink");
    expect(button).toHaveClass("min-h-11", "inline-flex", "items-center");
    expect(button.className).not.toMatch(/focus-visible|ring-|outline-/);
    // The colours may move and nothing else: it has no transition, or this one.
    const transitions = button.className.split(/\s+/).filter((name) => name.startsWith("transition"));
    expect(transitions.every((name) => name === "transition-[color,background-color]")).toBe(true);
    // A play icon in front of the words, which is decoration.
    const icon = button.querySelector("svg")!;
    expect(icon).toHaveClass("lucide-play");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(button.firstElementChild).toBe(icon);
  });

  // From 640 px the card is a row (site redesign §11): the picture on the left, at most 360 px wide, and the title, the line and the button on the right, in the gap and the
  // padding of the desktop mockup. Below that it is the stacked card that it was. jsdom lays nothing out, so this pins the classes that make the row and a browser proves
  // the sizes: the card is a block with its padding until `sm`, and the text, which has a box of its own only from `sm`, makes no box below it.
  it("is a row from 640 px, the picture at most 360 px wide on the left and the text on the right, and a stack below", () => {
    const { container } = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { thumbnail: "https://example.test/t.jpg" })} nowMs={NOW} />);
    const card = root(container);

    // Two sides: the box of the picture, and the text. The box has the picture and the sticker; the text has the title, the line and the button, in that order.
    expect(card.children).toHaveLength(2);
    const [picture, text] = [...card.children] as [HTMLElement, HTMLElement];
    expect(picture.querySelector("img")).not.toBeNull();
    expect(picture).toContainElement(screen.getByText("LIVE"));
    expect(text.children).toHaveLength(2);
    expect(text.children[0]).toHaveClass("tl-card-title");
    expect(text.children[1]).toContainElement(lineOf(container));
    expect(text.children[1]).toContainElement(screen.getByRole("link", { name: "去看直播" }));
    expect(lineOf(container).compareDocumentPosition(screen.getByRole("link")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Below 640 px nothing of a row is asked for: a block with its padding, as it was, and a text that is no box.
    expect(card).toHaveClass("p-2.5");
    expect(card.className.split(/\s+/).filter((name) => !name.includes(":") && /^(?:flex|grid|inline-|gap-|items-|justify-)/.test(name))).toEqual([]);
    expect(text).toHaveClass("contents");
    // From 640 px it is a row with the mockup's gap of 18 px and padding of 12 px, and the sides are centred on each other: a box that was stretched would no longer be 16:9.
    expect(card).toHaveClass("sm:flex", "sm:items-center", "sm:gap-[18px]", "sm:p-3");
    expect(card.className).not.toMatch(/sm:(?:flex-wrap|items-stretch)/);
    // The box has a basis of 360 px, does not grow, and shrinks before the text does, so it is never wider than 360 px and never wider than the stacked box would be.
    expect(picture).toHaveClass("aspect-video", "sm:min-w-0", "sm:flex-[0_1_360px]");
    // The text takes the rest: at least the 240 px of the mockup's column, which it grows from, centred up and down against the box, with the mockup's gap and padding.
    expect(text).toHaveClass("sm:flex", "sm:flex-col", "sm:justify-center", "sm:gap-3", "sm:p-1", "sm:min-w-0", "sm:flex-[1_0_240px]");
  });

  it("sets the text of the row in the type of the desktop card, with the button on the text side, and keeps the stacked card's type below 640 px", () => {
    const { container } = inLooks(<BigStreamCard item={live("c01", LIVE_SINCE, { title: "深夜雜談" })} nowMs={NOW} />);
    const title = screen.getByText("深夜雜談");
    const line = lineOf(container);
    const row = line.parentElement!;
    const button = screen.getByRole("link", { name: "去看直播" });

    // The title: 15 px on two lines as it was, and from 640 px 18 px on three, with no margin of its own, since the text's gap does that. Its lines are balanced at every width, so that a
    // character or two does not stand alone on its last line: the column is narrow from 640 px (real titles did so, in 3 of 60 cards across 640 to 1280 px), and a phone's is narrow too.
    expect(title).toHaveClass("mx-1", "mt-2.5", "line-clamp-2", "text-balance", "text-[15px]", "leading-[1.45]");
    expect(title).toHaveClass("sm:mx-0", "sm:mt-0", "sm:line-clamp-3", "sm:text-[18px]", "sm:leading-[1.5]");
    // One class for every width: a variant of it for 640 px and up would leave a phone's title as it was.
    expect(title.className.split(/\s+/).filter((name) => /text-(?:balance|pretty|wrap)/.test(name))).toEqual(["text-balance"]);
    // The line and the button are a row until 640 px, as they were, and a column from it, with the button at the left under the line.
    expect(row).toHaveClass("mx-1", "mt-2.5", "mb-0.5", "flex", "items-center", "gap-2.5");
    expect(row).toHaveClass("sm:mx-0", "sm:mt-0", "sm:mb-0", "sm:flex-col", "sm:items-start", "sm:gap-3");
    expect(line).toHaveClass("min-w-0", "flex-1", "text-[13.5px]", "text-balance");
    expect(line).toHaveClass("sm:flex-none", "sm:text-[14.5px]");
    expect(button).toHaveClass("ml-auto", "px-4", "text-[14px]");
    expect(button).toHaveClass("sm:ml-0", "sm:px-5", "sm:text-[15px]");
    // The button is on the text side, and 44 px high at least at every size: nothing lowers it.
    expect(button.closest(".tl-card-big")!.children[1]).toContainElement(button);
    expect(button).toHaveClass("min-h-11");
    expect(button.className).not.toMatch(/sm:(?:h|min-h|max-h)-/);
  });

  it("writes no colour of its own but white, and no old token: the roles and the page's tokens do the rest", () => {
    for (const item of [live("c01", LIVE_SINCE, { thumbnail: "https://example.test/t.jpg" }), upcoming("c01", IN_HALF_AN_HOUR)]) {
      const { container, unmount } = inLooks(<BigStreamCard item={withAvatar(item)} nowMs={NOW} />);
      const classes = [...container.querySelectorAll("[class]")].map((element) => element.getAttribute("class")).join(" ");
      for (const hex of classes.matchAll(/#[0-9a-f]{3,8}\b/gi)) expect(hex[0].toUpperCase()).toBe("#FFFFFF");
      expect(classes).not.toMatch(/rgba?\(|\b(?:bg|text|border|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black)(?:-\d|\b)/);
      expect(classes).not.toMatch(/--(?:bg|text|border|accent)-|text-text-|glass/);
      unmount();
    }
  });

  it("draws nothing for a finished stream or a milestone, which have no big card", () => {
    for (const item of [recent("c01", "2026-12-15T18:00:00+08:00", "2026-12-15T19:00:00+08:00"), milestone("c01", "2026-12-15")]) {
      const { container, unmount } = inLooks(<BigStreamCard item={item} nowMs={NOW} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
