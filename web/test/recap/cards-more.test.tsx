import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ArchetypeCard } from "@/app/components/recap/cards/ArchetypeCard";
import { BadgesCard } from "@/app/components/recap/cards/BadgesCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { HOLOGRAPHIC_FRAME } from "@/app/components/recap/cards/holographic";
import { MilestonesCard } from "@/app/components/recap/cards/MilestonesCard";
import { advanceOf, widthEm } from "@/app/components/recap/cards/nameWidth";
import { PlatformsCard } from "@/app/components/recap/cards/PlatformsCard";
import { SeriesCard, spineAdvance } from "@/app/components/recap/cards/SeriesCard";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { WORD_JOINER } from "@/app/components/recap/NoBreakUnits";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { milestonesView, platformsView, seriesView } from "@/lib/recap/views/content";
import { archetypeView, badgesView, cardViews, summaryView, type ArchetypeView } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument, youtube } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles, sizeOf, sizesIn, stubBrowser } from "./card-helpers";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";
import { untitledMonthDocument } from "./untitled-month";

// The series, platform, milestone, archetype and badge cards (UI §6.7, §6.9, §6.10, §6.12, §6.13, §13), each in the three modes of
// UI §7.4: the page, and the story and post images, which show no link and no table. Every expected string is written out by hand
// from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a browser does with these classes (the bars, the
// balanced lines, the glued numbers, the columns of a grid) is shown in the task's screenshots and measurements, not here.

const MODES: CardMode[] = ["page", "story", "post"];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop.
  expect(errors).toEqual([]);
});

/** The glued parts of an element: the numbers that NoBreakUnits holds to their units. */
const gluedIn = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

/** The `flex-grow` of an element: the length of a zone of the cadence track, as a fraction of the track. */
const growOf = (element: Element): number => parseFloat((element as HTMLElement).style.flexGrow);

/** A match for each of `values` to `digits` decimals, for lengths that are worked out as fractions of 7 and drawn as numbers. */
const closeToEach = (values: number[], digits = 6) => values.map((value) => expect.closeTo(value, digits));

/**
 * What would hold a headline to one line, or cut it short, whatever it says. Ruling R37: a post headline is sized so that its common
 * copy is one line in the 312 px body, and the copy that cannot fit wraps, balanced and whole, under HEADLINE. It is never held to a
 * line with nowrap, which would run it out of the image, and never cut.
 */
const HELD_OR_CUT = /(^|\s)(whitespace-nowrap|whitespace-pre|truncate|overflow-hidden|text-ellipsis|line-clamp-\d+)(\s|$)/;

/** The year with `change` applied to its document: the way a test makes the VTuber who has one more or one less of something. */
function year(change: (doc: ReturnType<typeof yearDocument>) => void): RecapContext {
  const doc = yearDocument();
  change(doc);
  return recapContext(doc);
}

const seriesCard = (mode: CardMode, ctx = recapContext()) => <SeriesCard view={seriesView(ctx)} mode={mode} />;
const platformsCard = (mode: CardMode, ctx = recapContext()) => <PlatformsCard view={platformsView(ctx)} mode={mode} />;
const milestonesCard = (mode: CardMode, ctx = recapContext()) => <MilestonesCard view={milestonesView(ctx)} mode={mode} />;
const archetypeCard = (mode: CardMode, ctx = recapContext()) => <ArchetypeCard view={archetypeView(ctx)} mode={mode} />;
const badgesCard = (mode: CardMode, ctx = recapContext()) => <BadgesCard view={badgesView(ctx)} mode={mode} />;

// The series card (spec §8.4, §11, §13, §14) is the show the VTuber ran the most, set large under a lead that says who, the line under it, and the top three
// shows as books on a shelf: each as tall as its sessions against the tallest's and never under 35% of it, its name up its spine and its count over it.
// Under the shelf are Twitch's categories as pills. A VTuber with no show has the site's headline, her categories on the shelf by hours, and no pills.
// It lies on the base surface, in the roles of the VTuber's palette, which a test can only read as the classes that name them: what the colours come
// to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the series card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const debut = () => recapContext(yearDebutDocument());
  const shelf = () => screen.getByTestId("series-shelf");
  const books = () => within(shelf()).getAllByTestId("book");
  const heights = () => books().map((book) => parseFloat(book.style.height));
  const spines = () => books().map((book) => book.textContent);
  /** The size each spine is set in, which the card works out for its name and its book. */
  const spineSizes = () => books().map((book) => (book.firstElementChild as HTMLElement).style.fontSize);
  const values = () => within(shelf()).getAllByTestId("book-value").map((value) => value.textContent);
  /** The one class of each book that matches `pattern`: its width, its colour, its spine's size. */
  const classOfEach = (elements: Element[], pattern: RegExp) => elements.map((element) => element.className.match(pattern)?.[0]);
  /** The year with `tag` as its top show. */
  const showing = (tag: string) => year((doc) => { doc.content!.series[0]!.tag = tag; });
  /** The year with no show, and `name` as its top category. */
  const playing = (name: string) => year((doc) => { doc.content!.series = []; doc.content!.twitchCategories[0]!.name = name; });
  /**
   * Twitch's top three categories with long names, 40, 15 and 4 hours, whose pills and 其他's are 152, 267, 269 and 90 px wide in Huninn's
   * advances, four rows in a story's 320 px.
   */
  const withLongCategories = (doc: ReturnType<typeof yearDocument>) => {
    ["Just Chatting", "Tom Clancy's Rainbow Six Siege", "Software and Game Development"].forEach((name, index) => { doc.content!.twitchCategories[index]!.name = name; });
  };
  /** The size of the big words, their clamp and their title, in `mode`, and the height of the tallest book under them. */
  const bigOf = (ctx: RecapContext, mode: CardMode) => {
    const { unmount } = render(seriesCard(mode, ctx));
    const big = screen.getByRole("heading", { level: 2 });
    const drawn = { size: big.className.match(/text-\[\d+px\]/g), clamp: big.className.match(/line-clamp-\d/g), title: big.getAttribute("title"), tallest: heights()[0] };
    unmount();
    return drawn;
  };

  // Spec §8.4, §12: the lead says who at 18 px, and the show is set large at 36 px, balanced, with its opening bracket hung in the margin so that the
  // words line up with the lead. The heading is still named by the sentence a share says, and the deck names the card, so the card does not print its label.
  it("leads into the top show, hangs its bracket, and says how often it ran", () => {
    render(seriesCard("page"));
    expect(screen.getByTestId("series-lead")).toHaveTextContent("2026 年，汐月ミナ最常開的是");
    expect(screen.getByTestId("series-lead")).toHaveClass("text-[18px]");
    const big = screen.getByRole("heading", { level: 2, name: "最常開的是〈深夜雜談〉" });
    expect(big.textContent).toBe("〈深夜雜談〉");
    expect(big).toHaveClass("text-[36px]", "leading-[1.25]", "-indent-[0.5em]", ...HEADLINE.split(" "));
    expect(big.className.match(/text-\[\d+px\]/g)).toEqual(["text-[36px]"]);
    // The show is the VTuber's own words, set apart from the fixed copy so that they break as any text does, with the closing bracket held to the
    // show's last two characters.
    const user = within(big).getByTestId("headline-user");
    expect(user.textContent).toBe("〈深夜雜談〉");
    expect(user).toHaveClass("[word-break:normal]");
    expect(user).not.toHaveClass("break-normal");
    expect(within(user).getByText("雜談〉")).toHaveClass("whitespace-pre");
    const sub = byWholeText("這一年開了 41 場。");
    expect(sub).toHaveClass("text-[16px]", "text-balance", "break-keep");
    expect(gluedIn(sub)).toContain("41 場");
    expect(screen.queryByText("招牌節目")).toBeNull();
  });

  // Spec §8.4, §13: the books grow from one shelf, 64, 56 and 50 px wide, in the light, the sticker yellow and the accent, the tallest 230 px and each other
  // as tall as its sessions against it, in whole pixels: 早安台's 18 of 41 is 101 px, and 耐久's 12 of 41, 67 px, is raised to 35%, 81 px. Each has its name up
  // its spine, in the ink, at 22, 19 and 18 px, a thin band of the ink at its top and bottom that a gradient draws, and its count over it in the numbers' font.
  it("shelves the top three shows as books as tall as their sessions, never under 35% of the tallest", () => {
    render(seriesCard("page"));
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久"]);
    expect(values()).toEqual(["41 場", "18 場", "12 場"]);
    expect(heights()).toEqual([230, 101, 81]);
    expect(classOfEach(books(), /\bw-\[\d+px\]/)).toEqual(["w-[64px]", "w-[56px]", "w-[50px]"]);
    expect(classOfEach(books(), /\bbg-(?:recap-light|\[#FDE68A\]|recap-accent)/)).toEqual(["bg-recap-light", "bg-[#FDE68A]", "bg-recap-accent"]);
    expect(spineSizes()).toEqual(["22px", "19px", "18px"]);
    for (const book of books()) {
      expect(book).toHaveClass("text-recap-ink");
      expect(book.firstElementChild).toHaveClass("[writing-mode:vertical-rl]", "whitespace-nowrap");
      expect(book.style.backgroundImage).toBe(
        "linear-gradient(transparent 5px, var(--recap-ink-20) 5px, var(--recap-ink-20) 9px, transparent 9px, transparent calc(100% - 9px), "
        + "var(--recap-ink-20) calc(100% - 9px), var(--recap-ink-20) calc(100% - 5px), transparent calc(100% - 5px))",
      );
    }
    // The count over each book is in the surface's own text colour, which the card gives it, and holds its number to its unit.
    for (const value of within(shelf()).getAllByTestId("book-value")) {
      expect(value).toHaveClass("recap-num-label", "text-[14px]", "text-balance", "break-keep");
      expect(value.className).not.toMatch(/\btext-(?:recap|surface|white|\[#)/);
      expect(gluedIn(value)).toHaveLength(1);
    }
    // Spec §14: the shelf's plank is a decoration, light and 9 px tall, under the books.
    const plank = screen.getByTestId("shelf-plank");
    expect(plank).toHaveClass("h-[9px]", "bg-recap-light");
    expect(plank).toHaveAttribute("aria-hidden", "true");
    expect(books()[2]!.compareDocumentPosition(plank) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The shelf holds three: a fourth show is not on it.
    cleanup();
    render(seriesCard("page", year((doc) => { doc.content!.series.push({ tag: "歌回", sessions: 10 }); })));
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久"]);
  });

  // Review Focus 3: the card cuts a name that its spine has no room for, measuring it from the size of the spine: a character of CJK is an em and 0.08 em of
  // spacing, and a Latin letter is its own width in Huninn and the spacing. A spine has its book's height but 12 px at each end. The shelf is an image whose
  // name says every book whole, with its count, and the spines are hidden from a screen reader.
  it("cuts a spine that does not fit its book with 「…」 and names every book whole for a screen reader", () => {
    render(seriesCard("page", year((doc) => { doc.content!.series[2]!.tag = "耐久配信企劃"; })));
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久…"]);
    expect(screen.getByRole("img", { name: "深夜雜談 41 場、早安台 18 場、耐久配信企劃 12 場" })).toBe(shelf());
    cleanup();
    // The longest show there is: its book is 160 px (the shelf gives the room of the show's second line and a third row of pills back, below), and its
    // 136 px of spine, 6.18 em at 22 px, hold four characters and 「…」.
    render(seriesCard("page", edge()));
    expect(spines()).toEqual(["深夜雜談…", "早安"]);
    expect(screen.getByRole("img", { name: "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！ 30 場、早安 2 場" })).toBe(shelf());
    for (const book of books()) expect(book).toHaveAttribute("aria-hidden", "true");
    // A pointer that rests on a cut book is told the whole name.
    expect(books()[0]).toHaveAttribute("title", "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！");
    expect(books()[1]).not.toHaveAttribute("title");
    cleanup();
    // 「Just Chatting」 is 7.23 em with its spacing, which the tallest book's 206 px, 9.36 em at 22 px, holds; 「Minecraft」 is 5.24 em, where the book of 115 px
    // holds 4.79 em at 19 px, so it keeps 「Minecr」 (3.71 em) and 「…」; and 「VALORANT」 keeps 「VALO」 on the book of 81 px, set smaller for it (below).
    render(seriesCard("page", debut()));
    expect(spines()).toEqual(["Just Chatting", "Minecr…", "VALO…"]);
    expect(books().map((book) => book.getAttribute("title"))).toEqual([null, "Minecraft", "VALORANT"]);
    expect(screen.getByRole("img", { name: "Just Chatting 20 小時、Minecraft 10 小時、VALORANT 5 小時" })).toBe(shelf());
  });

  // Spec §13: a spine says its book's name, so that the books are told apart by more than their colours. Its target is the first four letters of a Latin
  // name, or two characters of a CJK name (a full-width character counts as two letters): before a cut keeps less than that, the spine is set smaller, a
  // pixel at a time, down to a floor, 12 px on the page and 10 px in an image. At the floor, a book too short for the target keeps what fits there, and a
  // story, whose floor is under the page's, may keep a letter more than the page. A name that fits its spine, or that a cut at the spine's own size leaves
  // four letters of, keeps that size, and the book and its bands are as they were.
  it.each(MODES)("sets a spine smaller, down to a floor, until a cut keeps four letters or two characters, and keeps what fits at the floor, in the %s", (mode) => {
    const post = mode === "post";
    render(seriesCard(mode, debut()));
    // 「Minecraft」 keeps 「Minecr」 at 19 px in the 91 px of the page's book, and 「Mine」 at 15 px in the 59 px of a post's. 「VALORANT」 keeps 「VALO」 and
    // 「…」, 4.16 em, at 13 px in the 57 px of the page's shortest book; a post's 37 px hold 3.7 em at its 10 px floor, where it keeps what fits, 「VAL」.
    expect(spines()).toEqual(post ? ["Just Chatting", "Mine…", "VAL…"] : ["Just Chatting", "Minecr…", "VALO…"]);
    expect(spineSizes()).toEqual(post ? ["18px", "15px", "10px"] : ["22px", "19px", "13px"]);
    expect(classOfEach(books(), /\bw-\[\d+px\]/)).toEqual(post ? ["w-[52px]", "w-[46px]", "w-[42px]"] : ["w-[64px]", "w-[56px]", "w-[50px]"]);
    expect(books()[2]!.style.backgroundImage).toContain(post ? "var(--recap-ink-20) 3px, var(--recap-ink-20) 6px" : "var(--recap-ink-20) 5px, var(--recap-ink-20) 9px");
    cleanup();
    // 「耐久配信企劃」 on the shortest book keeps 「耐久」 and 「…」, 3.24 em, at 17 px in the page's 57 px, and at 11 px in the post's 37.
    render(seriesCard(mode, year((doc) => { doc.content!.series[2]!.tag = "耐久配信企劃"; })));
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久…"]);
    expect(spineSizes()).toEqual(post ? ["18px", "15px", "11px"] : ["22px", "19px", "17px"]);
    cleanup();
    // 「WWE 2K24」 keeps four letters as 「WWE 2」 and 「…」, 4.98 em (a space is no letter). The page's 57 px hold 4.75 em at its 12 px floor, where it keeps
    // what fits, 「WWE」; a story's floor is lower, and its 57 px hold the four at 11 px; a post's 37 px hold 3.7 em at its 10 px floor: 「WW」.
    render(seriesCard(mode, year((doc) => { doc.content!.series[2]!.tag = "WWE 2K24"; })));
    expect(spines()[2]).toBe({ page: "WWE…", story: "WWE 2…", post: "WW…" }[mode]);
    expect(spineSizes()[2]).toBe({ page: "12px", story: "11px", post: "10px" }[mode]);
  });

  // Spec §8.4, Review Focus 2: under the shelf, the heading at 13 px and a white pill of 13 px for each of the top three categories and one for the rest, the
  // name in the ink and the hours in the strong colour. A long name wraps between its words.
  it("pills the top three Twitch categories with their hours, and the rest as 其他", () => {
    render(seriesCard("page"));
    const heading = byWholeText("Twitch 上的分類 · 10/1 起");
    expect(heading).toHaveClass("text-[13px]", "text-balance", "break-keep");
    const pills = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(pills.map((pill) => pill.textContent)).toEqual(["Just Chatting 40 小時", "VALORANT 15 小時", "Minecraft 4 小時", "其他 4 小時"]);
    // 6 px between the pills of a row, and 4 px between rows, which leaves the longest story room for its fourth row.
    expect(screen.getByRole("list")).toHaveClass("flex", "flex-wrap", "gap-x-1.5", "gap-y-1");
    expect(screen.getByRole("list")).not.toHaveClass("gap-1.5");
    for (const pill of pills) {
      expect(pill).toHaveClass("bg-white", "text-[13px]", "text-recap-ink", "text-balance", "break-keep");
      const [name, hours] = [...pill.children];
      expect(name).toHaveClass("break-keep", "wrap-anywhere");
      expect(name!.className).not.toMatch(/whitespace-|truncate|line-clamp/);
      expect(hours).toHaveClass("text-recap-strong");
      expect(gluedIn(hours!)).toHaveLength(1);
    }
    cleanup();
    // The 4th and 5th categories, Art's 180 minutes and Music's 60, and the 120 with no category, are 其他's 6 hours.
    render(seriesCard("page", edge()));
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((pill) => pill.textContent)).toEqual([
      "Just Chatting 40 小時", "VALORANT 15 小時", "Grand Theft Auto V: Roleplay Server 4 小時", "其他 6 小時",
    ]);
    cleanup();
    render(seriesCard("story", year(withLongCategories)));
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((pill) => pill.textContent)).toEqual([
      "Just Chatting 40 小時", "Tom Clancy's Rainbow Six Siege 15 小時", "Software and Game Development 4 小時", "其他 4 小時",
    ]);
  });

  // Review Focus 2: a show with no category on Twitch has no pills, and no heading over them.
  it("draws no heading and no pills under the shelf when no category has a name", () => {
    render(seriesCard("page", year((doc) => { doc.content!.twitchCategories = []; })));
    expect(screen.getByRole("heading", { level: 2, name: "最常開的是〈深夜雜談〉" })).toBeInTheDocument();
    expect(byWholeText("這一年開了 41 場。")).toBeInTheDocument();
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久"]);
    expect(screen.queryByText(/Twitch 上的分類/)).toBeNull();
    expect(screen.queryByText(/其他/)).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  // Review Focus 1: with no show, the big words are the site's headline, which has no bracket to hang, and the books are the top three categories by
  // hours, so that pills would say them again; nor is there a line under the headline, which is about a show.
  it("shelves the categories by hours under the site's headline when there is no show, with no pills", () => {
    render(seriesCard("page", debut()));
    expect(screen.getByTestId("series-lead")).toHaveTextContent("2026 年，汐月ミナ");
    const big = screen.getByRole("heading", { level: 2, name: "在 Twitch 上最常播 Just Chatting" });
    expect(big.textContent).toBe("在 Twitch 上最常播 Just Chatting");
    expect(big).toHaveClass("text-[36px]");
    expect(big.className).not.toMatch(/indent/);
    expect(within(big).getByTestId("headline-user").textContent).toBe("Just Chatting");
    expect(big.firstChild?.textContent).toBe("在 Twitch 上最常播 ");
    expect(values()).toEqual(["20 小時", "10 小時", "5 小時"]);
    expect(heights()).toEqual([230, 115, 81]);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(/Twitch 上的分類/)).toBeNull();
    expect(screen.queryByText(/開了/)).toBeNull();
  });

  // Spec §12: the big words are 36 px where the VTuber's words fit a story's line of 320 px at that size, a show's opening bracket hung in the
  // 18 px before the line, and otherwise 30 px, the least of §12's 30 to 40 px for big words: there is no size under it. The card measures the words in
  // Huninn's own advances (widthEm): a show of seven characters is 324 px with its brackets, and one of eight 360; 〈pokemonfirered〉 is 340.8 px, 2.8 px
  // too wide; 「League of Legends」 is 322 px, and 「MONSTER HUNTER」 342, which a name's count (nameUnits) would take for 277.
  it.each(MODES)("sets the big words at 36 px, and at 30 px where the VTuber's words do not fit a line at 36, in the %s", (mode) => {
    for (const ctx of [recapContext(), showing("七個字的節目名"), playing("Apex Legends")]) expect(bigOf(ctx, mode).size).toEqual(["text-[36px]"]);
    for (const ctx of [showing("八個字的節目名稱"), showing("pokemonfirered"), playing("League of Legends"), playing("MONSTER HUNTER"), edge()]) {
      expect(bigOf(ctx, mode).size).toEqual(["text-[30px]"]);
    }
  });

  // Words that need more than two lines at 30 px are cut to two with 「…」, release 1's way (the night and highlight cards' titles), and a pointer
  // that rests on them is told them whole. A story's line is 320 px, and a show's first 335 with its bracket hung: a show of 19 characters fills two, 〈 and
  // ten characters, then nine and 〉, and one of 20 needs a third, as the longest there is (24 characters) does. A category's lines follow the site's own,
  // so its two are the heading's second and third: 「Five Nights at Freddy's: Security Breach」 needs three. Words that fit two lines are never cut.
  // Cut words are text alone, as release 1's cut titles are: an image draws the 「…」 of a cut only into an element that holds nothing but text. A show,
  // the VTuber's own words alone, breaks between any characters, as they do (Big), so that the lines that are cut are full: with `break-keep`, 「〈Apex
  // 深夜雜談與歌回的長篇特別企劃第二季完全收錄版〉」 kept 「〈Apex」 alone on its first line. A category's heading holds the site's line too, which
  // `break-keep` keeps whole: under `word-break: normal` it was balanced as 「在 Twitch 上最常」 and 「播 Five Nights at」 (both in Chromium 151).
  it.each(MODES)("cuts the VTuber's words to two lines at 30 px with 「…」 and gives them whole in a title, in the %s", (mode) => {
    render(seriesCard(mode, edge()));
    const big = screen.getByRole("heading", { level: 2, name: "最常開的是〈深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！〉" });
    expect(big.textContent).toBe("〈深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！〉");
    expect(big.childElementCount).toBe(0);
    expect(big).toHaveClass("text-[30px]", "leading-[1.25]", "-indent-[0.5em]", "line-clamp-2", "text-balance", "[word-break:normal]", "wrap-anywhere");
    expect(big).not.toHaveClass("break-keep");
    expect(big).toHaveAttribute("title", "〈深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！〉");
    cleanup();
    // A number in cut words is still held to its unit, with a word joiner (glueUnits).
    render(seriesCard(mode, showing("深夜雜談與歌回的長篇特別企劃第2季完全收錄版")));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(`〈深夜雜談與歌回的長篇特別企劃第2${WORD_JOINER}季完全收錄版〉`);
    cleanup();
    const cut = (ctx: RecapContext) => { const { clamp, title } = bigOf(ctx, mode); return { clamp, title }; };
    for (const ctx of [recapContext(), showing("pokemonfirered"), showing("深夜雜談與歌回的長篇特別企劃第二季完全"), playing("Tom Clancy's Rainbow Six Siege"), debut()]) {
      expect(cut(ctx)).toEqual({ clamp: null, title: null });
    }
    expect(cut(showing("深夜雜談與歌回的長篇特別企劃第二季完全收"))).toEqual({ clamp: ["line-clamp-2"], title: "〈深夜雜談與歌回的長篇特別企劃第二季完全收〉" });
    expect(cut(playing("Five Nights at Freddy's: Security Breach"))).toEqual({
      clamp: ["line-clamp-3"], title: "在 Twitch 上最常播 Five Nights at Freddy's: Security Breach",
    });
    render(seriesCard(mode, playing("Five Nights at Freddy's: Security Breach")));
    const site = screen.getByRole("heading", { level: 2 });
    expect(site.textContent).toBe("在 Twitch 上最常播 Five Nights at Freddy's: Security Breach");
    expect(site.childElementCount).toBe(0);
    expect(site).toHaveClass(...HEADLINE.split(" "));
    expect(site).not.toHaveClass("[word-break:normal]");
    cleanup();
  });

  // The tallest book is 230 px on the page and in a story for the room that the fixtures' words take under the lead, the big words on a line and
  // two rows of pills. The shelf gives the room of a line that is really more than that back: a second line of the VTuber's words, 37.5 px at 30 px, and
  // each row of pills past two, 28 px and the 4 px over it, as the card measures them in Huninn's advances, to the whole pixel under. The tallest book is
  // never under 150 px, a post's, and a post's is 150 px whatever its words take. The page and a story have the one layout.
  it.each(MODES)("gives the shelf's room back for a second line of the words and for each row of pills past two, down to 150 px, in the %s", (mode) => {
    const post = mode === "post";
    // One line: at 36 px, or at 30 px.
    for (const ctx of [recapContext(), showing("八個字的節目名稱"), showing("pokemonfirered"), playing("League of Legends"), playing("MONSTER HUNTER"), debut()]) {
      expect(bigOf(ctx, mode).tallest).toBe(post ? 150 : 230);
    }
    // A second line, 230 − 37.5 = 192.5: a show's, and a category's under the site's line.
    for (const ctx of [showing("深夜雜談與歌回的長篇特別企劃第二季完全"), playing("Tom Clancy's Rainbow Six Siege"), playing("Five Nights at Freddy's: Security Breach")]) {
      expect(bigOf(ctx, mode).tallest).toBe(post ? 150 : 192);
    }
    // The longest show, cut to two lines, and the edge year's third row of pills, 230 − 37.5 − 32 = 160.5. 早安 is 35% of it, 56 px, which holds it whole
    // at 14 px on the page and in a story, and a post's 53 px at its own 15. A post's spine keeps no more of the show than the story's (below).
    render(seriesCard(mode, edge()));
    expect(heights()).toEqual(post ? [150, 53] : [160, 56]);
    expect(spines()).toEqual(["深夜雜談…", "早安"]);
    expect(spineSizes()).toEqual(post ? ["18px", "15px"] : ["22px", "14px"]);
    cleanup();
    // The long categories' four rows are 64 px past two: 166 px under a show of one line, and the least, 150, under one of two.
    expect(bigOf(year(withLongCategories), mode).tallest).toBe(post ? 150 : 166);
    for (const tag of ["深夜雜談與歌回的長篇特別企劃第二季完全", "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！"]) {
      expect(bigOf(year((doc) => { withLongCategories(doc); doc.content!.series[0]!.tag = tag; }), mode).tallest, tag).toBe(150);
    }
    // A pill wider than the line takes a row of its own, with its words on as many lines of it as they take: 「The Legend of Zelda: Tears of the Kingdom」
    // and its hours are two lines, 46 px, over two rows of 28, which is 50 px past two rows, and 180 px under a show of one line.
    const zelda = year((doc) => { doc.content!.twitchCategories[0]!.name = "The Legend of Zelda: Tears of the Kingdom"; });
    expect(bigOf(zelda, mode).tallest).toBe(post ? 150 : 180);
    // No category, no pills: nothing to give back.
    expect(bigOf(year((doc) => { doc.content!.twitchCategories = []; }), mode).tallest).toBe(post ? 150 : 230);
  });

  // Spec §11: a post shows no more than a story, so a post's spine keeps no more of a name than the story's spine of the book, where that is cut. A post's
  // book is shorter, but its spine is smaller and its ends nearer, so that it would keep more otherwise: 「深夜雜談與…」 in the edge year's 134 px at 18 px,
  // against the story's 「深夜雜談…」 in 136 px at 22, and 「pokemonfir…」 against 「pokemon…」 over the long categories. It keeps the story's cut at its own
  // size. A name that the story keeps whole, or that the post cuts sooner than the story, is as it was: the debut's 「Mine…」 and 「VAL…」.
  it("keeps no more of a cut name on a post's spine than the story's spine of the book", () => {
    const shelved = (mode: CardMode, ctx: RecapContext) => {
      render(seriesCard(mode, ctx));
      const shown = { texts: spines(), sizes: spineSizes() };
      cleanup();
      return shown;
    };
    expect(shelved("story", edge())).toEqual({ texts: ["深夜雜談…", "早安"], sizes: ["22px", "14px"] });
    expect(shelved("post", edge())).toEqual({ texts: ["深夜雜談…", "早安"], sizes: ["18px", "15px"] });
    const poke = year((doc) => { withLongCategories(doc); doc.content!.series[0]!.tag = "pokemonfirered"; });
    expect(shelved("story", poke)).toEqual({ texts: ["pokemon…", "早安台", "耐久"], sizes: ["22px", "15px", "15px"] });
    expect(shelved("post", poke)).toEqual({ texts: ["pokemon…", "早安台", "耐久"], sizes: ["18px", "15px", "15px"] });
    expect(shelved("story", debut()).texts).toEqual(["Just Chatting", "Minecr…", "VALO…"]);
    expect(shelved("post", debut()).texts).toEqual(["Just Chatting", "Mine…", "VAL…"]);
  });

  // A spine is cut between characters as the eye sees them (charactersOf). A character of several code points is one: an emoji that a zero-width joiner (U+200D) joins, a flag
  // (two regional indicators), a keycap (a digit, U+FE0F and U+20E3), an emoji with a skin tone, and a character that U+FE0F makes an emoji. Cut into code points, the third
  // book's spine would end inside such a character: 「AB👩…」, 「AB🇯…」, 「AB1\u{fe0f}…」, 「AB👍…」 and 「AB❤…」. Each is an emoji, which a spine measures as 1.37 em and the
  // spacing, 1.45 em, and counts as two letters, as it does a full-width character; but one that U+200D joins is measured by its parts, one after the other: 👩 and 💻 are 2.90 em.
  const CHARACTERS: Array<[name: string, character: string, parts: 1 | 2]> = [
    ["an emoji that a joiner joins", "👩\u{200d}💻", 2],
    ["a flag", "🇯🇵", 1],
    ["a keycap", "1\u{fe0f}\u{20e3}", 1],
    ["an emoji with a skin tone", "👍🏽", 1],
    ["a character that U+FE0F makes an emoji", "❤\u{fe0f}", 1],
  ];

  /**
   * The names that show `character` on the page's third book, whose 57 px of spine are set at 18 px and down to 12, with the spine of each and the size it is set in. A character
   * of one part is 1.45 em: 「AB」 and the character, with 「…」, are 4.10 em and fit at 13 px (4.38 em), where the cut keeps four letters; 「ABCD」, 4.22 em with 「…」, fit at 13 px
   * and leave the character no room; and 「A」 and the character are three letters, so the spine is set at 12 px (4.75 em) for the fourth, 「深」. One of two parts is 2.90 em, and
   * stands whole where it has the spine to itself, 3.98 em with 「…」, and no room at 12 px after 「AB」 (5.55 em) or after 「A」 (4.79 em).
   */
  const spinesWith = (character: string, parts: 1 | 2) =>
    parts === 1
      ? ([
          [`AB${character}深夜雜談`, `AB${character}…`, "13px"],
          [`ABCD${character}深夜雜談`, "ABCD…", "13px"],
          [`A${character}深夜雜談`, `A${character}深…`, "12px"],
        ] as const)
      : ([
          [`${character}深夜雜談`, `${character}…`, "12px"],
          [`AB${character}深夜雜談`, "AB…", "12px"],
          [`ABCD${character}深夜雜談`, "ABCD…", "13px"],
          [`A${character}深夜雜談`, "A…", "12px"],
        ] as const);

  const expectPageSpinesWith = (character: string, parts: 1 | 2) => {
    for (const [tag, spine, size] of spinesWith(character, parts)) {
      render(seriesCard("page", year((doc) => { doc.content!.series[2]!.tag = tag; })));
      expect(spines()[2], tag).toBe(spine);
      expect(spineSizes()[2], tag).toBe(size);
      expect(books()[2], tag).toHaveAttribute("title", tag);
      cleanup();
    }
  };

  // The edge year's first book is 160 px in a story, 136 px of spine at 22 px (6.18 em): 「…」 and 「深夜雜」 are 4.32 em, a character of one part makes 5.77, and the 「談」 after
  // them would make 6.85, so the story keeps four characters. A post's 134 px at 18 px (7.44 em) would keep a fifth, the 「談」, so it keeps the story's four (storyKeeps), which are as
  // many characters as the eye sees; counted in code points, a flag's two make the four five, and the post would keep the 「談」 as well. A character of two parts, 2.90 em, makes 6.14 em
  // after 「…」 and 「深夜」, which the story holds, and the 「談」 would make 7.22, so the story keeps three characters, and the post keeps its three, though its 7.44 em would hold the 「談」.
  const expectStoryAndPostSpinesWith = (character: string, parts: 1 | 2) => {
    const before = parts === 1 ? "深夜雜" : "深夜";
    for (const [mode, size] of [["story", "22px"], ["post", "18px"]] as const) {
      const doc = yearEdgeDocument();
      doc.content!.series[0]!.tag = `${before}${character}談與歌回的長篇特別企劃第二季完全收錄版！！`;
      render(seriesCard(mode, recapContext(doc)));
      expect(spines()[0], mode).toBe(`${before}${character}…`);
      expect(spineSizes()[0], mode).toBe(size);
      cleanup();
    }
  };

  it.each(CHARACTERS)("keeps %s whole on a spine or drops it whole, and counts it as one character of two letters", (_name, character, parts) => {
    expectPageSpinesWith(character, parts);
  });

  it.each(CHARACTERS)("counts what a story's spine keeps in characters as the eye sees them, so that a post's keeps no more of a name with %s", (_name, character, parts) => {
    expectStoryAndPostSpinesWith(character, parts);
  });

  // However many characters come before it, from none to six, and in every mode, the text that a spine keeps is the characters before the character, or those and the whole of it.
  it.each(MODES)("never ends a spine inside a character of several code points, whatever comes before it, in the %s", (mode) => {
    let whole = 0;
    let dropped = 0;
    for (const [, character] of CHARACTERS) {
      for (let before = 0; before <= 6; before++) {
        const front = "ABCDEFG".slice(0, before);
        // The second and third books, each with a name of its own: a shelf keys its books by their names.
        const tags = [`${front}${character}深夜雜談`, `${front}${character}談雜夜深`];
        render(seriesCard(mode, year((doc) => { doc.content!.series[1]!.tag = tags[0]!; doc.content!.series[2]!.tag = tags[1]!; })));
        spines().slice(1).forEach((spine, at) => {
          const kept = spine.endsWith("…") ? spine.slice(0, -1) : spine;
          const keepsIt = kept.startsWith(`${front}${character}`) && tags[at]!.startsWith(kept);
          expect(keepsIt || front.startsWith(kept), `${tags[at]} on a spine of ${spine}`).toBe(true);
          if (keepsIt) whole++;
          else dropped++;
        });
        cleanup();
      }
    }
    // The names reach both outcomes: a spine that keeps the character and one that has no room for it.
    expect(whole).toBeGreaterThan(0);
    expect(dropped).toBeGreaterThan(0);
  });

  // Next.js builds for Firefox from 111, which has Intl.Segmenter only from 125. A browser without it cuts a text into characters by the pattern of charactersOf, which keeps
  // an emoji of several code points whole too, and its spines are the same.
  it.each(CHARACTERS)("cuts a spine the same where the browser has no Intl.Segmenter, with %s", (_name, character, parts) => {
    const segmenter = Object.getOwnPropertyDescriptor(Intl, "Segmenter")!;
    Object.defineProperty(Intl, "Segmenter", { ...segmenter, value: undefined });
    try {
      expect(typeof Intl.Segmenter).toBe("undefined");
      expectPageSpinesWith(character, parts);
      expectStoryAndPostSpinesWith(character, parts);
    } finally {
      Object.defineProperty(Intl, "Segmenter", segmenter);
    }
  });

  // An emoji of two parts is two letters, whatever its parts: in a story, whose spines go down to 10 px, 「👩」 and 「💻」 joined by U+200D, with 「…」, are 3.98 em and fit the
  // third book's 57 px at 14 px, where the cut keeps two letters; 「深」 after them is 5.06 em, which fit at 11 px (5.18 em). Counted as four letters, for its two parts, the spine
  // would stay at 14 px, and counted as one, at 10 px, where 「夜」 does not fit either. The page's 12 px have no room for the 「深」.
  it("counts an emoji that a joiner joins as two letters, whatever its parts", () => {
    const tag = "👩\u{200d}💻深夜雜談";
    for (const [mode, spine, size] of [["page", "👩\u{200d}💻…", "12px"], ["story", "👩\u{200d}💻深…", "11px"]] as const) {
      render(seriesCard(mode, year((doc) => { doc.content!.series[2]!.tag = tag; })));
      expect([spines()[2], spineSizes()[2]], mode).toEqual([spine, size]);
      cleanup();
    }
  });

  // What a spine measures a character as, in em with the spacing (0.08) after it. An emoji is drawn wider than a full-width character, which is an em, by the engines that draw it
  // widest: 1.444 em, by WebKit 27.2 and Firefox 153 at 11 px. A spine measures it as 1.37 em and the spacing, 1.45, whatever the engine, so that the server's render and every
  // browser cut a spine at the same character, and measures the parts of one that U+200D joins one after the other, as Chromium 156 draws them. An emoji is a code point of U+1F000
  // to U+1FAFF, or one that is an emoji by default (`Emoji_Presentation`), or U+FE0F, or U+20E3: the range is fixed, so that the server and every browser agree whatever Unicode
  // they have, and it holds 「🕊」, 「🗨」, 「👁」 and 「🌡」, which are text by default and which WebKit 27.2 draws as it does a microphone. Every other character is as Huninn has it,
  // as `advanceOf` reads it: a full-width character an em, a letter by its first code point, and any other 1.2 em, 「★」, 「☆」, 「♪」 and a heart with no U+FE0F included.
  describe("a character's measure on a spine", () => {
    const SPACING = 0.08;
    const EMOJI_EM = 1.37 + SPACING;

    const EMOJI: Array<[what: string, character: string]> = [
      ["an emoji of one code point", "🎤"],
      ["an emoji of one code point that no full-width range holds, U+2728", "\u{2728}"],
      ["a dove, U+1F54A, which is text by default", "\u{1f54a}"],
      ["a speech bubble, U+1F5E8, which is text by default", "\u{1f5e8}"],
      ["an eye, U+1F441, which is text by default", "\u{1f441}"],
      ["a thermometer, U+1F321, which is text by default", "\u{1f321}"],
      ["U+1F000, the first code point of the range, a mahjong tile", "\u{1f000}"],
      ["U+1FAFF, the last code point of the range, which Unicode has no character at", "\u{1faff}"],
      ["a flag", "🇯🇵"],
      ["a keycap of a digit", "1\u{fe0f}\u{20e3}"],
      ["a keycap of a symbol", "#\u{fe0f}\u{20e3}"],
      ["an emoji with a skin tone", "👍🏽"],
      ["a heart that U+FE0F makes an emoji", "\u{2764}\u{fe0f}"],
      ["an arrow that U+FE0F makes an emoji", "\u{27a1}\u{fe0f}"],
      ["a hand that U+FE0F makes an emoji", "\u{261d}\u{fe0f}"],
    ];

    it.each(EMOJI)("measures %s as 1.37 em and the spacing", (_what, character) => {
      expect(spineAdvance(character)).toBeCloseTo(EMOJI_EM, 10);
    });

    const JOINED: Array<[what: string, character: string, parts: number]> = [
      ["a woman and a laptop", "👩\u{200d}💻", 2],
      ["a family of four", "👨\u{200d}👩\u{200d}👧\u{200d}👦", 4],
      ["a white flag with U+FE0F and a rainbow", "🏳\u{fe0f}\u{200d}🌈", 2],
      ["a heart with U+FE0F and a fire", "\u{2764}\u{fe0f}\u{200d}🔥", 2],
      ["an eye and a speech bubble, which are text by default, joined with no U+FE0F", "\u{1f441}\u{200d}\u{1f5e8}", 2],
    ];

    it.each(JOINED)("measures %s, which U+200D joins, as the sum of its parts", (_what, character, parts) => {
      expect(spineAdvance(character)).toBeCloseTo(parts * EMOJI_EM, 10);
    });

    const NOT_EMOJI: Array<[what: string, character: string]> = [
      ["a black star, U+2605", "\u{2605}"],
      ["a white star, U+2606", "\u{2606}"],
      ["an eighth note, U+266A", "\u{266a}"],
      ["a heart with no U+FE0F, U+2764", "\u{2764}"],
      ["a Thai syllable of three code points", "\u{e17}\u{e35}\u{e48}"],
      ["U+1EFFF, the code point before the range, which Unicode has no character at", "\u{1efff}"],
      ["U+1FB00, the code point after the range, a symbol for legacy computing", "\u{1fb00}"],
    ];

    it.each(NOT_EMOJI)("measures %s as 1.2 em and the spacing, which is not an emoji's", (_what, character) => {
      expect(spineAdvance(character)).toBeCloseTo(1.2 + SPACING, 10);
    });

    it("measures a full-width character and 「…」 as an em and the spacing, and a letter as Huninn advances it", () => {
      expect(spineAdvance("中")).toBeCloseTo(1 + SPACING, 10);
      expect(spineAdvance("…")).toBeCloseTo(1 + SPACING, 10);
      expect(spineAdvance("A")).toBeCloseTo(advanceOf("A") + SPACING, 10);
    });

    it("measures a letter with a mark on it, or with a joiner after it, as the letter alone", () => {
      expect(spineAdvance("e\u{301}")).toBeCloseTo(advanceOf("e") + SPACING, 10);
      expect(spineAdvance("a\u{200d}")).toBeCloseTo(advanceOf("a") + SPACING, 10);
    });
  });

  // An emoji of one code point is 1.45 em and two letters, as one of several is. 「歌回🎤」 is 3.61 em, which the third book's 57 px hold at 15 px (3.80 em); the spine is set at 17 px
  // (3.35 em), where 「歌回…」, 3.24 em, keeps the four letters. 「✨雜談✨」, with 「✨」 (U+2728), which no full-width range holds, is cut at 15 px (3.80 em) for the four letters of 「✨」
  // and 「雜」. Eight 「🎤」 are cut after two, at 14 px (4.07 em), where a third would make 5.43 em with 「…」. Six keycaps are cut after two on the page and in a story, 3.98 em at 14 px;
  // a post's third book has 37 px of spine, 3.70 em at its floor of 10 px, which hold 「…」 and one keycap, 2.53 em, and not a second, 3.98 em.
  const EMOJI_TAGS: Array<[tag: string, shown: Record<CardMode, [spine: string, size: string]>]> = [
    ["歌回🎤", { page: ["歌回…", "17px"], story: ["歌回…", "17px"], post: ["歌回…", "11px"] }],
    ["歌回\u{1f54a}", { page: ["歌回…", "17px"], story: ["歌回…", "17px"], post: ["歌回…", "11px"] }],
    ["✨雜談✨", { page: ["✨雜…", "15px"], story: ["✨雜…", "15px"], post: ["✨雜…", "10px"] }],
    ["🎤🎤🎤🎤🎤🎤🎤🎤", { page: ["🎤🎤…", "14px"], story: ["🎤🎤…", "14px"], post: ["🎤…", "10px"] }],
    [
      "1\u{fe0f}\u{20e3}2\u{fe0f}\u{20e3}3\u{fe0f}\u{20e3}4\u{fe0f}\u{20e3}5\u{fe0f}\u{20e3}6\u{fe0f}\u{20e3}",
      {
        page: ["1\u{fe0f}\u{20e3}2\u{fe0f}\u{20e3}…", "14px"],
        story: ["1\u{fe0f}\u{20e3}2\u{fe0f}\u{20e3}…", "14px"],
        post: ["1\u{fe0f}\u{20e3}…", "10px"],
      },
    ],
  ];

  it.each(EMOJI_TAGS)("cuts and sizes the name %s as emoji of 1.45 em, in every mode", (tag, shown) => {
    for (const mode of MODES) {
      render(seriesCard(mode, year((doc) => { doc.content!.series[2]!.tag = tag; })));
      expect([spines()[2], spineSizes()[2]], mode).toEqual(shown[mode]);
      cleanup();
    }
  });

  // A show's name this long takes the big words a second line, so the first book is 192 px tall on the page and in a story, which keeps 168 px of spine, 7.64 em at 22 px; a post's
  // first book is 150 px, which keeps 134 px, 7.44 em at 18 px. 「…」 and 「深夜雜談」 are 5.40 em, and 「👩」 and 「💻」 joined by U+200D, 2.90 em, would make 8.30: the spine drops the two
  // whole. After 「深夜雜」 they make 7.22, which fit, and the 「程」 after them would make 8.30. Measured as one glyph of an em, the two would leave room for the 「程」 (7.56 em), and
  // Chromium 156, which draws them as two glyphs, would run it to 8.64 em, 190 px of the 168.
  const FIRST_TAGS: Array<[tag: string, shown: Record<CardMode, [spine: string, size: string]>]> = [
    ["深夜雜談👩\u{200d}💻程式與歌回", { page: ["深夜雜談…", "22px"], story: ["深夜雜談…", "22px"], post: ["深夜雜談…", "18px"] }],
    ["深夜雜👩\u{200d}💻程式與歌回", { page: ["深夜雜👩\u{200d}💻…", "22px"], story: ["深夜雜👩\u{200d}💻…", "22px"], post: ["深夜雜👩\u{200d}💻…", "18px"] }],
  ];

  it.each(FIRST_TAGS)("keeps a joined emoji whole on the first book's spine where it fits, and drops it whole where it does not, in the name %s", (tag, shown) => {
    for (const mode of MODES) {
      render(seriesCard(mode, showing(tag)));
      expect([spines()[0], spineSizes()[0]], mode).toEqual(shown[mode]);
      cleanup();
    }
  });

  // No engine draws a spine past the room of its book, the book's height less the 12 px that it keeps clear at each end, 8 px in a post, but Firefox 153 with an emoji that is
  // text by default at 10 to 12 px, which it draws 17 px long (EMOJI_ADVANCE in SeriesCard). An emoji is drawn up to 1.444 em with the spacing, by the engines that draw it
  // widest, and each part of one that U+200D joins as far. The spine of each of the three books, in each mode, with each kind of emoji in a name that is cut, drawn at that,
  // is inside its room. A spine that measured an emoji as an em, as it does a full-width character, would run past it: a microphone's 174 px of the first book's 168 on the
  // page, and 59 px of a post's second book's 50.
  describe("the room of a spine where an engine draws an emoji at its widest", () => {
    const WIDEST_EMOJI_EM = 1.444;
    const ENDS_PX = { page: 12, story: 12, post: 8 } as const;
    const EMOJI_CODE_POINT = /[\u{1f000}-\u{1faff}\u{fe0f}\u{20e3}]|\p{Emoji_Presentation}/u;
    const KINDS = [
      ...CHARACTERS.map(([, character]) => character),
      "🎤",
      "\u{2728}",
      "\u{1f54a}",
      "\u{1f441}\u{200d}\u{1f5e8}",
      "\u{27a1}\u{fe0f}",
      "\u{261d}\u{fe0f}",
      "👨\u{200d}👩\u{200d}👧\u{200d}👦",
      "🏳\u{fe0f}\u{200d}🌈",
    ];

    /** How far `text` runs up a spine, in em, where an engine draws each emoji in it at its widest, and every other character as it is measured. */
    const drawnEm = (text: string) =>
      [...new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }).segment(text)].reduce(
        (run, { segment }) => run + (EMOJI_CODE_POINT.test(segment) ? segment.split("\u{200d}").length * WIDEST_EMOJI_EM : spineAdvance(segment)),
        0,
      );

    it.each(MODES)("keeps the spines of the books of every kind of emoji inside their rooms, in the %s", (mode) => {
      let cut = 0;
      for (const emoji of KINDS) {
        const tags = [`深夜雜談${emoji}程式與歌回`, emoji.repeat(6), `AB${emoji}深夜雜談`];
        render(seriesCard(mode, year((doc) => { tags.forEach((tag, at) => { doc.content!.series[at]!.tag = tag; }); })));
        books().forEach((_book, at) => {
          const spine = spines()[at]!;
          const px = parseFloat(spineSizes()[at]!);
          expect(px * drawnEm(spine), `${tags[at]} on a spine of ${spine} at ${px}px`).toBeLessThanOrEqual(heights()[at]! - 2 * ENDS_PX[mode] + 1e-9);
          if (spine.endsWith("…")) cut++;
        });
        cleanup();
      }
      // Spines are cut where they are measured: most of these names are longer than their books.
      expect(cut).toBeGreaterThan(KINDS.length);
    });
  });

  // A name with no emoji is cut and sized by the measure of each character as Huninn has it: 「★」, 「☆」, 「♪」 and a heart with no U+FE0F (U+2764) are 1.2 em, so 「★雜談☆」 is 4.72 em,
  // which the third book's 57 px hold whole at 12 px (4.75 em), as they would not if 「★」 and 「☆」 were emoji (5.06 em); 「é」 (U+00E9) is 1.2 em and one letter; a Hangul syllable and
  // a full-width form are full-width.
  const PLAIN: Array<[tag: string, shown: Record<CardMode, [spine: string, size: string]>]> = [
    ["★雜談☆", { page: ["★雜談☆", "12px"], story: ["★雜談☆", "12px"], post: ["★雜…", "10px"] }],
    ["\u{2764}雜談\u{2764}雜談", { page: ["\u{2764}雜談…", "12px"], story: ["\u{2764}雜談…", "12px"], post: ["\u{2764}雜…", "10px"] }],
    ["ミナ♪ライブ", { page: ["ミナ…", "17px"], story: ["ミナ…", "17px"], post: ["ミナ…", "11px"] }],
    ["Caf\u{e9} 夜話", { page: ["Caf\u{e9}…", "13px"], story: ["Caf\u{e9}…", "13px"], post: ["Caf…", "10px"] }],
    ["한국어 방송", { page: ["한국…", "17px"], story: ["한국…", "17px"], post: ["한국…", "11px"] }],
    ["１２３ＡＢＣ", { page: ["１２…", "17px"], story: ["１２…", "17px"], post: ["１２…", "11px"] }],
  ];

  it.each(PLAIN)("cuts and sizes the name %s, which has no emoji, one character at a time, in every mode", (tag, shown) => {
    for (const mode of MODES) {
      render(seriesCard(mode, year((doc) => { doc.content!.series[2]!.tag = tag; })));
      expect([spines()[2], spineSizes()[2]], mode).toEqual(shown[mode]);
      cleanup();
    }
  });

  // Review Focus 3: a VTuber with one show has one book, the tallest, alone on the shelf with its plank.
  it("shelves a single show as one book, as tall as the tallest", () => {
    render(seriesCard("page", year((doc) => { doc.content!.series = [{ tag: "深夜雜談", sessions: 41 }]; })));
    expect(spines()).toEqual(["深夜雜談"]);
    expect(values()).toEqual(["41 場"]);
    expect(heights()).toEqual([230]);
    expect(classOfEach(books(), /\bw-\[\d+px\]/)).toEqual(["w-[64px]"]);
    expect(screen.getByRole("img", { name: "深夜雜談 41 場" })).toBe(shelf());
    expect(screen.getByTestId("shelf-plank")).toBeInTheDocument();
  });

  // A number wider than its book, 「1,100 小時」 over the 64 px book, is held to its unit on one line, centred over the book. Its column is as wide as the
  // number (w-min), 69 px in Chromium, which moves the books after it along by the 5 px more and overlaps none: the task's measurements show it.
  it("holds a number wider than its book whole on one line over it, and keeps the books' widths", () => {
    const doc = yearDebutDocument();
    doc.content!.twitchCategories[0]!.minutes = 66000;
    render(seriesCard("page", recapContext(doc)));
    expect(values()).toEqual(["1,100 小時", "10 小時", "5 小時"]);
    const wide = within(shelf()).getAllByTestId("book-value")[0]!;
    expect(gluedIn(wide)).toEqual(["1,100 小時"]);
    expect(wide).toHaveClass("w-full", "text-center", "text-balance", "break-keep");
    expect(wide.parentElement).toHaveClass("w-min", "items-center");
    expect(classOfEach(books(), /\bw-\[\d+px\]/)).toEqual(["w-[64px]", "w-[56px]", "w-[50px]"]);
    expect(heights()).toEqual([230, 81, 81]);
  });

  // Spec §11: a post has the big words and a shorter shelf, the tallest 150 px, and no categories. Its books are narrower, with smaller spines and less room
  // at their ends, so that the shortest still holds two characters whole.
  it("drops the categories from a post and shortens the shelf", () => {
    render(seriesCard("post"));
    expect(screen.getByRole("heading", { level: 2, name: "最常開的是〈深夜雜談〉" })).toHaveClass("text-[36px]");
    expect(screen.getByTestId("series-lead")).toHaveClass("text-[15px]");
    expect(byWholeText("這一年開了 41 場。")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(/Twitch 上的分類/)).toBeNull();
    expect(heights()).toEqual([150, 66, 53]);
    expect(spines()).toEqual(["深夜雜談", "早安台", "耐久"]);
    expect(classOfEach(books(), /\bw-\[\d+px\]/)).toEqual(["w-[52px]", "w-[46px]", "w-[42px]"]);
    expect(spineSizes()).toEqual(["18px", "15px", "15px"]);
    expect(books()[0]!.style.backgroundImage).toContain("var(--recap-ink-20) 3px, var(--recap-ink-20) 6px");
    expect(values()).toEqual(["41 場", "18 場", "12 場"]);
  });

  it("draws the story as the page is, and no image with anything to press", () => {
    const texts = (mode: CardMode) => {
      const { container, unmount } = render(seriesCard(mode));
      const all = textsOf(container);
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      unmount();
      return all;
    };
    expect(texts("story")).toEqual(texts("page"));
    render(seriesCard("story"));
    expect(heights()).toEqual([230, 101, 81]);
    expect(screen.getByRole("list")).toBeInTheDocument();
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it.
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(seriesCard(mode, named(name)));
      const lead = screen.getByTestId("series-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}最常開的是`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(seriesCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("series-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}最常開的是`);
    expect(lead.childElementCount).toBe(0);
    expect(heights()).toEqual(mode === "post" ? [150, 66, 53] : [230, 101, 81]);
    cleanup();
    render(seriesCard(mode, named(NAME_BEYOND, yearDebutDocument())));
    expect(screen.getByTestId("series-lead")).toHaveAttribute("title", `2026 年，${NAME_BEYOND}`);
  });

  // Spec §6: two stars, the mockup's: the sticker yellow's, 26 px, and a white one of 14 px, for the eye alone.
  it("puts the mockup's two stars by the shelf, a sticker-yellow one and a white one, which say nothing to a screen reader", () => {
    const { container } = render(seriesCard("page"));
    expectSparkles(container, 2, 2);
    const [yellow, white] = [...container.querySelectorAll("[data-sparkle]")];
    expect(yellow).toHaveAttribute("width", "26");
    expect(yellow!.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
    expect(white).toHaveAttribute("width", "14");
    expect(white!.getAttribute("style")).toMatch(/fill:\s*(?:#FFFFFF|rgb\(255,\s*255,\s*255\))/i);
    for (const star of [yellow!, white!]) expect(star).toHaveAttribute("aria-hidden", "true");
    // Under 360 px the page is narrow enough that the white star would land on the third book's count, so it keeps to the shelf's right end there.
    expect(white).toHaveClass("right-[66px]", "max-[359px]:right-[8px]");
    // A story is 360 px wide whatever the screen, and its white star stands where the page's does at 360, with no step of the screen's width.
    cleanup();
    const story = render(seriesCard("story"));
    const storyWhite = story.container.querySelectorAll("[data-sparkle]")[1];
    expect(storyWhite).toHaveClass("right-[66px]");
    expect(storyWhite!.getAttribute("class")).not.toMatch(/max-\[|min-\[/);
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(seriesCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the sticker yellow of the second book
  // and a star, and white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut()]) {
      const { container, unmount } = render(seriesCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the series, on the base surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "series")!;
    expect(surfaceOf(view)).toBe("base");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("series")).toHaveClass("text-surface-fg");
    expect(screen.getByTestId("series-shelf")).toBeInTheDocument();
  });
});

// The platforms card (spec §8.5, §11, §13, §14) is a lead that says when and who, Twitch's share in tenths set large, and a white panel: the time
// compared, one bar of whole percents with each percent from 12% inside its segment, the 同時 key when there is time on both, and a legend of each platform's
// hours and sessions. Under the panel are the notes on what was compared. It lies on the soft surface, in the roles of the VTuber's palette, which a test can
// only read as the classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the platforms card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  /** The year with `youtube` and `twitch` minutes in the window, and `both` of them on both. */
  const split = (youtube: number, twitch: number, both = 0) => year((doc) => {
    doc.platforms!.youtube.minutes = youtube; doc.platforms!.twitch.minutes = twitch; doc.platforms!.bothMinutes = both;
  });
  const bar = () => screen.getByTestId("platform-bar");
  const segments = () => within(bar()).getAllByTestId("platform-segment");
  const kinds = () => segments().map((segment) => segment.getAttribute("data-kind"));
  const grows = () => segments().map((segment) => segment.style.flexGrow);
  const labels = () => segments().map((segment) => segment.textContent);
  const legend = () => within(screen.getByTestId("platform-legend")).getAllByRole("listitem");
  const hoursOf = (item: HTMLElement) => within(item).getByTestId("legend-hours");

  // Spec §8.5, §12: the lead says when the window starts and who at 18 px, and Twitch's share in tenths is set large at 34 px, balanced. The heading
  // is named by the whole sentence, which a share says, and the deck names the card, so the card does not print its label.
  it("leads with when and who, and says Twitch's share in tenths", () => {
    render(platformsCard("page"));
    const lead = screen.getByTestId("platforms-lead");
    expect(lead.textContent).toBe("10 月起，汐月ミナ有");
    expect(lead).toHaveClass("text-[18px]", "leading-[1.4]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["10 月"]);
    const big = screen.getByRole("heading", { level: 2, name: "10 月起，四成的時間在 Twitch" });
    expect(big.textContent).toBe("四成的時間在 Twitch");
    expect(big).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(big.className.match(/text-\[\d+px\]/g)).toEqual(["text-[34px]"]);
    expect(big.className).not.toMatch(/font-/);
    expect(gluedIn(big)).toEqual(["四成"]);
    expect(screen.queryByText("YouTube 和 Twitch")).toBeNull();
    // The white panel opens with the time compared, at 14 px in the strong colour, its numbers held to their units.
    const panel = screen.getByTestId("platforms-panel");
    expect(panel).toHaveClass("rounded-[18px]", "border-2", "border-recap-line", "bg-white", "text-recap-ink");
    const total = byWholeText("10/1 到 12/31 一共播了 151 小時", panel);
    expect(total).toHaveClass("text-[14px]", "text-recap-strong", "text-balance", "break-keep");
    expect(gluedIn(total)).toEqual(["10/1 到", "12/31 一", "151 小時"]);
    cleanup();
    // A window that is the whole year starts with the year.
    render(platformsCard("page", year((doc) => { doc.platforms!.window.from = "2026-01-01"; })));
    expect(screen.getByTestId("platforms-lead").textContent).toBe("2026 年，汐月ミナ有");
    expect(screen.getByRole("heading", { level: 2, name: "這一年，四成的時間在 Twitch" }).textContent).toBe("四成的時間在 Twitch");
    expect(byWholeText("這一年一共播了 151 小時")).toBeInTheDocument();
  });

  // Spec §13, §14, Review Focus 2: one bar, 28 px tall, its segments 2 px apart with 4 px corners, each as long as its percent. A segment prints its
  // percent inside from 12%, in the numbers' label font at 13 px: YouTube's in the onBase on the base, Twitch's in the ink on the accent. The bar is an image
  // whose name says every percent, which a narrower segment does not print.
  it("splits the bar into whole percents that add up to 100, printed inside a segment from 12%", () => {
    render(platformsCard("page"));
    expect(screen.getByRole("img", { name: "YouTube 58%，Twitch 42%" })).toBe(bar());
    expect(bar()).toHaveClass("flex", "h-7", "gap-0.5");
    expect(kinds()).toEqual(["youtube", "twitch"]);
    expect(grows()).toEqual(["58", "42"]);
    expect(labels()).toEqual(["58%", "42%"]);
    const [youtube, twitch] = segments();
    expect(youtube).toHaveClass("rounded-[4px]", "bg-recap-base", "text-recap-on-base");
    expect(twitch).toHaveClass("rounded-[4px]", "bg-recap-accent", "text-recap-ink");
    for (const segment of segments()) {
      expect(segment).toHaveClass("flex", "basis-0", "items-center");
      // A label sits 8 px in from the segment's start, and nearer its middle in a segment too narrow for that: a 12% segment at 320 px is 28.8 px, for a
      // label of 28. It never wraps, and nothing cuts it.
      const label = segment.firstElementChild!;
      expect(label).toHaveClass("recap-num-label", "text-[13px]", "whitespace-nowrap", "pl-[clamp(0px,calc(50%_-_14px),8px)]");
      expect(`${segment.className} ${label.className}`).not.toMatch(/overflow-|truncate|line-clamp|min-w-0/);
    }
    cleanup();
    // 12% prints its percent, and 11% does not.
    render(platformsCard("page", split(8800, 1200)));
    expect(grows()).toEqual(["88", "12"]);
    expect(labels()).toEqual(["88%", "12%"]);
    cleanup();
    render(platformsCard("page", split(8900, 1100)));
    expect(screen.getByRole("img", { name: "YouTube 89%，Twitch 11%" })).toBe(bar());
    expect(grows()).toEqual(["89", "11"]);
    expect(labels()).toEqual(["89%", ""]);
    expect(segments()[1]!.childElementCount).toBe(0);
    cleanup();
    // A platform with no whole percent has no segment, and the bar is the other's, whole; its name still says both.
    render(platformsCard("page", split(10000, 30)));
    expect(screen.getByRole("img", { name: "YouTube 100%，Twitch 0%" })).toBe(bar());
    expect(kinds()).toEqual(["youtube"]);
    expect(labels()).toEqual(["100%"]);
  });

  // The time on both is the middle segment, in the palette's line with its percent in the ink from 12%, and a key under the bar names it, a 12 px
  // swatch of the line and the words at 13 px. The bar's name says all three. Nothing is striped any more, so there is no word of stripes.
  it("adds the 同時 segment in the line colour, with its key, and names every segment to a screen reader", () => {
    render(platformsCard("page", edge()));
    expect(screen.getByRole("img", { name: "YouTube 55%，同時 7%，Twitch 38%" })).toBe(bar());
    expect(kinds()).toEqual(["youtube", "both", "twitch"]);
    expect(grows()).toEqual(["55", "7", "38"]);
    expect(labels()).toEqual(["55%", "", "38%"]);
    expect(segments()[1]).toHaveClass("rounded-[4px]", "bg-recap-line", "text-recap-ink");
    const key = screen.getByTestId("both-key");
    expect(key.textContent).toBe("同時開 7%");
    expect(key).toHaveClass("text-[13px]", "text-balance", "break-keep");
    const swatch = key.firstElementChild!;
    expect(swatch).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-line");
    expect(swatch).toHaveAttribute("aria-hidden", "true");
    expect(bar().compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/斜紋/)).toBeNull();
    cleanup();
    // A third of the time on both is wide enough for its percent, which is in the ink on the line.
    render(platformsCard("page", split(2000, 2000, 1000)));
    expect(labels()).toEqual(["34%", "33%", "33%"]);
    expect(screen.getByTestId("both-key").textContent).toBe("同時開 33%");
    cleanup();
    // The fixture year has no time on both: no segment, and no key.
    render(platformsCard("page"));
    expect(kinds()).not.toContain("both");
    expect(screen.queryByTestId("both-key")).toBeNull();
  });

  // Spec §8.5: under the bar, each platform's swatch and name at 15 px, its hours in the numbers' font at 40 px in the strong colour with 「小時」 at 15 px,
  // and its sessions at 14 px in the strong colour. The bar has the percents, so the legend has none.
  it("puts each platform's hours and sessions in the legend, and no percent", () => {
    render(platformsCard("page"));
    const [youtube, twitch] = legend();
    expect(legend().map((item) => item.getAttribute("data-kind"))).toEqual(["youtube", "twitch"]);
    expect(within(youtube!).getByText("YouTube")).toHaveClass("text-[15px]");
    expect(within(twitch!).getByText("Twitch")).toHaveClass("text-[15px]");
    expect(hoursOf(youtube!).textContent).toBe("88");
    expect(hoursOf(twitch!).textContent).toBe("63");
    for (const item of legend()) {
      const hours = hoursOf(item);
      expect(hours).toHaveClass("recap-num", "text-[40px]", "text-recap-strong");
      expect(hours.nextElementSibling!.textContent).toBe("小時");
      expect(hours.nextElementSibling).toHaveClass("text-[15px]");
      expect(hours.parentElement).toHaveClass("flex", "items-baseline", "whitespace-nowrap");
      expect(item.textContent).not.toContain("%");
    }
    const sessions = legend().map((item) => within(item).getByTestId("legend-sessions"));
    expect(sessions.map((element) => element.textContent)).toEqual(["36 場", "18 場"]);
    for (const element of sessions) {
      expect(element).toHaveClass("recap-num-label", "text-[14px]", "text-recap-strong");
      expect(gluedIn(element)).toHaveLength(1);
    }
    // Each platform is told by its name as well as its swatch: the base's and the accent's, 12 px with 3 px corners, which a screen reader is not told of.
    const swatches = legend().map((item) => item.querySelector("[aria-hidden='true']")!);
    expect(swatches[0]).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-base");
    expect(swatches[1]).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-accent");
  });

  // An hours number of more than three characters, 「1,100」, is 107 px at 40 px, which with 「小時」 is wider than a column of a story's legend (136 px): it is
  // set at 32 px in both columns, and at 30 px on a page under 360 px, whose columns are 116 px. Three characters, 「999」 or 「0.8」, keep 40 px.
  it.each(MODES)("sets the legend's hours a step smaller in both columns when one has more than three characters, in the %s", (mode) => {
    const sizesOf = (ctx: RecapContext) => {
      const { unmount } = render(platformsCard(mode, ctx));
      const found = legend().map((item) => [hoursOf(item).textContent, hoursOf(item).className.match(/(?:max-\[359px\]:)?text-\[\d+px\]/g)]);
      unmount();
      return found;
    };
    const short = mode === "post" ? ["text-[32px]"] : ["text-[40px]"];
    const long = mode === "page" ? ["text-[32px]", "max-[359px]:text-[30px]"] : ["text-[32px]"];
    expect(sizesOf(recapContext())).toEqual([["88", short], ["63", short]]);
    expect(sizesOf(split(59940, 45))).toEqual([["999", short], ["0.8", short]]);
    expect(sizesOf(split(66000, 3780))).toEqual([["1,100", long], ["63", long]]);
  });

  // Spec §11: the page says what was compared and the whole year's YouTube under the panel, at 14 px in the strong colour, one to a line. A story
  // carries the fact of the whole year and not the note on what was counted, which the foot of every image says; a post drops both.
  it("notes the coverage and the whole year on the page, the year alone in a story, and neither in a post", () => {
    const COVERAGE = "Twitch 從 10/1 才開始收錄，所以只比這段。";
    const YEAR = "整年算的話，YouTube 播了 164 場、449 小時。";
    const notesIn = (mode: CardMode, ctx = recapContext()) => {
      const { unmount } = render(platformsCard(mode, ctx));
      const notes = screen.queryByTestId("platforms-notes");
      const found = notes === null ? [] : [...notes.children].map((note) => {
        expect(note.tagName).toBe("P");
        expect(note).toHaveClass("text-[14px]", "leading-[1.7]", "text-balance", "break-keep", "text-recap-strong");
        return note.textContent;
      });
      if (notes !== null) expect(screen.getByTestId("platforms-panel").compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      unmount();
      return found;
    };
    expect(notesIn("page")).toEqual([COVERAGE, YEAR]);
    expect(notesIn("story")).toEqual([YEAR]);
    expect(notesIn("post")).toEqual([]);
    // A window that is the whole year has nothing to note.
    for (const mode of MODES) expect(notesIn(mode, year((doc) => { doc.platforms!.window.from = "2026-01-01"; }))).toEqual([]);
    render(platformsCard("page"));
    expect(gluedIn(byWholeText(YEAR))).toEqual(["164 場", "449 小時"]);
    expect(gluedIn(byWholeText(COVERAGE))).toEqual(["10/1 才"]);
  });

  // A table cannot shrink to the 1 px that `sr-only` asks of it, so the block around it is held to 1 px and clips it. Only the page has it.
  it("wraps the table for a screen reader in its own sr-only box", () => {
    render(platformsCard("page"));
    const table = screen.getByRole("table", { name: "兩個平台各播了多少" });
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table).not.toHaveClass("sr-only");
    const rows = within(table).getAllByRole("row");
    expect(rows.map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["平台", "場數", "播了多久", "佔比"], ["YouTube", "36 場", "88 小時", "58%"], ["Twitch", "18 場", "63 小時", "42%"],
    ]);
    cleanup();
    for (const mode of ["story", "post"] as const) {
      const { unmount } = render(platformsCard(mode));
      expect(screen.queryByRole("table")).toBeNull();
      unmount();
    }
  });

  // Spec §11: a story is the page's card without the note on what was counted and the table; a post (§11's 「大標、面板」) has the big words a step
  // smaller, 30 px, the least of §12's 30 to 40, and the panel whole, with its legend's hours at 32 px.
  it("draws the story as the page is, but for the note on what was counted, and the post with its big words and the panel", () => {
    /** What a mode shows, but the table, which is the page's alone, for a screen reader (above), and the lines that say `left`. */
    const texts = (mode: CardMode, left: string[] = []) => {
      const { container, unmount } = render(platformsCard(mode, edge()));
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      const shown = container.cloneNode(true) as HTMLElement;
      shown.querySelector("div.sr-only")?.remove();
      for (const line of [...shown.querySelectorAll("p")].filter((p) => left.includes(p.textContent ?? ""))) line.remove();
      unmount();
      return textsOf(shown);
    };
    expect(texts("story")).toEqual(texts("page", ["Twitch 從 10/1 才開始收錄，所以只比這段。"]));
    expect(texts("story")).toContain("整年算的話，YouTube 播了");
    render(platformsCard("post", edge()));
    expect(screen.getByRole("heading", { level: 2, name: "10 月起，四成的時間在 Twitch" })).toHaveClass("text-[30px]", ...HEADLINE.split(" "));
    expect(screen.getByTestId("platforms-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("img", { name: "YouTube 55%，同時 7%，Twitch 38%" })).toHaveClass("h-7");
    expect(screen.getByTestId("both-key")).toBeInTheDocument();
    expect(legend()).toHaveLength(2);
    expect(screen.queryByTestId("platforms-notes")).toBeNull();
  });

  // Like release 1's post headline, every wording is whole, at the post's size and under HEADLINE, never held to a line and never cut. A share
  // of two characters is a line of the 320 px body at 30 px, and one of four, 「不到一成」 or 「幾乎全部」, takes two, balanced.
  it.each<[string, RecapContext, string, string]>([
    ["a window that is the whole year", year((doc) => { doc.platforms!.window.from = "2026-01-01"; }), "這一年，四成的時間在 Twitch", "四成的時間在 Twitch"],
    ["a window that starts on the 1st of a month", recapContext(), "10 月起，四成的時間在 Twitch", "四成的時間在 Twitch"],
    ["a start in the middle of a month, and a share of four characters", year((doc) => {
      doc.platforms!.window.from = "2026-10-15"; doc.platforms!.twitch.minutes = 100;
    }), "10/15 起，不到一成的時間在 Twitch", "不到一成的時間在 Twitch"],
    ["almost all of the time", split(100, 5000), "10 月起，幾乎全部的時間在 Twitch", "幾乎全部的時間在 Twitch"],
  ])("writes %s in full in every mode, under HEADLINE, held to no line and cut by nothing", (_name, ctx, headline, big) => {
    for (const mode of MODES) {
      const { unmount } = render(platformsCard(mode, ctx));
      const heading = screen.getByRole("heading", { level: 2, name: headline });
      expect(heading.textContent).toBe(big);
      expect(heading).toHaveClass(mode === "post" ? "text-[30px]" : "text-[34px]", ...HEADLINE.split(" "));
      expect(heading.className).not.toMatch(HELD_OR_CUT);
      unmount();
    }
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it.
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(platformsCard(mode, named(name)));
      const lead = screen.getByTestId("platforms-lead");
      expect(lead.textContent, name).toBe(`10 月起，${name}有`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(platformsCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("platforms-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `10 月起，${NAME_BEYOND}有`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("四成的時間在 Twitch");
    expect(labels()).toEqual(["58%", "42%"]);
  });

  // Spec §6: the mockup's one star, white, over the panel's right end: 22 px on the page and in a story, and 16 px in a post, for the eye alone.
  it("puts the mockup's white star over the panel's right end, which says nothing to a screen reader", () => {
    for (const [mode, size] of [["page", "22"], ["story", "22"], ["post", "16"]] as const) {
      const { container, unmount } = render(platformsCard(mode));
      expectSparkles(container, 1, 1, mode);
      const star = container.querySelector("[data-sparkle]")!;
      expect(star).toHaveAttribute("width", size);
      expect(star.getAttribute("style")).toMatch(/fill:\s*(?:#FFFFFF|rgb\(255,\s*255,\s*255\))/i);
      expect(star).toHaveAttribute("aria-hidden", "true");
      expect(star.parentElement!.contains(screen.getByTestId("platforms-panel"))).toBe(true);
      unmount();
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), named(NAME_BEYOND), split(66000, 3780)]) {
      const { container, unmount } = render(platformsCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only one it writes itself is the star's white. Spec §12: no bold,
  // and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), split(2000, 2000, 1000)]) {
      const { container, unmount } = render(platformsCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the platforms, on the soft surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "platforms")!;
    expect(surfaceOf(view)).toBe("soft");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("platforms")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByRole("img", { name: "YouTube 58%，Twitch 42%" })).toBeInTheDocument();
  });
});

// The milestones card (spec §8.6, §10, §11, §17.7) is a lead that says when and who, the headline's milestone as a dated sentence, and a medal
// for each milestone, in one row of up to three: the headline's first, then the rest by date. The rings alternate the sticker yellow and the line colour, the
// ribbons the accent and the sticker yellow, and the medals pop 80 ms apart on the page. Under the first medal is what its day held and the stream's title,
// and under each of the others its dated sentence; on the page each is the link to its stream, and the medals past three are a list under the row. Under
// them is a light box of the VTuber's whole record on timeline, and on the page the day it starts. It lies on the deep surface, in the roles of the
// VTuber's palette, which a test can only read as the classes that name them: what the colours come to is shown in the task's screenshots.
describe("the milestones card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const debut = () => recapContext(yearDebutDocument());
  /** The year whose second medal is the 1,000 hours of the edge year, the longest of the sentences that a threshold has. */
  const hours = () => year((doc) => { doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[1]!]; });
  /** The year with no milestone, which the 500th stream heads. */
  const crossedOnly = () => year((doc) => { doc.milestones = []; });
  const medals = () => screen.getAllByTestId("medal");
  const widths = () => medals().map((medal) => medal.style.width);
  const captions = () => screen.queryAllByTestId("milestone-caption");
  /** Each caption of the post of `ctx`, read as its words, its size, whether it is cut and its `title`; each is one line. */
  const postCaptions = (ctx: RecapContext) => {
    const { unmount } = render(milestonesCard("post", ctx));
    const read = captions().map((caption) => {
      const line = caption.querySelector("p")!;
      return [line.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), sizeOf(line), line.className.includes("line-clamp-1"), line.getAttribute("title")];
    });
    for (const caption of captions()) expect(caption.querySelectorAll("p")).toHaveLength(1);
    unmount();
    return read;
  };
  /** What a medal's face says: the word over the number, the number and the word under it, each that it has. */
  const faceOf = (medal: HTMLElement) =>
    ["medal-above", "medal-value", "medal-below"].map((id) => within(medal).queryByTestId(id)?.textContent ?? null);

  // Spec §8.6, §12: the lead says when and who at 18 px, and the headline is the first medal's sentence at 34 px, balanced as every headline is. The deck
  // names the card, so the card does not print its label.
  it("leads with when and who, and heads the card with the day of its first milestone", () => {
    render(milestonesCard("page"));
    const lead = screen.getByTestId("milestones-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    const heading = screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(gluedIn(heading)).toEqual(["8/20 出", "3 週年"]);
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(screen.queryByText("里程碑")).toBeNull();
    cleanup();
    render(milestonesCard("page", debut()));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("8/20 出道");
    cleanup();
    render(milestonesCard("post"));
    expect(screen.getByTestId("milestones-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" })).toHaveClass("text-[30px]", ...HEADLINE.split(" "));
  });

  // Review Focus 2, spec §8.6, §11: a row holds three medals at most, at 150 px alone, 140 px two to a row and 100 px three to a row; the page lists the
  // rest under the row, each its sentence with its link. A story keeps the row of three and no list, and a post the first two, at 110 px.
  it("draws three medals in a row and lists the rest on the page; a story keeps three and a post two", () => {
    render(milestonesCard("page", edge()));
    expect(screen.getByTestId("medal-row")).toHaveAttribute("data-count", "3");
    expect(widths()).toEqual(["100px", "100px", "100px"]);
    const list = screen.getByTestId("milestone-list");
    expect(list.tagName).toBe("UL");
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["11/24 是 timeline 上的第 500 場"]);
    expect(within(list).getByRole("link", { name: "11/24 是 timeline 上的第 500 場" })).toHaveAttribute(
      "href", "https://www.youtube.com/watch?v=minaCross01",
    );
    cleanup();
    for (const [mode, ctx, sizes] of [
      ["story", edge(), ["100px", "100px", "100px"]],
      ["post", edge(), ["110px", "110px"]],
      ["page", recapContext(), ["140px", "140px"]],
      ["story", recapContext(), ["140px", "140px"]],
      ["post", recapContext(), ["110px", "110px"]],
      ["page", debut(), ["150px"]],
      ["story", debut(), ["150px"]],
      ["post", debut(), ["110px"]],
    ] as const) {
      const { unmount } = render(milestonesCard(mode, ctx));
      expect(widths(), mode).toEqual(sizes);
      expect(screen.getByTestId("medal-row"), mode).toHaveAttribute("data-count", String(sizes.length));
      expect(screen.queryByTestId("milestone-list"), mode).toBeNull();
      unmount();
    }
  });

  // A face has the number over its unit, and a debut 出道 alone. The faces restate the headline and the sentences, which a screen reader is given, so
  // the medals say nothing to it.
  it("faces each medal with a number and its unit, and a debut with 出道 alone", () => {
    render(milestonesCard("page", edge()));
    expect(medals().map(faceOf)).toEqual([[null, "3", "週年"], [null, "300", "場"], [null, "1,000", "小時"]]);
    for (const medal of medals()) expect(medal.closest("[aria-hidden='true']")).not.toBeNull();
    cleanup();
    render(milestonesCard("page", debut()));
    expect(medals().map(faceOf)).toEqual([["出道", null, null]]);
  });

  // Under the first medal, what its day held at 14 px and the stream's title at 12 px in the palette's soft, the mockup's muted colour; under each of
  // the others, its dated sentence at 14 px. On the page a caption with a link is that link, to its stream in a new tab. A first medal with no stream has
  // no caption.
  it("says what the day held under the first medal, with its title, and a dated sentence under the others", () => {
    render(milestonesCard("page"));
    const [first, second] = captions();
    const [day, title] = [...first!.querySelectorAll("p")];
    expect(day!.textContent).toBe("當天開了週年台");
    expect(day).toHaveClass("text-[14px]", "text-balance", "break-keep");
    expect(title).toHaveClass("text-[12px]", "text-recap-soft");
    expect(byWholeText("〈【3週年】謝謝一路陪伴〉", first)).toBe(title);
    expect(byWholeText("11/24 是 timeline 上的第 500 場", second)).toHaveClass("text-[14px]", "text-balance", "break-keep");
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent?.replaceAll("\u2060", ""), link.getAttribute("href")])).toEqual([
      ["當天開了週年台〈【3週年】謝謝一路陪伴〉", "https://www.youtube.com/watch?v=minaAnniv01"],
      ["11/24 是 timeline 上的第 500 場", "https://www.youtube.com/watch?v=minaCross01"],
    ]);
    expect(first).toContainElement(links[0]!);
    expect(second).toContainElement(links[1]!);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAttribute("title", "看這一場");
    }
    cleanup();
    // The edge year's anniversary has no stream: its medal has no caption, and the two others have their sentences.
    render(milestonesCard("page", edge()));
    expect(screen.getAllByTestId("milestone").map((column) => within(column).queryByTestId("milestone-caption")?.textContent ?? null)).toEqual([
      null, "4/2 是 timeline 上的第 300 場", "6/1 在 timeline 上累計到 1,000 小時",
    ]);
    cleanup();
    // A threshold that heads the card has the title alone under its medal.
    render(milestonesCard("story", crossedOnly()));
    expect(captions()[0]!.textContent?.replaceAll("\u2060", "")).toBe("〈【雜談】週二晚間閒聊〉");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("links a Twitch stream to the channel, and links none when the channel has no Twitch page", () => {
    const withTwitch = (twitchUrl: string | null) =>
      year((doc) => {
        doc.channel.twitchUrl = twitchUrl;
        const stream = { ...doc.lifetime!.crossed[0]!.stream, platform: "twitch" as const, url: null, thumbnail: null };
        doc.lifetime!.crossed[0]!.stream = stream;
        doc.milestones![0]!.stream = { ...stream, id: "twitch:anniv" };
      });
    const linked = render(milestonesCard("page", withTwitch("https://www.twitch.tv/mina_fictional")));
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.getAttribute("href"), link.getAttribute("title")])).toEqual([
      ["https://www.twitch.tv/mina_fictional", "前往 Twitch 頻道"], ["https://www.twitch.tv/mina_fictional", "前往 Twitch 頻道"],
    ]);
    linked.unmount();
    render(milestonesCard("page", withTwitch(null)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(captions().map((caption) => caption.textContent?.replaceAll("\u2060", ""))).toEqual([
      "當天開了週年台〈【雜談】週二晚間閒聊〉", "11/24 是 timeline 上的第 500 場",
    ]);
  });

  // Spec §8.6: the rings alternate the sticker yellow and the palette's line colour, and the ribbons its accent and the sticker yellow.
  it("alternates the rings and the ribbons", () => {
    for (const mode of MODES) {
      const { unmount } = render(milestonesCard(mode, edge()));
      const rings = medals().map((medal) => within(medal).getByTestId("medal-ring"));
      const ribbons = medals().map((medal) => within(medal).getAllByTestId("medal-ribbon"));
      expect(rings.map((ring) => (ring.classList.contains("bg-[#FDE68A]") ? "yellow" : ring.classList.contains("bg-recap-line") ? "line" : "?")), mode).toEqual(
        ["yellow", "line", "yellow"].slice(0, mode === "post" ? 2 : 3),
      );
      for (const [index, pair] of ribbons.entries()) {
        for (const ribbon of pair) expect(ribbon, `${mode} ${index}`).toHaveClass(index % 2 === 0 ? "bg-recap-accent" : "bg-[#FDE68A]");
      }
      unmount();
    }
  });

  // The title of the stream is the VTuber's own words and is cut to two lines on the page and in a story, so it is plain text, its numbers held to their
  // units by no-break spaces and word joiners, with the whole title in `title`, which holds neither.
  it.each(["page", "story"] as const)("sets the title of the stream in the %s card as plain text, with no element inside it", (mode) => {
    const title = "【3 週年】感謝 3 年來的陪伴";
    const ctx = year((doc) => {
      doc.milestones![0]!.stream = { ...doc.milestones![0]!.stream!, title };
    });
    const { container } = render(milestonesCard(mode, ctx));
    const cut = container.querySelector<HTMLElement>("p[title]")!;
    expect(cut).toHaveAttribute("title", `〈${title}〉`);
    expect(cut.textContent).toBe("〈【3\u00a0週\u2060年】感謝 3\u00a0年來的陪伴〉");
    expect(cut.childElementCount).toBe(0);
    expect(cut).toHaveClass("line-clamp-2", "text-pretty", "wrap-anywhere");
  });

  // Spec §11, decision 4: a post's caption is one line. It steps down from its size, 14 px for the day and the sentences and 12 px for a title, a pixel at a
  // time, until it fits the half of the body that its column is, and not under 10 px; one that does not fit at 10 px is cut there with 「…」, the whole
  // caption in `title`. The first medal's caption is what its day held, or its title when there is no day. A threshold of hours says its day in a post's
  // words (the test after this one), which keep 14 px.
  it("sets each caption of a post on one line, a size smaller where it needs to, and cuts only what does not fit at 10 px", () => {
    expect(postCaptions(recapContext())).toEqual([["當天開了週年台", 14, false, null], ["11/24 是 timeline 上的第 500 場", 10, false, null]]);
    expect(postCaptions(edge())).toEqual([["4/2 是 timeline 上的第 300 場", 11, false, null]]);
    expect(postCaptions(debut())).toEqual([["出道當天的直播", 14, false, null]]);
    expect(postCaptions(crossedOnly())).toEqual([["〈【雜談】週二晚間閒聊〉", 12, false, null]]);
    expect(postCaptions(hours())).toEqual([["當天開了週年台", 14, false, null], ["6/1 累計到 1,000 小時", 14, false, null]]);
    // A title of 39 characters is 390 px at 10 px, past the 320 px of a medal alone: it is cut, the whole of it in `title`.
    const long = "〈【雜談】週二晚間閒聊，聊聊這個月發生的事情，還有下個月的直播計畫跟大家報告〉";
    const longTitle = year((doc) => {
      doc.milestones = [];
      doc.lifetime!.crossed[0]!.stream = { ...doc.lifetime!.crossed[0]!.stream, title: long.slice(1, -1) };
    });
    expect(postCaptions(longTitle)).toEqual([[long, 10, true, long]]);
    render(milestonesCard("post"));
    for (const caption of captions()) expect(caption.querySelector("p")).toHaveClass("whitespace-nowrap");
  });

  // A post's caption under a medal of two is one line of 156 px, where a threshold of hours in its whole words, 「6/1 在 timeline 上累計到 1,000 小時」,
  // was cut at 10 px into another number, 「…累計到 1,00…」. In a post alone it drops 「在 timeline 上」, which the box under the row says, and the widest it
  // can be, on a day of two digits and two, still fits at 13 px. Everything else keeps the whole words: the story's and the page's captions, the page's
  // list, a post's big words when the threshold heads the card, and in a post a threshold of streams (the test before this one), a debut and an anniversary.
  it("drops 「在 timeline 上」 from a threshold of hours in a post's caption alone, and keeps it everywhere else", () => {
    const yearEnd = year((doc) => {
      doc.lifetime!.crossed = [
        { kind: "hours", value: 1000, date: "2026-12-28", stream: youtube("minaCross04", "【雜談】年末的閒聊", "2026-12-28T12:00:00Z", "2026-12-28T14:00:00Z") },
      ];
    });
    expect(postCaptions(yearEnd)).toEqual([["當天開了週年台", 14, false, null], ["12/28 累計到 1,000 小時", 13, false, null]]);
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(milestonesCard(mode, hours()));
      expect(captions()[1]!.textContent, mode).toBe("6/1 在 timeline 上累計到 1,000 小時");
      unmount();
    }
    // The page lists a threshold of hours past the row of three in its whole words.
    const listed = yearEdgeDocument();
    const [sessions, thousandHours, fiveHundredth] = listed.lifetime!.crossed;
    listed.lifetime!.crossed = [sessions!, fiveHundredth!, { ...thousandHours!, date: "2026-12-02" }];
    const page = render(milestonesCard("page", recapContext(listed)));
    expect(within(screen.getByTestId("milestone-list")).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "12/2 在 timeline 上累計到 1,000 小時",
    ]);
    page.unmount();
    // A threshold of hours that heads the card is a post's big words, whole, and its caption is its stream's title.
    render(milestonesCard("post", year((doc) => {
      doc.milestones = [];
      doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[1]!];
    })));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("6/1 在 timeline 上累計到 1,000 小時");
    expect(captions().map((caption) => caption.textContent?.replaceAll("\u2060", ""))).toEqual(["〈【歌回】六月第一天的歌回〉"]);
  });

  // Spec §8.6: the box of what the VTuber has on timeline is light with ink words, its lead at 12 px in the strong colour and the numbers at 22 px in their
  // own font; the day the records start is under it, on the deep surface.
  it("shows what the VTuber has on timeline in a light box, with the day the records start under it", () => {
    render(milestonesCard("page"));
    const box = screen.getByTestId("lifetime-box");
    expect(box).toHaveClass("bg-recap-light", "text-recap-ink");
    expect(byWholeText("在 timeline 上累計", box)).toHaveClass("text-[12px]", "text-recap-strong");
    const value = byWholeText("562 場 · 1,620 小時", box);
    expect(value).toHaveClass("recap-num-label", "text-[22px]");
    // The whole number is glued, 「1,620」 and not only its last group. The dot between the two counts is held to the count before it, in
    // the same run.
    expect(gluedIn(value)).toEqual(["562 場 ·", "1,620 小時"]);
    const note = screen.getByTestId("lifetime-note");
    expect(byWholeText("從 2023/8/20 開始收錄，只算這之後的直播。")).toBe(note);
    expect(note).toHaveClass("text-[12px]", "text-recap-soft", "text-balance", "break-keep");
    expect(box).not.toContainElement(note);
  });

  // The note says what was counted, which an image leaves to its foot. The box is in all three.
  it("leaves the counting note off every share image", () => {
    for (const mode of MODES) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(milestonesCard(mode, ctx));
        expect(screen.getByTestId("lifetime-box"), mode).toBeInTheDocument();
        expect(screen.queryByTestId("lifetime-note") !== null, mode).toBe(mode === "page");
        expect(container.textContent?.includes("開始收錄"), mode).toBe(mode === "page");
        unmount();
      }
    }
  });

  it("leaves the box and its note out when the document has no lifetime", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(milestonesCard(mode, year((doc) => { doc.lifetime = null; })));
      expect(screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" })).toBeInTheDocument();
      expect(screen.queryByTestId("lifetime-box")).toBeNull();
      expect(screen.queryByTestId("lifetime-note")).toBeNull();
      expect(container.textContent).not.toContain("累計");
      unmount();
    }
  });

  // Spec §10: on the page the medals pop when the card comes into view, each 80 ms after the one before; an image draws its own card, still,
  // with every medal whole.
  describe("the medals that pop", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("pops the medals 80 ms apart on the page, and draws them still in a share image", () => {
      const browser = stubBrowser();
      const page = render(milestonesCard("page", edge()));
      const root = page.container.querySelector("[data-motion]")!;
      expect(root).toBe(screen.getByTestId("milestones"));
      expect(root).toHaveAttribute("data-motion", "pending");
      expect(medals().map((medal) => [medal.classList.contains("recap-pop"), medal.style.animationDelay])).toEqual([
        [true, "0ms"], [true, "80ms"], [true, "160ms"],
      ]);
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      page.unmount();
      for (const mode of ["story", "post"] as const) {
        const frame = render(milestonesCard(mode, edge()));
        expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
        expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
        for (const medal of medals()) {
          expect(within(medal).getAllByTestId("medal-ribbon")).toHaveLength(2);
          expect(within(medal).getByTestId("medal-face")).toBeInTheDocument();
        }
        frame.unmount();
      }
    });

    // A page under 360 px is 280 px across at 320 px: three medals of 100 px and their room do not fit it, nor two of 140 px with theirs, so the page steps
    // them down there, as the other cards step down under 360 px (`max-[359px]:`). An image is 360 px wide whatever the screen, and keeps its sizes.
    it("steps the medals down on a page under 360 px, so that the row fits it, and keeps an image's sizes", () => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(width < 359px)", media: query, addEventListener: () => {}, removeEventListener: () => {},
      }));
      for (const [mode, ctx, sizes] of [
        ["page", edge(), ["88px", "88px", "88px"]],
        ["page", recapContext(), ["120px", "120px"]],
        ["page", debut(), ["150px"]],
        ["story", edge(), ["100px", "100px", "100px"]],
        ["post", recapContext(), ["110px", "110px"]],
      ] as const) {
        const { unmount } = render(milestonesCard(mode, ctx));
        expect(widths(), mode).toEqual(sizes);
        unmount();
      }
    });
  });

  // Review Focus 2: a row of exactly three medals with a day under the first, an anniversary with its stream and two thresholds, or a debut with its
  // stream and two. Its day, 「當天開了週年台」 or 「出道當天的直播」, has no place to break and is 98 px at 14 px: a column of a page under 360 px is 88
  // px at 320, so the day is 12 px there (84 px). The page alone steps it down: a story is 360 px wide whatever the screen, and its columns are 101 px.
  describe("a row of three with a day", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** The anniversary with its stream, and the thresholds of 4/2 and 11/24. */
    const anniversaryThree = () => year((doc) => { doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[0]!, ...doc.lifetime!.crossed]; });
    /** The debut with its stream, and two thresholds after it: the 100th stream on 10/21 and 500 hours on 12/2. */
    const debutThree = () => {
      const doc = yearDebutDocument();
      const [sessions, hours] = yearEdgeDocument().lifetime!.crossed;
      doc.lifetime = { ...doc.lifetime!, sessions: 120, minutes: 31200, crossed: [
        { ...sessions!, value: 100, date: "2026-10-21" }, { ...hours!, value: 500, date: "2026-12-02" },
      ] };
      return recapContext(doc);
    };
    const narrowPage = (narrow: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({
      matches: narrow && query === "(width < 359px)", media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
    /** The size of each line of each caption in the row, the first medal's day first. */
    const captionSizes = () => captions().map((caption) => [...caption.querySelectorAll("p")].map((line) => line.className.match(/text-\[\d+px\]/g)));

    it("draws exactly three medals as a full row and no list, on the page and in a story, and the first two in a post", () => {
      for (const [ctx, sentences] of [
        [anniversaryThree(), ["8/20 出道 3 週年", "4/2 是 timeline 上的第 300 場", "11/24 是 timeline 上的第 500 場"]],
        [debutThree(), ["8/20 出道", "10/21 是 timeline 上的第 100 場", "12/2 在 timeline 上累計到 500 小時"]],
      ] as const) {
        for (const [mode, count] of [["page", 3], ["story", 3], ["post", 2]] as const) {
          const { unmount } = render(milestonesCard(mode, ctx));
          expect(screen.getByTestId("medal-row"), mode).toHaveAttribute("data-count", String(count));
          expect(screen.getByTestId("medal-row"), mode).toHaveClass(count === 3 ? "grid-cols-3" : "grid-cols-2");
          expect(screen.getAllByTestId("milestone"), mode).toHaveLength(count);
          expect(medals(), mode).toHaveLength(count);
          expect(screen.queryByTestId("milestone-list"), mode).toBeNull();
          expect(screen.getByRole("heading", { level: 2 }).textContent, mode).toBe(sentences[0]);
          if (mode !== "post") expect(captions()[1]!.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), mode).toBe(sentences[1]);
          if (mode !== "post") expect(captions()[2]!.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), mode).toBe(sentences[2]);
          unmount();
        }
      }
    });

    it("sets the first medal's day at 12 px in a row of three on a page under 360 px, and at 14 px at 360 px and in a story", () => {
      for (const [ctx, day] of [[anniversaryThree(), "當天開了週年台"], [debutThree(), "出道當天的直播"]] as const) {
        narrowPage(true);
        let view = render(milestonesCard("page", ctx));
        expect(widths()).toEqual(["88px", "88px", "88px"]);
        expect(captions()[0]!.querySelector("p")!.textContent).toBe(day);
        expect(captionSizes()).toEqual([[["text-[12px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        expect(captions()[0]!.querySelector("p")).toHaveClass("text-balance", "break-keep");
        view.unmount();
        // A story on a narrow screen is the same 360 px image.
        view = render(milestonesCard("story", ctx));
        expect(widths()).toEqual(["100px", "100px", "100px"]);
        expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        view.unmount();
        narrowPage(false);
        view = render(milestonesCard("page", ctx));
        expect(widths()).toEqual(["100px", "100px", "100px"]);
        expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        view.unmount();
      }
      // A row of two keeps the day at 14 px on a narrow page, where its column is 132 px.
      narrowPage(true);
      render(milestonesCard("page"));
      expect(widths()).toEqual(["120px", "120px"]);
      expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]]]);
    });
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it but a post's room (the test after this one).
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(milestonesCard(mode, named(name)));
      const lead = screen.getByTestId("milestones-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(milestonesCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("milestones-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("8/20 出道 3 週年");
    expect(widths()).toEqual(mode === "post" ? ["110px", "110px"] : ["140px", "140px"]);
  });

  // A post's frame gives a name beyond the longest that is published a second line, which leaves its body 17.5 px shorter (328.7 px of 346.2), so the row
  // and the box come 6 px closer to what is over them there, as the rhythm card's clock and panel do: a year of thresholds alone, whose big words take two
  // lines, still fits. A published name, NAME_22 the longest, keeps the room it has, as every name does on the page and in a story.
  it.each(MODES)("brings the row and the box 6 px closer in a post for a name beyond the longest that is published, in the %s", (mode) => {
    const room = { page: ["mt-6", "mt-12"], story: ["mt-6", "mt-12"], post: ["mt-3", "mt-3"] }[mode];
    const closer = mode === "post" ? ["mt-1.5", "mt-1.5"] : room;
    /** The year with no milestone, its big words a threshold's sentence on two lines. */
    const thresholds = () => {
      const doc = yearDocument();
      doc.milestones = [];
      return doc;
    };
    const cases = [
      ["汐月ミナ", yearDocument(), room], ["汐月ミナ", thresholds(), room], [NAME_22, yearDocument(), room], [NAME_22, thresholds(), room],
      [NAME_BEYOND, yearDocument(), closer], [NAME_BEYOND, thresholds(), closer], [NAME_BEYOND, yearDebutDocument(), closer],
    ] as const;
    const marginTop = (element: HTMLElement) => element.className.split(" ").filter((name) => name.startsWith("mt-"));
    for (const [name, doc, [rowAt, boxAt]] of cases) {
      const { unmount } = render(milestonesCard(mode, named(name, doc)));
      expect(marginTop(screen.getByTestId("medal-row")), name).toEqual([rowAt]);
      expect(marginTop(screen.getByTestId("lifetime-box")), name).toEqual([boxAt]);
      unmount();
    }
  });

  // Spec §6: the mockup's two stars, the sticker yellow's over the row's right end and a white one by the first medal's ribbons, for the eye alone.
  it("puts the mockup's two stars by the medals, a sticker-yellow one and a white one, which say nothing to a screen reader", () => {
    for (const [mode, sizes] of [["page", ["22", "12"]], ["story", ["22", "12"]], ["post", ["16", "10"]]] as const) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(milestonesCard(mode, ctx));
        expectSparkles(container, 2, 2, mode);
        const [yellow, white] = [...container.querySelectorAll("[data-sparkle]")];
        expect([yellow!.getAttribute("width"), white!.getAttribute("width")], mode).toEqual(sizes);
        expect(yellow!.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
        expect(white!.getAttribute("style")).toMatch(/fill:\s*(?:#FFFFFF|rgb\(255,\s*255,\s*255\))/i);
        for (const star of [yellow!, white!]) expect(star).toHaveAttribute("aria-hidden", "true");
        expect(screen.getByTestId("medal-row")).toContainElement(yellow as HTMLElement);
        expect(screen.getAllByTestId("milestone")[0]).toContainElement(white as HTMLElement);
        unmount();
      }
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), hours(), crossedOnly(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(milestonesCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the sticker yellow of the rings, the
  // ribbons and a star, and white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), hours()]) {
      const { container, unmount } = render(milestonesCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the milestones, on the deep surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "milestones")!;
    expect(surfaceOf(view)).toBe("deep");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("milestones")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByTestId("medal-row")).toBeInTheDocument();
  });
});

// The archetype (spec §8.7, §11, §13, §14) is the lead into it and the archetype by its two axes, and a member card: white, with the name and the year in a
// title bar of the palette's base, the avatar, the band and the cadence each under its name, the four bands two by two with the archetype's own in the base,
// and the cadence's track in three zones of one hue with a dot where the weekly average is. A karaoke channel's card has the 歌回系 sticker on its
// top-right corner. Under the card the page says which stretch was looked at and links to how the archetype is told; an image carries facts and not that,
// and a post has no bands either (§11). It lies on the light surface, in the roles of the VTuber's palette, which a test can only read as the
// classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the archetype card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const cells = () => screen.getAllByTestId("band-cell");
  const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
  /**
   * Spec §13: the track's three zones are one hue in three steps from light to dark, the light, the line and the bar: each is darker than the
   * one before on every route of the palette, where the base is as light as the soft on the pastel route and can be lighter on the bright one.
   */
  const ZONE_FILLS = ["bg-recap-light", "bg-recap-line", "bg-recap-bar"] as const;

  // Spec §8.7, §12: the lead says when and who at 18 px and leads into the headline, the archetype at 34 px, balanced as every headline is. The deck
  // names the card, so the card does not print its label. The member card is white with a line of the palette round it, its title bar the palette's
  // base with the name and the year (the year a small number's label), and under the bar the avatar and two fields, each a name at 12 px in the strong
  // colour over its value at 20 px. A post sets the lead at 15 px and the headline at 30, the least of §12's 30 to 40 px.
  it("leads into the archetype and carries it on a member card dated 2026", () => {
    render(archetypeCard("page"));
    const lead = screen.getByTestId("archetype-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ的直播型態是");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["2026 年"]);
    const heading = screen.getByRole("heading", { level: 2, name: "黃金時段 × 穩定" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(lead.compareDocumentPosition(heading) & FOLLOWING).toBeTruthy();
    expect(screen.queryByText("型態")).toBeNull();
    const card = screen.getByTestId("member-card");
    expect(heading.compareDocumentPosition(card) & FOLLOWING).toBeTruthy();
    expect(card).toHaveClass("bg-white", "border-2", "border-recap-line", "rounded-[18px]", "overflow-hidden", "text-recap-ink");
    const bar = screen.getByTestId("member-bar");
    expect(card).toContainElement(bar);
    expect(bar).toHaveClass("bg-recap-base", "text-recap-on-base", "min-h-[34px]");
    expect(within(bar).getByText("汐月ミナ 型態卡")).toHaveClass("text-[14px]");
    const year = within(bar).getByText("2026");
    expect(year).toHaveClass("recap-num-label", "text-[12px]", "whitespace-nowrap", "flex-none");
    expect(year).not.toHaveClass("recap-num");
    // The avatar is a portrait of 78 by 92 px with corners of 10 px, a picture for the eye: the name is in the bar and the lead.
    const avatar = within(card).getByTestId("palette-avatar");
    expect(avatar).toHaveClass("h-[92px]", "w-[78px]", "rounded-[10px]", "flex-none");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    const fields = screen.getByTestId("member-fields");
    expect(fields.tagName).toBe("DL");
    expect(card).toContainElement(fields);
    const terms = within(fields).getAllByRole("term");
    const values = within(fields).getAllByRole("definition");
    expect(terms.map((term) => term.textContent)).toEqual(["時段", "頻率"]);
    expect(values.map((value) => value.textContent)).toEqual(["黃金時段", "穩定 · 每週 4.1 場"]);
    for (const term of terms) expect(term).toHaveClass("text-[12px]", "text-recap-strong", "whitespace-nowrap");
    for (const value of values) expect(value).toHaveClass("text-[20px]", "text-balance", "break-keep");
    // 「定 ·」 is the dot of 「穩定 · 每週 4.1 場」, held to the character before it.
    expect(gluedIn(values[1]!)).toEqual(["定 ·", "4.1 場"]);
    cleanup();
    render(archetypeCard("post"));
    expect(screen.getByTestId("archetype-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "黃金時段 × 穩定" })).toHaveClass("text-[30px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(within(screen.getByTestId("member-bar")).getByText("汐月ミナ 型態卡")).toHaveClass("text-[14px]");
  });

  // A channel with no avatar has its initial in the palette's colours on the card, as on every redrawn card (PaletteAvatar); the share panel swaps in
  // the picture it fetched where there is one. The page loads the picture late and an image at once, since a late one is never asked for there.
  it("puts the avatar on the card, late on the page and at once in an image, and the initial where there is none", () => {
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode));
      const picture = screen.getByTestId("member-card").querySelector("img")!;
      expect(picture, mode).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
      if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
      else expect(picture).not.toHaveAttribute("loading");
      unmount();
    }
    const doc = yearDocument();
    doc.channel.avatar = null;
    render(archetypeCard("page", recapContext(doc)));
    const avatar = within(screen.getByTestId("member-card")).getByTestId("palette-avatar");
    expect(avatar.querySelector("img")).toBeNull();
    expect(within(avatar).getByText("汐")).toHaveClass("text-recap-strong");
  });

  // Spec §8.7, §13: the four bands two by two, each its name and its whole percent at 13 px, the percent a small number's label (Nunito 800, spec
  // line 664). Only the archetype's own band is in the palette's base, with the colour on it, and the others are its light, with the ink.
  it("fills all four bands with whole percents that add up to 100, the archetype's own in the base colour", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode));
      const grid = screen.getByTestId("band-grid");
      expect(grid.tagName, mode).toBe("UL");
      expect(grid, mode).toHaveClass("grid", "grid-cols-2");
      expect(screen.getByTestId("member-card"), mode).toContainElement(grid);
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間3%", "false"], ["午後15%", "false"], ["黃金時段57%", "true"], ["深夜25%", "false"],
      ]);
      expect(cells().reduce((sum, cell) => sum + Number.parseInt(within(cell).getByText(/%$/).textContent!, 10), 0)).toBe(100);
      for (const cell of cells()) {
        const own = cell.dataset.own === "true";
        expect(cell, mode).toHaveClass("text-[13px]", "rounded-[10px]", "whitespace-nowrap");
        expect(cell, mode).toHaveClass(...(own ? ["bg-recap-base", "text-recap-on-base"] : ["bg-recap-light", "text-recap-ink"]));
        expect(cell, mode).not.toHaveClass(...(own ? ["bg-recap-light", "text-recap-ink"] : ["bg-recap-base", "text-recap-on-base"]));
        const percent = within(cell).getByText(/%$/);
        expect(percent, mode).toHaveClass("recap-num-label");
        expect(percent, mode).not.toHaveClass("recap-num");
      }
      unmount();
    }
  });

  // Spec §8.7: a VTuber that no band decided has every band drawn and none in the base, and the site's sentence under them says why.
  it("marks no band for an allday channel and says so", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode, edge()));
      expect(screen.getByRole("heading", { level: 2, name: "全天候 × 高頻" })).toBeInTheDocument();
      expect(within(screen.getByTestId("member-fields")).getAllByRole("definition").map((value) => value.textContent)).toEqual(["全天候", "高頻 · 每週 6.3 場"]);
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間12%", "false"], ["午後30%", "false"], ["黃金時段33%", "false"], ["深夜25%", "false"],
      ]);
      for (const cell of cells()) expect(cell, mode).toHaveClass("bg-recap-light", "text-recap-ink");
      const note = screen.getByTestId("allday-note");
      expect(note.textContent).toBe("每個時段都有播，沒有特別集中在哪一段");
      expect(note).toHaveClass("text-[13px]", "text-balance", "break-keep");
      expect(screen.getByTestId("member-card")).toContainElement(note);
      expect(screen.getByTestId("band-grid").compareDocumentPosition(note) & FOLLOWING).toBeTruthy();
      expect(note.compareDocumentPosition(screen.getByTestId("cadence-track")) & FOLLOWING).toBeTruthy();
      unmount();
    }
    render(archetypeCard("page"));
    expect(screen.queryByTestId("allday-note")).toBeNull();
    expect(screen.queryByText(/每個時段都有播/)).toBeNull();
  });

  /** The edge year, whose archetype is 全天候, with these shares of the day. */
  const edgeWith = (morning: number, afternoon: number, prime: number, night: number) => {
    const doc = yearEdgeDocument();
    doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
    return recapContext(doc);
  };

  // 全天候 says that no band reached its threshold, and not that each band has streams, so the note names the bands that have them, in the order of the day. The
  // band with none stays on the card at 0%, drawn as the others are. One band that has all of the day is said alone, with nothing after it about none standing out.
  it("names the bands that an allday channel has streams in, and says of one band alone that it streams only there", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode, edgeWith(0, 0.3, 0.4, 0.3)));
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間0%", "false"], ["午後30%", "false"], ["黃金時段40%", "false"], ["深夜30%", "false"],
      ]);
      const note = screen.getByTestId("allday-note");
      expect(note.textContent, mode).toBe("午後、黃金時段和深夜都有播，沒有特別集中在哪一段");
      expect(note, mode).toHaveClass("text-[13px]", "text-balance", "break-keep");
      expect(screen.getByTestId("member-card"), mode).toContainElement(note);
      unmount();
      render(archetypeCard(mode, edgeWith(0, 0, 0, 1)));
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間0%", "false"], ["午後0%", "false"], ["黃金時段0%", "false"], ["深夜100%", "false"],
      ]);
      expect(screen.getByTestId("allday-note").textContent, mode).toBe("只在深夜播");
      cleanup();
    }
    // A post has no bands and no note, whatever it names.
    render(archetypeCard("post", edgeWith(0, 0.3, 0.4, 0.3)));
    expect(screen.queryByTestId("allday-note")).toBeNull();
  });

  // The note is plain text, and a line of it breaks only after a 「，」 or a 「、」 (`break-keep`), so a run between two such places that is wider than the line runs
  // out of the card. jsdom lays out no lines, so each run is measured in Huninn's own advances (widthEm) against the line that the note is set on: the member
  // card, less its 2 px border on each side and the note's 14 px of padding, which is 248 px on a page of 320 px (a card of 280) and 288 px on a page from 360 px
  // and in a story (a card of 320). The note is 13 px. The note of three bands is 24 em, which is two lines, and the note of four, 18 em, is one. The widest run of
  // a note is 「午後和黃金時段都有播，」 or 「黃金時段和深夜都有播，」, 11 em, with 105 px to spare at 320 px. The second line of a note of three bands is 19.5 px
  // more in the member card, which a page grows by and a story's frame has the room for.
  it.each<[shares: [number, number, number, number], runs: string[]]>([
    [[0.2, 0.4, 0.4, 0], ["晨間、", "午後和黃金時段都有播，", "沒有特別集中在哪一段"]],
    [[0, 0.4, 0.3, 0.3], ["午後、", "黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
    [[0.3, 0, 0.4, 0.3], ["晨間、", "黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
    [[0, 0.5, 0.5, 0], ["午後和黃金時段都有播，", "沒有特別集中在哪一段"]],
    [[0, 0, 0.5, 0.5], ["黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
  ])("keeps each run of the note of the shares %j inside its line, on a page of 320 px, from 360 px and in a story", (shares, runs) => {
    for (const [where, mode, line] of [["a page of 320 px", "page", 248], ["a page from 360 px", "page", 288], ["a story", "story", 288]] as const) {
      const { unmount } = render(archetypeCard(mode, edgeWith(...shares)));
      const note = screen.getByTestId("allday-note");
      expect(note, where).toHaveClass("text-[13px]");
      // The runs that the measure reads are the ones that the card writes: the text, cut after each 「，」 and 「、」.
      const parts = note.textContent!.split(/(?<=[，、])/);
      expect(parts, where).toEqual(runs);
      const widest = Math.max(...parts.map(widthEm));
      expect(widest, where).toBeCloseTo(11, 3);
      expect(widest * 13, where).toBeLessThan(line);
      unmount();
    }
  });

  // Spec §8.7, §13: the track runs in three zones of one hue, from light to dark (ZONE_FILLS), cut where the view says (0 to 3, 3 to 5 and 5 to 7 sessions
  // of the track's 7), with a dot of the strong colour in a white ring of 3 px where the weekly average is (the fill stands out on the light and the line,
  // and the ring on the bar, on every route), and each zone's name at 12 px in the strong colour under its start. No number is on it: the weekly average
  // is in the field over it, and the thresholds are the about page's, which the card links to. The track says nothing to a screen reader, which has the
  // field.
  it("places the weekly average on a three-zone track cut at the rules' thresholds", () => {
    render(archetypeCard("page"));
    const track = screen.getByTestId("cadence-track");
    expect(screen.getByTestId("member-card")).toContainElement(track);
    const hidden = track.closest("[aria-hidden='true']")!;
    expect(hidden).not.toBeNull();
    const zones = within(track).getAllByTestId("cadence-zone");
    expect(zones.map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    expect(zones.map((zone) => ZONE_FILLS.filter((fill) => zone.classList.contains(fill)))).toEqual([["bg-recap-light"], ["bg-recap-line"], ["bg-recap-bar"]]);
    expect(zones[0]!.parentElement).toHaveClass("flex", "overflow-hidden", "rounded-[5px]", "h-full");
    const marker = within(track).getByTestId("cadence-marker");
    expect(parseFloat(marker.style.left)).toBeCloseTo((4.1 / 7) * 100, 1);
    expect(marker).toHaveClass("absolute", "h-5", "w-5", "rounded-full", "bg-recap-strong", "border-[3px]", "border-white");
    expect(marker).not.toHaveClass("bg-recap-base");
    const labels = within(hidden as HTMLElement).getAllByTestId("cadence-label");
    expect(labels.map((label) => label.textContent)).toEqual(["隨性", "穩定", "高頻"]);
    expect(labels.map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    expect(labels[0]!.parentElement).toHaveClass("text-[12px]", "text-recap-strong");
    for (const label of labels) expect(label).toHaveClass("whitespace-nowrap", "text-left");
    expect(hidden.textContent).toBe("隨性穩定高頻");
    expect(hidden.querySelectorAll(".recap-num, .recap-num-label")).toHaveLength(0);
  });

  // The review of Task 14 (I-2): every place on the track is the view's, so the card divides nothing; and the zones are the same three whatever the weekly
  // average, which the dot alone shows.
  it("draws the track from what the view gives, and works out no place on it", () => {
    const view = archetypeView(recapContext());
    const given: ArchetypeView = {
      ...view,
      track: {
        ...view.track, position: 0.6,
        zones: [{ name: "甲", start: 0, end: 0.2 }, { name: "乙", start: 0.2, end: 0.9 }, { name: "丙", start: 0.9, end: 1 }],
      },
    };
    render(<ArchetypeCard view={given} mode="page" />);
    expect(screen.getAllByTestId("cadence-zone").map(growOf)).toEqual(closeToEach([0.2, 0.9 - 0.2, 1 - 0.9]));
    expect(screen.getAllByTestId("cadence-label").map((label) => [label.textContent, growOf(label)])).toEqual([
      ["甲", expect.closeTo(0.2, 6)], ["乙", expect.closeTo(0.7, 6)], ["丙", expect.closeTo(0.1, 6)],
    ]);
    expect(parseFloat(screen.getByTestId("cadence-marker").style.left)).toBe(60);
    cleanup();
    for (const [perWeek, left] of [[0, 0], [1.5, 21.43], [4.1, 58.57], [5, 71.43], [7, 100], [12, 100]] as const) {
      const { container, unmount } = render(archetypeCard("page", year((doc) => { doc.archetype!.evidence.sessionsPerWeek = perWeek; })));
      expect(parseFloat(screen.getByTestId("cadence-marker").style.left), String(perWeek)).toBe(left);
      expect(screen.getAllByTestId("cadence-zone").map((zone) => ZONE_FILLS.find((fill) => zone.classList.contains(fill)))).toEqual([...ZONE_FILLS]);
      expect(container.querySelector("[data-current]")).toBeNull();
      unmount();
    }
  });

  // WebKit draws a whole share image at low resolution when anything in it has a box-shadow, so the dot's white ring is its border, inside its 20 px.
  it.each(MODES)("rings the dot with a border and draws no shadow, in the %s", (mode) => {
    const { container } = render(archetypeCard(mode, edge()));
    expect(container.innerHTML).not.toMatch(/shadow/i);
    const marker = screen.getByTestId("cadence-marker");
    expect(marker.children).toHaveLength(0);
    expect(marker).toHaveClass("h-5", "w-5", "border-[3px]", "border-white");
  });

  // Spec §8.7: a VTuber who sings in most of her streams has the 歌回系 sticker on the card's top-right corner, in the ink on the sticker yellow, tilted
  // 6° as the 收藏卡's is. It is placed against the card's box and not inside the card, which clips what it holds to its round corners, and it is read
  // right after the headline, as the 收藏卡's is after the title. It is a fact, so the images have it too.
  it("sticks 歌回系 on a karaoke channel's card", () => {
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode, edge()));
      const sticker = screen.getByTestId("archetype-sticker");
      expect(sticker.textContent, mode).toBe("歌回系");
      expect(sticker, mode).toHaveClass("absolute", "rotate-[6deg]", "rounded-full", "bg-[#FDE68A]", "text-recap-ink", "text-[13px]", "whitespace-nowrap");
      const card = screen.getByTestId("member-card");
      expect(card, mode).not.toContainElement(sticker);
      expect(sticker.parentElement, mode).toContainElement(card);
      expect(sticker.parentElement, mode).toHaveClass("relative");
      expect(screen.getByRole("heading", { level: 2 }).compareDocumentPosition(sticker) & FOLLOWING, mode).toBeTruthy();
      expect(sticker.compareDocumentPosition(card) & FOLLOWING, mode).toBeTruthy();
      unmount();
    }
    const singer = render(archetypeCard("page", year((doc) => { doc.archetype!.flavor = "karaoke"; })));
    expect(screen.getByTestId("archetype-sticker").textContent).toBe("歌回系");
    singer.unmount();
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode));
      expect(screen.queryByTestId("archetype-sticker"), mode).toBeNull();
      expect(screen.queryByText("歌回系"), mode).toBeNull();
      unmount();
    }
  });

  // Spec §8.7, §11: the page says which stretch was looked at, at 13 px in the strong colour and broken after its comma, and under it the link to how
  // the archetype is told, the whole sentence, underlined. An image carries facts and not what was counted, so a story has neither; a post, which drops the
  // bands as well (§11), has the lead, the headline and the card with its two fields and its track.
  it("says the window and links the rules on the page only; a post also drops the bands", () => {
    render(archetypeCard("page"));
    const stretch = screen.getByTestId("archetype-window");
    expect(byWholeText("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。")).toBe(stretch);
    expect(stretch).toHaveClass("text-balance", "break-keep");
    expect(stretch.parentElement).toHaveClass("text-[13px]", "text-recap-strong");
    expect(screen.getByTestId("member-card").compareDocumentPosition(stretch) & FOLLOWING).toBeTruthy();
    // The break is right after the comma: the first clause is the first line, and both platforms' data the second.
    const lines = stretch.innerHTML.split("<br>");
    expect(lines).toHaveLength(2);
    const before = document.createElement("p");
    before.innerHTML = lines[0]!;
    expect(before.textContent).toBe("看的是 10/1 到 12/31 的直播，");
    const link = screen.getByRole("link", { name: "怎麼分的，統計方式裡有寫。" });
    expect(link).toHaveAttribute("href", "/recap/about#archetype");
    expect(link).toHaveClass("underline");
    expect(stretch.compareDocumentPosition(link) & FOLLOWING).toBeTruthy();
    expect(stretch).not.toContainElement(link);
    cleanup();
    // A stretch with no comma is one line: there is nothing to break after.
    render(archetypeCard("page", edge()));
    expect(byWholeText("看的是 3/15 到 12/31 的直播。")).toBe(screen.getByTestId("archetype-window"));
    expect(screen.getByTestId("archetype-window").querySelector("br")).toBeNull();
    cleanup();
    for (const ctx of [recapContext(), edge()]) {
      const story = render(archetypeCard("story", ctx));
      expect(screen.queryByTestId("archetype-window")).toBeNull();
      expect(story.container.textContent).not.toMatch(/看的是|怎麼分的/);
      expect(screen.queryAllByRole("link")).toHaveLength(0);
      expect(screen.getByTestId("band-grid")).toBeInTheDocument();
      story.unmount();
      const post = render(archetypeCard("post", ctx));
      expect(screen.queryByTestId("archetype-window")).toBeNull();
      expect(post.container.textContent).not.toMatch(/看的是|怎麼分的/);
      expect(screen.queryAllByRole("link")).toHaveLength(0);
      expect(screen.queryByTestId("band-grid")).toBeNull();
      expect(screen.queryByTestId("allday-note")).toBeNull();
      expect(post.container.textContent).not.toMatch(/%/);
      expect(screen.getByTestId("member-fields")).toBeInTheDocument();
      expect(screen.getByTestId("cadence-track")).toBeInTheDocument();
      post.unmount();
    }
  });

  // Review Focus 3, as the 集點冊's title bar sets a name: every name that is published is set whole, up to the longest (NAME_22), a step smaller
  // when it is wider than 7 full-width characters, and takes a second line between its words where the first is not enough, which makes the bar taller.
  // Only a name beyond the longest, NAME_BEYOND's 40 characters, is cut, to two lines, with the whole title in `title` and the cut text holding nothing but
  // text. The lead is the other cards' (NameLead): whole for every published name, 14 px in a post for a wider one, and cut only beyond the longest.
  it.each(MODES)("keeps the longest published name whole in the title bar, broken between words, and cuts one beyond it, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size, titleSize] of [["汐月ミナ", full!, "text-[14px]"], [NAME_22, long!, "text-[12px]"]] as const) {
      const { unmount } = render(archetypeCard(mode, named(name)));
      const lead = screen.getByTestId("archetype-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}的直播型態是`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      const title = screen.getByTitle(`${name} 型態卡`);
      expect(title.textContent, name).toBe(`${name.replace(" /", "\u00a0/")} 型態卡`);
      expect(title.className.match(/text-\[\d+px\]/g), name).toEqual([titleSize]);
      expect(title, name).toHaveClass("min-w-0", ...HEADLINE.split(" "));
      expect(title.className, name).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-|whitespace-/);
      const bar = screen.getByTestId("member-bar");
      expect(bar.className, name).toMatch(/(?:^|\s)min-h-/);
      expect(bar.className, name).not.toMatch(/(?:^|\s)h-\d/);
      unmount();
    }
    render(archetypeCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("archetype-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2");
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}的直播型態是`);
    expect(lead.childElementCount).toBe(0);
    const title = screen.getByTitle(`${NAME_BEYOND} 型態卡`);
    expect(title).toHaveClass("text-[12px]", "line-clamp-2", ...HEADLINE.split(" "));
    expect(title.childElementCount).toBe(0);
    expect(title.textContent).toBe(`${NAME_BEYOND.replace(" /", "\u00a0/")} 型態卡`);
    // Nothing else of the card changes for the name.
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("黃金時段 × 穩定");
  });

  // Spec §6: the mockup's gold star stands on the card's top edge near its right end, for the eye alone. A karaoke channel's sticker has that corner,
  // so the star stands to the left of it there.
  it("stands the mockup's gold star on the card's top edge, left of the sticker where there is one", () => {
    for (const mode of MODES) {
      for (const [ctx, at] of [[recapContext(), "right-[14px]"], [edge(), "right-[78px]"]] as const) {
        const { container, unmount } = render(archetypeCard(mode, ctx));
        expectSparkles(container, 1, 1, mode);
        const star = container.querySelector("[data-sparkle]")!;
        expect(star, mode).toHaveAttribute("aria-hidden", "true");
        expect(star.getAttribute("width"), mode).toBe("22");
        expect(star.getAttribute("style"), mode).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
        expect(star, mode).toHaveClass("absolute", "-top-[22px]", at);
        expect(star.parentElement, mode).toContainElement(screen.getByTestId("member-card"));
        unmount();
      }
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), named(NAME_BEYOND), named(NAME_22, yearEdgeDocument())]) {
      const { container, unmount } = render(archetypeCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the sticker yellow of the sticker,
  // the gold of the star, and white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge()]) {
      const { container, unmount } = render(archetypeCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the archetype, on the light surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "archetype")!;
    expect(surfaceOf(view)).toBe("light");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("archetype")).toHaveClass("text-surface-fg");
    expect(screen.getByTestId("member-card")).toBeInTheDocument();
  });
});

// The badges (spec §8.8, §10, §11, §17.8, mockup year/13-badges) are the lead that says when and who, the headline that says how many, a sticker-yellow star by
// it, and the badges in a grid: round, a ring of 6 px that turns through the sticker yellow, the palette's accent, light and soft, and a light face with
// the number of the badge's name over its unit, or a word alone. Up to six are 76 px, three to a row, each with its name and what it was for under it;
// seven or more are 56 px, four to a row, with their names alone, and the page lists what each was for under the grid. The page links to how each is
// earned. A post has the names alone, whatever the count. It lies on the base surface, in the roles of the VTuber's palette, which a test can only read as
// the classes that name them: what the colours and the circles come to is shown in the task's screenshots and measurements, with the palettes of the
// trial deck.
describe("the badges card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const debut = () => recapContext(yearDebutDocument());
  /** The year with the marathon as well: seven badges, the least that are four to a row. */
  const seven = () => year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); });
  /**
   * The edge year with the marathon and an anniversary too: ten badges, the most a year has (an anniversary and a debut are never one year's), three
   * rows of four, in the Worker's order.
   */
  function ten() {
    const doc = yearEdgeDocument();
    doc.badges!.splice(3, 0, { id: "marathon", tier: 1, value: 744, from: null, to: null });
    doc.badges!.splice(6, 0, { id: "anniversary", tier: 1, value: 10, from: "2026-08-20", to: "2026-08-20" });
    return recapContext(doc);
  }
  const faces = () => screen.getAllByTestId("badge-face");
  /** What a face says: its number and unit, or its word. */
  const faceOf = (face: HTMLElement) => {
    const word = within(face).queryByTestId("badge-word");
    return word ? word.textContent : [within(face).getByTestId("badge-value").textContent, within(face).getByTestId("badge-unit").textContent];
  };
  const names = () => screen.getAllByTestId("badge-name");
  const descriptions = () => screen.queryAllByTestId("badge-description");
  /** The sizes that an element's classes give its text: its own, then one under 359 px where it has one. */
  const textSizes = (element: Element) => element.className.match(/(?:max-\[359px\]:)?text-\[\d+px\]/g);

  // Spec §8.8, §12: the lead says when and who at 18 px, and the headline how many badges, at 34 px, balanced as every headline is. The deck names the
  // card, so the card does not print its label.
  it("leads with when and who, and heads the card with how many badges", () => {
    render(badgesCard("page"));
    const lead = screen.getByTestId("badges-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    const heading = screen.getByRole("heading", { level: 2, name: "拿到 6 個成就" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(gluedIn(heading)).toEqual(["6 個"]);
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(screen.queryByText("成就")).toBeNull();
    cleanup();
    render(badgesCard("post", edge()));
    expect(screen.getByTestId("badges-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "拿到 8 個成就" })).toHaveClass("text-[30px]", "leading-[1.25]", ...HEADLINE.split(" "));
  });

  // A face has the number of the badge's name over its unit, and the three badges with no number a word alone: 「雙平台」, 「跨年」 and 「出道」. The
  // number is in the numbers' font and the palette's strong, on the light face in ink. The faces restate the names, which a screen reader is given, so
  // they say nothing to it.
  it("faces each badge with its threshold and unit, and the three without a number with a word", () => {
    for (const mode of MODES) {
      for (const [ctx, said] of [
        [recapContext(), [["500", "小時"], ["150", "天"], ["14", "天"], ["50", "場"], ["3", "週年"], ["500", "場"]]],
        [edge(), [["1,000", "小時"], ["150", "天"], ["14", "天"], ["50", "場"], "雙平台", "跨年", ["500", "場"], ["1,000", "小時"]]],
        [debut(), ["跨年", "出道"]],
      ] as const) {
        const { unmount } = render(badgesCard(mode, ctx));
        expect(faces().map(faceOf), mode).toEqual(said);
        for (const face of faces()) {
          expect(face, mode).toHaveAttribute("aria-hidden", "true");
          expect(face, mode).toHaveClass("rounded-full", "border-[6px]", "bg-recap-light", "text-recap-ink");
          const value = within(face).queryByTestId("badge-value");
          if (value) expect(value).toHaveClass("recap-num", "text-recap-strong");
          for (const words of [within(face).queryByTestId("badge-unit"), within(face).queryByTestId("badge-word")]) {
            if (words) expect(words.className).not.toMatch(/recap-num/);
          }
        }
        unmount();
      }
    }
  });

  // The faces must sit inside their circles (the brief's main risk): a 76 px badge has a face of 64 px inside its ring and a 56 px badge one of 44. Every
  // number of a card is set at one size, the one at which its longest fits, as the platform legend's two hours are (Task 7), and every word at one too:
  // 「1,000」 is 64 px at the 24 px of the mockup, so a card with one sets its numbers at 20 px; four to a row, 「1,000」 is 48 px at 18 px and 「雙平台」 54,
  // so 13 px. A number of six characters, which no rule reaches yet, is 17 px three to a row and 11 px four to a row, and 「雙平台」 three to a row is 18 px.
  // The units are 11 px, and 10 px in an image of small badges. (The widths against their circles are measured in the task's report.)
  it("sets every number of a card at the size its longest fits its circle at, and every word likewise", () => {
    const thousand = () => year((doc) => { doc.badges![0]!.tier = 2; });
    /** The year with a lifetime of 10,000 hours in place of its 500 sessions: six badges, three to a row, or with the marathon seven, four to a row. */
    const tenThousand = (columns: 3 | 4) => year((doc) => {
      doc.badges![5] = { id: "lifetimeHours", tier: 1, value: 10000, from: "2026-06-01", to: "2026-06-01" };
      if (columns === 4) doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null });
    });
    const dual = () => year((doc) => { doc.badges![5] = { id: "dualPlatform", tier: 1, value: 20, from: null, to: null }; });
    for (const [ctx, mode, circle, value, word, unit] of [
      [recapContext(), "page", "76px", "24", null, "11"],
      [thousand(), "story", "76px", "20", null, "11"],
      [tenThousand(3), "page", "76px", "17", null, "11"],
      [debut(), "post", "76px", null, "18", null],
      [dual(), "page", "76px", "24", "18", "11"],
      [seven(), "page", "56px", "18", null, "11"],
      [seven(), "story", "56px", "18", null, "10"],
      [edge(), "page", "56px", "13", "13", "11"],
      [edge(), "post", "56px", "13", "13", "10"],
      [tenThousand(4), "story", "56px", "11", null, "10"],
    ] as const) {
      const { unmount } = render(badgesCard(mode, ctx));
      for (const face of faces()) {
        expect(face).toHaveClass(`h-[${circle}]`, `w-[${circle}]`);
        const sizes = ["badge-value", "badge-word", "badge-unit"].map((id) => {
          const part = within(face).queryByTestId(id);
          return part === null ? undefined : textSizes(part);
        });
        if (sizes[0]) expect(sizes[0], mode).toEqual([`text-[${value}px]`]);
        if (sizes[1]) expect(sizes[1], mode).toEqual([`text-[${word}px]`]);
        if (sizes[2]) expect(sizes[2], mode).toEqual([`text-[${unit}px]`]);
      }
      expect(faces().some((face) => within(face).queryByTestId(value === null ? "badge-word" : "badge-value") !== null)).toBe(true);
      unmount();
    }
  });

  // Spec §8.8: up to six badges are three to a row, in rows 14 px apart and columns 8 px apart, each its name at 15 px and what it was for at 12 px in the
  // surface's colour. Both break as the mockup's do, between their words, balanced, with every number held to its unit.
  it("names and describes up to six badges three to a row", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(badgesCard(mode));
      const grid = screen.getByTestId("badge-grid");
      expect(grid).toHaveAttribute("data-columns", "3");
      expect(grid).toHaveClass("grid-cols-3", "gap-x-2", "gap-y-3.5", "mt-5");
      expect(grid).not.toHaveAttribute("aria-hidden");
      expect(screen.getAllByTestId("badge")).toHaveLength(6);
      expect(names().map((name) => name.textContent)).toEqual(["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]);
      expect(descriptions().map((description) => description.textContent)).toEqual([
        "這一年播了 512 小時", "這一年有 168 天開台", "3/2 到 3/15 天天開台", "這一年開了 62 場歌回", "8/20 出道 3 週年那天有開台", "11/24 是 timeline 上的第 500 場",
      ]);
      for (const name of names()) expect(name).toHaveClass("text-[15px]", "mt-2", ...HEADLINE.split(" "));
      for (const description of descriptions()) expect(description).toHaveClass("text-[12px]", ...HEADLINE.split(" "));
      expect(gluedIn(names()[1]!)).toEqual(["150 天"]);
      // 「3/2 到」 is a pair too: a number, the space and the character after it, and a date is one number.
      expect(gluedIn(descriptions()[2]!)).toEqual(["3/2 到", "3/15 天"]);
      expect(screen.queryByTestId("badge-list")).toBeNull();
      unmount();
    }
  });

  // A year of one badge, or of three, has a row of three as any year of up to six has: a lone badge stands in the first of its three columns, and three
  // fill the row. Each has its name, and on the page and in a story what it was for.
  it("sets one badge, or three, in a row of three", () => {
    for (const count of [1, 3]) {
      for (const mode of MODES) {
        const { unmount } = render(badgesCard(mode, year((doc) => { doc.badges = doc.badges!.slice(0, count); })));
        const where = `${count} badges, ${mode}`;
        expect(screen.getByRole("heading", { level: 2, name: `拿到 ${count} 個成就` })).toBeInTheDocument();
        const grid = screen.getByTestId("badge-grid");
        expect(grid, where).toHaveAttribute("data-columns", "3");
        expect(grid, where).toHaveClass("grid-cols-3");
        expect([...grid.children], where).toEqual(screen.getAllByTestId("badge"));
        expect(screen.getAllByTestId("badge"), where).toHaveLength(count);
        for (const face of faces()) expect(face, where).toHaveClass("h-[76px]", "w-[76px]");
        expect(names().map((name) => name.textContent), where).toEqual(["500 小時", "開台 150 天", "連續 14 天"].slice(0, count));
        expect(descriptions(), where).toHaveLength(mode === "post" ? 0 : count);
        unmount();
      }
    }
  });

  // A name or a sentence steps down only as far as its own column needs. A page under 359 px is 280 px across at 320, its columns 88 px three to a row, and
  // 67 four to a row, 4 px apart: 「12 小時耐久」 (71.8 px at 13) is 12 px in a column of 67. A sentence is as wide as its widest run, and the anniversary's
  // breaks after its 「週年」 as well as at its spaces, so its widest run is 「那天有開台」, 60 px at 12, and it is 12 px as its neighbours are, a 10th
  // anniversary's too. An image is 360 px wide whatever the screen, its columns 101.3 and 74 px, and keeps its sizes: no class of it asks how wide the screen is.
  it("steps a name or a sentence down only as far as its column needs, on a page under 359 px as well", () => {
    render(badgesCard("page"));
    expect(descriptions().map(textSizes)).toEqual(Array(6).fill(["text-[12px]"]));
    expect(names().map(textSizes)).toEqual(Array(6).fill(["text-[15px]"]));
    cleanup();
    render(badgesCard("page", ten()));
    expect(screen.getByTestId("badge-grid")).toHaveClass("gap-x-2", "max-[359px]:gap-x-1");
    expect(names().map((name) => [name.textContent, textSizes(name)])).toEqual([
      ["1,000 小時", ["text-[13px]"]], ["開台 150 天", ["text-[13px]"]], ["連續 14 天", ["text-[13px]"]], ["12 小時耐久", ["text-[13px]", "max-[359px]:text-[12px]"]],
      ["歌回 50 場", ["text-[13px]"]], ["雙平台", ["text-[13px]"]], ["週年台", ["text-[13px]"]], ["跨年直播", ["text-[13px]"]], ["累計 500 場", ["text-[13px]"]],
      ["累計 1,000 小時", ["text-[13px]"]],
    ]);
    cleanup();
    const tenth = year((doc) => { doc.badges![4]!.value = 10; });
    render(badgesCard("page", tenth));
    expect(textSizes(descriptions()[4]!)).toEqual(["text-[12px]"]);
    cleanup();
    for (const ctx of [recapContext(), ten(), tenth]) {
      for (const mode of ["story", "post"] as const) {
        const { container, unmount } = render(badgesCard(mode, ctx));
        expect(container.innerHTML, mode).not.toMatch(/max-\[|min-\[|max-(?:sm|md|lg):|(?:^|[\s"])(?:sm|md|lg):/);
        unmount();
      }
    }
    render(badgesCard("story", tenth));
    expect(descriptions().map(textSizes)).toEqual(Array(6).fill(["text-[12px]"]));
    cleanup();
    render(badgesCard("story", ten()));
    expect(names().map(textSizes)).toEqual(Array(10).fill(["text-[13px]"]));
  });

  // At 320 px a 10th anniversary's 「10 週年那天有開台」 is wider than its 88 px column even at the 11 px floor, and break-keep gave it nowhere to break, so it
  // broke anywhere (`wrap-anywhere`): 「8/20 出道」, 「10 週年那天有開」 and 「台」 alone. A line may also break right after the anniversary's 「週年」, where the
  // sentence's two phrases meet: at 320 it is 「8/20 出道」, 「10 週年」 and 「那天有開台」. The words of the sentence are the same.
  it("lets the anniversary's sentence break after its 「週年」, so that no character of it is left alone", () => {
    const tenth = year((doc) => { doc.badges![4]!.value = 10; });
    for (const [ctx, sentence] of [[recapContext(), "8/20 出道 3 週年那天有開台"], [tenth, "8/20 出道 10 週年那天有開台"]] as const) {
      for (const mode of ["page", "story"] as const) {
        const { unmount } = render(badgesCard(mode, ctx));
        const description = descriptions()[4]!;
        expect(description.textContent).toBe(sentence);
        const marks = [...description.querySelectorAll("wbr")];
        expect(marks).toHaveLength(1);
        expect(marks[0]!.previousSibling!.textContent).toMatch(/^\d+ 週年$/u);
        expect(marks[0]!.nextSibling!.textContent).toBe("那天有開台");
        expect(descriptions().filter((_, index) => index !== 4).flatMap((other) => [...other.querySelectorAll("wbr")])).toEqual([]);
        unmount();
      }
    }
    // The list under a grid of four to a row says the same sentence, and breaks it the same way.
    render(badgesCard("page", ten()));
    expect(byWholeText("8/20 出道 10 週年那天有開台", screen.getByTestId("badge-list")).querySelectorAll("wbr")).toHaveLength(1);
  });

  // Review Focus 2, spec §8.8, §17.8: from seven badges they are 56 px, four to a row, with their names alone at 13 px; the page lists each name and what
  // it was for under the grid, a name and its sentence to a line where they fit, at 13 px and 12: the list of eight is 192 px tall where a name over its
  // sentence made it 396 (measured in Chromium). A screen reader is given the list, a term and its definition each, in place of the grid that says the
  // names a second time. An image has the names alone.
  it("sets seven or more four to a row with names only, and lists the descriptions on the page", () => {
    const { container } = render(badgesCard("page", edge()));
    const grid = screen.getByTestId("badge-grid");
    expect(grid).toHaveAttribute("data-columns", "4");
    expect(grid).toHaveClass("grid-cols-4", "gap-y-3.5");
    expect(grid).toHaveAttribute("aria-hidden", "true");
    expect(names().map((name) => name.textContent)).toEqual([
      "1,000 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "雙平台", "跨年直播", "累計 500 場", "累計 1,000 小時",
    ]);
    expect(descriptions()).toEqual([]);
    const list = screen.getByTestId("badge-list");
    expect(list.tagName).toBe("DL");
    expect(list).toHaveClass("grid", "grid-cols-[auto_1fr]", "items-baseline");
    const terms = [...list.children].map((child) => [child.tagName, child.textContent]);
    expect(terms).toEqual([
      ["DT", "1,000 小時"], ["DD", "這一年播了 1,620 小時"], ["DT", "開台 150 天"], ["DD", "這一年有 157 天開台"], ["DT", "連續 14 天"], ["DD", "3/2 到 3/15 天天開台"],
      ["DT", "歌回 50 場"], ["DD", "這一年開了 62 場歌回"], ["DT", "雙平台"], ["DD", "YouTube 和 Twitch 都播了 20 場以上"], ["DT", "跨年直播"], ["DD", "跨年那一刻正在播"],
      ["DT", "累計 500 場"], ["DD", "11/24 是 timeline 上的第 500 場"], ["DT", "累計 1,000 小時"], ["DD", "6/1 在 timeline 上累計到 1,000 小時"],
    ]);
    for (const term of list.querySelectorAll("dt")) expect(term).toHaveClass("text-[13px]", "text-balance", "break-keep");
    for (const definition of list.querySelectorAll("dd")) expect(definition).toHaveClass("text-[12px]", "text-balance", "break-keep");
    // 「這一年」 holds 「一年」 too, a Chinese numeral and its unit (6A).
    expect(gluedIn(list.querySelectorAll("dd")[0]!)).toEqual(["一年", "1,620 小時"]);
    expect(byWholeText("跨年那一刻正在播", container)).toBeInTheDocument();
    cleanup();
    for (const [mode, ctx] of [["story", edge()], ["post", edge()], ["story", seven()]] as const) {
      const { unmount } = render(badgesCard(mode, ctx));
      expect(screen.getByTestId("badge-grid"), mode).toHaveAttribute("data-columns", "4");
      expect(screen.getByTestId("badge-grid"), mode).not.toHaveAttribute("aria-hidden");
      expect(descriptions(), mode).toEqual([]);
      expect(screen.queryByTestId("badge-list"), mode).toBeNull();
      expect(screen.queryByText(/天天開台|這一年播了|最長一場/), mode).toBeNull();
      unmount();
    }
  });

  // Spec §8.8: the rings turn through the sticker yellow, the palette's accent, its light and its soft, and again from the fifth badge.
  it("rings the badges in turn with sticker yellow, accent, light and soft", () => {
    const RINGS = ["border-[#FDE68A]", "border-recap-accent", "border-recap-light", "border-recap-soft"];
    for (const mode of MODES) {
      for (const ctx of [recapContext(), ten()]) {
        const { unmount } = render(badgesCard(mode, ctx));
        expect(faces().map((face) => RINGS.filter((ring) => face.classList.contains(ring))), mode).toEqual(faces().map((_, index) => [RINGS[index % 4]]));
        unmount();
      }
    }
  });

  // Spec §10: on the page the badges pop when the card comes into view, each 80 ms after the one before; an image draws its own card, still,
  // with every badge whole.
  describe("the badges that pop", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("pops the badges 80 ms apart on the page, and draws them still in a share image", () => {
      const browser = stubBrowser();
      const page = render(badgesCard("page", edge()));
      const root = page.container.querySelector("[data-motion]")!;
      expect(root).toBe(screen.getByTestId("badges"));
      expect(root).toHaveAttribute("data-motion", "pending");
      expect(faces().map((face) => [face.classList.contains("recap-pop"), face.style.animationDelay])).toEqual(
        [0, 80, 160, 240, 320, 400, 480, 560].map((delay) => [true, `${delay}ms`]),
      );
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      page.unmount();
      for (const mode of ["story", "post"] as const) {
        const frame = render(badgesCard(mode, edge()));
        expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
        expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
        expect(faces()).toHaveLength(8);
        frame.unmount();
      }
    });
  });

  // Spec §11: a post has the big words and the badges with their names alone, whatever the count, and no list and no link. A name is one line there,
  // stepped down from its size, a pixel at a time, until it fits its column of 101.3 or 74 px, and not under 10 px (as a milestone's caption in a post,
  // Task 8): 「累計 1,000 小時」 is 94.8 px at 13 px and 72.9 at 10.
  it("keeps only the names in a post", () => {
    for (const [ctx, said] of [
      [recapContext(), [["500 小時", "15"], ["開台 150 天", "15"], ["連續 14 天", "15"], ["歌回 50 場", "15"], ["週年台", "15"], ["累計 500 場", "15"]]],
      [edge(), [
        ["1,000 小時", "13"], ["開台 150 天", "13"], ["連續 14 天", "13"], ["歌回 50 場", "13"], ["雙平台", "13"], ["跨年直播", "13"], ["累計 500 場", "13"],
        ["累計 1,000 小時", "10"],
      ]],
    ] as const) {
      const { container, unmount } = render(badgesCard("post", ctx));
      expect(names().map((name) => [name.textContent, String(sizeOf(name))])).toEqual(said);
      for (const name of names()) {
        expect(name).toHaveClass("whitespace-nowrap");
        expect(name.className).not.toMatch(/line-clamp/);
      }
      expect(descriptions()).toEqual([]);
      expect(screen.queryByTestId("badge-list")).toBeNull();
      expect(screen.queryByText(/這一年|天天開台|統計方式/)).toBeNull();
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      unmount();
    }
  });

  // A post's name that is wider than its column even at 10 px is cut there with 「…」, on its one line, with the whole name in its title, and its numbers
  // held to their units in the text itself: a cut line is nothing but text. No rule reaches such a name yet: 「累計 100,000 小時」 four to a row is one.
  it("cuts a post's name that its column cannot hold at 10 px, with the whole name in its title", () => {
    const huge = year((doc) => {
      doc.badges![5] = { id: "lifetimeHours", tier: 1, value: 100000, from: "2026-06-01", to: "2026-06-01" };
      doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null });
    });
    render(badgesCard("post", huge));
    const spoken = (element: Element) => (element.textContent ?? "").replaceAll("\u00a0", " ").replaceAll("\u2060", "");
    const cut = names().filter((name) => name.hasAttribute("title"));
    expect(cut.map(spoken)).toEqual(["累計 100,000 小時"]);
    expect(cut[0]).toHaveAttribute("title", "累計 100,000 小時");
    expect(cut[0]).toHaveClass("text-[10px]", "line-clamp-1", "wrap-anywhere");
    expect(cut[0]!.className).not.toMatch(/whitespace-nowrap/);
    expect(cut[0]!.childElementCount).toBe(0);
    expect(cut[0]!.textContent).toContain("100,000\u00a0小");
    for (const name of names().filter((element) => !cut.includes(element))) {
      expect(name).toHaveClass("whitespace-nowrap");
      expect(name.className).not.toMatch(/line-clamp/);
    }
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it.
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(badgesCard(mode, named(name)));
      const lead = screen.getByTestId("badges-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(badgesCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("badges-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("拿到 6 個成就");
    expect(faces()).toHaveLength(6);
  });

  // Spec §6: the mockup's star, the sticker yellow's, by the headline's right end, 20 px in: it stands at the headline's top, clear of the lead over it,
  // which a long name runs to the end of its line. It is for the eye alone.
  it("puts the mockup's sticker-yellow star by the headline, which says nothing to a screen reader", () => {
    for (const [mode, size] of [["page", "24"], ["story", "24"], ["post", "16"]] as const) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(badgesCard(mode, ctx));
        expectSparkles(container, 1, 1, mode);
        const star = container.querySelector("[data-sparkle]")!;
        expect(star.getAttribute("width"), mode).toBe(size);
        expect(star.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
        expect(star).toHaveAttribute("aria-hidden", "true");
        expect(star).toHaveClass("absolute", "top-0", "right-5");
        expect(star.parentElement).toContainElement(screen.getByRole("heading", { level: 2 }));
        unmount();
      }
    }
  });

  // Spec §8.8, §13: the page links its whole last sentence to how each badge is earned, 32 px under the grid or the list (`mt-8`), at 13 px, 44 px high
  // with the padding that its negative margin takes back. An image has no link and no sentence.
  it("links how each badge is earned on the page alone", () => {
    for (const ctx of [recapContext(), edge()]) {
      const { unmount } = render(badgesCard("page", ctx));
      const link = screen.getByRole("link", { name: "每個成就怎麼拿，統計方式裡有寫。" });
      expect(link).toHaveAttribute("href", "/recap/about#badges");
      expect(link).toHaveClass("underline", "-my-4", "py-4");
      expect(link.parentElement).toHaveClass("text-[13px]", "text-center", "text-balance", "break-keep");
      unmount();
    }
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(badgesCard(mode, edge()));
      expect(container.querySelectorAll("a")).toHaveLength(0);
      expect(screen.queryByText(/統計方式/)).toBeNull();
      unmount();
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), seven(), ten(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(badgesCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only one it writes itself is the sticker yellow of a ring and the
  // star. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), ten()]) {
      const { container, unmount } = render(badgesCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the badges, on the base surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "badges")!;
    expect(surfaceOf(view)).toBe("base");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("badges")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByTestId("badge-grid")).toBeInTheDocument();
  });
});

describe("the five cards together", () => {
  const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
    series: (ctx, mode) => seriesCard(mode, ctx),
    platforms: (ctx, mode) => platformsCard(mode, ctx),
    milestones: (ctx, mode) => milestonesCard(mode, ctx),
    archetype: (ctx, mode) => archetypeCard(mode, ctx),
    badges: (ctx, mode) => badgesCard(mode, ctx),
  };
  /** Each card as the year draws it, and with the most that its view can add to it. */
  const contexts = (id: string): [string, RecapContext][] => {
    const base: [string, RecapContext][] = [["the year", recapContext()]];
    switch (id) {
      case "series": return [
        ...base, ["no shows", year((doc) => { doc.content!.series = []; })], ["no categories", year((doc) => { doc.content!.twitchCategories = []; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
      case "platforms": return [
        ...base, ["the edge year", recapContext(yearEdgeDocument())], ["a whole year", year((doc) => { doc.platforms!.window.from = "2026-01-01"; })],
        ["a third on both", year((doc) => { doc.platforms!.youtube.minutes = 2000; doc.platforms!.twitch.minutes = 2000; doc.platforms!.bothMinutes = 1000; })],
      ];
      case "milestones": return [
        ...base, ["debut", year((doc) => { doc.milestones = [{ type: "debut", date: "2026-06-01", years: 0, stream: null }]; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
      case "archetype": return [
        ...base, ["allday", year((doc) => { doc.archetype!.time = "allday"; doc.archetype!.flavor = "karaoke"; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["no avatar", year((doc) => { doc.channel.avatar = null; })],
      ];
      default: return [
        ...base, ["seven", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
    }
  };

  // UI §7.4: the story image shows what the page does, as plain text, and the post image never shows more than the story.
  it.each(Object.keys(CARDS))("shows the %s image no more than the page, and the post no more than the story", (id) => {
    for (const [, ctx] of contexts(id)) {
      const [page, story, post] = MODES.map((mode) => {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const texts = textsOf(container);
        unmount();
        return texts;
      });
      expect(story!.filter((text) => !page!.includes(text))).toEqual([]);
      // A spine that the post's shorter book cuts sooner (「Mine…」 to the story's 「Minecr…」) is the same name, with less of it.
      const lessThanStory = (text: string) => story!.includes(text)
        || (text.endsWith("…") && story!.some((other) => other.endsWith("…") && other.startsWith(text.slice(0, -1))));
      expect(post!.filter((text) => !lessThanStory(text))).toEqual([]);
    }
  });

  it.each(Object.keys(CARDS))("never draws a link, a button or a stop for the tab key in the story or post image of %s", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of ["story", "post"] as const) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("a, button, [tabindex], input, select, textarea")).toHaveLength(0);
        unmount();
      }
    }
  });

  // An image of a card is captured from a stage off the screen, where a picture that waits to come near it is never asked for: so the page loads its
  // pictures late, and an image at once. The archetype's member card has the avatar (release 2's Task 9), and a channel with none has its initial
  // there; the other cards draw no picture.
  const PICTURES: Record<string, number> = { series: 0, platforms: 0, milestones: 0, archetype: 1, badges: 0 };
  it.each(Object.keys(CARDS))("loads the pictures of the %s card late on the page, and at once in an image", (id) => {
    for (const [name, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("picture, video, canvas, iframe"), name).toHaveLength(0);
        const pictures = [...container.querySelectorAll("img")];
        expect(pictures, name).toHaveLength(ctx.doc.channel.avatar === null ? 0 : PICTURES[id]!);
        for (const picture of pictures) {
          if (mode === "page") expect(picture, name).toHaveAttribute("loading", "lazy");
          else expect(picture, name).not.toHaveAttribute("loading", "lazy");
        }
        unmount();
      }
    }
  });

  // UI §12: a card speaks in the third person, never leans on the current year, and says nothing unfair to the VTuber.
  it.each(Object.keys(CARDS))("keeps the %s card clear of the words no card may carry", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const text = textsOf(container).join(" ");
        for (const word of BANNED_WORDS) expect(text).not.toContain(word);
        unmount();
      }
    }
  });

  // The rule for line breaks: every headline and short line is balanced, so that none ends on a character or two. A line that cannot
  // wrap is one line already. What a browser then makes of the lines is measured in the task's report, which jsdom cannot do. A short line
  // is a heading, a paragraph or a caption of text and glued numbers, or an item of a list made of spans of such text: a category's pill. The
  // place to break after an anniversary (`<wbr>`) that the badges card writes is part of such text.
  it.each(Object.keys(CARDS))("balances every headline and short line of the %s card", (id) => {
    const isGlued = (child: Element) => child.matches("span.whitespace-pre, wbr") && child.children.length === 0;
    const isWords = (child: Element) => child.matches("span") && Boolean(child.textContent?.trim()) && [...child.children].every(isGlued);
    const isPlainText = (element: Element) =>
      Boolean(element.textContent?.trim()) && [...element.children].every(element.matches("li") ? isWords : isGlued);
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const loose = [...container.querySelectorAll("h1, h2, p, figcaption, li")].filter(
          (element) => isPlainText(element) && !element.matches(".text-balance, .whitespace-nowrap, .text-pretty"),
        );
        expect(loose.map((element) => element.textContent)).toEqual([]);
        unmount();
      }
    }
  });

  // DM Sans is loaded at 400, 500, 600, 700 and 900 (UI §11.4).
  it.each(Object.keys(CARDS))("sets no 800 weight in the %s card, which the site does not load", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const heavy = [...container.querySelectorAll("[class]")].filter((element) => /font-extrabold|font-\[800\]/.test(element.getAttribute("class") ?? ""));
        expect(heavy).toEqual([]);
        unmount();
      }
    }
  });

  // UI §11: no backdrop-filter in a recap page or a share image, which snapdom draws with a hole where it is.
  it.each(Object.keys(CARDS))("sets no blur behind anything in the %s card", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect([...container.querySelectorAll("[class]")].filter((element) => /backdrop-/.test(element.getAttribute("class") ?? ""))).toEqual([]);
        unmount();
      }
    }
  });

  // UI §13: a link reaches 44 px with the padding that a negative margin takes back.
  it.each(["milestones", "archetype", "badges"])("makes every link of the %s page 44 px high", (id) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.className).toMatch(/(^|\s)-my-(3|3\.5|4)(\s|$)/);
    for (const link of links) expect(link.className).toMatch(/(^|\s)py-(3|3\.5|4)(\s|$)/);
  });

  // A link of 12 px words is 16 px high (measured in Chromium), so 12 px of padding above and below makes a link of 40 px and 14 px makes
  // 44. The archetype's sentence is Huninn at 13 px, whose inline box is 14 px high (measured in Chromium, release 2's Task 9): 14 px of
  // padding made it 42, so it has 16 px, for 46, and so has the badges' sentence, which is 13 px as well (release 2's Task 10). The padding
  // above and below an inline link is no part of the line, so this moves nothing.
  // A padding at its sides would: it is room inside the sentence, a gap on each side of 「統計方式」 (the review of Task 14, M-4), so the
  // link has none.
  it.each([["archetype", "4"], ["badges", "4"]])("gives the footer link of the %s page enough padding above and below for 44 px, and none at its sides", (id, pad) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveClass(`py-${pad}`, `-my-${pad}`);
    expect(links[0]!.className).not.toMatch(/(^|\s)(p|px|pl|pr|ps|pe)-/);
  });
});

// Task 12: the summary is the collector's card (spec §7.10). It is a photo card of the VTuber's own colours with the month's number on the photo, the
// VTuber's name, the month's title and what earned it, the three numbers, and the address and the note on them. The card in a share image is the page's
// card with no links, and a month that earns no title has none of that block. A month and a year are one card, so every case below is the month's unless
// it says otherwise. jsdom lays nothing out, so what the browser does with the photo's room is shown in the task's screenshots and measurements.
describe("the collector's card", () => {
  const collector = (mode: CardMode, ctx: RecapContext = recapContext(monthDocument())) => <SummaryCard view={summaryView(ctx)} mode={mode} />;
  /** The month of the fixture, with the VTuber's name changed. */
  const named = (name: string) => {
    const doc = monthDocument();
    doc.channel.displayName = name;
    return recapContext(doc);
  };
  /** The numbers and what they count, as the card draws them, in order. */
  const statsOf = () => screen.getAllByTestId("summary-stat").map((stat) => [...stat.children].map((part) => part.textContent));
  /** How tall the photo is at the least, in px: the basis of its flex, from which it grows into the room that the card is given. */
  const basisOf = (photo: Element) => Number(/(?:^|\s)basis-\[(\d+)px\](?:\s|$)/.exec(photo.className)?.[1]);

  it("numbers the collector's card and gives it the month's title and reason", () => {
    render(collector("page"));
    expect(screen.getByTestId("summary-no")).toHaveTextContent("No.2026-11");
    expect(screen.getByTestId("summary-no").closest("[data-testid='summary-photo']")).not.toBeNull();
    // M12: a small number label is Nunito 800 (spec §12), as the cover's number and the ticket's stub are, and not the big numbers' 900.
    expect(screen.getByTestId("summary-no")).toHaveClass("recap-num-label");
    expect(screen.getByTestId("summary-no")).not.toHaveClass("recap-num");
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" })).toHaveTextContent("汐月ミナ");
    expect(screen.getByTestId("summary-label")).toHaveTextContent("11 月的稱號");
    expect(screen.getByTestId("summary-pill")).toHaveTextContent("500 場紀念");
    const reason = screen.getByTestId("summary-reason");
    expect(reason).toHaveTextContent("11/24 是 timeline 上的第 500 場");
    expect(byWholeText("11/24 是 timeline 上的第 500 場")).toBe(reason);
    // The label leads into the title, which the reason follows.
    const order = [...screen.getByTestId("summary").querySelectorAll("[data-testid='summary-label'], [data-testid='summary-pill'], [data-testid='summary-reason']")];
    expect(order.map((part) => part.getAttribute("data-testid"))).toEqual(["summary-label", "summary-pill", "summary-reason"]);
    expect(screen.getByTestId("summary-url")).toHaveTextContent("timeline.oshi.tw/recap/2026/mina?month=11");
    expect(screen.getByTestId("summary-note")).toHaveTextContent("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
  });

  // Plan P16: the title pill gets a sticker-yellow star for every title, not the mockup's moon, which only fits 夜行性.
  it("holds a sticker-yellow star and the title in an ink pill, with the reason outside it", () => {
    render(collector("page"));
    const pill = screen.getByTestId("summary-pill");
    expect(pill).toHaveClass("rounded-full", "bg-recap-ink", "text-[#FDE68A]");
    const stars = pill.querySelectorAll("[data-sparkle]");
    expect(stars).toHaveLength(1);
    expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
    expect(pill.contains(screen.getByTestId("summary-reason"))).toBe(false);
    expect(screen.getByTestId("summary-reason")).toHaveClass("text-recap-ink");
    // The star is the sticker's, and the moon is not drawn: no path of the mockup's moon.
    expect(pill.querySelector("path[d^='M44 8']")).toBeNull();
  });

  it("puts the numbers' own font on the number, in the strong colour, and a regular word under it", () => {
    render(collector("page"));
    for (const stat of screen.getAllByTestId("summary-stat")) {
      const [number, label] = [...stat.children];
      expect(number).toHaveClass("recap-num", "text-recap-strong");
      expect(label!.className).not.toMatch(/recap-num|font-/);
    }
  });

  // Spec §12: a line breaks only between words. A year's reason takes up to two lines, or three where the date that starts it and the clause after it, up to its
  // 「，」, do not fit one line: on the page and in a story 「3/15 起，」 over 「午後、黃金時段和深夜都有播，」 over 「平均每週 6.3 場」, and at 320 px 「10/15 起，」 over
  // 「六成的時間在黃金時段播，」 over 「平均每週 4.1 場」. A post's reason takes no more than two. The reason is balanced (`text-balance`) and held to its commas and its spaces
  // (`break-keep`), so that a balanced line does not break inside a word, and each number is held to its unit by a span that does not wrap: the test asserts both.
  it("holds the reason's numbers to their units, and balances it between its words", () => {
    const month = render(collector("page"));
    const reason = screen.getByTestId("summary-reason");
    expect(reason).toHaveClass("text-balance", "break-keep");
    expect([...reason.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11/24 是", "500 場"]);
    month.unmount();
    render(collector("page", recapContext()));
    const year = screen.getByTestId("summary-reason");
    expect(year).toHaveClass("text-balance", "break-keep");
    expect([...year.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["10 月", "六成", "4.1 場"]);
  });

  // An allday channel with no stream in one band has the bands that it streams in named in its reason, in the order of the day, in the three sizes of the card.
  it.each(MODES)("says in the reason of the %s card which bands an allday year has streams in", (mode) => {
    const three = yearEdgeDocument();
    three.archetype!.evidence.shares = { morning: 0, afternoon: 0.3, prime: 0.4, night: 0.3 };
    const { unmount } = render(collector(mode, recapContext(three)));
    const reason = screen.getByTestId("summary-reason");
    expect(byWholeText("3/15 起，午後、黃金時段和深夜都有播，平均每週 6.3 場")).toBe(reason);
    expect([...reason.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["3/15 起", "6.3 場"]);
    unmount();
    // The same year with a stream in every band says 「每個時段都有播」.
    render(collector(mode, recapContext(yearEdgeDocument())));
    expect(byWholeText("3/15 起，每個時段都有播，平均每週 6.3 場")).toBe(screen.getByTestId("summary-reason"));
  });

  // Review Focus 4: a channel added in the middle of the month, with no other title, has no title block at all; the photo takes its room, and no
  // line says that there is no title.
  it("leaves the title block out when the month has none, and the photo grows into its room", () => {
    const titled = render(collector("page"));
    const titledBasis = basisOf(screen.getByTestId("summary-photo"));
    titled.unmount();
    const { container } = render(collector("page", recapContext(untitledMonthDocument())));
    for (const id of ["summary-label", "summary-title", "summary-pill", "summary-reason"]) expect(screen.queryByTestId(id), id).toBeNull();
    expect(screen.queryByText(/的稱號/)).toBeNull();
    expect(container).not.toHaveTextContent(/稱號/);
    // The rest of the face is the same, and the photo is taller than a titled card's.
    expect(screen.getByTestId("summary-no")).toHaveTextContent("No.2026-11");
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" })).toBeInTheDocument();
    expect(statsOf()).toEqual([["60", "小時"], ["18", "場直播"], ["5.0", "小時的最長一場"]]);
    expect(screen.getByTestId("summary-url")).toBeInTheDocument();
    expect(basisOf(screen.getByTestId("summary-photo"))).toBeGreaterThan(titledBasis);
    // There is no placeholder where the title was: the body is the name, the numbers and the foot.
    expect([...screen.getByTestId("summary-body").children].map((part) => part.getAttribute("data-testid"))).toEqual(["summary-heading", "summary-stats", "summary-foot"]);
  });

  // Spec §9.2 and Review Focus 1: a year with no archetype that is not the year of the debut has no title, and its card none of the title block.
  it("gives a year with no archetype and no debut no title, and the card no title block", () => {
    const plainYear = yearDocument();
    plainYear.cards = plainYear.cards.filter((id) => id !== "archetype");
    plainYear.archetype = null;
    // The debut year with its milestones and its badges hidden: nothing says it debuted.
    const hiddenDebut = yearDebutDocument();
    hiddenDebut.cards = hiddenDebut.cards.filter((id) => id !== "milestones" && id !== "badges");
    hiddenDebut.milestones = null;
    hiddenDebut.badges = null;
    for (const doc of [plainYear, hiddenDebut]) {
      const ctx = recapContext(doc);
      expect(summaryView(ctx).title).toBeNull();
      for (const mode of MODES) {
        const { container, unmount } = render(collector(mode, ctx));
        for (const id of ["summary-label", "summary-title", "summary-pill", "summary-sticker", "summary-reason"]) expect(screen.queryByTestId(id), `${mode} ${id}`).toBeNull();
        expect(container).not.toHaveTextContent(/稱號/);
        expect(screen.getByTestId("summary-no")).toHaveTextContent("No.2026");
        expect(statsOf(), mode).toEqual([["512", "小時"], ["182", "場直播"], ["11.6", "小時的最長一場"]]);
        expect([...screen.getByTestId("summary-body").children].map((part) => part.getAttribute("data-testid"))).toEqual(["summary-heading", "summary-stats", "summary-foot"]);
        unmount();
      }
    }
  });

  // The title pill takes the card's width, so the sticker of a channel that sings sits on the photo's bottom-right corner, tilted 6°. In the DOM it
  // follows the pill, so a screen reader reads 「全天候 × 高頻」 and then 「歌回系」, and then the reason. jsdom lays nothing out, so this holds the classes that
  // put it there: it is out of the flow, against the body, which begins where the photo ends, and its bottom is above the body's top edge, at the right.
  it("puts the 歌回系 sticker over the photo, after the title in reading order, in every mode", () => {
    const edge = recapContext(yearEdgeDocument());
    for (const [mode, size] of [["page", 13], ["story", 13], ["post", 11]] as const) {
      const { unmount } = render(collector(mode, edge));
      const pill = screen.getByTestId("summary-pill");
      const sticker = screen.getByTestId("summary-sticker");
      expect(pill, mode).toHaveTextContent("全天候 × 高頻");
      expect(sticker.textContent, mode).toBe("歌回系");
      const order = [...screen.getByTestId("summary").querySelectorAll("[data-testid^='summary-']")].map((part) => part.getAttribute("data-testid"));
      expect(order.filter((id) => ["summary-label", "summary-pill", "summary-sticker", "summary-reason"].includes(id!)), mode).toEqual(["summary-label", "summary-pill", "summary-sticker", "summary-reason"]);
      expect(pill.nextElementSibling, mode).toBe(sticker);
      expect(byWholeText("3/15 起，每個時段都有播，平均每週 6.3 場")).toBe(screen.getByTestId("summary-reason"));
      // In ink on the sticker yellow, tilted 6°, on one line, at 13 px on the page and in the story and at 11 in the post. A word, not a decoration.
      expect(sticker, mode).toHaveClass("rounded-full", "bg-[#FDE68A]", "text-recap-ink", "rotate-[6deg]", "whitespace-nowrap");
      expect(sizeOf(sticker), mode).toBe(size);
      expect(sticker, mode).not.toHaveAttribute("aria-hidden");
      // Over the photo's bottom-right corner.
      const body = screen.getByTestId("summary-body");
      expect(sticker, mode).toHaveClass("absolute");
      expect(body, mode).toHaveClass("relative");
      expect(body.previousElementSibling, mode).toBe(screen.getByTestId("summary-photo"));
      for (let between = sticker.parentElement!; between !== body; between = between.parentElement!) {
        expect(between.className, `${mode}: nothing between the sticker and the body is positioned`).not.toMatch(/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/);
      }
      expect(sticker.className, mode).toMatch(/(^|\s)bottom-\[calc\(100%\+\d+px\)\](\s|$)/);
      expect(sticker.className, mode).toMatch(/(^|\s)right-(\d|\[)/);
      unmount();
    }
    // A year whose archetype has no flavour, and a month, have no sticker.
    for (const ctx of [recapContext(), recapContext(monthDocument())]) {
      const { unmount } = render(collector("page", ctx));
      expect(screen.getByTestId("summary-pill")).toBeInTheDocument();
      expect(screen.queryByTestId("summary-sticker")).toBeNull();
      unmount();
    }
  });

  // Review Focus 5 and R19: a long name is two lines at most, balanced. The longest that is published is never cut; a name beyond it is cut to two
  // lines with the whole of it in `title`, a plain string (an image shows the 「…」 of a clamp only on an element that holds nothing but text).
  it.each(MODES)("holds a long name to two balanced lines in the %s card, and cuts only a name beyond the longest that is published", (mode) => {
    const beyond = render(collector(mode, named(NAME_BEYOND)));
    const clamped = screen.getByTestId("summary-name");
    expect(clamped).toHaveClass("line-clamp-2", "text-balance");
    expect(clamped).toHaveAttribute("title", NAME_BEYOND);
    expect(clamped.childElementCount).toBe(0);
    // M6: the space before the slash is a no-break space, so that no line starts with the slash.
    expect(clamped.textContent).toBe(NAME_BEYOND.replace(" /", "\u00a0/"));
    beyond.unmount();
    render(collector(mode, named(NAME_22)));
    const whole = screen.getByTestId("summary-name");
    expect(whole).not.toHaveClass("line-clamp-2");
    expect(whole).toHaveClass("text-balance");
    expect(whole).toHaveAttribute("title", NAME_22);
    expect(whole.textContent).toBe(NAME_22.replace(" /", "\u00a0/"));
    expect(screen.getByRole("heading")).toHaveAttribute("aria-label", `${NAME_22}的 2026 年 11 月`);
  });

  // R25: the name breaks as a headline does: between words, balanced, and anywhere only for a run that cannot fit a line, with nothing around the name
  // that lets a browser cut it between characters.
  it("sets the name as a headline is set, with nothing that cuts it between characters", () => {
    render(collector("page", named(NAME_22)));
    const name = screen.getByTestId("summary-name");
    expect(name).toHaveClass(...HEADLINE.split(" "));
    expect(name.className).not.toMatch(/word-break|break-normal|truncate|nowrap/);
    for (const ancestor of [screen.getByRole("heading"), screen.getByTestId("summary-body")]) expect(ancestor.className).not.toMatch(/word-break|break-normal/);
  });

  // A number is held to its unit by a no-break space (U+00A0), and the two characters of 「週年」 are held to each other by a word joiner (U+2060). A line
  // breaks at neither.
  it("holds a number of the name to its unit with a no-break space, and 「週年」 whole with a word joiner, in the one piece of text that a clamp needs", () => {
    const words = "星見ミナ 2 號機 3 週年 / Mina Unit 2";
    render(collector("page", named(words)));
    const name = screen.getByTestId("summary-name");
    expect(name.childElementCount).toBe(0);
    expect(name.textContent).toBe("星見ミナ 2\u00a0號機 3\u00a0週\u2060年\u00a0/ Mina Unit 2");
    // The label of the heading and the title are the plain words.
    expect(screen.getByRole("heading")).toHaveAttribute("aria-label", `${words}的 2026 年 11 月`);
    expect(name).toHaveAttribute("title", words);
  });

  it("puts the name first, and the label that names the month after it, in the row of the heading", () => {
    render(collector("page"));
    const heading = screen.getByRole("heading");
    expect([...heading.children].map((part) => part.getAttribute("data-testid"))).toEqual(["summary-name", "summary-label"]);
    expect(heading).toHaveClass("flex", "flex-wrap", "items-baseline");
    expect(screen.getByTestId("summary-label")).toHaveClass("flex-none", "text-recap-strong");
    expect([...screen.getByTestId("summary-label").querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11 月"]);
  });

  it("shows three numbers, and two in a month with no longest stream", () => {
    const three = render(collector("page"));
    expect(statsOf()).toEqual([["60", "小時"], ["18", "場直播"], ["8.0", "小時的最長一場"]]);
    three.unmount();
    const doc = monthDocument();
    doc.summary.longest = null;
    render(collector("page", recapContext(doc)));
    expect(statsOf()).toEqual([["60", "小時"], ["18", "場直播"]]);
  });

  // R34: the hours are the totals card's. A month of one stream of 354 minutes prints 5.9 beside its longest stream of 5.9, where whole hours would
  // print 5, less than it, and a month under an hour prints 0.7, where they would print 0.
  it("writes the hours of a month of one stream with one decimal, as the totals card does, never less than the longest stream beside them", () => {
    const oneStream = (minutes: number) => {
      const doc = monthDocument();
      doc.totals.minutes = minutes;
      doc.totals.sessions = 1;
      doc.totals.activeDays = 1;
      doc.summary.longest = { ...doc.summary.longest!, minutes };
      return recapContext(doc);
    };
    const one = render(collector("page", oneStream(354)));
    expect(statsOf()).toEqual([["5.9", "小時"], ["1", "場直播"], ["5.9", "小時的最長一場"]]);
    one.unmount();
    render(collector("page", oneStream(40)));
    expect(statsOf()).toEqual([["0.7", "小時"], ["1", "場直播"], ["0.7", "小時的最長一場"]]);
  });

  // The post draws the three numbers in a row (spec §11), and so does every size of the card: they are a row that the card never stacks.
  it.each(MODES)("draws the numbers in one row, under a dashed line, in the %s card", (mode) => {
    render(collector(mode));
    const stats = screen.getByTestId("summary-stats");
    expect(stats).toHaveClass("flex", "border-t-[1.5px]", "border-dashed", "border-recap-line");
    expect(stats.className).not.toMatch(/flex-col|flex-wrap|grid/);
    expect(stats.children).toHaveLength(3);
    for (const label of ["小時", "場直播", "小時的最長一場"]) expect(screen.getByText(label)).toHaveClass("whitespace-nowrap");
  });

  // A year of 1,620 hours and 1,150 streams has two four-digit numbers in the row, and at 30 px, beside the longest stream's label (84 px), the row was 8 px
  // wider than its 252 at 390 and 28 wider than its 232 at 320, where the face cut the last character off the label. A value of four digits or more sets the
  // numbers of the row a size smaller, in the page, the story and the post. The columns may shrink (`min-w-0`), which keeps the last one's box inside the row,
  // but a column's number and label do not shrink with it, and run over its edge. Four digits is a count of the digits, and not of the characters: 「11.6」, the
  // longest stream, has four characters and three.
  const fourDigits = () => {
    const doc = monthDocument();
    doc.totals.minutes = 97200;
    doc.totals.sessions = 1150;
    return recapContext(doc);
  };

  it.each(MODES)("keeps two four-digit numbers in the row of the %s card, and sets the numbers of the row a size smaller", (mode) => {
    render(collector(mode, fourDigits()));
    expect(statsOf()).toEqual([["1,620", "小時"], ["1,150", "場直播"], ["8.0", "小時的最長一場"]]);
    const stats = screen.getByTestId("summary-stats");
    expect(stats).toHaveClass("flex", "items-end", "justify-between", "border-t-[1.5px]", "border-dashed", "border-recap-line");
    expect(stats.className).not.toMatch(/flex-col|flex-wrap|grid/);
    expect(stats.children).toHaveLength(3);
    const columns = screen.getAllByTestId("summary-stat");
    for (const column of columns) expect(column).toHaveClass("min-w-0");
    // One size for the row, so that its numbers stand level, and one smaller than the card's own (the next test): 26 px against 30 on the page and in the story, 20
    // against 24 in the post.
    expect(columns.map((column) => sizeOf(column.firstElementChild!))).toEqual(Array(3).fill(mode === "post" ? 20 : 26));
    // At 320 px the row is 232 px wide, and two numbers of four digits at 26 px beside the longest stream's label came to 239: the columns shrank, and the
    // label ran 2.6 px past the row's end. A page under 360 px sets them a step smaller, 24 px, which the row holds (228 px). An image keeps its size.
    for (const column of columns) {
      if (mode === "page") expect(column.firstElementChild).toHaveClass("text-[26px]", "max-[359px]:text-[24px]");
      else expect(column.firstElementChild!.className, mode).not.toMatch(/max-\[/);
    }
  });

  // One number of four digits is enough to set the row a size smaller: 1,620 hours beside 182 streams and a longest stream of 11.6 hours.
  it.each(MODES)("sets the numbers of the %s card's row a size smaller for one four-digit number, as for two", (mode) => {
    const doc = yearDocument();
    doc.totals.minutes = 97200;
    render(collector(mode, recapContext(doc)));
    expect(statsOf()).toEqual([["1,620", "小時"], ["182", "場直播"], ["11.6", "小時的最長一場"]]);
    expect(screen.getAllByTestId("summary-stat").map((column) => sizeOf(column.firstElementChild!))).toEqual(Array(3).fill(mode === "post" ? 20 : 26));
  });

  it.each(MODES)("keeps the numbers of the %s card at their own size while none of them has four digits, however many characters one has", (mode) => {
    const sizes = (ctx: RecapContext) => {
      const { unmount } = render(collector(mode, ctx));
      const result = [statsOf().map(([value]) => value), screen.getAllByTestId("summary-stat").map((stat) => sizeOf(stat.firstElementChild!))] as const;
      unmount();
      return result;
    };
    const [values, [first, ...rest]] = sizes(recapContext());
    expect(values).toEqual(["512", "182", "11.6"]);
    expect(new Set([first, ...rest]).size).toBe(1);
    expect(first).toBe(mode === "post" ? 24 : 30);
    // 999 hours and 999 streams, 99.9 hours in the longest: the most that three digits make.
    const doc = monthDocument();
    doc.totals.minutes = 59940;
    doc.totals.sessions = 999;
    doc.summary.longest = { ...doc.summary.longest!, minutes: 5994 };
    const [most, [firstMost]] = sizes(recapContext(doc));
    expect(most).toEqual(["999", "999", "99.9"]);
    expect(firstMost).toBe(first);
  });

  it("ends in two lines of the foot: the address, and then the note on the numbers", () => {
    render(collector("page"));
    const foot = screen.getByTestId("summary-foot");
    expect([...foot.children].map((line) => line.textContent)).toEqual(["timeline.oshi.tw/recap/2026/mina?month=11", "非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月"]);
    expect(foot.lastElementChild).toBe(screen.getByTestId("summary-note"));
    expect(screen.getByTestId("summary-note")).toHaveClass("text-balance");
    expect(screen.getByTestId("summary-url")).toHaveClass("break-words");
    // It is the last of the card's face, under the numbers.
    expect(screen.getByTestId("summary-body").lastElementChild).toBe(foot);
  });

  // Chinese typesetting does not start a line with a separating dot. Each of the note's dots is held to the word before it, in a span that does not wrap,
  // so that a line breaks after a dot and never before one. The card, the landscape and the link preview draw it alike.
  it("holds the note's dots to the word before them, so that no line of it starts with one", () => {
    const month = render(collector("page"));
    const heldIn = () => [...screen.getByTestId("summary-note").querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);
    expect(heldIn()).toEqual(["計 ·", "30 ·"]);
    expect(screen.getByTestId("summary-note")).toHaveTextContent("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
    month.unmount();
    render(collector("page", recapContext()));
    expect(heldIn()).toEqual(["計 ·", "31 ·", "年 ·", "10/1 起"]);
    expect(screen.getByTestId("summary-note")).toHaveTextContent("非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起");
  });

  it("keeps the 「統計方式」 and 「數字不對？」 links under the card, on the page only", () => {
    render(collector("page"));
    const about = screen.getByRole("link", { name: "統計方式" });
    const report = screen.getByRole("link", { name: "數字不對？" });
    expect(about).toHaveAttribute("href", "/recap/about");
    expect(report).toHaveAttribute("href", "/recap/about#report");
    for (const link of [about, report]) {
      expect(link).toHaveClass("py-3", "-my-3");
      expect(link.closest("[data-testid='summary-frame']")).toBeNull();
    }
    expect(screen.getByTestId("summary-frame").compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["story", "post"] as const)("draws the %s image with the same words and nothing to press", (mode) => {
    const { container } = render(collector(mode));
    expect(container.querySelectorAll("a, button, input, select, textarea, [tabindex]")).toHaveLength(0);
    expect(screen.queryByText("統計方式")).toBeNull();
    expect(screen.queryByText("數字不對？")).toBeNull();
    expect(screen.getByTestId("summary-pill")).toHaveTextContent("500 場紀念");
    expect(statsOf()).toHaveLength(3);
    expect(screen.getByTestId("summary-note")).toBeInTheDocument();
  });

  // Spec §12 and R22: the page and the story keep to the sizes of the spec (nothing under 11 px), and the post, which is smaller, to the least that an
  // image may have (10 px, 30 px in the picture). The title is the card's big word, in the range of the headline for a short one.
  it.each([["page", 11], ["story", 11], ["post", 10]] as const)("sets no word of the %s card under %d px", (mode, least) => {
    for (const ctx of [recapContext(monthDocument()), recapContext(), recapContext(yearEdgeDocument()), recapContext(untitledMonthDocument())]) {
      const { container, unmount } = render(collector(mode, ctx));
      for (const size of sizesIn(container)) expect(size, `${mode}`).toBeGreaterThanOrEqual(least);
      unmount();
    }
  });

  it("sets the title in the size of a headline on the page and in the story, and every part of the post smaller than the story's", () => {
    const sizes = (mode: CardMode) => {
      const { unmount } = render(collector(mode));
      const parts = {
        title: sizeOf(screen.getByTestId("summary-pill")),
        name: sizeOf(screen.getByTestId("summary-name")),
        number: sizeOf(screen.getAllByTestId("summary-stat")[0]!.firstElementChild!),
        reason: sizeOf(screen.getByTestId("summary-reason")),
      };
      unmount();
      return parts;
    };
    const [page, story, post] = [sizes("page"), sizes("story"), sizes("post")];
    expect(page).toEqual(story);
    expect(page.title).toBeGreaterThanOrEqual(30);
    expect(page.title).toBeLessThanOrEqual(40);
    expect(page.reason).toBeLessThanOrEqual(14);
    for (const part of ["title", "name", "number", "reason"] as const) expect(post[part], part).toBeLessThan(story[part]);
  });

  // The title steps down a size for a name too wide for the pill at the headline's size, and never below the size of a lead.
  it("sets the longest title a size smaller, so that it keeps to the width of the card", () => {
    const doc = monthDocument();
    doc.summary.highlight = { type: "crossed", kind: "hours", value: 2000, date: "2026-11-03", stream: doc.summary.longest! };
    render(collector("page", recapContext(doc)));
    const pill = screen.getByTestId("summary-pill");
    expect(pill).toHaveTextContent("2,000 小時紀念");
    expect(sizeOf(pill)).toBeLessThan(30);
    expect(sizeOf(pill)).toBeGreaterThanOrEqual(18);
    expect(pill).toHaveClass("max-w-full");
  });

  // Under 360 px the page's card is narrower: at 320 the title has 172 px, less than the longest take at 26, a year's 「黃金時段 × 穩定」 (186 px) and a
  // month's 「2,000 小時紀念」 (182). The year's took two lines, broken inside a word, 「黃金時」 and 「段 × 穩定」. The page sets the long size a step smaller
  // there, which holds both to one line (157 and 154 px at 22). An image is a picture of a fixed size and holds no unit of the screen: it keeps its size.
  it("sets a long title a step smaller on a page under 360 px, so that it keeps to one line, and an image's title as it is", () => {
    for (const mode of MODES) {
      const { unmount } = render(collector(mode, recapContext()));
      const pill = screen.getByTestId("summary-pill");
      expect(pill, mode).toHaveTextContent("黃金時段 × 穩定");
      if (mode === "page") expect(pill).toHaveClass("text-[26px]", "max-[359px]:text-[22px]");
      else expect(pill.className, mode).not.toMatch(/max-\[/);
      unmount();
    }
    // A title that fits at the size of a headline takes no step.
    render(collector("page"));
    expect(screen.getByTestId("summary-pill")).toHaveTextContent("500 場紀念");
    expect(screen.getByTestId("summary-pill").className).not.toMatch(/max-\[/);
  });

  // At 320 px the same 172 px held a title at the headline's 30 px only up to 5.7 characters: 「1,000 場紀念」 (180 px) and 「100 小時紀念」 broke into two
  // lines there, with 「紀念」 alone under them. The page sets such a title a step smaller under 360 px, 26 px (156 px for 「1,000 場紀念」), and keeps
  // 「500 場紀念」 (154 px at 30) as it is. An image keeps its size.
  it("sets a title that 172 px cannot hold at 30 px a step smaller on a page under 360 px, so that 「紀念」 is never left alone", () => {
    for (const [kind, value, name] of [["sessions", 1000, "1,000 場紀念"], ["hours", 100, "100 小時紀念"]] as const) {
      for (const mode of MODES) {
        const doc = monthDocument();
        doc.summary.highlight = { type: "crossed", kind, value, date: "2026-11-24", stream: doc.summary.longest! };
        const { unmount } = render(collector(mode, recapContext(doc)));
        const pill = screen.getByTestId("summary-pill");
        expect(pill, mode).toHaveTextContent(name);
        if (mode === "page") expect(pill).toHaveClass("text-[30px]", "max-[359px]:text-[26px]");
        else expect(pill.className, mode).not.toMatch(/max-\[/);
        unmount();
      }
    }
  });

  // R15: every colour is a role of the palette, through its token, but the sticker yellow of the pill; the face is white. No bold, no shadow.
  it.each(MODES)("is painted in the palette's roles and the fixed colours alone, in the %s card", (mode) => {
    for (const ctx of [recapContext(monthDocument()), recapContext(), recapContext(yearEdgeDocument()), recapContext(untitledMonthDocument()), named(NAME_BEYOND)]) {
      const { container, unmount } = render(collector(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expect(container.innerHTML).not.toMatch(/shadow|ring-|outline-/);
      unmount();
    }
  });

  it("paints the plate behind the frame in the base, and the frame in the holographic gradient of the cover's photo card", () => {
    render(collector("page"));
    expect(screen.getByTestId("summary-plate")).toHaveClass("absolute", "bg-recap-base", "rounded-[22px]");
    const frame = screen.getByTestId("summary-frame");
    expect(frame).toHaveClass("rounded-[22px]");
    expect(frame).toHaveClass(HOLOGRAPHIC_FRAME);
    expect(screen.getByTestId("summary-face")).toHaveClass("bg-white", "rounded-[15px]", "overflow-hidden");
  });

  it("puts one star of the accent by the top left of the card, and no more than three in all", () => {
    const { container } = render(collector("page"));
    const stars = [...container.querySelectorAll("[data-sparkle]")];
    expect(stars.length).toBeGreaterThanOrEqual(1);
    expect(stars.length).toBeLessThanOrEqual(3);
    const outside = stars.filter((star) => !star.closest("[data-testid='summary-pill']"));
    expect(outside).toHaveLength(1);
    expect(outside[0]!.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
  });

  // What is only for the eye and out of the flow lets a click through: it is positioned, so it paints over what is not, and a link is one of those.
  it.each(MODES)("lets a click through every star and the plate, which are only for the eye, in the %s card", (mode) => {
    const { container } = render(collector(mode));
    const decorations = [...container.querySelectorAll("[data-sparkle], [data-testid='summary-plate']")];
    expect(decorations.length).toBeGreaterThanOrEqual(3);
    for (const decoration of decorations) expect(decoration, decoration.outerHTML).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("summary-plate")).toHaveAttribute("aria-hidden", "true");
    for (const star of container.querySelectorAll("[data-sparkle]")) expect(star).toHaveAttribute("aria-hidden", "true");
  });

  it.each(MODES)("holds nothing that moves in the %s card: no stamp, no pop, no count-up", (mode) => {
    const { container } = render(collector(mode));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.querySelector(".recap-stamp, .recap-pop")).toBeNull();
    expect(container.innerHTML).not.toMatch(/animate-|transition|duration-/);
  });

  // The photo is the avatar in the card's own colours, and its initial where there is none (the share panel swaps in the picture it fetched).
  it("draws the avatar as the photo, late on the page and at once in an image, and the channel's initial when there is none", () => {
    for (const mode of MODES) {
      const { unmount } = render(collector(mode));
      const picture = screen.getByTestId("summary-photo").querySelector("img")!;
      expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
      if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
      else expect(picture).not.toHaveAttribute("loading");
      unmount();
    }
    const doc = monthDocument();
    doc.channel.avatar = null;
    render(collector("page", recapContext(doc)));
    expect(screen.getByTestId("summary-photo").querySelector("img")).toBeNull();
    expect(within(screen.getByTestId("summary-photo")).getByText("汐")).toBeInTheDocument();
  });

  // A photo that shows its subject's head: the crop leans a little to the top, as the mockup's does.
  it("crops the picture a little toward its top, as the mockup does", () => {
    render(collector("page"));
    expect(screen.getByTestId("palette-avatar").className).toContain("[&_img]:object-[50%_40%]");
  });

  // The review of Task 12: the card cut its foot off on a short screen. It held itself to the height that the deck leaves it (a most), with boxes that
  // could be shorter than their content and a face that hides its overflow, so once the photo had given what it could, the face clipped the body
  // and the area, which never overflowed, never scrolled. jsdom has no layout, so these hold the classes that make the floor: no box around the photo
  // shrinks or has a most height, the photo grows from its least, and the root has only a least height. That the card is as tall as its content
  // with the room short, whole, inside its frame and its plate, and that the area scrolls, only the browser shows (the report of the fix).
  describe("the room of the card", () => {
    const classesOf = (id: string) => screen.getByTestId(id).className.split(/\s+/);
    /** Any class that sets a height or a bound on one: `h-`, `min-h-` and `max-h-`, whatever their value. */
    const heights = (classes: string[]) => classes.filter((name) => /^(?:min-|max-)?h-/.test(name));

    it.each(MODES)("lets the photo grow from its least height and no box around it shrink or hold a most, in the %s card", (mode) => {
      render(collector(mode));
      const photo = classesOf("summary-photo");
      expect(photo).toEqual(expect.arrayContaining(["grow", "shrink-0"]));
      expect(photo.filter((name) => /^basis-\[\d+px\]$/.test(name)), "the least height is the basis").toHaveLength(1);
      expect(heights(photo), "the photo has no height of its own").toEqual([]);
      expect(photo.filter((name) => name.startsWith("flex-")), "the photo does not shrink from a basis").toEqual([]);
      for (const id of ["summary-card", "summary-frame", "summary-face"]) {
        const classes = classesOf(id);
        expect(classes, id).toEqual(expect.arrayContaining(["grow", "shrink-0"]));
        expect(heights(classes), `${id} is no shorter than what is in it, and has no most`).toEqual([]);
      }
      // What is under the photo is its own height, and only the face hides what is outside its rounded corners.
      expect(classesOf("summary-body")).toContain("flex-none");
    });

    it.each(MODES)("gives the root a least height and no other, in the %s card", (mode) => {
      const { container } = render(collector(mode));
      const classes = classesOf("summary");
      expect(classes.filter((name) => /^(?:max-)?h-/.test(name)), "no height and no most").toEqual([]);
      const least = classes.filter((name) => name.startsWith("min-h-"));
      expect(least).toHaveLength(1);
      if (mode === "page") {
        // The height of the screen less what the deck keeps, up to the height that the card is drawn at.
        expect(least[0]).toMatch(/^min-h-\[min\(calc\(100dvh-168px\),\d+px\)\]$/);
      } else {
        expect(least[0]).toMatch(/^min-h-\[\d+px\]$/);
        // A picture is of fixed size: it is held by its frame, and no class of it is in the units of the screen.
        expect(container.innerHTML).not.toMatch(/dvh|vh|vw|rem\]/);
      }
    });

    it("draws a frame's card at a height that the body of the frame has room for, the post's shorter than the story's", () => {
      const leastOf = (mode: CardMode) => {
        const { unmount } = render(collector(mode));
        const least = Number(/(?:^|\s)min-h-\[(\d+)px\](?:\s|$)/.exec(screen.getByTestId("summary").className)?.[1]);
        unmount();
        return least;
      };
      const [story, post] = [leastOf("story"), leastOf("post")];
      // A story's body is 614 px (640 less its 26), and a post's 424 (450 less its 26).
      expect(story).toBeLessThan(614);
      expect(post).toBeLessThan(424);
      expect(post).toBeLessThan(story);
    });

    // The photo's basis is its least height, from which it grows into the room that the card is given. A story is a picture of fixed size with room for a tall
    // photo, so it starts highest; a post has less room, and a page has what the screen leaves it, so each starts lower. The card drawn has a title.
    it("starts the photo of a post lower than a story's, and the page's lower than a story's", () => {
      const photoOf = (mode: CardMode) => {
        const { unmount } = render(collector(mode));
        const basis = basisOf(screen.getByTestId("summary-photo"));
        unmount();
        return basis;
      };
      const [page, story, post] = [photoOf("page"), photoOf("story"), photoOf("post")];
      expect(post).toBeLessThan(story);
      expect(page).toBeLessThan(story);
    });
  });

  it("has a heading that reads the month's whole headline, as the other cards' do", () => {
    render(collector("page"));
    expect(screen.getByRole("heading", { level: 2 })).toHaveAccessibleName("汐月ミナ的 2026 年 11 月");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("draws the same words in every mode, with the links of the page the only difference", () => {
    const words = (mode: CardMode) => {
      const { container, unmount } = render(collector(mode));
      const texts = textsOf(container);
      unmount();
      return texts;
    };
    const [page, story, post] = [words("page"), words("story"), words("post")];
    expect(story).toEqual(page.filter((text) => text !== "統計方式" && text !== "數字不對？" && text !== "·"));
    expect(post).toEqual(story);
  });
});

describe("the card body", () => {
  it("draws the series, platforms, milestones, archetype and badges from their views", () => {
    const ctx = recapContext();
    const views = Object.fromEntries(cardViews(ctx).map((view) => [view.id, view]));
    const drawn = (id: string) => render(<CardBody view={views[id]!} mode="page" ctx={ctx} />);
    let card = drawn("series");
    expect(screen.getByRole("heading", { name: "最常開的是〈深夜雜談〉" })).toBeInTheDocument();
    expect(screen.getByTestId("headline-user")).toBeInTheDocument();
    card.unmount();
    card = drawn("platforms");
    expect(screen.getByRole("table", { name: "兩個平台各播了多少" })).toBeInTheDocument();
    card.unmount();
    card = drawn("milestones");
    expect(screen.getByRole("heading", { name: "8/20 出道 3 週年" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "11/24 是 timeline 上的第 500 場" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaCross01");
    card.unmount();
    card = drawn("archetype");
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "怎麼分的，統計方式裡有寫。" })).toHaveAttribute("href", "/recap/about#archetype");
    card.unmount();
    drawn("badges");
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "3");
  });

  it("passes the mode on to each card", () => {
    const ctx = recapContext();
    for (const id of ["series", "platforms", "milestones", "archetype", "badges"]) {
      const view = cardViews(ctx).find((candidate) => candidate.id === id)!;
      const { container, unmount } = render(<CardBody view={view} mode="story" ctx={ctx} />);
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      expect(screen.queryByRole("table")).toBeNull();
      unmount();
    }
  });
});
