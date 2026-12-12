import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { advanceOf } from "@/app/components/recap/cards/nameWidth";
import { spineAdvance } from "@/app/components/recap/cards/SeriesCard";
import { WORD_JOINER } from "@/app/components/recap/NoBreakUnits";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles } from "./card-helpers";
import { byWholeText, textsOf } from "./text-queries";
import { gluedIn, seriesCard, year } from "./year-cards";

// The series card (UI §6.7, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no link and no table.
// Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a browser
// does with these classes (the shelf, the balanced lines, the glued numbers) is shown in the task's screenshots and measurements, not here.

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
