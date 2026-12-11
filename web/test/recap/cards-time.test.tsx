import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarCard } from "@/app/components/recap/cards/CalendarCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { LongestCard } from "@/app/components/recap/cards/LongestCard";
import { NightCard } from "@/app/components/recap/cards/NightCard";
import { PANEL, PANEL_PILL } from "@/app/components/recap/cards/panel";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { calendarView, longestView, nightView, rhythmView } from "@/lib/recap/views/time";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectOnlyRolesAndFixedColours } from "./card-helpers";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The rhythm and calendar cards (spec §8.2, UI §6.3, §6.4, §13), and the time cards together, each in the three modes of UI §7.4: the page, and the story and post
// images, which show no tip, no table and no link. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026 and her
// 2026-11. jsdom lays nothing out, so what a browser does with these classes (the bars, the balanced lines, the glued numbers) is shown in the task's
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
const calendarCard = (mode: CardMode, ctx = recapContext()) => <CalendarCard view={calendarView(ctx)} mode={mode} />;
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

describe("the calendar card of a year", () => {
  const dayOf = (date: string) => screen.getByTestId(`day-${date}`);
  const monthsOf = () => screen.getAllByTestId("calendar-month");

  it("shows the streak as the headline, the line under it, and twelve months of days", () => {
    render(calendarCard("page"));
    expect(screen.getByText("年曆")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "最長連續開了 14 天" })).toBeInTheDocument();
    expect(byWholeText("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。")).toBeInTheDocument();
    expect(monthsOf()).toHaveLength(12);
    expect(monthsOf().map((month) => within(month).getByTestId("month-name").textContent)).toEqual(
      Array.from({ length: 12 }, (_, index) => `${index + 1} 月`),
    );
    expect(screen.getAllByTestId(/^day-/)).toHaveLength(365);
  });

  it("marks the busiest month with its sessions, in pink, and no other", () => {
    render(calendarCard("page"));
    // R1: the hidden table says 「22 場」 as well, so the badge is looked for in October's month.
    const badge = within(monthsOf()[9]!).getByText("22 場");
    expect(badge).toHaveClass("text-[#F9A8D4]", "whitespace-nowrap");
    monthsOf().forEach((month, index) => {
      if (index !== 9) expect(within(month).queryByText(/場/)).toBeNull();
    });
  });

  it("lays the months out 4 across and 3 down, each a week at a time from Sunday", () => {
    render(calendarCard("page"));
    expect(monthsOf()[0]!.parentElement).toHaveClass("grid", "grid-cols-4");
    const october = monthsOf()[9]!;
    const cells = [...within(october).getByTestId("day-2026-10-01").parentElement!.children];
    expect(cells[0]!.parentElement).toHaveClass("grid", "grid-cols-7");
    // 10/1/2026 is a Thursday: four blanks, then the days, five weeks in all.
    expect(cells).toHaveLength(35);
    expect(cells.indexOf(dayOf("2026-10-01"))).toBe(4);
    expect(cells.slice(0, 4).every((cell) => !cell.hasAttribute("data-testid") && cell.getAttribute("aria-hidden") === "true")).toBe(true);
    // 3/1/2026 is a Sunday, the first column.
    expect([...dayOf("2026-03-01").parentElement!.children].indexOf(dayOf("2026-03-01"))).toBe(0);
    // 5/2026 starts on a Friday and runs to six weeks.
    expect(dayOf("2026-05-01").parentElement!.children).toHaveLength(42);
  });

  it.each([
    ["2026-03-01", 0, "bg-[rgba(255,255,255,0.08)]"],
    ["2026-01-06", 1, "bg-[#DB2777]"],
    ["2026-01-03", 2, "bg-[#EC4899]"],
    ["2026-03-05", 3, "bg-[#F472B6]"],
    ["2026-03-08", 4, "bg-[#F9A8D4]"],
    ["2026-08-15", 5, "bg-[#FCE7F3]"],
  ])("colors %s by its hours: level %i, %s", (date, level, color) => {
    render(calendarCard("page"));
    expect(dayOf(date)).toHaveAttribute("data-level", String(level));
    expect(dayOf(date)).toHaveClass(color, "aspect-square", "rounded-[2px]");
  });

  // The review of Task 15, Ruling R40: WebKit draws a whole share image at low resolution when anything in it has a box-shadow, so the
  // ring of a streak is an outline, which takes no room either; the same ring, drawn by an outline, measured as sharp as an image with
  // none. It is outside the cell, as the shadow was.
  it.each(MODES)("draws no shadow in the %s calendar, and rings the days of the streak with a 1 px outline", (mode) => {
    const { container } = render(calendarCard(mode));
    expect(container.innerHTML).not.toMatch(/shadow/i);
    const ringed = container.querySelectorAll("[data-streak='true']");
    expect(ringed).toHaveLength(14);
    for (const day of ringed) expect(day).toHaveClass("outline", "outline-1", "outline-[#F8FAFC]");
  });

  it("outlines the days of the streak in #F8FAFC, 1 px, and no other day", () => {
    render(calendarCard("page"));
    const outlined = screen.getAllByTestId(/^day-/).filter((day) => day.classList.contains("outline-[#F8FAFC]"));
    expect(outlined.map((day) => day.getAttribute("data-testid"))).toEqual(
      Array.from({ length: 14 }, (_, index) => `day-2026-03-${String(index + 2).padStart(2, "0")}`),
    );
    for (const day of outlined) expect(day).toHaveAttribute("data-streak", "true");
    expect(screen.getAllByTestId(/^day-/).filter((day) => day.getAttribute("data-streak") === "true")).toHaveLength(14);
    expect(dayOf("2026-03-01")).toHaveAttribute("data-streak", "false");
    expect(dayOf("2026-03-16")).toHaveAttribute("data-streak", "false");
  });

  it("outlines no day for a streak of a single day", () => {
    const doc = yearDocument();
    doc.calendar!.streak = { days: 1, from: "2026-03-05", to: "2026-03-05" };
    render(calendarCard("page", recapContext(doc)));
    expect(screen.getAllByTestId(/^day-/).filter((day) => day.getAttribute("data-streak") === "true")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "10 月開得最多，有 22 場" })).toBeInTheDocument();
  });

  it("tells the hours of the day that is pressed, and says so when it had no stream", async () => {
    render(calendarCard("page"));
    const tip = screen.getByTestId("chart-tip");
    expect(tip).toBeEmptyDOMElement();
    await userEvent.click(dayOf("2026-03-05"));
    expect(byWholeText("3/5（四）· 4.2 小時")).toBeInTheDocument();
    expect(gluedIn(byWholeText("3/5（四）· 4.2 小時"))).toEqual(["4.2 小時"]);
    expect(dayOf("2026-03-05")).toHaveAttribute("data-streak", "true");
    await userEvent.hover(dayOf("2026-03-01"));
    expect(tip).toHaveTextContent("3/1（日）· 沒開台");
    await userEvent.unhover(dayOf("2026-03-01"));
    expect(tip).toBeEmptyDOMElement();
  });

  it("tells the hours of a day that is tapped, which has no pointer to leave", () => {
    render(calendarCard("page"));
    fireEvent.click(dayOf("2026-08-15"));
    expect(screen.getByTestId("chart-tip")).toHaveTextContent("8/15（六）· 13.2 小時");
  });

  it("explains the colors in words: no stream, from less to more in five steps, and the days in a row", () => {
    render(calendarCard("page"));
    for (const text of ["沒開台", "播得少", "播得多", "連續開台"]) expect(screen.getByText(text)).toBeInTheDocument();
    const legend = screen.getByTestId("calendar-legend");
    expect(legend).toHaveTextContent(/^沒開台播得少播得多連續開台$/);
    const swatches = [...legend.querySelectorAll<HTMLElement>("[data-level]")];
    expect(swatches.map((swatch) => swatch.getAttribute("data-level"))).toEqual(["0", "1", "2", "3", "4", "5", "3"]);
    expect(swatches[0]).toHaveClass("bg-[rgba(255,255,255,0.08)]");
    expect(swatches.slice(1, 6).map((swatch) => swatch.className.match(/bg-\[(#\w+)\]/)?.[1])).toEqual(["#DB2777", "#EC4899", "#F472B6", "#F9A8D4", "#FCE7F3"]);
    expect(swatches[6]).toHaveClass("outline", "outline-1", "outline-[#F8FAFC]");
    // The words are the legend; the squares are for the eye.
    expect(legend).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps each part of the legend whole, so that a narrow screen breaks it between the parts", () => {
    render(calendarCard("page"));
    for (const group of screen.getByTestId("calendar-legend").children) expect(group).toHaveClass("whitespace-nowrap");
  });

  it("gives a screen reader the sessions and hours of each month in a table, and hides the drawing", () => {
    render(calendarCard("page"));
    const table = screen.getByRole("table", { name: "每個月開了幾場、播了多久" });
    expect(table.closest("[aria-hidden='true']")).toBeNull();
    expect(table).toHaveClass("sr-only");
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["月份", "場數", "播了多久"]);
    const october = within(table).getByRole("row", { name: "10 月 22 場 59 小時" });
    expect(within(october).getByRole("rowheader")).toHaveTextContent("10 月");
    expect(within(october).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["22 場", "59 小時"]);
    expect(monthsOf()[0]!.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("balances the headline and the line under it, and keeps every number with its unit", () => {
    render(calendarCard("page"));
    const headline = screen.getByRole("heading", { name: "最長連續開了 14 天" });
    expect(headline).toHaveClass("text-balance", "break-keep");
    expect(gluedIn(headline)).toEqual(["14 天"]);
    const sub = byWholeText("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。");
    expect(sub).toHaveClass("text-balance");
    expect(gluedIn(sub)).toEqual(["3/2 到", "3/15 天", "10 月", "22 場", "10/1 起"]);
    expect(screen.getByText("年曆")).toHaveClass("text-balance");
  });

  it("keeps a month's name and its sessions on one line, and lets the sessions drop under the name when they do not fit", () => {
    render(calendarCard("page"));
    for (const month of monthsOf()) {
      const row = within(month).getByTestId("month-name").parentElement!;
      expect(row).toHaveClass("flex", "flex-wrap", "whitespace-nowrap");
    }
  });

  it("draws the panel of the months", () => {
    render(calendarCard("page"));
    expect(monthsOf()[0]!.parentElement!.parentElement).toHaveClass("bg-[rgba(255,255,255,0.06)]", "border-[rgba(255,255,255,0.12)]", "rounded-[24px]");
  });

  it.each(["story", "post"] as const)("draws the %s image with the months and the legend, and nothing to press or to read out", async (mode) => {
    const { container } = render(calendarCard(mode));
    expect(screen.getByRole("heading", { name: "最長連續開了 14 天" })).toBeInTheDocument();
    expect(monthsOf()).toHaveLength(12);
    expect(within(monthsOf()[9]!).getByText("22 場")).toBeInTheDocument();
    expect(screen.getByTestId("calendar-legend")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByTestId("chart-tip")).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    await userEvent.click(dayOf("2026-03-05"));
    expect(container.textContent).not.toContain("4.2 小時");
  });

  it("gives the story the line under the headline, and the post only the headline", () => {
    const story = render(calendarCard("story"));
    expect(byWholeText("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。")).toBeInTheDocument();
    story.unmount();
    render(calendarCard("post"));
    expect(screen.queryByText(/天天開台/)).toBeNull();
    expect(screen.getByRole("heading", { name: "最長連續開了 14 天" })).toHaveClass("whitespace-nowrap");
  });

  it("makes the cells of a post shorter than square, to leave the room that a post does not have", () => {
    const post = render(calendarCard("post"));
    expect(dayOf("2026-03-05")).toHaveClass("h-[5px]");
    expect(dayOf("2026-03-05")).not.toHaveClass("aspect-square");
    post.unmount();
    render(calendarCard("story"));
    expect(dayOf("2026-03-05")).toHaveClass("aspect-square");
  });
});

describe("the calendar card of a month", () => {
  const month = () => recapContext(monthDocument());
  const dayOf = (date: string) => screen.getByTestId(`day-${date}`);

  it("shows the streak as the headline and one grid of the days of the month, each with its number", () => {
    render(calendarCard("page", month()));
    expect(screen.getByText("月曆")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "最長連續開了 8 天" })).toBeInTheDocument();
    expect(byWholeText("11/14 到 11/21 天天開台。")).toBeInTheDocument();
    expect(screen.getAllByTestId("calendar-month")).toHaveLength(1);
    const days = screen.getAllByTestId(/^day-/);
    expect(days).toHaveLength(30);
    expect(days.map((day) => day.textContent)).toEqual(Array.from({ length: 30 }, (_, index) => String(index + 1)));
  });

  it("has no month name, busiest-month badge or table, which a month does not have", () => {
    render(calendarCard("page", month()));
    expect(screen.queryByTestId("month-name")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(screen.getByTestId("calendar-month")).queryByText(/場/)).toBeNull();
  });

  it("starts the weeks on a Sunday: 11/1 is the first cell, and the last week is padded to seven", () => {
    render(calendarCard("page", month()));
    const grid = screen.getByTestId("calendar-month").querySelector(".grid-cols-7")!;
    expect(grid.children).toHaveLength(35);
    expect([...grid.children].indexOf(dayOf("2026-11-01"))).toBe(0);
    expect([...grid.children].indexOf(dayOf("2026-11-30"))).toBe(29);
  });

  it("draws each day a cell of about 40 px: square, 7 across, with its number in a color that can be read on its fill", () => {
    render(calendarCard("page", month()));
    const grid = screen.getByTestId("calendar-month").querySelector(".grid-cols-7")!;
    expect(grid).toHaveClass("grid", "gap-1");
    const cell = dayOf("2026-11-14");
    expect(cell).toHaveClass("aspect-square", "text-[12px]", "font-bold", "rounded-[8px]", "bg-[#F472B6]");
    // The darkest pink takes white, the lighter ones the night, a day with no stream the light of the text on the panel.
    expect(dayOf("2026-11-01")).toHaveClass("bg-[#EC4899]", "text-[#0B0818]");
    expect(dayOf("2026-11-22")).toHaveClass("bg-[#FCE7F3]", "text-[#0B0818]");
    expect(dayOf("2026-11-02")).toHaveClass("bg-[rgba(255,255,255,0.08)]", "text-[#CBD5E1]");
  });

  it("sets the number of the darkest pink in white, which is what reads on it", () => {
    const doc = monthDocument();
    doc.calendar!.dayMinutes[1] = 60; // 11/2, which had no stream: one hour is level 1
    render(calendarCard("page", recapContext(doc)));
    expect(dayOf("2026-11-02")).toHaveClass("bg-[#DB2777]", "text-white");
  });

  it("outlines the eight days of the streak, and tells the hours of a day that is pressed", async () => {
    render(calendarCard("page", month()));
    const outlined = screen.getAllByTestId(/^day-/).filter((day) => day.classList.contains("outline-[#F8FAFC]"));
    expect(outlined.map((day) => day.textContent)).toEqual(["14", "15", "16", "17", "18", "19", "20", "21"]);
    await userEvent.click(dayOf("2026-11-14"));
    expect(byWholeText("11/14（六）· 4.0 小時")).toBeInTheDocument();
    expect(dayOf("2026-11-14")).toHaveAttribute("data-streak", "true");
    expect(dayOf("2026-11-22")).toHaveAttribute("data-streak", "false");
  });

  it("explains the colors with the same legend", () => {
    render(calendarCard("page", month()));
    for (const text of ["沒開台", "播得少", "播得多", "連續開台"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each(["story", "post"] as const)("draws the %s image of a month with no tip and nothing to press", async (mode) => {
    const { container } = render(calendarCard(mode, month()));
    expect(screen.getAllByTestId(/^day-/)).toHaveLength(30);
    expect(screen.queryByTestId("chart-tip")).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    await userEvent.click(dayOf("2026-11-14"));
    expect(container.textContent).not.toContain("4.0 小時");
  });

  it("makes the cells of a post shorter than square", () => {
    render(calendarCard("post", month()));
    expect(dayOf("2026-11-14")).toHaveClass("h-[22px]");
    expect(dayOf("2026-11-14")).not.toHaveClass("aspect-square");
  });

  it("names the days that ran when the streak is short, and the days of a month with no streak at all", () => {
    const doc = monthDocument();
    doc.calendar!.streak = { days: 2, from: "2026-11-14", to: "2026-11-15" };
    render(calendarCard("page", recapContext(doc)));
    expect(screen.getByRole("heading", { name: "11 月有 17 天開台" })).toBeInTheDocument();
    expect(screen.queryByText(/天天開台/)).toBeNull();
  });
});

describe("the cards together", () => {
  const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
    rhythm: (ctx, mode) => rhythmCard(mode, ctx),
    calendar: (ctx, mode) => calendarCard(mode, ctx),
    longest: (ctx, mode) => longestCard(mode, ctx),
    night: (ctx, mode) => nightCard(mode, ctx),
  };
  /** The cards that draw a picture of a stream (a ticket's thumbnail or avatar), which an image of the card has to wait for. */
  const PICTURED = ["longest"];
  /** A month has no rhythm card, so only the cards it has are drawn from it. */
  const contexts = (id: string): [string, RecapContext][] =>
    id === "rhythm" ? [["the year", recapContext()]] : [["the year", recapContext()], ["a month", recapContext(monthDocument())]];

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

  // The cover and the totals are drawn on their own surfaces now (Task 8), and so is the summary, which is the collector's card (Task 12), with the
  // palette's colours: they have no panel of the night's. Nor has the rhythm (release 2's Task 4), whose chart is on a white panel of its own.
  it("are what every card that has a panel or a pill is made with", () => {
    const cards: [string, ReactElement][] = [
      ["calendar", calendarCard("page")],
    ];
    for (const [id, card] of cards) {
      const { container, unmount } = render(card);
      const made = [...container.querySelectorAll("[class]")].filter((element) => {
        const classes = element.getAttribute("class") ?? "";
        return classes.includes(PANEL) || classes.includes(PANEL_PILL);
      });
      expect(made.length, id).toBeGreaterThan(0);
      unmount();
    }
  });
});

describe("the card body", () => {
  it("draws the rhythm, the calendar, the longest stream and the late night from their views", () => {
    const ctx = recapContext();
    const rhythm = render(<CardBody view={rhythmView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(screen.getByTestId("hour-bar-22")).toBeInTheDocument();
    rhythm.unmount();
    const calendar = render(<CardBody view={calendarView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "最長連續開了 14 天" })).toBeInTheDocument();
    expect(screen.getAllByTestId("calendar-month")).toHaveLength(12);
    calendar.unmount();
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
    for (const view of [rhythmView(ctx), calendarView(ctx), longestView(ctx), nightView(ctx)!]) {
      const { container, unmount } = render(<CardBody view={view} mode="story" ctx={ctx} />);
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      expect(screen.queryByTestId("chart-tip")).toBeNull();
      unmount();
    }
  });
});
