import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ArchetypeCard } from "@/app/components/recap/cards/ArchetypeCard";
import { BadgesCard } from "@/app/components/recap/cards/BadgesCard";
import { BarList } from "@/app/components/recap/cards/BarList";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { MilestonesCard } from "@/app/components/recap/cards/MilestonesCard";
import { PANEL } from "@/app/components/recap/cards/panel";
import { PlatformsCard } from "@/app/components/recap/cards/PlatformsCard";
import { SeriesCard } from "@/app/components/recap/cards/SeriesCard";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import type { Badge } from "@/lib/recap/types";
import type { RecapContext } from "@/lib/recap/views/context";
import { milestonesView, platformsView, seriesView } from "@/lib/recap/views/content";
import { archetypeView, badgesView, cardViews, summaryView, type ArchetypeView } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectOnlyRolesAndFixedColours, sizeOf, sizesIn } from "./card-helpers";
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

describe("the bar list", () => {
  it("draws each row as its name, a bar as long as its ratio and its number at the right", () => {
    render(
      <BarList
        bars={[{ label: "〈深夜雜談〉", value: "41 場", ratio: 1 }, { label: "〈耐久〉", value: "12 場", ratio: 12 / 41 }, { label: "其他", value: "4 場", ratio: 0 }]}
        color="#F472B6"
      />,
    );
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["〈深夜雜談〉41 場", "〈耐久〉12 場", "其他4 場"]);
    const widths = screen.getAllByTestId("bar-fill").map((fill) => parseFloat(fill.style.width));
    expect(widths[0]).toBe(100);
    expect(widths[1]).toBeCloseTo(29.3, 1);
    expect(widths[2]).toBe(0);
  });

  // Ruling R38: the numbers of a list are tabular figures, as the counters of the other cards are. The font that is loaded has none, so
  // today this draws nothing different; the column is as wide as its widest number either way (`max-content`).
  it("sets the number of each row in tabular figures, at the right", () => {
    render(<BarList bars={[{ label: "〈深夜雜談〉", value: "41 場", ratio: 1 }, { label: "〈耐久〉", value: "12 場", ratio: 12 / 41 }]} color="#F472B6" />);
    for (const value of ["41 場", "12 場"]) expect(screen.getByText(value)).toHaveClass("tabular-nums", "text-right", "whitespace-nowrap");
  });

  it("fills the bars with the color it is given, #F472B6 for the shows or #3B82F6 for Twitch", () => {
    const bars = [{ label: "Just Chatting", value: "40 小時", ratio: 1 }];
    const pink = render(<BarList bars={bars} color="#F472B6" />);
    expect(screen.getByTestId("bar-fill")).toHaveClass("bg-[#F472B6]");
    pink.unmount();
    render(<BarList bars={bars} color="#3B82F6" />);
    expect(screen.getByTestId("bar-fill")).toHaveClass("bg-[#3B82F6]");
  });

  it("keeps a bar that has anything at all from vanishing, and leaves the drawing to the numbers for a screen reader", () => {
    const { container } = render(<BarList bars={[{ label: "a", value: "1 場", ratio: 1 }, { label: "b", value: "1 場", ratio: 0.001 }]} color="#F472B6" />);
    const [big, small] = screen.getAllByTestId("bar-fill");
    expect(big!.style.minWidth).toBe("4px");
    expect(small!.style.minWidth).toBe("4px");
    expect(container.querySelectorAll("[aria-hidden='true']")).toHaveLength(2);
  });

  it("lines every row up in the three columns of one grid, so that the bars can be compared", () => {
    render(<BarList bars={[{ label: "a", value: "1 場", ratio: 1 }, { label: "b", value: "2 場", ratio: 1 }]} color="#F472B6" />);
    const list = screen.getByRole("list");
    expect(list).toHaveClass("grid", "grid-cols-[fit-content(42%)_minmax(0,1fr)_max-content]");
    for (const row of screen.getAllByRole("listitem")) expect(row).toHaveClass("contents");
  });

  // The frame of an image is 320 px wide and has no scrolling: a name of twenty characters takes three lines in a column of 42% of the
  // list (120 px) and two in 56% (160 px), which is what lets the list of the longest names stay inside the frame. The names that are
  // shorter than the column do not make it wider, so it costs the bars nothing when the names are short.
  it("gives the names up to 56% of the list, and not 42%, when it is asked to be wide", () => {
    const bars = [{ label: "a", value: "1 場", ratio: 1 }];
    const narrow = render(<BarList bars={bars} color="#F472B6" />);
    expect(screen.getByRole("list")).toHaveClass("grid-cols-[fit-content(42%)_minmax(0,1fr)_max-content]");
    narrow.unmount();
    render(<BarList bars={bars} color="#F472B6" wide />);
    expect(screen.getByRole("list")).toHaveClass("grid-cols-[fit-content(56%)_minmax(0,1fr)_max-content]");
    expect(screen.getByRole("list").className).not.toContain("42%");
  });

  // The release check (Task 20): at 360 px the column broke 〈pokemonfirered〉 right before its closing bracket and left 「〉」 alone.
  it("holds the closing bracket of a name to its last two characters, where the column's break would leave it alone", () => {
    render(<BarList bars={[{ label: "〈pokemonfirered〉", value: "4 場", ratio: 1 }]} color="#F472B6" />);
    const name = byWholeText("〈pokemonfirered〉");
    expect(name).toHaveClass("[overflow-wrap:anywhere]");
    expect(within(name).getByText("ed〉")).toHaveClass("whitespace-pre");
  });

  it("lets a long name wrap inside its column, and never cuts it off", () => {
    render(<BarList bars={[{ label: "ドラゴンクエストXI過ぎ去りし時を求めて", value: "4 場", ratio: 1 }]} color="#F472B6" />);
    const name = screen.getByText("ドラゴンクエストXI過ぎ去りし時を求めて");
    expect(name).toHaveClass("text-balance", "[overflow-wrap:anywhere]");
    expect(name.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
  });
});

describe("the series card", () => {
  it("shows the headline, the line under it, the shows with their sessions, and Twitch's categories with their hours", () => {
    render(seriesCard("page"));
    expect(screen.getByText("招牌節目")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "最常開的是〈深夜雜談〉" })).toBeInTheDocument();
    expect(byWholeText("這一年開了 41 場。")).toBeInTheDocument();
    const [shows, categories] = screen.getAllByRole("list");
    expect(within(shows!).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["〈深夜雜談〉41 場", "〈早安台〉18 場", "〈耐久〉12 場"]);
    expect(byWholeText("Twitch 上的分類 · 10/1 起")).toBeInTheDocument();
    expect(within(categories!).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "Just Chatting40 小時", "VALORANT15 小時", "Minecraft4 小時", "其他4 小時",
    ]);
    expect(screen.getByText("其他")).toBeInTheDocument();
  });

  it("draws the shows #F472B6 and the categories #3B82F6, each bar as long as its number is to the first's", () => {
    render(seriesCard("page"));
    const [shows, categories] = screen.getAllByRole("list");
    const fills = (list: HTMLElement) => within(list).getAllByTestId("bar-fill");
    for (const fill of fills(shows!)) expect(fill).toHaveClass("bg-[#F472B6]");
    for (const fill of fills(categories!)) expect(fill).toHaveClass("bg-[#3B82F6]");
    expect(fills(shows!).map((fill) => parseFloat(fill.style.width))).toEqual([100, 43.9, 29.3]);
    expect(fills(categories!).map((fill) => parseFloat(fill.style.width))).toEqual([100, 37.5, 10, 10]);
  });

  // R33: the show is the VTuber's own words, so it is set apart from the headline's fixed copy and breaks as any text does.
  it("sets the show of the headline apart, and breaks the headline as every headline is broken", () => {
    render(seriesCard("page"));
    const headline = screen.getByRole("heading", { name: "最常開的是〈深夜雜談〉" });
    expect(headline).toHaveClass(...HEADLINE.split(" "));
    expect(headline.textContent).toBe("最常開的是〈深夜雜談〉");
    const user = within(headline).getByTestId("headline-user");
    expect(user.textContent).toBe("〈深夜雜談〉");
    expect(user).toHaveClass("[word-break:normal]");
    expect(user).not.toHaveClass("break-normal");
    // A headline breaks a word that does not fit its line anywhere, so the closing bracket is held to the show's last two characters.
    expect(within(user).getByText("雜談〉")).toHaveClass("whitespace-pre");
  });

  it("sets the category of the headline apart too, when a VTuber has no shows", () => {
    render(seriesCard("page", year((doc) => { doc.content!.series = []; })));
    const headline = screen.getByRole("heading", { name: "在 Twitch 上最常播 Just Chatting" });
    expect(within(headline).getByTestId("headline-user").textContent).toBe("Just Chatting");
    // The line under the headline is for a show, and a list of no shows is not drawn.
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(byWholeText("Twitch 上的分類 · 10/1 起")).toBeInTheDocument();
    expect(screen.queryByText(/開了 \d+ 場/)).toBeNull();
  });

  it("finds the words of the VTuber by where the headline ends, even when the same words are in the fixed copy", () => {
    render(seriesCard("page", year((doc) => { doc.content!.series = []; doc.content!.twitchCategories[0]!.name = "Twitch"; })));
    const headline = screen.getByRole("heading", { name: "在 Twitch 上最常播 Twitch" });
    expect(within(headline).getByTestId("headline-user").textContent).toBe("Twitch");
    expect(headline.firstChild?.textContent).toBe("在 Twitch 上最常播 ");
  });

  it("leaves the categories out for a VTuber with none on Twitch", () => {
    render(seriesCard("page", year((doc) => { doc.content!.twitchCategories = []; doc.content!.twitchOtherMinutes = 0; })));
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.queryByText(/Twitch 上的分類/)).toBeNull();
  });

  it("draws the story image with the shows and the categories, without the line under the headline", () => {
    const { container } = render(seriesCard("story"));
    expect(screen.getByRole("heading", { name: "最常開的是〈深夜雜談〉" })).toHaveClass("text-[32px]");
    expect(screen.getAllByRole("list")).toHaveLength(2);
    expect(byWholeText("Twitch 上的分類 · 10/1 起")).toBeInTheDocument();
    expect(screen.queryByText(/這一年開了/)).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  // Ruling R37. The post headline is 24 px, which holds a short tag on one line (「最常開的是〈深夜雜談〉」 is 264 px of the 312). The
  // tag is the VTuber's own words, up to 24 characters, and no size that reads takes a long one on a line: it wraps, balanced and whole,
  // under HEADLINE, with the tag itself set apart so that it can break between its characters.
  it("draws the post image with the shows only, and a headline sized for a short tag that wraps a long one, balanced and whole", () => {
    render(seriesCard("post"));
    const headline = screen.getByRole("heading", { name: "最常開的是〈深夜雜談〉" });
    expect(headline).toHaveClass("text-[24px]", ...HEADLINE.split(" "));
    expect(headline.className).not.toMatch(HELD_OR_CUT);
    expect(screen.getByTestId("headline-user")).toHaveClass("[word-break:normal]");
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText(/Twitch 上的分類/)).toBeNull();
  });

  it("draws the post image of a VTuber with no shows from the categories, which are what the story shows", () => {
    render(seriesCard("post", year((doc) => { doc.content!.series = []; })));
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(within(screen.getByRole("list")).getAllByRole("listitem")[0]!.textContent).toBe("Just Chatting40 小時");
  });

  it("gives the names of the story and the post the wide column of the list, and the page the narrow one", () => {
    const columns = (mode: CardMode) => {
      const { unmount } = render(seriesCard(mode));
      const classes = screen.getAllByRole("list").map((list) => list.className.match(/fit-content\((\d+)%\)/)?.[1]);
      unmount();
      return classes;
    };
    expect(columns("page")).toEqual(["42", "42"]);
    expect(columns("story")).toEqual(["56", "56"]);
    expect(columns("post")).toEqual(["56"]);
  });

  it("draws the panel of the lists, 24 px round", () => {
    const { container } = render(seriesCard("page"));
    const panel = screen.getAllByRole("list")[0]!.closest(`[class*="${PANEL}"]`);
    expect(panel).not.toBeNull();
    expect(panel).toHaveClass("rounded-[24px]");
    expect(container.querySelectorAll(`[class*="${PANEL}"]`)).toHaveLength(1);
  });
});

describe("the platforms card", () => {
  it("shows the headline, the line under it, the share of each platform, the legend and the note for the whole year", () => {
    render(platformsCard("page"));
    expect(screen.getByText("YouTube 和 Twitch", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "10 月起，四成的時間在 Twitch" })).toBeInTheDocument();
    expect(byWholeText("10/1 到 12/31 一共播了 151 小時。Twitch 從 10/1 才開始收錄，所以只比這段。")).toBeInTheDocument();
    expect(screen.getByText("YouTube 58%")).toBeInTheDocument();
    expect(screen.getByText("Twitch 42%")).toBeInTheDocument();
    expect(byWholeText("YouTube · 36 場 · 88 小時")).toBeInTheDocument();
    expect(byWholeText("Twitch · 18 場 · 63 小時")).toBeInTheDocument();
    expect(byWholeText("整年算的話，YouTube 播了 164 場、449 小時。")).toBeInTheDocument();
  });

  it("gives a screen reader each platform's sessions, hours and share in a table, and hides the drawing", () => {
    const { container } = render(platformsCard("page"));
    const table = screen.getByRole("table", { name: "兩個平台各播了多少" });
    expect(table).toHaveClass("sr-only");
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["平台", "場數", "播了多久", "佔比"], ["YouTube", "36 場", "88 小時", "58%"], ["Twitch", "18 場", "63 小時", "42%"],
    ]);
    expect(screen.getByTestId("platform-bar").closest("[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelector("[role='img']")).toBeNull();
  });

  it("draws the bar as YouTube #EC4899 and Twitch #3B82F6, each as long as its percent, 2 px apart", () => {
    render(platformsCard("page"));
    const bar = screen.getByTestId("platform-bar");
    expect(bar).toHaveClass("flex", "gap-0.5");
    const segments = within(bar).getAllByTestId("platform-segment");
    expect(segments.map((segment) => segment.getAttribute("data-kind"))).toEqual(["youtube", "twitch"]);
    expect(segments.map((segment) => segment.style.flexGrow)).toEqual(["58", "42"]);
    expect(segments[0]).toHaveClass("bg-[#EC4899]", "rounded-l-[8px]", "rounded-r-[2px]");
    expect(segments[1]).toHaveClass("bg-[#3B82F6]", "rounded-r-[8px]", "rounded-l-[2px]");
  });

  it("draws the time on both as a segment of 45° stripes of the two colors, and says what the stripes are", () => {
    render(platformsCard("page", year((doc) => { doc.platforms!.bothMinutes = 600; })));
    const segments = screen.getAllByTestId("platform-segment");
    expect(segments.map((segment) => segment.getAttribute("data-kind"))).toEqual(["youtube", "both", "twitch"]);
    expect(segments.map((segment) => segment.style.flexGrow)).toEqual(["55", "7", "38"]);
    const both = segments[1]!;
    expect(both.style.background).toBe("repeating-linear-gradient(45deg, rgb(236, 72, 153) 0 6px, rgb(59, 130, 246) 6px 12px)");
    expect(both).toHaveClass("rounded-[2px]");
    expect(screen.getByText("斜紋是兩邊同時開的時間")).toBeInTheDocument();
    // A platform's share counts the time it was live with the other, which is what the headline counts for Twitch.
    expect(screen.getByText("YouTube 62%")).toBeInTheDocument();
    expect(screen.getByText("Twitch 45%")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "10 月起，四成的時間在 Twitch" })).toBeInTheDocument();
  });

  it("draws no stripes and no note for them when the time on both is under 1 percent", () => {
    render(platformsCard("page"));
    expect(screen.queryByText("斜紋是兩邊同時開的時間")).toBeNull();
    expect(screen.getAllByTestId("platform-segment").map((segment) => segment.getAttribute("data-kind"))).not.toContain("both");
  });

  it("marks each legend row with a swatch of its platform's color, so that no row is told by its color alone", () => {
    render(platformsCard("page", year((doc) => { doc.platforms!.bothMinutes = 600; })));
    const legend = screen.getByTestId("platform-legend");
    const rows = within(legend).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["YouTube · 36 場 · 88 小時", "Twitch · 18 場 · 63 小時", "斜紋是兩邊同時開的時間"]);
    expect(rows[0]!.firstElementChild).toHaveClass("bg-[#EC4899]");
    expect(rows[1]!.firstElementChild).toHaveClass("bg-[#3B82F6]");
    expect((rows[2]!.firstElementChild as HTMLElement).style.background).toContain("repeating-linear-gradient(45deg");
    for (const row of rows) expect(row.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("leaves the note for the whole year out when the two platforms are compared over all of it", () => {
    render(platformsCard("page", year((doc) => { doc.platforms!.window.from = "2026-01-01"; })));
    expect(screen.getByRole("heading", { name: /^這一年，.+的時間在 Twitch$/ })).toBeInTheDocument();
    expect(screen.queryByText(/整年算的話/)).toBeNull();
  });

  it("draws the story image with the bar, the legend and the note for the whole year, without the line under the headline", () => {
    const { container } = render(platformsCard("story"));
    expect(screen.getByRole("heading", { name: "10 月起，四成的時間在 Twitch" })).toHaveClass("text-[32px]");
    expect(screen.getByTestId("platform-bar")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(byWholeText("整年算的話，YouTube 播了 164 場、449 小時。")).toBeInTheDocument();
    expect(screen.queryByText(/一共播了/)).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  // Ruling R37. The post headline is sized so that its common wording is one line in the 312 px body: 21 px takes 「這一年，四成的時間在
  // Twitch」 and 「10 月起，四成的時間在 Twitch」, and every other start with a share of two characters. The wording that cannot fit has
  // a share of four, 「不到一成」 or 「幾乎全部」, whatever its start: it wraps balanced and whole under HEADLINE.
  it("draws the post image with the bar and the legend, a shorter bar, and a headline sized to take its common wording on one line", () => {
    render(platformsCard("post"));
    const headline = screen.getByRole("heading", { name: "10 月起，四成的時間在 Twitch" });
    expect(headline).toHaveClass("text-[21px]", ...HEADLINE.split(" "));
    expect(headline.className).not.toMatch(HELD_OR_CUT);
    expect(screen.getByTestId("platform-bar")).toHaveClass("h-5");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/整年算的話/)).toBeNull();
    expect(screen.queryByText(/一共播了/)).toBeNull();
  });

  // The wording that the size of the post headline is measured for (Ruling R37): what the view writes for each kind of start and each
  // length of share. The first two are one line in the 312 px body, the other two have a share of four characters and wrap. Each is
  // shown whole, with the same size and the same line breaking, so that the wording that wraps is never held to a line or cut.
  it.each<[string, (doc: ReturnType<typeof yearDocument>) => void, string]>([
    ["a window that is the whole year", (doc) => { doc.platforms!.window.from = "2026-01-01"; }, "這一年，四成的時間在 Twitch"],
    ["a window that starts on the 1st of a month", () => {}, "10 月起，四成的時間在 Twitch"],
    ["a start in the middle of a month, and a share of four characters", (doc) => {
      doc.platforms!.window.from = "2026-10-15"; doc.platforms!.twitch.minutes = 100;
    }, "10/15 起，不到一成的時間在 Twitch"],
    ["a start in the middle of a month, and almost all of the time", (doc) => {
      doc.platforms!.window.from = "2026-10-15"; doc.platforms!.youtube.minutes = 100; doc.platforms!.twitch.minutes = 5000;
    }, "10/15 起，幾乎全部的時間在 Twitch"],
  ])("writes %s in full, at the post size and under HEADLINE, held to no line and cut by nothing", (_name, change, wording) => {
    render(platformsCard("post", year(change)));
    const headline = screen.getByRole("heading", { name: wording });
    expect(headline.textContent).toBe(wording);
    expect(headline).toHaveClass("text-[21px]", ...HEADLINE.split(" "));
    expect(headline.className).not.toMatch(HELD_OR_CUT);
  });

  it("keeps the numbers of every line with their units", () => {
    render(platformsCard("page"));
    expect(gluedIn(byWholeText("YouTube · 36 場 · 88 小時"))).toEqual(["36 場", "88 小時"]);
    expect(gluedIn(byWholeText("整年算的話，YouTube 播了 164 場、449 小時。"))).toEqual(["164 場", "449 小時"]);
  });
});

describe("the milestones card", () => {
  it("shows the headline, each milestone with its date and its words, and the stream behind it", () => {
    render(milestonesCard("page"));
    expect(screen.getByText("里程碑")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toBeInTheDocument();
    const items = screen.getAllByTestId("milestone-item");
    expect(items.map((item) => within(item).getByTestId("milestone-date").textContent)).toEqual(["8/20", "11/24"]);
    // Ruling R38: a date is a counter, so tabular figures (the font that is loaded has none, which makes this a rule and no drawing).
    for (const item of items) expect(within(item).getByTestId("milestone-date")).toHaveClass("tabular-nums");
    const detail = byWholeText("當天開了週年台〈【3週年】謝謝一路陪伴〉");
    expect(items[0]).toContainElement(detail);
    // The title writes 「3週年」 with no space, and word joiners hold the number to its unit (glueUnits).
    expect(detail.textContent).toBe("當天開了週年台〈【3\u2060週\u2060年】謝謝一路陪伴〉");
    expect(within(items[0]!).getByTestId("milestone-text").textContent).toBe("出道 3 週年");
    expect(within(items[1]!).getByTestId("milestone-text").textContent).toBe("timeline 上的第 500 場");
    expect(screen.getByRole("list")).toBeInTheDocument();
    expect(screen.getByRole("list").tagName).toBe("OL");
  });

  it("shows what the VTuber has on timeline, in a box of its own, with the day the records start", () => {
    render(milestonesCard("page"));
    expect(screen.getByText("在 timeline 上累計")).toBeInTheDocument();
    expect(byWholeText("562 場 · 1,620 小時")).toBeInTheDocument();
    expect(byWholeText("從 2023/8/20 開始收錄，只算這之後的直播。")).toBeInTheDocument();
    const box = screen.getByTestId("lifetime-box");
    expect(box).toHaveClass("rounded-[20px]", ...PANEL.split(" "));
    // The note is on the night itself, not in the box, where #A5B4CB is allowed.
    expect(box).not.toContainElement(byWholeText("從 2023/8/20 開始收錄，只算這之後的直播。"));
  });

  it("links each milestone to its stream in a new tab, and says so with an icon that a screen reader skips", () => {
    render(milestonesCard("page"));
    const links = screen.getAllByRole("link", { name: "看這一場" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://www.youtube.com/watch?v=minaAnniv01", "https://www.youtube.com/watch?v=minaCross01",
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("links a Twitch stream to the channel, and links none when the channel has no Twitch page", () => {
    const withTwitch = (twitchUrl: string | null) =>
      year((doc) => {
        doc.channel.twitchUrl = twitchUrl;
        const stream = { ...doc.lifetime!.crossed[0]!.stream!, platform: "twitch" as const, url: null, thumbnail: null };
        doc.lifetime!.crossed[0]!.stream = stream;
        doc.milestones![0]!.stream = { ...stream, id: "twitch:anniv" };
      });
    const linked = render(milestonesCard("page", withTwitch("https://www.twitch.tv/mina_fictional")));
    expect(screen.getAllByRole("link", { name: "前往 Twitch 頻道" }).map((link) => link.getAttribute("href"))).toEqual([
      "https://www.twitch.tv/mina_fictional", "https://www.twitch.tv/mina_fictional",
    ]);
    linked.unmount();
    render(milestonesCard("page", withTwitch(null)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getAllByTestId("milestone-item")).toHaveLength(2);
  });

  it("names the debut, and a threshold of hours, when that is what the period has", () => {
    const debut = year((doc) => {
      doc.milestones = [{ type: "debut", date: "2026-06-01", years: 0, stream: null }];
      doc.lifetime!.crossed = [{ ...doc.lifetime!.crossed[0]!, kind: "hours", value: 1500, date: "2026-09-03" }];
    });
    render(milestonesCard("page", debut));
    expect(screen.getByRole("heading", { name: "這一年出道" })).toBeInTheDocument();
    expect(screen.getAllByTestId("milestone-item").map((item) => within(item).getByTestId("milestone-date").textContent)).toEqual(["6/1", "9/3"]);
    expect(byWholeText("timeline 上累計 1,500 小時")).toBeInTheDocument();
    // A milestone with no stream behind it has nothing to link: of the two, only the threshold has a link.
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("leaves the box and its note out when the document has no lifetime", () => {
    render(milestonesCard("page", year((doc) => { doc.lifetime = null; })));
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toBeInTheDocument();
    expect(screen.queryByTestId("lifetime-box")).toBeNull();
    expect(screen.queryByText(/開始收錄/)).toBeNull();
  });

  it("balances the words of each milestone and keeps every number with its unit", () => {
    render(milestonesCard("page"));
    const [first, second] = screen.getAllByTestId("milestone-item");
    const name = within(first!).getByTestId("milestone-text");
    expect(name).toHaveClass(...HEADLINE.split(" "));
    expect(gluedIn(name)).toEqual(["3 週年"]);
    expect(gluedIn(within(second!).getByTestId("milestone-text"))).toEqual(["500 場"]);
    // Ruling R35: the whole number is glued, 「1,620」 and not only its last group.
    expect(gluedIn(byWholeText("562 場 · 1,620 小時"))).toEqual(["562 場", "1,620 小時"]);
  });

  // The review of Task 15, Ruling R39: snapdom draws the 「…」 of a clamp (the story's) only on an element with nothing but text in it,
  // and the title of the stream may hold a number and its unit, so the title is text in every mode, with the pair held by a no-break
  // space and not by a span. The attribute stays the VTuber's own words.
  it.each(["page", "story"] as const)("sets the title of the stream in the %s card as plain text, with no element inside it", (mode) => {
    const title = "【3 週年】感謝 3 年來的陪伴";
    const ctx = year((doc) => {
      doc.milestones![0]!.stream = { ...doc.milestones![0]!.stream!, title };
    });
    const { container } = render(milestonesCard(mode, ctx));
    const detail = container.querySelector<HTMLElement>("p[title]")!;
    expect(detail).toHaveAttribute("title", `當天開了週年台〈${title}〉`);
    // Ruling R43: the two characters of 「週年」 are held to each other by a word joiner, and the attribute holds none.
    expect(detail.textContent).toBe("當天開了週年台〈【3\u00a0週\u2060年】感謝 3\u00a0年來的陪伴〉");
    expect(detail.getAttribute("title")).not.toContain("\u2060");
    expect(detail.getAttribute("title")).not.toContain("\u00a0");
    expect(detail.childElementCount).toBe(0);
    expect(detail.childNodes).toHaveLength(1);
    expect(detail.className.includes("line-clamp-2")).toBe(mode === "story");
  });

  it("draws the story image with the list and the box, as plain text, and the day the records start", () => {
    const { container } = render(milestonesCard("story"));
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toHaveClass("text-[32px]");
    expect(screen.getAllByTestId("milestone-item")).toHaveLength(2);
    expect(byWholeText("當天開了週年台〈【3週年】謝謝一路陪伴〉")).toBeInTheDocument();
    expect(byWholeText("562 場 · 1,620 小時")).toBeInTheDocument();
    expect(byWholeText("從 2023/8/20 開始收錄，只算這之後的直播。")).toBeInTheDocument();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("draws the post image with the list only, a headline of one line, and no box", () => {
    const { container } = render(milestonesCard("post"));
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toHaveClass("whitespace-nowrap", "text-[22px]");
    expect(screen.getAllByTestId("milestone-item")).toHaveLength(2);
    expect(screen.queryByTestId("lifetime-box")).toBeNull();
    expect(screen.queryByText(/開始收錄/)).toBeNull();
    expect(screen.queryByText(/當天開了週年台/)).toBeNull();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });
});

describe("the archetype card", () => {
  it("shows the headline, the stretch it judged, and the two panels", () => {
    render(archetypeCard("page"));
    expect(screen.getByText("型態")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toBeInTheDocument();
    expect(byWholeText("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。")).toBeInTheDocument();
    expect(screen.getByTestId("time-panel")).toBeInTheDocument();
    expect(screen.getByTestId("cadence-panel")).toBeInTheDocument();
  });

  it("draws the band that decided the type as a bar of its share, a white tick at the threshold, and the share beside it", () => {
    render(archetypeCard("page"));
    const panel = screen.getByTestId("time-panel");
    expect(within(panel).getByText("時段")).toBeInTheDocument();
    expect(within(panel).getByText("黃金時段")).toBeInTheDocument();
    expect(within(panel).getByText("57%")).toBeInTheDocument();
    // Ruling R38: the share is a counter too, so tabular figures.
    expect(within(panel).getByText("57%")).toHaveClass("tabular-nums");
    expect(within(panel).getByText("50% 以上就算黃金時段")).toBeInTheDocument();
    expect(within(panel).getByTestId("band-fill").style.width).toBe("57%");
    expect(within(panel).getByTestId("band-fill")).toHaveClass("bg-[#F472B6]");
    const tick = within(panel).getByTestId("threshold-tick");
    expect(tick.style.left).toBe("50%");
    expect(tick).toHaveClass("bg-[#F8FAFC]", "w-[2px]");
  });

  it("holds the note of the threshold to the nearer end of the bar when the tick is near it, so that it stays in the panel", () => {
    const at = (threshold: number) =>
      year((doc) => { doc.archetype!.rules.time.prime = threshold; });
    const placements = [0.1, 0.5, 0.9].map((threshold) => {
      const { unmount } = render(archetypeCard("page", at(threshold)));
      const note = within(screen.getByTestId("time-panel")).getByTestId("threshold-note");
      const classes = ["left-0", "right-0", "-translate-x-1/2"].filter((name) => note.classList.contains(name));
      unmount();
      return classes;
    });
    expect(placements).toEqual([["left-0"], ["-translate-x-1/2"], ["right-0"]]);
  });

  it("draws the rhythm as a track from 0 to 7 sessions or more, in three zones, with a marker at the weekly average", () => {
    render(archetypeCard("page"));
    const panel = screen.getByTestId("cadence-panel");
    expect(within(panel).getByText("節奏")).toBeInTheDocument();
    expect(byWholeText("平均每週 4.1 場")).toBeInTheDocument();
    const zones = within(panel).getAllByTestId("cadence-zone");
    expect(zones.map((zone) => zone.textContent)).toEqual(["隨性", "穩定", "高頻"]);
    // The zones are as long as the view says: 0 to 3, 3 to 5 and 5 to 7 sessions of the track's 7, as fractions of it.
    expect(zones.map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    const track = within(panel).getByTestId("cadence-track");
    expect(track).toHaveClass("flex", "gap-0.5");
    expect([...track.querySelectorAll("[data-testid='cadence-segment']")].map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    const marker = within(panel).getByTestId("cadence-marker");
    expect(parseFloat(marker.style.left)).toBeCloseTo((4.1 / 7) * 100, 1);
    // The marker is a white dot in a ring of the panel's own color: the ring is the wrapper around the dot (Ruling R40).
    expect(marker).toHaveClass("rounded-full", "bg-[#24223F]", "p-[3px]");
    expect(marker.firstElementChild).toHaveClass("rounded-full", "bg-[#F8FAFC]", "h-4", "w-4");
    const ticks = within(panel).getAllByTestId("cadence-tick");
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0", "3", "5", "7 場以上"]);
    // The ticks of 3 and 5 stand where their zones start, to the hundredth of a percent.
    expect(ticks.slice(1, 3).map((tick) => parseFloat(tick.style.left))).toEqual(closeToEach([(3 / 7) * 100, (5 / 7) * 100], 2));
  });

  // The review of Task 15, Ruling R40: WebKit draws a whole share image at low resolution when anything in it has a box-shadow, so the
  // ring of the marker is a wrapper around the dot, in the color of the panel that the shadow was, and the dot is the size it was.
  it.each([["page", "h-4 w-4"], ["story", "h-4 w-4"], ["post", "h-3.5 w-3.5"]] as const)(
    "draws no shadow in the %s archetype card, and rings the marker with a wrapper around a dot of %s",
    (mode, dot) => {
      const { container } = render(archetypeCard(mode));
      expect(container.innerHTML).not.toMatch(/shadow/i);
      const marker = screen.getByTestId("cadence-marker");
      expect(marker.children).toHaveLength(1);
      expect(marker.firstElementChild).toHaveClass(...dot.split(" "), "block", "rounded-full", "bg-[#F8FAFC]");
      expect(marker).toHaveClass("absolute", "top-1/2", "-translate-x-1/2", "-translate-y-1/2", "rounded-full", "bg-[#24223F]", "p-[3px]");
    },
  );

  // The review of Task 14 (I-2): the card used to find the zone she is in by dividing the weekly average itself, and a document whose
  // label was forced could light one zone under a headline that named another. The view gives every place on the track, so the card
  // divides nothing and lights nothing; the marker says where she is.
  it("lights no zone, and draws the three alike, whatever the weekly average", () => {
    for (const perWeek of [0, 1.5, 3, 4.1, 5, 12]) {
      const { container, unmount } = render(archetypeCard("page", year((doc) => { doc.archetype!.evidence.sessionsPerWeek = perWeek; })));
      expect(container.querySelector("[data-current]")).toBeNull();
      for (const segment of container.querySelectorAll("[data-testid='cadence-segment']")) {
        expect(segment).toHaveClass("bg-[rgba(255,255,255,0.10)]");
        expect(segment.className).not.toContain("244,114,182");
      }
      for (const zone of container.querySelectorAll("[data-testid='cadence-zone']")) {
        expect(zone).toHaveClass("text-[#CBD5E1]");
        expect(zone).not.toHaveClass("font-bold");
      }
      unmount();
    }
  });

  it("draws the track from what the view gives, and works out no place on it", () => {
    const view = archetypeView(recapContext());
    // A track of another length and other thresholds than the rules of the document: nothing in the card may say 7, or 3 and 5.
    const given: ArchetypeView = {
      ...view,
      cadence: {
        label: "平均每週 6.0 場", position: 0.6, endLabel: "10 場以上",
        zones: [{ name: "甲", from: 0, start: 0, end: 0.2 }, { name: "乙", from: 2, start: 0.2, end: 0.9 }, { name: "丙", from: 9, start: 0.9, end: 1 }],
      },
    };
    render(<ArchetypeCard view={given} mode="page" />);
    const panel = screen.getByTestId("cadence-panel");
    expect(within(panel).getAllByTestId("cadence-zone").map((zone) => zone.textContent)).toEqual(["甲", "乙", "丙"]);
    expect(within(panel).getAllByTestId("cadence-segment").map(growOf)).toEqual(closeToEach([0.2, 0.9 - 0.2, 1 - 0.9]));
    expect(parseFloat(within(panel).getByTestId("cadence-marker").style.left)).toBe(60);
    const ticks = within(panel).getAllByTestId("cadence-tick");
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0", "2", "9", "10 場以上"]);
    expect(ticks.slice(1, 3).map((tick) => parseFloat(tick.style.left))).toEqual([20, 90]);
    expect(byWholeText("平均每週 6.0 場")).toBeInTheDocument();
  });

  it("keeps the marker on the track at both of its ends", () => {
    for (const [perWeek, left] of [[0, 0], [7, 100], [12, 100]] as const) {
      const { unmount } = render(archetypeCard("page", year((doc) => { doc.archetype!.evidence.sessionsPerWeek = perWeek; })));
      expect(parseFloat(screen.getByTestId("cadence-marker").style.left)).toBe(left);
      unmount();
    }
  });

  it("draws a VTuber who streams all day as a bar of the four parts of it, each named with its percent", () => {
    render(archetypeCard("page", year((doc) => {
      doc.archetype!.time = "allday";
      doc.archetype!.evidence.shares = { morning: 0.24, afternoon: 0.26, prime: 0.27, night: 0.23 };
    })));
    expect(screen.getByRole("heading", { name: "全天候 × 穩定" })).toBeInTheDocument();
    const panel = screen.getByTestId("time-panel");
    const segments = within(panel).getAllByTestId("allday-segment");
    expect(segments.map((segment) => segment.style.flexGrow)).toEqual(["24", "26", "27", "23"]);
    expect(segments.map((segment) => segment.getAttribute("data-band"))).toEqual(["晨間", "午後", "黃金時段", "深夜"]);
    expect(within(panel).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["晨間 24%", "午後 26%", "黃金時段 27%", "深夜 23%"]);
    // Ruling R38: the shares are counters like the percent of the band, so they are set in tabular figures.
    for (const item of within(panel).getAllByRole("listitem")) expect(item).toHaveClass("tabular-nums");
    expect(within(panel).getByText("每個時段都有播，沒有特別集中在哪一段")).toBeInTheDocument();
    expect(within(panel).queryByTestId("threshold-tick")).toBeNull();
  });

  it("adds the capsule 「歌回系」 under the headline for a VTuber who sings in most of her streams, and no other", () => {
    const sings = render(archetypeCard("page", year((doc) => { doc.archetype!.flavor = "karaoke"; })));
    expect(screen.getByText("歌回系")).toHaveClass("rounded-[28px]");
    sings.unmount();
    render(archetypeCard("page"));
    expect(screen.queryByText("歌回系")).toBeNull();
  });

  it("links the footer's 統計方式 to the archetype's part of the page that says how it is told", () => {
    render(archetypeCard("page"));
    const link = screen.getByRole("link", { name: "統計方式" });
    expect(link).toHaveAttribute("href", "/recap/about#archetype");
    expect(link.parentElement?.textContent).toBe("怎麼分的，統計方式裡有寫。");
    expect(link.parentElement).toHaveClass("text-balance");
  });

  it("draws the story image with the stretch and both panels, and no footer", () => {
    const { container } = render(archetypeCard("story"));
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toHaveClass("text-[40px]");
    expect(byWholeText("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。")).toBeInTheDocument();
    expect(screen.getByTestId("time-panel")).toBeInTheDocument();
    expect(screen.getByTestId("cadence-panel")).toBeInTheDocument();
    expect(screen.queryByText(/怎麼分的/)).toBeNull();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("draws the post image with a headline of one line and the same two panels, smaller", () => {
    render(archetypeCard("post"));
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toHaveClass("whitespace-nowrap", "text-[28px]");
    expect(byWholeText("看的是 10/1 到 12/31 的直播。")).toBeInTheDocument();
    expect(screen.getByTestId("time-panel")).toBeInTheDocument();
    expect(screen.getByTestId("cadence-panel")).toBeInTheDocument();
    expect(screen.queryByText(/怎麼分的/)).toBeNull();
  });

  // UI §7.3: a post leaves out the second part of the note under the headline. For the stretch that is what it adds after the comma,
  // that both platforms had data in it, which is a line of the 20 px the post does not have to spare (the type is 316 px of 306).
  it("leaves out what the sentence of the stretch says after its comma in the post, and keeps the whole sentence in the story", () => {
    const post = render(archetypeCard("post"));
    expect(screen.queryByText(/這段期間兩個平台都有資料/)).toBeNull();
    post.unmount();
    render(archetypeCard("story"));
    expect(byWholeText("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。")).toBeInTheDocument();
  });

  it("keeps a sentence of the stretch that has no comma as it is in the post", () => {
    const whole = render(archetypeCard("post", year((doc) => { doc.archetype!.window.from = doc.period.from; })));
    expect(byWholeText("看的是這一年所有的直播。")).toBeInTheDocument();
    whole.unmount();
    render(archetypeCard("post", year((doc) => { doc.coverage.twitch = null; })));
    expect(byWholeText("看的是 10/1 到 12/31 的直播。")).toBeInTheDocument();
  });

  it("puts the weekly average on the line of the name of its panel in the post, to save the line, and under the name in the others", () => {
    const sits = (mode: "page" | "story" | "post") => {
      const { unmount } = render(archetypeCard(mode));
      const header = within(screen.getByTestId("cadence-panel")).getByText("節奏").parentElement!;
      const beside = header.contains(byWholeText("平均每週 4.1 場"));
      unmount();
      return beside;
    };
    expect([sits("page"), sits("story"), sits("post")]).toEqual([false, false, true]);
  });

  it("draws each panel as a panel of the night, 22 px round, with its small words in #CBD5E1 and never in #A5B4CB", () => {
    const { container } = render(archetypeCard("page"));
    for (const id of ["time-panel", "cadence-panel"]) expect(screen.getByTestId(id)).toHaveClass("rounded-[22px]", ...PANEL.split(" "));
    for (const id of ["time-panel", "cadence-panel"]) expect(screen.getByTestId(id).innerHTML).not.toContain("A5B4CB");
    expect(container.innerHTML).toContain("A5B4CB");
  });
});

describe("the badges card", () => {
  it("shows the headline and every badge with its name and what it was for", () => {
    render(badgesCard("page"));
    expect(screen.getByText("成就")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "拿到 6 個成就" })).toBeInTheDocument();
    const badges = screen.getAllByTestId("badge");
    expect(badges.map((badge) => within(badge).getByTestId("badge-name").textContent)).toEqual([
      "500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場",
    ]);
    expect(byWholeText("3/2 到 3/15 天天開台")).toBeInTheDocument();
    expect(byWholeText("這一年播了 512 小時")).toBeInTheDocument();
    expect(byWholeText("8/20 出道 3 週年那天有開台")).toBeInTheDocument();
    expect(byWholeText("11/24 是 timeline 上的第 500 場")).toBeInTheDocument();
  });

  it("keeps 「拿到 N 個成就」 whole in a headline that breaks as every headline does", () => {
    render(badgesCard("page"));
    const headline = screen.getByRole("heading", { name: "拿到 6 個成就" });
    expect(headline).toHaveClass(...HEADLINE.split(" "));
    expect(gluedIn(headline)).toEqual(["6 個"]);
  });

  it("lays six badges out in two columns, and seven or more in three, with the description a size smaller", () => {
    const two = render(badgesCard("page"));
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "2");
    expect(screen.getByTestId("badge-grid")).toHaveClass("grid-cols-2");
    const description = byWholeText("這一年播了 512 小時");
    expect(description).toHaveClass("text-[12.5px]");
    two.unmount();
    render(badgesCard("page", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })));
    expect(screen.getAllByTestId("badge")).toHaveLength(7);
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "3");
    expect(screen.getByTestId("badge-grid")).toHaveClass("grid-cols-3");
    expect(byWholeText("這一年播了 512 小時")).toHaveClass("text-[11px]");
    expect(byWholeText("最長一場 12.4 小時")).toHaveClass("text-[11px]");
  });

  it("marks each badge with the icon of its kind, from lucide, and never one that ranks", () => {
    const all: Badge[] = [
      { id: "hours", tier: 1, value: 512, from: null, to: null },
      { id: "activeDays", tier: 1, value: 168, from: null, to: null },
      { id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" },
      { id: "marathon", tier: 1, value: 744, from: null, to: null },
      { id: "karaoke", tier: 1, value: 62, from: null, to: null },
      { id: "dualPlatform", tier: 1, value: 20, from: null, to: null },
      { id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" },
      { id: "newYear", tier: 1, value: 1, from: null, to: null },
      { id: "debut", tier: 1, value: 1, from: "2026-06-01", to: "2026-06-01" },
      { id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" },
      { id: "lifetimeHours", tier: 2, value: 1000, from: "2026-08-03", to: "2026-08-03" },
    ];
    const { container } = render(badgesCard("page", year((doc) => { doc.badges = all; })));
    const icons = screen.getAllByTestId("badge").map((badge) => badge.querySelector("[data-icon]")?.getAttribute("data-icon"));
    expect(icons).toEqual(["Clock", "CalendarCheck", "Flame", "Hourglass", "Mic", "MonitorSmartphone", "Cake", "PartyPopper", "Sparkles", "Radio", "Timer"]);
    for (const icon of container.querySelectorAll("[data-icon]")) {
      expect(["Trophy", "Medal", "Crown", "Award"]).not.toContain(icon.getAttribute("data-icon"));
      expect(icon.closest("[aria-hidden='true']") ?? icon).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("links the footer's 統計方式 to the badges' part of the page that says how each is earned", () => {
    render(badgesCard("page"));
    const link = screen.getByRole("link", { name: "統計方式" });
    expect(link).toHaveAttribute("href", "/recap/about#badges");
    expect(link.parentElement?.textContent).toBe("每個成就怎麼拿，統計方式裡有寫。");
  });

  it("balances the names and the descriptions, and keeps every number with its unit", () => {
    render(badgesCard("page"));
    const name = screen.getAllByTestId("badge-name")[1]!;
    expect(name).toHaveClass(...HEADLINE.split(" "));
    expect(gluedIn(name)).toEqual(["150 天"]);
    const description = byWholeText("3/2 到 3/15 天天開台");
    expect(description).toHaveClass("text-balance");
    // 「3/2 到」 is a pair too: a number, the space and the character after it, and a date is one number (Ruling R35).
    expect(gluedIn(description)).toEqual(["3/2 到", "3/15 天"]);
  });

  it("draws each badge as a panel of the night, 20 px round, in a grid with 10 px between its cells", () => {
    render(badgesCard("page"));
    expect(screen.getByTestId("badge-grid")).toHaveClass("gap-2.5");
    for (const badge of screen.getAllByTestId("badge")) expect(badge).toHaveClass("rounded-[20px]", ...PANEL.split(" "));
  });

  it("draws the story image with every badge's description, and no footer", () => {
    const { container } = render(badgesCard("story"));
    expect(screen.getByRole("heading", { name: "拿到 6 個成就" })).toHaveClass("text-[32px]");
    expect(screen.getAllByTestId("badge")).toHaveLength(6);
    expect(byWholeText("3/2 到 3/15 天天開台")).toBeInTheDocument();
    expect(screen.queryByText(/統計方式/)).toBeNull();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  // Three to a row, a cell is 101 px wide and its description takes two or three lines of 11 px: eleven badges are four rows of cells
  // that are 103 to 135 px high, which is 590 px against the 506 px that the body of a story has. So from seven badges, which are
  // three to a row, the story keeps the icon and the name of each badge, and the description stays on the page.
  it("draws the story image of seven or more badges, which are three to a row, with the icon and the name and no description", () => {
    const seven = year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); });
    const { container } = render(badgesCard("story", seven));
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "3");
    expect(screen.getAllByTestId("badge")).toHaveLength(7);
    expect(screen.getAllByTestId("badge-name").map((name) => name.textContent)).toContain("12 小時耐久");
    expect(container.querySelectorAll("[data-icon]")).toHaveLength(7);
    expect(screen.queryByText(/這一年播了/)).toBeNull();
    expect(screen.queryByText(/天天開台/)).toBeNull();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("keeps the descriptions in the story image of six badges or fewer, which are two to a row", () => {
    const { container } = render(badgesCard("story"));
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "2");
    expect(byWholeText("這一年播了 512 小時")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-icon]")).toHaveLength(6);
  });

  // The post's names are chips in the same three columns, 79 px inside a cell of 101 with its border and 10 px sides, and 「累計 1,000 場」
  // is 81 px in WebKit, which does not break the 「1,000 場」 of its glued pair. With 8 px sides, like the cells of the page, it is 83.
  it("gives the chips of the post the 8 px sides of the cells of three columns", () => {
    render(badgesCard("post", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })));
    for (const badge of screen.getAllByTestId("badge")) {
      expect(badge).toHaveClass("px-2");
      expect(badge).not.toHaveClass("px-2.5");
    }
  });

  it("draws the post image with the names of the badges only, and a headline of one line", () => {
    const { container } = render(badgesCard("post"));
    expect(screen.getByRole("heading", { name: "拿到 6 個成就" })).toHaveClass("whitespace-nowrap", "text-[24px]");
    expect(screen.getAllByTestId("badge-name").map((name) => name.textContent)).toEqual([
      "500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場",
    ]);
    expect(screen.queryByText(/這一年播了/)).toBeNull();
    expect(screen.queryByText(/天天開台/)).toBeNull();
    expect(container.querySelectorAll("[data-icon]")).toHaveLength(0);
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("draws the post image of seven badges in three columns too", () => {
    render(badgesCard("post", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })));
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "3");
    expect(screen.getAllByTestId("badge-name").map((name) => name.textContent)).toContain("12 小時耐久");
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
      case "series": return [...base, ["no shows", year((doc) => { doc.content!.series = []; })], ["no categories", year((doc) => { doc.content!.twitchCategories = []; })]];
      case "platforms": return [...base, ["both", year((doc) => { doc.platforms!.bothMinutes = 600; })]];
      case "milestones": return [...base, ["debut", year((doc) => { doc.milestones = [{ type: "debut", date: "2026-06-01", years: 0, stream: null }]; })]];
      case "archetype": return [...base, ["allday", year((doc) => { doc.archetype!.time = "allday"; doc.archetype!.flavor = "karaoke"; })]];
      default: return [...base, ["seven", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })]];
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
      // A sentence that the post cuts short after its first clause (the stretch of the type, 「…的直播，這段期間…」 to 「…的直播。」) shows
      // less than the story's whole sentence: its words are the story's, and its period closes the clause.
      const lessThanStory = (text: string) => story!.includes(text) || (text.endsWith("。") && story!.some((other) => other.startsWith(text.slice(0, -1))));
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

  // An image of a card is captured from a stage off the screen, where a picture that waits to come near it is never asked for.
  it.each(Object.keys(CARDS))("draws no picture in the %s card, which a share image would have to wait for", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("img, picture, video, canvas, iframe")).toHaveLength(0);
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
  // wrap is one line already. What a browser then makes of the lines is measured in the task's report, which jsdom cannot do.
  it.each(Object.keys(CARDS))("balances every headline and short line of the %s card", (id) => {
    const isPlainText = (element: Element) =>
      Boolean(element.textContent?.trim()) && [...element.children].every((child) => child.matches("span.whitespace-pre") && child.children.length === 0);
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const loose = [...container.querySelectorAll("h1, h2, p, figcaption")].filter(
          (element) => isPlainText(element) && !element.matches(".text-balance, .whitespace-nowrap, .text-pretty"),
        );
        expect(loose.map((element) => element.textContent)).toEqual([]);
        unmount();
      }
    }
  });

  it.each(Object.keys(CARDS))("sets the headline of the %s card as every headline is set", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { unmount } = render(CARDS[id]!(ctx, mode));
        expect(screen.getByRole("heading", { level: 2 })).toHaveClass(...HEADLINE.split(" "), "font-black", "leading-[1.25]");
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

  // UI §11.3: #A5B4CB is for the night itself, 4.86 at the worst, and 4.11 on a panel, which is under 4.5.
  it.each(Object.keys(CARDS))("never sets a word of the %s card in #A5B4CB inside a panel", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const inPanel = [...container.querySelectorAll("[class*='A5B4CB']")].filter((element) => element.closest(`[class*="${PANEL}"]`));
        expect(inPanel.map((element) => element.textContent)).toEqual([]);
        unmount();
      }
    }
  });

  // UI §13: a link reaches 44 px with the padding that a negative margin takes back.
  it.each(["milestones", "archetype", "badges"])("makes every link of the %s page 44 px high", (id) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.className).toMatch(/-my-3/);
    for (const link of links) expect(link.className).toMatch(/py-3/);
  });

  // A link of 12 px words is 16 px high (measured in Chromium), so 12 px of padding above and below makes a link of 40 px and 14 px makes
  // 44. The padding above and below an inline link is no part of the line, so this moves nothing. A padding at its sides would: it is
  // room inside the sentence, a gap on each side of 「統計方式」 (the review of Task 14, M-4), so the link has none.
  it.each(["archetype", "badges"])("gives the footer link of the %s page 14 px of padding above and below, for 44 px, and none at its sides", (id) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveClass("py-3.5", "-my-3.5");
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

  it("holds a number of the name to its unit with a no-break space, in the one piece of text that a clamp needs", () => {
    render(collector("page", named("星見ミナ 2 號機 / Mina Unit 2")));
    const name = screen.getByTestId("summary-name");
    expect(name.childElementCount).toBe(0);
    expect(name.textContent).toBe("星見ミナ 2\u00a0號機\u00a0/ Mina Unit 2");
    // The label of the heading and the title are the plain words.
    expect(screen.getByRole("heading")).toHaveAttribute("aria-label", "星見ミナ 2 號機 / Mina Unit 2的 2026 年 11 月");
    expect(name).toHaveAttribute("title", "星見ミナ 2 號機 / Mina Unit 2");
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
    expect(frame.className).toContain("linear-gradient(140deg,var(--recap-line)_0%,var(--recap-accent)_28%,var(--recap-light)_52%,#FDE68A_74%,var(--recap-line)_100%)");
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
    expect(screen.getByRole("heading", { name: "出道 3 週年" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "看這一場" })).toHaveLength(2);
    card.unmount();
    card = drawn("archetype");
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "統計方式" })).toHaveAttribute("href", "/recap/about#archetype");
    card.unmount();
    drawn("badges");
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "2");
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
