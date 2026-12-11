import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { LongestCard } from "@/app/components/recap/cards/LongestCard";
import { NightCard } from "@/app/components/recap/cards/NightCard";
import { PANEL, PANEL_PILL } from "@/app/components/recap/cards/panel";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { StampBookCard } from "@/app/components/recap/cards/StampBookCard";
import { STAMP_MS, bookRowDelays } from "@/app/components/recap/motion";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { longestView, nightView, rhythmView, stampBookView } from "@/lib/recap/views/time";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, recapIndex, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles, stubBrowser } from "./card-helpers";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The rhythm card and the stamp book (spec §8.2, §8.3, UI §6.3, §13), and the time cards together, each in the three modes of UI §7.4: the page, and the
// story and post images, which show no tip, no table and no link. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's
// 2026 and her 2026-11. jsdom lays nothing out, so what a browser does with these classes (the bars, the balanced lines, the glued numbers) is shown in the task's
// screenshots and measurements, not here. The stamp card's tests are in cards-stamps.test.tsx, the longest stream's and the late night's in
// cards-records.test.tsx.

const MODES: CardMode[] = ["page", "story", "post"];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop, a state update outside act().
  expect(errors).toEqual([]);
});

/** The glued parts of an element: the numbers that NoBreakUnits holds to their units. */
const gluedIn = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

const rhythmCard = (mode: CardMode, ctx = recapContext()) => <RhythmCard view={rhythmView(ctx)} mode={mode} />;
const bookCard = (mode: CardMode, ctx = recapContext()) => <StampBookCard view={stampBookView(ctx)} mode={mode} />;
const longestCard = (mode: CardMode, ctx = recapContext()) => <LongestCard view={longestView(ctx)} mode={mode} />;
const nightCard = (mode: CardMode, ctx = recapContext()) => <NightCard view={nightView(ctx)!} mode={mode} />;

// The rhythm card (spec §8.2, §11, §13, §14) is the hour the VTuber goes live, set large under a lead that says who, an alarm clock whose hands
// show that hour with a moon or a sun beside it, and a white panel with a bar for each hour of the day. It lies on the soft surface, in the roles
// of the VTuber's palette, which a test can only read as the classes that name them: what the colours come to is shown in the task's
// screenshots, with the palettes of the trial deck.
describe("the rhythm card", () => {
  /** The year with `byHour` for the minutes of the 24 hours. */
  function withHours(byHour: number[]) {
    const doc = yearDocument();
    doc.rhythm!.byHour = byHour;
    return recapContext(doc);
  }
  /** The year whose busiest hour, by a long way, is `hour`. */
  const peakAt = (hour: number) => withHours(Array.from({ length: 24 }, (_, at) => (at === hour ? 6000 : 600)));
  /** The year whose typical start, which 29% of its sessions share, is `time`. */
  function startingAt(time: string) {
    const doc = yearDocument();
    doc.rhythm!.typicalStart.time = time;
    return recapContext(doc);
  }
  /** The hours of the year that have a stream, and so a bar. */
  const DRAWN = [0, 1, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23];
  const fillOf = (hour: number) => screen.getByTestId(`hour-bar-${hour}`).firstElementChild as HTMLElement;
  const heightOf = (hour: number) => parseFloat(fillOf(hour).style.height);

  // Spec §8.2, §12: the lead says who at 18 px, and the time is set large at 40 px, balanced; the heading is still named by the sentence that a
  // share says, and the deck names the card, so the card does not print its label.
  it("leads with who and sets the start time large, and keeps the sentence for sharing", () => {
    render(rhythmCard("page"));
    const lead = byWholeText("2026 年，汐月ミナ最常在");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["2026 年"]);
    const heading = screen.getByRole("heading", { level: 2, name: "最常在晚上 9 點開台" });
    expect(heading.textContent).toBe("晚上 9 點開台");
    expect(heading).toHaveClass("text-[40px]", ...HEADLINE.split(" "));
    expect(gluedIn(heading)).toEqual(["9 點"]);
    expect(lead.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const weekday = byWholeText("週四開得最勤，這一年開了 33 場。");
    expect(weekday).toHaveClass("text-[15px]", "text-balance", "break-keep");
    expect(gluedIn(weekday)).toEqual(["一年", "33 場"]);
    expect(screen.queryByText("作息")).toBeNull();
  });

  // Spec §8.2, §14: the hands point at the time of the headline, and the moon is beside the clock from 18:00 until 05:00, the sun the rest of the day.
  it("sets the clock to the headline's time, with a moon from 6 pm to 5 am and a sun otherwise", () => {
    const nine = render(rhythmCard("page"));
    const clock = screen.getByRole("img", { name: "鬧鐘指著晚上 9 點" });
    expect(clock).toHaveClass("h-[140px]", "w-[132px]");
    // 21:00: the hour hand on the 9, three quarters of a turn from the 12, and the minute hand on the 12.
    expect(within(clock).getByTestId("clock-hour-hand")).toHaveAttribute("transform", "rotate(270 66 74)");
    expect(within(clock).getByTestId("clock-minute-hand")).toHaveAttribute("transform", "rotate(0 66 74)");
    const moon = screen.getByTestId("rhythm-moon");
    expect(moon).toHaveClass("fill-[#FDE68A]");
    expect(moon).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByTestId("rhythm-sun")).toBeNull();
    nine.unmount();
    // 21:30: the hour hand halfway from the 9 to the 10, and the minute hand on the 6.
    const half = render(rhythmCard("page", startingAt("21:30")));
    const halfPast = screen.getByRole("img", { name: "鬧鐘指著晚上 9 點半" });
    expect(within(halfPast).getByTestId("clock-hour-hand")).toHaveAttribute("transform", "rotate(285 66 74)");
    expect(within(halfPast).getByTestId("clock-minute-hand")).toHaveAttribute("transform", "rotate(180 66 74)");
    half.unmount();
    // At the edges of the night: 18:00 and 04:30 are in it, 05:00 and 17:30 are not.
    for (const [time, sky] of [["18:00", "moon"], ["04:30", "moon"], ["05:00", "sun"], ["17:30", "sun"]] as const) {
      const { unmount } = render(rhythmCard("page", startingAt(time)));
      expect(screen.getByTestId(`rhythm-${sky}`), time).toHaveAttribute("aria-hidden", "true");
      expect(screen.queryByTestId(sky === "moon" ? "rhythm-sun" : "rhythm-moon"), time).toBeNull();
      unmount();
    }
    render(rhythmCard("page", startingAt("17:30")));
    expect(screen.getByTestId("rhythm-sun")).toHaveClass("fill-[#FBBF24]");
    expect(within(screen.getByRole("img", { name: "鬧鐘指著下午 5 點半" })).getByTestId("clock-hour-hand")).toHaveAttribute("transform", "rotate(165 66 74)");
  });

  // Spec §8.2, §14: the mockup's clock, in the palette's roles: the ring of the base round a white face with ticks of the line, the sticker yellow's
  // bells outlined in the ink, and legs and hands of the ink round a centre of the accent.
  it("draws the clock as the mockup does, in the palette's roles and the sticker yellow", () => {
    render(rhythmCard("page"));
    const clock = screen.getByRole("img", { name: "鬧鐘指著晚上 9 點" });
    expect(within(clock).getByTestId("clock-ring")).toHaveClass("fill-recap-base");
    expect(within(clock).getByTestId("clock-face")).toHaveClass("fill-white");
    const ticks = within(clock).getByTestId("clock-ticks");
    expect(ticks).toHaveClass("stroke-recap-line");
    expect(ticks.querySelectorAll("line")).toHaveLength(12);
    const bells = within(clock).getAllByTestId("clock-bell");
    expect(bells).toHaveLength(2);
    for (const bell of bells) expect(bell).toHaveClass("fill-[#FDE68A]", "stroke-recap-ink");
    const legs = within(clock).getAllByTestId("clock-leg");
    expect(legs).toHaveLength(2);
    for (const leg of legs) expect(leg).toHaveClass("stroke-recap-ink");
    for (const hand of ["clock-hour-hand", "clock-minute-hand"]) expect(within(clock).getByTestId(hand)).toHaveClass("stroke-recap-ink");
    expect(within(clock).getByTestId("clock-centre")).toHaveClass("fill-recap-accent", "stroke-recap-ink");
  });

  // The edge year's typical start is the start of 12% of its sessions, under the 20% that the headline needs (decision 8).
  it("falls back to the busiest hour, 「晚上 10 點播」, when the starts are scattered", () => {
    render(rhythmCard("page", recapContext(yearEdgeDocument())));
    expect(byWholeText("2026 年，汐月ミナ最常在")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 2, name: "最常在晚上 10 點播" });
    expect(heading.textContent).toBe("晚上 10 點播");
    expect(gluedIn(heading)).toEqual(["10 點"]);
    const clock = screen.getByRole("img", { name: "鬧鐘指著晚上 10 點" });
    expect(within(clock).getByTestId("clock-hour-hand")).toHaveAttribute("transform", "rotate(300 66 74)");
    expect(within(clock).getByTestId("clock-minute-hand")).toHaveAttribute("transform", "rotate(0 66 74)");
    expect(screen.getByTestId("rhythm-moon")).toBeInTheDocument();
  });

  // Spec §8.2, §13: one bar for each hour, from one baseline, 4 px round at the top and 2 px apart, as tall as its minutes are to the busiest hour's.
  it("draws the busiest hour in ink with its note, the rest in the bar colour, and nothing for an hour with no stream", () => {
    render(rhythmCard("page"));
    const panel = screen.getByTestId("rhythm-panel");
    expect(panel).toHaveClass("rounded-[18px]", "border-2", "border-recap-line", "bg-white");
    const note = within(panel).getByTestId("peak-label");
    expect(note.textContent).toBe("晚上 10 點播最多");
    expect(note).toHaveClass("rounded-full", "bg-recap-ink", "text-white", "text-[13px]", "whitespace-nowrap");
    expect(gluedIn(note)).toEqual(["10 點"]);
    // It says what the bars do not, so a screen reader reads it.
    expect(note.closest("[aria-hidden='true']")).toBeNull();
    expect(screen.getAllByTestId(/^hour-bar-/).map((bar) => bar.getAttribute("data-testid"))).toEqual(DRAWN.map((hour) => `hour-bar-${hour}`));
    // Each bar is in the column of its hour, so an hour with no stream leaves its place empty.
    expect(screen.getByTestId("hour-bar-0").style.gridColumn).toMatch(/^1\b/);
    expect(screen.getByTestId("hour-bar-13").style.gridColumn).toMatch(/^14\b/);
    expect(screen.getByTestId("hour-bar-23").style.gridColumn).toMatch(/^24\b/);
    expect(screen.getByTestId("hour-bar-22").parentElement).toHaveClass("grid", "grid-cols-[repeat(24,minmax(0,1fr))]", "items-end", "gap-x-0.5");
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("border-b-[1.5px]", "border-recap-line");
    for (const hour of DRAWN) {
      expect(fillOf(hour), String(hour)).toHaveClass("rounded-t-[4px]", hour === 22 ? "bg-recap-ink" : "bg-recap-bar");
      expect(fillOf(hour), String(hour)).not.toHaveClass(hour === 22 ? "bg-recap-bar" : "bg-recap-ink");
    }
    expect(heightOf(22)).toBe(100);
    expect(heightOf(21) / heightOf(22)).toBeCloseTo(5400 / 6120, 2);
    expect(heightOf(1) / heightOf(22)).toBeCloseTo(600 / 6120, 2);
    // The axis names the day's start, each quarter of it and its end in the number font, each under its hour, the ends at the chart's ends.
    const ticks = [...screen.getByTestId("rhythm-axis").querySelectorAll<HTMLElement>("[data-tick]")];
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0", "6", "12", "18", "24"]);
    expect(ticks.map((tick) => tick.style.left)).toEqual(["0%", "25%", "50%", "75%", "100%"]);
    // Spec §12: a small number is a label, in the number font at 800 (`recap-num-label`), and only a big one is 900 (`recap-num`).
    for (const tick of ticks) {
      expect(tick).toHaveClass("recap-num-label", "text-[12px]", "text-recap-strong", "whitespace-nowrap");
      expect(tick).not.toHaveClass("recap-num");
    }
    expect(ticks[0]).not.toHaveClass("-translate-x-1/2");
    expect(ticks[0]).not.toHaveClass("-translate-x-full");
    expect(ticks[2]).toHaveClass("-translate-x-1/2");
    expect(ticks[4]).toHaveClass("-translate-x-full");
    expect(screen.getByText(/^每個小時播了多久（台北時間）/)).toHaveClass("text-[12px]", "text-recap-strong", "text-balance", "break-keep");
  });

  it("never lets a very short hour vanish", () => {
    render(rhythmCard("page", withHours(Array.from({ length: 24 }, (_, hour) => (hour === 3 ? 1 : hour === 22 ? 6000 : 0)))));
    expect(fillOf(3)).toHaveClass("min-h-[2px]");
  });

  // The note is about 120 px wide. Over the six hours at either end of the chart it would stick out of the panel at 320 px, where the chart is
  // 248 px wide, so there it is held to the nearer end of the chart, which still puts it over its bar.
  it.each([[6, "27.08%", "清晨 6 點"], [12, "52.08%", "中午 12 點"], [17, "72.92%", "下午 5 點"]])(
    "centers the note over the busiest bar at hour %i, where it has room on both sides",
    (hour, left, spoken) => {
      render(rhythmCard("page", peakAt(hour)));
      const note = screen.getByTestId("peak-label");
      expect(note.textContent).toBe(`${spoken}播最多`);
      expect(note.style.left).toBe(left);
      expect(note).toHaveClass("-translate-x-1/2");
    },
  );

  it.each([0, 3, 5])("holds the note to the left end of the chart for a busiest bar at hour %i, so that it stays in the panel", (hour) => {
    render(rhythmCard("page", peakAt(hour)));
    const note = screen.getByTestId("peak-label");
    expect(note).toHaveClass("left-0");
    expect(note).not.toHaveClass("-translate-x-1/2");
  });

  it.each([18, 20, 23])("holds the note to the right end of the chart for a busiest bar at hour %i, so that it stays in the panel", (hour) => {
    render(rhythmCard("page", peakAt(hour)));
    const note = screen.getByTestId("peak-label");
    expect(note).toHaveClass("right-0");
    expect(note).not.toHaveClass("-translate-x-1/2");
  });

  // Spec §8.2, §13, UI §6.3: the page keeps what a tap on a bar shows, and the numbers are in a table for a screen reader, in a block that
  // `sr-only` can hold to 1 px, which a table cannot be.
  it("keeps each hour's tip on the page and every hour in a wrapped table for a screen reader", () => {
    render(rhythmCard("page"));
    const tip = screen.getByTestId("chart-tip");
    expect(tip).toBeEmptyDOMElement();
    fireEvent.click(screen.getByTestId("hour-bar-1"));
    expect(tip).toHaveTextContent("01:00–02:00：10 小時");
    fireEvent.click(screen.getByTestId("hour-bar-22"));
    expect(tip).toHaveTextContent("22:00–23:00：102 小時");
    expect(gluedIn(byWholeText("22:00–23:00：102 小時"))).toEqual(["102 小時"]);
    expect(screen.getByText("每個小時播了多久（台北時間），點長條看數字")).toBeInTheDocument();
    for (const drawn of [screen.getByTestId("hour-bar-22"), screen.getByTestId("rhythm-axis"), tip]) {
      expect(drawn.closest("[aria-hidden='true']")).not.toBeNull();
    }
    const table = screen.getByRole("table", { name: "每個小時播了多久" });
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table.closest("[aria-hidden='true']")).toBeNull();
    expect(within(table).getAllByRole("row")).toHaveLength(25);
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["整點", "播了多久"]);
    const busiest = within(table).getByRole("row", { name: "22:00 102 小時" });
    expect(within(busiest).getByRole("rowheader")).toHaveTextContent("22:00");
    expect(within(busiest).getByRole("cell")).toHaveTextContent("102 小時");
    // An hour with no stream is in the table though it is not drawn.
    expect(within(table).getByRole("row", { name: "05:00 0 小時" })).toBeInTheDocument();
  });

  it("shows the number of the bar that is hovered, replaces it with the next, and clears it when the pointer leaves", async () => {
    render(rhythmCard("page"));
    const tip = screen.getByTestId("chart-tip");
    await userEvent.hover(screen.getByTestId("hour-bar-22"));
    expect(tip).toHaveTextContent("22:00–23:00：102 小時");
    await userEvent.hover(screen.getByTestId("hour-bar-21"));
    expect(tip).toHaveTextContent("21:00–22:00：90 小時");
    await userEvent.unhover(screen.getByTestId("hour-bar-21"));
    expect(tip).toBeEmptyDOMElement();
  });

  it("lets the keyboard reach the numbers: the chart takes the focus once, shows the busiest hour, and the arrow keys walk the drawn bars", async () => {
    render(rhythmCard("page"));
    const chart = screen.getByTestId("rhythm-chart");
    const tip = screen.getByTestId("chart-tip");
    expect(chart).toHaveAttribute("tabindex", "0");
    expect(chart).toHaveAttribute("role", "group");
    // A screen reader is sent to the table, which has every hour, rather than given the drawing a second time.
    expect(chart).toHaveAccessibleName("每個小時播了多久的長條圖，數字列在後面的表格");
    await userEvent.tab();
    expect(chart).toHaveFocus();
    expect(tip).toHaveTextContent("22:00–23:00：102 小時");
    await userEvent.keyboard("{ArrowLeft}");
    expect(tip).toHaveTextContent("21:00–22:00：90 小時");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(tip).toHaveTextContent(/^23:00–24:00：/);
    await userEvent.keyboard("{ArrowRight}"); // the last drawn bar stays the last
    expect(tip).toHaveTextContent(/^23:00–24:00：/);
    await userEvent.tab();
    expect(chart).not.toHaveFocus();
    expect(tip).toBeEmptyDOMElement();
  });

  it("starts the keys from the bar that was tapped last", async () => {
    render(rhythmCard("page"));
    fireEvent.click(screen.getByTestId("hour-bar-1"));
    await userEvent.tab();
    expect(screen.getByTestId("chart-tip")).toHaveTextContent("01:00–02:00：10 小時");
    await userEvent.keyboard("{ArrowRight}"); // hours 2 to 12 have no bar
    expect(screen.getByTestId("chart-tip")).toHaveTextContent(/^13:00–14:00：/);
  });

  it("takes the left and right keys for itself and leaves every other key to the deck", () => {
    render(rhythmCard("page"));
    const chart = screen.getByTestId("rhythm-chart");
    fireEvent.focus(chart);
    expect(fireEvent.keyDown(chart, { key: "ArrowRight" })).toBe(false);
    expect(fireEvent.keyDown(chart, { key: "ArrowLeft" })).toBe(false);
    for (const key of ["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"]) {
      expect(fireEvent.keyDown(chart, { key })).toBe(true);
    }
  });

  it("sets the tip above the panel, as a balanced line that keeps its place while it is empty", () => {
    render(rhythmCard("page"));
    const tip = screen.getByTestId("chart-tip");
    expect(tip).toHaveClass("min-h-[18px]", "text-balance");
    expect(tip.compareDocumentPosition(screen.getByTestId("rhythm-panel")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("leaves the weekday sentence out when three days or more are the busiest", () => {
    const doc = yearDocument();
    doc.rhythm!.byWeekday = [30, 30, 30, 10, 10, 10, 10];
    render(rhythmCard("page", recapContext(doc)));
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(screen.queryByText(/開得最勤/)).toBeNull();
  });

  // A name is set as release 1 sets it (CoverCard, StampsCard, SummaryCard, the frame's landscape). The lead carries the name, and every name that is
  // published is set whole, up to the longest (NAME_22). A name of up to 7 full-width characters, the fixture's, is set as the mockup has it in
  // every mode. A wider one is a step smaller in a post, 14 px for 15, as the cover's name is: at 15 px the lead of NAME_22 is 321 px on one line,
  // and a post has 320 (measured in Chromium). Only a name beyond the longest cuts the lead: to two lines on the page and in a story, and to one in a
  // post, whose frame gives such a name a second line as well. The cut lead holds nothing but text, which is what an image draws the 「…」 of a clamp
  // on, and the whole lead is in its `title`, a plain string. To make room for the frame's second line, a post brings the clock and the panel a
  // little closer, and keeps the size of both the clock and the chart.
  it.each(MODES)("sets the lead a step smaller in a post for a long name, and cuts it only for a name beyond the longest that is published, in the %s", (mode) => {
    const named = (name: string) => {
      const doc = yearDocument();
      doc.channel.displayName = name;
      return recapContext(doc);
    };
    const clock = () => screen.getByRole("img", { name: "鬧鐘指著晚上 9 點" });
    const sizes = { page: ["h-[140px]", "h-[80px]"], story: ["h-[140px]", "h-[80px]"], post: ["h-[102px]", "h-[56px]"] }[mode];
    const room = { page: ["mt-3", "mt-1"], story: ["mt-3", "mt-3.5"], post: ["mt-2", "mt-2.5"] }[mode];
    // The lead's size for the fixture's name, and for a wider one.
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(rhythmCard(mode, named(name)));
      const lead = screen.getByTestId("rhythm-lead");
      expect(lead, name).toHaveClass(size);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      expect(lead.textContent, name).toBe(`2026 年，${name}最常在`);
      expect(gluedIn(lead), name).toContain("2026 年");
      expect(clock().parentElement, name).toHaveClass(room[0]!);
      expect(screen.getByTestId("rhythm-panel"), name).toHaveClass(room[1]!);
      unmount();
    }
    render(rhythmCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("rhythm-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead.className.match(/text-\[\d+px\]/g)).toEqual([long]);
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}最常在`);
    expect(lead.childElementCount).toBe(0);
    // The number is held to its unit, and the space before the slash is a no-break space, in the text itself (glueUnits).
    expect(lead.textContent).toBe(`2026\u00a0年，${NAME_BEYOND.replace(" /", "\u00a0/")}最常在`);
    expect(clock()).toHaveClass(sizes[0]!);
    expect(screen.getByTestId("rhythm-chart")).toHaveClass(sizes[1]!);
    const closer = mode === "post" ? ["mt-0.5", "mt-1.5"] : room;
    expect(clock().parentElement).toHaveClass(closer[0]!);
    expect(screen.getByTestId("rhythm-panel")).toHaveClass(closer[1]!);
  });

  // UI §7.4: an image has no tip, no hint to tap, no table and nothing to focus or press; the story is the page's card otherwise.
  it("draws the story as the page is, without the tip, the hint to tap, the table and the focus", async () => {
    const { container } = render(rhythmCard("story"));
    expect(byWholeText("2026 年，汐月ミナ最常在")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "最常在晚上 9 點開台" })).toHaveClass("text-[40px]");
    expect(screen.getByRole("img", { name: "鬧鐘指著晚上 9 點" })).toHaveClass("h-[140px]", "w-[132px]");
    expect(byWholeText("晚上 10 點播最多")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^hour-bar-/)).toHaveLength(12);
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[80px]");
    expect(screen.getByText("每個小時播了多久（台北時間）")).toBeInTheDocument();
    expect(byWholeText("週四開得最勤，這一年開了 33 場。")).toBeInTheDocument();
    expect(screen.queryByText(/點長條看數字/)).toBeNull();
    expect(screen.queryByTestId("chart-tip")).toBeNull();
    expect(container.querySelector("table, .sr-only")).toBeNull();
    const chart = screen.getByTestId("rhythm-chart");
    expect(chart).not.toHaveAttribute("tabindex");
    expect(chart).not.toHaveAttribute("role");
    expect(chart).not.toHaveAttribute("aria-label");
    await userEvent.click(screen.getByTestId("hour-bar-22"));
    expect(container.textContent).not.toContain("22:00–23:00");
  });

  // Spec §11: a post has the headline on one line, a smaller clock and a shorter chart, and not the weekday sentence.
  it("drops the weekday line and shortens the chart in a post", () => {
    const page = render(rhythmCard("page"));
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[80px]");
    page.unmount();
    const { container } = render(rhythmCard("post"));
    expect(screen.queryByText(/開得最勤/)).toBeNull();
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[56px]");
    expect(screen.getByRole("img", { name: "鬧鐘指著晚上 9 點" })).toHaveClass("h-[102px]", "w-[96px]");
    expect(screen.getByRole("heading", { level: 2, name: "最常在晚上 9 點開台" })).toHaveClass("text-[30px]", "whitespace-nowrap");
    expect(byWholeText("2026 年，汐月ミナ最常在")).toBeInTheDocument();
    expect(byWholeText("晚上 10 點播最多")).toBeInTheDocument();
    expect(screen.getByText("每個小時播了多久（台北時間）")).toBeInTheDocument();
    expect(screen.getByTestId("rhythm-moon")).toBeInTheDocument();
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    // UI §7.4: as in a story, no hint to tap and no table for a screen reader.
    expect(screen.queryByText(/點長條看數字/)).toBeNull();
    expect(container.querySelector("table, .sr-only")).toBeNull();
  });

  // The colours of the card are the roles of the palette, whatever the palette. The only colours it writes itself are the fixed ones: the
  // sticker yellow of the bells and the moon, and the gold of the sun. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and
  // no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [recapContext(), startingAt("12:00")]) {
      const { container, unmount } = render(rhythmCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      unmount();
    }
  });

  it("is the card the deck draws for the rhythm, on the soft surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "rhythm")!;
    expect(surfaceOf(view)).toBe("soft");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("rhythm")).toHaveClass("text-surface-fg");
    expect(screen.getByTestId("rhythm-panel")).toBeInTheDocument();
  });
});

// The stamp book (spec §8.3, §10, §11, §13, §14) is what a year's calendar is in the deck: the lead and the days that were streamed, set large, the
// longest streak on a pill, and a collector's book with a title bar and a row of dots for each month, a dot for each day: the palette's bar colour for a
// day that was streamed, its pale dots for one that was not, and none for a day before the channel's coverage starts. The longest streak lies on a band
// of the accent and the busiest day has an amber ring, and the busiest day and the busiest month are said under the book. It lies on the light
// surface, in the roles of the VTuber's palette, which a test can only read as the classes that name them: what the colours come to is shown in the
// task's screenshots, with the palettes of the trial deck.
describe("the stamp book of a year", () => {
  const dayOf = (date: string) => screen.getByTestId(`day-${date}`);
  const dotsIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-testid^='day-']")];
  const rowsOf = () => screen.getAllByTestId("book-row");
  const bandsIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-testid='book-band']")];
  const named = (name: string) => {
    const doc = yearDocument();
    doc.channel.displayName = name;
    return recapContext(doc);
  };
  /** The year with this streak. */
  const withStreak = (days: number, from: string, to: string) => {
    const doc = yearDocument();
    doc.calendar!.streak = { days, from, to };
    return recapContext(doc);
  };
  /** The year moved to 2028, a leap year: the same days on the same dates, and 2/29 streamed for 120 minutes, with the period in the index. */
  const leapYear = () => {
    const doc = yearDocument();
    doc.period = { ...doc.period, id: "2028", from: "2028-01-01", to: "2028-12-31" };
    doc.coverage = { ...doc.coverage, youtube: { from: "2028-01-01" }, twitch: { from: "2028-01-01" } };
    doc.calendar!.dayMinutes.splice(31 + 28, 0, 120); // 2/29, after January's 31 days and February's first 28
    doc.calendar!.streak = { days: 14, from: "2028-03-02", to: "2028-03-15" };
    doc.records!.busiestDay = { ...doc.records!.busiestDay, date: "2028-08-15" };
    doc.totals.activeDays += 1;
    const index = recapIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2028", from: "2028-01-01", to: "2028-12-31" });
    return recapContext(doc, index);
  };

  // Spec §8.3, §12: the lead says who at 18 px, and the days are set large in the number font; the heading is named by the sentence that a
  // share says, and the deck names the card, so the card does not print its label.
  it("leads with who and sets the days large, with the unit beside them", () => {
    render(bookCard("page"));
    const lead = screen.getByTestId("book-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ有");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["2026 年"]);
    const heading = screen.getByRole("heading", { level: 2, name: "2026 年有 168 天開台" });
    expect(heading).toHaveClass("flex", "items-baseline");
    expect(within(heading).getByText("168")).toHaveClass("recap-num", "text-[76px]", "text-recap-strong", "tabular-nums");
    expect(within(heading).getByText("天開台")).toHaveClass("text-[30px]", "whitespace-nowrap");
    expect(lead.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("集點冊")).toBeNull();
  });

  // Spec §8.3: the book is white with a line of the palette round it, and its title bar is the palette's base, with the name and the year. Spec §12:
  // a small number is a label, in the number font at 800 (`recap-num-label`), and only a big one is 900.
  it("draws the book white, with a line of the palette round it, and a title bar in the palette's base", () => {
    render(bookCard("page"));
    const book = screen.getByRole("img", { name: "2026 年有 168 天開台" });
    expect(book).toBe(screen.getByTestId("book"));
    expect(book).toHaveClass("bg-white", "border-2", "border-recap-line", "overflow-hidden", "rounded-[18px]");
    const bar = screen.getByTestId("book-bar");
    expect(book).toContainElement(bar);
    expect(bar).toHaveClass("bg-recap-base", "text-recap-on-base");
    expect(within(bar).getByText("汐月ミナ 集點冊")).toHaveClass("text-[14px]");
    const year = within(bar).getByText("2026");
    expect(year).toHaveClass("recap-num-label", "text-[12px]", "whitespace-nowrap", "flex-none");
    expect(year).not.toHaveClass("recap-num");
  });

  it("lays the year out a month to a row, a dot to a day, from 1/1", () => {
    const { container } = render(bookCard("page"));
    const rows = rowsOf();
    expect(rows).toHaveLength(12);
    expect(rows.map((row) => within(row).getByTestId("book-label").textContent)).toEqual(Array.from({ length: 12 }, (_, index) => `${index + 1} 月`));
    expect(rows.map((row) => within(row).queryAllByTestId(/^day-/).length)).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(dotsIn(container)).toHaveLength(365);
    expect(dotsIn(container)[0]).toBe(dayOf("2026-01-01"));
    expect(dotsIn(container).at(-1)).toBe(dayOf("2026-12-31"));
    // Each day stands in the column of its date, after the column of the month's name: the 1st in the second, the 31st in the last.
    expect(dayOf("2026-01-01").style.gridColumn).toBe("2");
    expect(dayOf("2026-02-28").style.gridColumn).toBe("29");
    expect(dayOf("2026-12-31").style.gridColumn).toBe("32");
    expect(within(rows[1]!).queryByTestId("day-2026-02-29")).toBeNull();
    // A row is a grid of the month's name and 31 days, 12 px tall, and the rows are 3 px apart.
    for (const row of rows) expect(row).toHaveClass("grid", "grid-cols-[30px_repeat(31,minmax(0,1fr))]", "gap-x-[2.3px]", "h-[12px]", "items-center");
    expect(rows[0]!.parentElement).toHaveClass("flex", "flex-col", "gap-y-[3px]");
    // Spec §12: the month's name is a small number, in the strong colour at 11 px, on one line.
    const label = within(rows[0]!).getByTestId("book-label");
    expect(label).toHaveClass("recap-num-label", "text-[11px]", "text-recap-strong", "whitespace-nowrap");
    expect(label).not.toHaveClass("recap-num");
  });

  // A leap year has a 29th of February: its row has 29 days, 2/29 stands in the column of its date, the 30th, and March starts its own row after it.
  it("lays a leap year's February out in 29 days, and draws 2/29", () => {
    const { container } = render(bookCard("page", leapYear()));
    const rows = rowsOf();
    expect(rows.map((row) => within(row).queryAllByTestId(/^day-/).length)).toEqual([31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(dotsIn(container)).toHaveLength(366);
    expect(rows[1]).toContainElement(dayOf("2028-02-29"));
    expect(dayOf("2028-02-29")).toHaveAttribute("data-stamped", "true");
    expect(dayOf("2028-02-29")).toHaveClass("bg-recap-bar");
    expect(dayOf("2028-02-29").style.gridColumn).toBe("30");
    expect(within(rows[2]!).queryAllByTestId(/^day-/)[0]).toBe(dayOf("2028-03-01"));
    expect(dotsIn(container).at(-1)).toBe(dayOf("2028-12-31"));
    expect(screen.getByRole("heading", { name: "2028 年有 169 天開台" })).toBeInTheDocument();
    expect(within(screen.getByTestId("book-bar")).getByText("2028")).toBeInTheDocument();
  });

  // The controller's ruling on Task 5 (against the brief, which stamped in the base): the base is the 推し色 and is held to no contrast on white,
  // so a light palette's stamps read as the pale dots beside them (1.2:1 in bright and pastel). The bar is the role held to 3:1 on white
  // (palette.ts, `checkPalette`), which the rhythm card's bars use on their white panel. The month's 集點卡 keeps the base: its stamps carry the date.
  it("dots a day that was streamed in the palette's bar colour and one that was not in its pale dots, 7 px round", () => {
    render(bookCard("page"));
    for (const [date, stamped] of [["2026-01-01", true], ["2026-01-02", false], ["2026-08-15", true], ["2026-03-01", false]] as const) {
      const dot = dayOf(date);
      expect(dot, date).toHaveAttribute("data-stamped", String(stamped));
      expect(dot, date).toHaveClass("rounded-full", "aspect-square", "max-w-[7px]", stamped ? "bg-recap-bar" : "bg-[var(--recap-light-dots)]");
      expect(dot, date).not.toHaveClass(stamped ? "bg-[var(--recap-light-dots)]" : "bg-recap-bar");
      expect(dot, date).not.toHaveClass("bg-recap-base");
    }
    expect(screen.getAllByTestId(/^day-/).filter((dot) => dot.dataset.stamped === "true")).toHaveLength(168);
  });

  it("stamps in the bar colour in a share image too, a story's and a post's", () => {
    for (const mode of ["story", "post"] as const) {
      const { unmount } = render(bookCard(mode));
      expect(dayOf("2026-01-01"), mode).toHaveClass("bg-recap-bar");
      expect(dayOf("2026-01-02"), mode).toHaveClass("bg-[var(--recap-light-dots)]");
      for (const dot of screen.getAllByTestId(/^day-/)) expect(dot, mode).not.toHaveClass("bg-recap-base");
      unmount();
    }
  });

  it("bands the longest streak from 2 days and names it in a pill from 3", () => {
    const fourteen = render(bookCard("page"));
    const pill = screen.getByTestId("book-streak");
    expect(pill.textContent).toBe("3/2 到 3/15 連開 14 天");
    // The pill and the sentences under the book break only between words (the global constraint), as the rhythm card's lines do.
    expect(pill).toHaveClass("bg-recap-accent", "text-recap-ink", "rounded-full", "-rotate-2", "text-[15px]", "text-balance", "break-keep");
    expect(gluedIn(pill)).toEqual(["3/2 到", "3/15 連", "14 天"]);
    const bands = bandsIn(fourteen.container);
    expect(bands.map((band) => [band.dataset.from, band.dataset.to])).toEqual([["2026-03-02", "2026-03-15"]]);
    // The band lies in March's row, in the columns of its days, under the dots: 14 px tall over a row of 12, and 3 px past its first and last dot.
    expect(rowsOf()[2]).toContainElement(bands[0]!);
    expect(bands[0]!.style.gridColumn).toBe("3 / 17");
    expect(bands[0]).toHaveClass("bg-recap-accent", "rounded-full", "-my-px", "-mx-[3px]");
    expect(bands[0]!.parentElement).toHaveClass("absolute", "inset-0", "z-0", "grid", "grid-cols-[30px_repeat(31,minmax(0,1fr))]", "gap-x-[2.3px]");
    expect(bands[0]!.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(dayOf("2026-03-02")).toHaveClass("relative", "z-10");
    expect(screen.getAllByTestId(/^day-/).filter((dot) => dot.dataset.streak === "true").map((dot) => dot.dataset.testid)).toEqual(
      Array.from({ length: 14 }, (_, index) => `day-2026-03-${String(index + 2).padStart(2, "0")}`),
    );
    fourteen.unmount();
    // Three days are named on a pill; two are banded and not named; one is no streak.
    const three = render(bookCard("page", withStreak(3, "2026-04-06", "2026-04-08")));
    expect(screen.getByTestId("book-streak").textContent).toBe("4/6 到 4/8 連開 3 天");
    expect(bandsIn(three.container).map((band) => band.style.gridColumn)).toEqual(["7 / 10"]);
    three.unmount();
    const two = render(bookCard("page", withStreak(2, "2026-04-06", "2026-04-07")));
    expect(screen.queryByTestId("book-streak")).toBeNull();
    expect(screen.queryByText(/連開/)).toBeNull();
    expect(bandsIn(two.container).map((band) => [band.dataset.from, band.dataset.to])).toEqual([["2026-04-06", "2026-04-07"]]);
    two.unmount();
    const one = render(bookCard("page", withStreak(1, "2026-04-06", "2026-04-06")));
    expect(screen.queryByTestId("book-streak")).toBeNull();
    expect(bandsIn(one.container)).toEqual([]);
  });

  it("bands a streak that runs over a month's end in each of its rows", () => {
    const { container } = render(bookCard("page", withStreak(4, "2026-03-30", "2026-04-02")));
    const bands = bandsIn(container);
    expect(bands.map((band) => [band.dataset.from, band.dataset.to, band.style.gridColumn])).toEqual([
      ["2026-03-30", "2026-03-31", "31 / 33"],
      ["2026-04-01", "2026-04-02", "2 / 4"],
    ]);
    expect(rowsOf()[2]).toContainElement(bands[0]!);
    expect(rowsOf()[3]).toContainElement(bands[1]!);
  });

  it("rings the busiest day and says it, then the busiest month with Twitch's start under it", () => {
    const { container } = render(bookCard("page"));
    const rings = container.querySelectorAll<HTMLElement>("[data-testid='busiest-ring']");
    expect(rings).toHaveLength(1);
    const ring = rings[0]!;
    expect(dayOf("2026-08-15")).toHaveAttribute("data-busiest", "true");
    expect(dayOf("2026-08-15")).toContainElement(ring);
    // The mockup's ring: 2 px of amber, 1.5 px off the dot. It is inside the dot, so it lands with it.
    expect(ring).toHaveClass("absolute", "rounded-full", "border-2", "border-[#F59E0B]", "-inset-[3.5px]");
    expect(ring).toHaveAttribute("aria-hidden", "true");
    expect(ring.closest(".recap-stamp")).toBe(dayOf("2026-08-15"));
    const busiest = screen.getByTestId("book-busiest");
    expect(byWholeText("8/15 播最久，2 場加起來 13.2 小時", busiest)).toHaveClass("text-balance", "break-keep");
    expect(gluedIn(busiest)).toEqual(["8/15 播", "2 場", "13.2 小時"]);
    expect(busiest).toHaveClass("text-[14px]", "flex", "items-center");
    const mark = within(busiest).getByTestId("busiest-mark");
    expect(mark).toHaveClass("rounded-full", "border-[2.5px]", "border-[#F59E0B]", "flex-none");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    const month = byWholeText("10 月開得最多，有 22 場。");
    expect(month).toHaveClass("text-[14px]", "text-recap-strong", "text-balance", "break-keep");
    expect(gluedIn(month)).toEqual(["10 月", "22 場"]);
    const twitch = byWholeText("Twitch 從 10/1 起才算進來。");
    expect(twitch).toHaveClass("text-[14px]", "text-recap-strong", "text-balance", "break-keep");
    expect(gluedIn(twitch)).toEqual(["10/1 起"]);
    // Under the book, in this order.
    const order = [screen.getByTestId("book"), busiest, month, twitch];
    for (const [before, after] of order.slice(0, -1).map((element, index) => [element, order[index + 1]!] as const)) {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  // The busiest day may be one of the streak's: it is ringed and banded both, its dot above the band and the ring on its dot.
  it("rings the busiest day and bands it when it falls inside the streak", () => {
    const doc = yearDocument();
    doc.records!.busiestDay = { date: "2026-03-08", minutes: 300, sessions: 1 };
    const { container } = render(bookCard("page", recapContext(doc)));
    const day = dayOf("2026-03-08");
    expect(day).toHaveAttribute("data-busiest", "true");
    expect(day).toHaveAttribute("data-streak", "true");
    expect(day).toHaveClass("bg-recap-bar", "z-10");
    const rings = [...container.querySelectorAll<HTMLElement>("[data-testid='busiest-ring']")];
    expect(rings).toHaveLength(1);
    expect(day).toContainElement(rings[0]!);
    const bands = bandsIn(container);
    expect(bands.map((band) => [band.dataset.from, band.dataset.to])).toEqual([["2026-03-02", "2026-03-15"]]);
    expect(rowsOf()[2]).toContainElement(bands[0]!);
    expect(bands[0]!.parentElement).toHaveClass("z-0");
    // The day's column, the 9th (3/8, after the month's name), lies within the band's, from the 3rd up to the 17th.
    expect(day.style.gridColumn).toBe("9");
    expect(bands[0]!.style.gridColumn).toBe("3 / 17");
    expect(screen.getByTestId("book-busiest").textContent).toMatch(/^3\/8\s播最久/);
  });

  // Review Focus 1: the busiest day is `records.busiestDay`, so a year whose VTuber hid the records card has neither the ring nor the line. The rest
  // of the book is there, and the busiest month still is, with Twitch's start.
  it("leaves out the ring and the busiest line when the records card is hidden", () => {
    const { container } = render(bookCard("page", recapContext(yearEdgeDocument())));
    expect(container.querySelector("[data-testid='busiest-ring']")).toBeNull();
    expect(container.querySelector("[data-testid='busiest-mark']")).toBeNull();
    expect(screen.queryByTestId("book-busiest")).toBeNull();
    expect(screen.queryByText(/播最久/)).toBeNull();
    expect(screen.getAllByTestId(/^day-/).filter((dot) => dot.dataset.busiest === "true")).toEqual([]);
    expect(screen.getByRole("heading", { name: "2026 年有 157 天開台" })).toBeInTheDocument();
    expect(screen.getByTestId("book-streak").textContent).toBe("3/2 到 3/15 連開 14 天");
    expect(byWholeText("10 月開得最多，有 22 場。")).toBeInTheDocument();
    expect(byWholeText("Twitch 從 10/1 起才算進來。")).toBeInTheDocument();
  });

  // Review Focus 1: a day before `coverage.youtube.from` is one that nobody counted, so the book draws no dot for it, and does not draw it as a
  // day without a stream. The days after it stand in the columns of their dates all the same.
  it("draws no dot for a day before the channel's coverage starts", () => {
    const { container } = render(bookCard("page", recapContext(yearEdgeDocument())));
    const january = rowsOf()[0]!;
    expect(within(january).getByTestId("book-label").textContent).toBe("1 月");
    expect(within(january).queryAllByTestId(/^day-/)).toEqual([]);
    expect(screen.queryByTestId("day-2026-01-01")).toBeNull();
    expect(screen.queryByTestId("day-2026-01-31")).toBeNull();
    expect(dotsIn(container)).toHaveLength(365 - 31);
    expect(dayOf("2026-02-01")).toHaveAttribute("data-stamped", "false");
    expect(dayOf("2026-02-01")).toHaveClass("bg-[var(--recap-light-dots)]");
    expect(dayOf("2026-02-01").style.gridColumn).toBe("2");
    expect(rowsOf()).toHaveLength(12);
  });

  // Within a month as well: coverage that starts on 2/10 leaves 2/1 to 2/9 without a dot, and the days from 2/10 on stand under their dates, as the view
  // marks them (views-time.test.ts). The Worker covers a channel from its first stream, so none was counted before it: the days before have no minute.
  it("draws no dot before a coverage that starts within a month, and the days after it under their dates", () => {
    const doc = yearEdgeDocument();
    doc.coverage.youtube.from = "2026-02-10";
    doc.calendar!.dayMinutes.fill(0, 31, 40); // 2/1 to 2/9
    const { container } = render(bookCard("page", recapContext(doc)));
    const february = rowsOf()[1]!;
    expect(within(february).getByTestId("book-label").textContent).toBe("2 月");
    for (let date = 1; date <= 9; date++) expect(screen.queryByTestId(`day-2026-02-0${date}`), String(date)).toBeNull();
    const days = within(february).getAllByTestId(/^day-/);
    expect(days).toHaveLength(19);
    expect(days[0]).toBe(dayOf("2026-02-10"));
    expect(dayOf("2026-02-10")).toHaveAttribute("data-stamped", "false");
    expect(dayOf("2026-02-10").style.gridColumn).toBe("11");
    expect(dayOf("2026-02-11")).toHaveAttribute("data-stamped", "true");
    expect(dayOf("2026-02-11").style.gridColumn).toBe("12");
    expect(dayOf("2026-02-28").style.gridColumn).toBe("29");
    expect(dotsIn(container)).toHaveLength(365 - 31 - 9);
  });

  // Spec §10: on the page the book stamps a row at a time when it comes into view, 60 ms after the row before, and is done within 900 ms; an image
  // draws the final state.
  describe("the rows that are stamped one by one", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("stamps row by row 60 ms apart on the page, within 900 ms, and draws every row in a share image", () => {
      const browser = stubBrowser();
      const page = render(bookCard("page"));
      const root = page.container.querySelector("[data-motion]")!;
      expect(root).toBe(screen.getByTestId("stampbook"));
      expect(root).toHaveAttribute("data-motion", "pending");
      // Every dot of a row lands with its row, the stamped and the pale alike, and the month's name and the band are there from the start.
      const delays = bookRowDelays(12);
      rowsOf().forEach((row, index) => {
        const dots = within(row).getAllByTestId(/^day-/);
        for (const dot of dots) {
          expect(dot, row.textContent ?? "").toHaveClass("recap-stamp");
          expect(dot.style.animationDelay, `${index}`).toBe(`${delays[index]}ms`);
        }
        expect(within(row).getByTestId("book-label")).not.toHaveClass("recap-stamp");
      });
      expect(dayOf("2026-01-31").style.animationDelay).toBe("0ms");
      expect(dayOf("2026-02-01").style.animationDelay).toBe("60ms");
      expect(dayOf("2026-12-01").style.animationDelay).toBe("660ms");
      expect(660 + STAMP_MS).toBeLessThanOrEqual(900);
      for (const band of bandsIn(page.container)) expect(band.closest(".recap-stamp")).toBeNull();
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      page.unmount();
      // A share frame draws its own copy of the card, which is still: every row is there at once, whatever the page does.
      for (const mode of ["story", "post"] as const) {
        const frame = render(bookCard(mode));
        expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
        expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
        expect(dotsIn(frame.container)).toHaveLength(365);
        expect(rowsOf()).toHaveLength(12);
        frame.unmount();
      }
    });

    it("draws every row at once for a reader who asked for less motion", () => {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
      const { container } = render(bookCard("page"));
      expect(container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
      expect(dotsIn(container)).toHaveLength(365);
    });
  });

  // Spec §13: the book is one picture to a screen reader, named by the headline, and the numbers it does not draw, each month's streams and
  // hours, are in a table beside it, in a block that `sr-only` can hold to 1 px, which a table cannot be. Only the page has it.
  it("keeps each month's streams and hours for a screen reader, in a wrapped table", () => {
    render(bookCard("page"));
    const book = screen.getByRole("img", { name: "2026 年有 168 天開台" });
    const table = screen.getByRole("table", { name: "每個月開了幾場、播了多久" });
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table.parentElement!.tagName).toBe("DIV");
    expect(book).not.toContainElement(table);
    expect(table.closest("[aria-hidden='true']")).toBeNull();
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["月份", "場數", "播了多久"]);
    const october = within(table).getByRole("row", { name: "10 月 22 場 59 小時" });
    expect(within(october).getByRole("rowheader")).toHaveTextContent("10 月");
    expect(within(october).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["22 場", "59 小時"]);
    expect(within(table).getByRole("row", { name: "1 月 12 場 25 小時" })).toBeInTheDocument();
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(bookCard(mode));
      expect(container.querySelector("table, .sr-only"), mode).toBeNull();
      unmount();
    }
  });

  // The table is the months' numbers (`byMonth`), which the Worker writes for a year and leaves null for a month. A calendar without them has
  // nothing to read, so the card draws no table rather than a caption and headers over no rows.
  it("draws no table for a screen reader when the months have no numbers", () => {
    const doc = yearDocument();
    doc.calendar!.byMonth = null;
    const { container } = render(bookCard("page", recapContext(doc)));
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.querySelector(".sr-only")).toBeNull();
    expect(screen.getByRole("img", { name: "2026 年有 168 天開台" })).toBeInTheDocument();
    expect(rowsOf()).toHaveLength(12);
  });

  // A share image carries facts, not explanations, so the Twitch note is on the page alone. Spec §11: a post keeps the lead, the number and a
  // smaller book, and none of the sentences; the pill is not in its list either, as the month's stamp card has it.
  it("leaves the Twitch note off every share image, and every sentence off a post", () => {
    const story = render(bookCard("story"));
    expect(screen.getByTestId("book-lead").textContent).toBe("2026 年，汐月ミナ有");
    expect(screen.getByTestId("book-streak").textContent).toBe("3/2 到 3/15 連開 14 天");
    expect(byWholeText("8/15 播最久，2 場加起來 13.2 小時")).toBeInTheDocument();
    expect(byWholeText("10 月開得最多，有 22 場。")).toBeInTheDocument();
    expect(screen.queryByText(/Twitch/)).toBeNull();
    expect(story.container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    story.unmount();
    const post = render(bookCard("post"));
    expect(screen.getByTestId("book-lead").textContent).toBe("2026 年，汐月ミナ有");
    expect(screen.getByRole("heading", { name: "2026 年有 168 天開台" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "2026 年有 168 天開台" })).toBeInTheDocument();
    expect(dotsIn(post.container)).toHaveLength(365);
    for (const gone of [/Twitch/, /播最久/, /開得最多/, /連開/]) expect(screen.queryByText(gone)).toBeNull();
    expect(screen.queryByTestId("book-streak")).toBeNull();
    expect(screen.queryByTestId("book-busiest")).toBeNull();
    // Without the sentence there is no mark for it, but the book keeps its band and its ring.
    expect(post.container.querySelector("[data-testid='busiest-mark']")).toBeNull();
    expect(bandsIn(post.container)).toHaveLength(1);
    expect(post.container.querySelectorAll("[data-testid='busiest-ring']")).toHaveLength(1);
    expect(post.container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  // An image is drawn from a copy of its frame that is laid out in whole pixels: dots of 5.5 px came out 5 and 6 px wide in turn, and one of 6.02 px
  // came out 7 (measured in the task's images). The frames are of a fixed width, so their dots are whole pixels, and so is the room round the ring.
  it("draws the story as the page is, with dots of whole pixels, and the post smaller: the number, the rows and the dots", () => {
    /** The size in px that a class of the element gives its width: `w-[6px]`, or `max-w-[7px]` beside `w-full`. */
    const widthOf = (element: Element) => Number(/(?:^|\s)(?:max-)?w-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)![1]);
    const heightOf = (element: Element) => Number(/(?:^|\s)h-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)![1]);
    const page = render(bookCard("page"));
    expect(dayOf("2026-01-01")).toHaveClass("w-full", "max-w-[7px]");
    page.unmount();
    const story = render(bookCard("story"));
    expect(within(screen.getByRole("heading", { name: "2026 年有 168 天開台" })).getByText("168")).toHaveClass("text-[76px]");
    expect(heightOf(rowsOf()[0]!)).toBe(12);
    expect(dayOf("2026-01-01")).toHaveClass("w-[6px]");
    expect(dayOf("2026-01-01")).not.toHaveClass("w-full");
    expect(story.container.querySelector("[data-testid='busiest-ring']")).toHaveClass("-inset-[3px]");
    story.unmount();
    const post = render(bookCard("post"));
    expect(within(screen.getByRole("heading", { name: "2026 年有 168 天開台" })).getByText("168")).toHaveClass("text-[60px]");
    expect(heightOf(rowsOf()[0]!)).toBeLessThan(12);
    expect(widthOf(dayOf("2026-01-01"))).toBe(5);
    expect(rowsOf()[0]!.parentElement).toHaveClass("gap-y-[3px]");
    expect(post.container.querySelector("[data-testid='busiest-ring']")).toHaveClass("-inset-[3px]");
    // Every size of a dot, a row and the room between rows in an image is a whole number of pixels.
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(bookCard(mode));
      const looks = [...container.querySelectorAll("[data-testid^='day-'], [data-testid='book-row'], [data-testid='busiest-ring']")].map((element) => element.className).join(" ");
      expect(looks.match(/(?:^|\s)-?(?:w|h|max-w|inset|gap-y)-\[\d+\.\d+px\]/g), mode).toBeNull();
      unmount();
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(bookCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // A name is set as the rhythm card's lead and the month's stamp card's title bar set it (NameLead). Every name that is published is set whole,
  // up to the longest (NAME_22). A wider name than 7 full-width characters sets the post's lead a step smaller, 14 px for 15, and the title a step
  // smaller in every mode; the title then takes a second line where it needs one, and the bar grows with it. Only a name beyond the longest cuts
  // the lead, to two lines on the page and in a story and one in a post, and the title, to two lines, with the whole of each in its `title`.
  it.each(MODES)("sets a long name whole, a step smaller, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    const [fullTitle, longTitle] = { page: ["text-[14px]", "text-[12px]"], story: ["text-[14px]", "text-[12px]"], post: ["text-[12px]", "text-[11px]"] }[mode];
    for (const [name, size, titleSize] of [["汐月ミナ", full!, fullTitle!], [NAME_22, long!, longTitle!]] as const) {
      const { unmount } = render(bookCard(mode, named(name)));
      const lead = screen.getByTestId("book-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}有`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      const title = screen.getByTitle(`${name} 集點冊`);
      expect(title.textContent, name).toBe(`${name.replace(" /", "\u00a0/")} 集點冊`);
      expect(title.className.match(/text-\[\d+px\]/g), name).toEqual([titleSize]);
      expect(title, name).toHaveClass("min-w-0", ...HEADLINE.split(" "));
      expect(title.className, name).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-|whitespace-/);
      const bar = screen.getByTestId("book-bar");
      expect(bar.className, name).toMatch(/(?:^|\s)min-h-/);
      expect(bar.className, name).not.toMatch(/(?:^|\s)h-\d/);
      unmount();
    }
    render(bookCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("book-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2");
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}有`);
    expect(lead.childElementCount).toBe(0);
    const title = screen.getByTitle(`${NAME_BEYOND} 集點冊`);
    expect(title).toHaveClass(longTitle!, "line-clamp-2", "break-keep");
    expect(title.childElementCount).toBe(0);
    expect(title.textContent).toBe(`${NAME_BEYOND.replace(" /", "\u00a0/")} 集點冊`);
  });

  it("hides the picture of the star from a screen reader, and draws the mockup's one gold star", () => {
    const { container } = render(bookCard("page"));
    expectSparkles(container, 1, 1);
    const star = container.querySelector("[data-sparkle]")!;
    expect(star).toHaveAttribute("aria-hidden", "true");
    // The light card keeps the yellows of its mockup.
    expect(star.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the amber of the ring and
  // white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), recapContext(yearEdgeDocument())]) {
      const { container, unmount } = render(bookCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the calendar of a year, on the light surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "calendar")!;
    expect(view).toMatchObject({ variant: "book", label: "集點冊" });
    expect(surfaceOf(view)).toBe("light");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("stampbook")).toHaveClass("text-surface-fg");
    expect(screen.getByTestId("book")).toBeInTheDocument();
  });
});

describe("the cards together", () => {
  const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
    rhythm: (ctx, mode) => rhythmCard(mode, ctx),
    calendar: (ctx, mode) => bookCard(mode, ctx),
    longest: (ctx, mode) => longestCard(mode, ctx),
    night: (ctx, mode) => nightCard(mode, ctx),
  };
  /** The cards that draw a picture of a stream (a ticket's thumbnail or avatar), which an image of the card has to wait for. */
  const PICTURED = ["longest"];
  /**
   * A month has no rhythm card, and its calendar is the stamp card (cards-stamps.test.tsx), so only the cards it has here are drawn from it. The stamp
   * book is drawn from the edge year as well, which has no records and is covered from 2/1.
   */
  const contexts = (id: string): [string, RecapContext][] =>
    id === "rhythm" ? [["the year", recapContext()]]
      : id === "calendar" ? [["the year", recapContext()], ["the edge year", recapContext(yearEdgeDocument())]]
        : [["the year", recapContext()], ["a month", recapContext(monthDocument())]];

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
      expect(post!.filter((text) => !story!.includes(text))).toEqual([]);
    }
  });

  it.each(Object.keys(CARDS))("never draws a link or a button in the story or post image of %s", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of ["story", "post"] as const) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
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
  // wrap is one line already, and a stream's title is the VTuber's own words (`text-pretty`). What a browser then makes of the lines
  // is measured in the task's report, which jsdom cannot do.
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

  // An image of a card is captured from a stage off the screen, where a picture that waits to come near it is never asked for.
  // These cards draw no picture at all, only icons and boxes, so there is none to wait. The ticket of the longest stream has one, which
  // its tests hold to the rule: it is asked for late on the page only, and in an image at once.
  it.each(Object.keys(CARDS).filter((id) => !PICTURED.includes(id)))("draws no picture in the %s card, which a share image would have to wait for", (id) => {
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("img")).toHaveLength(0);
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

  // UI §13: each chart is out of the way of a screen reader, and its numbers are in a table (the page only: an image has no reader).
  it.each([["rhythm", "每個小時播了多久"], ["calendar", "每個月開了幾場、播了多久"]])(
    "draws the page of %s with a table of its numbers, and the images without",
    (id, name) => {
      const page = render(CARDS[id]!(recapContext(), "page"));
      expect(screen.getByRole("table", { name })).toBeInTheDocument();
      page.unmount();
      for (const mode of ["story", "post"] as const) {
        const { unmount } = render(CARDS[id]!(recapContext(), mode));
        expect(screen.queryByRole("table")).toBeNull();
        unmount();
      }
    },
  );
});

describe("the panel classes", () => {
  it("are one fill and one border for a panel, and one for a pill, which UI §11.1 gives", () => {
    expect(PANEL).toBe("border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.06)]");
    expect(PANEL_PILL).toBe("rounded-[28px] border border-[rgba(255,255,255,0.14)] bg-[rgba(255,255,255,0.08)]");
  });
});

describe("the card body", () => {
  it("draws the rhythm, the stamp book, the longest stream and the late night from their views", () => {
    const ctx = recapContext();
    const rhythm = render(<CardBody view={rhythmView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(screen.getByTestId("hour-bar-22")).toBeInTheDocument();
    rhythm.unmount();
    const book = render(<CardBody view={stampBookView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "2026 年有 168 天開台" })).toBeInTheDocument();
    expect(screen.getAllByTestId("book-row")).toHaveLength(12);
    book.unmount();
    const longest = render(<CardBody view={longestView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "11.6 小時" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "看這一場" })).toBeInTheDocument();
    longest.unmount();
    render(<CardBody view={nightView(ctx)!} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "隔天清晨 6:20" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toBeInTheDocument();
  });

  it("passes the mode on to each card", () => {
    const ctx = recapContext();
    for (const view of [rhythmView(ctx), stampBookView(ctx), longestView(ctx), nightView(ctx)!]) {
      const { container, unmount } = render(<CardBody view={view} mode="story" ctx={ctx} />);
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      expect(screen.queryByTestId("chart-tip")).toBeNull();
      unmount();
    }
  });
});
