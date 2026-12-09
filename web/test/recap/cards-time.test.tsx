import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarCard } from "@/app/components/recap/cards/CalendarCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { CoverCard } from "@/app/components/recap/cards/CoverCard";
import { PANEL, PANEL_PILL } from "@/app/components/recap/cards/panel";
import { RecordsCard } from "@/app/components/recap/cards/RecordsCard";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { TotalsCard } from "@/app/components/recap/cards/TotalsCard";
import type { RecapContext } from "@/lib/recap/views/context";
import { coverView, totalsView } from "@/lib/recap/views/basics";
import { summaryView } from "@/lib/recap/views/labels";
import { calendarView, recordsView, rhythmView } from "@/lib/recap/views/time";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The rhythm, calendar and records cards (UI §6.3, §6.4, §6.5, §13), each in the three modes of UI §7.4: the page, and the story and
// post images, which show no tip, no table and no link. Every expected string is written out by hand from the spec and the fixture,
// 汐月ミナ's 2026 and her 2026-11. jsdom lays nothing out, so what a browser does with these classes (the bars, the balanced lines,
// the glued numbers) is shown in the task's screenshots and measurements, not here.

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
const recordsCard = (mode: CardMode, ctx = recapContext()) => <RecordsCard view={recordsView(ctx)} mode={mode} />;

describe("the rhythm card", () => {
  /** The year with `byHour` for the minutes of the 24 hours. */
  function withHours(byHour: number[]) {
    const doc = yearDocument();
    doc.rhythm!.byHour = byHour;
    return recapContext(doc);
  }
  /** The year whose busiest hour, by a long way, is `hour`. */
  const peakAt = (hour: number) => withHours(Array.from({ length: 24 }, (_, at) => (at === hour ? 6000 : 600)));

  it("shows the headline, the busiest weekday, the note, and what an hour comes to when a bar is hovered", async () => {
    render(rhythmCard("page"));
    expect(screen.getByText("作息")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(byWholeText("週四開得最勤，這一年開了 33 場。")).toBeInTheDocument();
    await userEvent.hover(screen.getByTestId("hour-bar-22"));
    expect(byWholeText("22:00–23:00：102 小時")).toBeInTheDocument();
    expect(byWholeText("晚上 10 點播最多")).toBeInTheDocument();
    expect(screen.getByText("每個小時播了多久（台北時間），點長條看數字")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "每個小時播了多久" })).getAllByRole("row")).toHaveLength(25);
    expect(screen.queryByTestId("hour-bar-5")).toBeNull();
  });

  it("names the busiest hour when the starts are too scattered for a typical one", () => {
    const doc = yearDocument();
    doc.rhythm!.typicalStart.share = 0.1;
    render(rhythmCard("page", recapContext(doc)));
    expect(screen.getByRole("heading", { name: "最常在晚上 10 點播" })).toBeInTheDocument();
  });

  it("leaves the weekday sentence out when three days or more are the busiest", () => {
    const doc = yearDocument();
    doc.rhythm!.byWeekday = [30, 30, 30, 10, 10, 10, 10];
    render(rhythmCard("page", recapContext(doc)));
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(screen.queryByText(/開得最勤/)).toBeNull();
  });

  it("draws a bar for each hour with a stream, and none for an hour with no minutes", () => {
    render(rhythmCard("page"));
    expect(screen.getAllByTestId(/^hour-bar-/).map((bar) => bar.getAttribute("data-testid"))).toEqual(
      [0, 1, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23].map((hour) => `hour-bar-${hour}`),
    );
    expect(screen.queryByTestId("hour-bar-2")).toBeNull();
  });

  it("draws the bars #F472B6, 2 px apart, with a 4 px top radius, as tall as their minutes are to the busiest hour's", () => {
    render(rhythmCard("page"));
    const fill = (hour: number) => screen.getByTestId(`hour-bar-${hour}`).firstElementChild as HTMLElement;
    const height = (hour: number) => parseFloat(fill(hour).style.height);
    expect(screen.getByTestId("hour-bar-22").parentElement).toHaveClass("grid", "gap-x-0.5");
    for (const hour of [0, 1, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23]) {
      expect(fill(hour)).toHaveClass("bg-[#F472B6]", "rounded-t-[4px]");
      expect(height(hour)).toBeLessThanOrEqual(height(22));
    }
    expect(height(21) / height(22)).toBeCloseTo(5400 / 6120, 1);
    expect(height(1) / height(22)).toBeCloseTo(600 / 6120, 1);
  });

  it("puts each bar in the column of its hour, so the hours with no bar leave their place empty", () => {
    render(rhythmCard("page"));
    expect(screen.getByTestId("hour-bar-0").style.gridColumn).toMatch(/^1\b/);
    expect(screen.getByTestId("hour-bar-13").style.gridColumn).toMatch(/^14\b/);
    expect(screen.getByTestId("hour-bar-23").style.gridColumn).toMatch(/^24\b/);
    expect(screen.getByTestId("hour-bar-22").parentElement).toHaveClass("grid-cols-[repeat(24,minmax(0,1fr))]");
  });

  it("never lets a very short hour vanish", () => {
    render(rhythmCard("page", withHours(Array.from({ length: 24 }, (_, hour) => (hour === 3 ? 1 : hour === 22 ? 6000 : 0)))));
    expect((screen.getByTestId("hour-bar-3").firstElementChild as HTMLElement)).toHaveClass("min-h-[2px]");
  });

  it("labels the tallest bar from above with the busiest hour, in the words of the headline", () => {
    render(rhythmCard("page"));
    const label = screen.getByTestId("peak-label");
    expect(label).toHaveTextContent("晚上 10 點播最多");
    expect(label).toHaveClass("absolute", "top-0", "whitespace-nowrap");
    expect(gluedIn(label)).toEqual(["10 點"]);
    // It says what the bars do not: the busiest hour is not the typical start of the headline.
    expect(label.closest("[aria-hidden='true']")).toBeNull();
  });

  it.each([[4, "18.75%", "半夜 4 點"], [12, "52.08%", "中午 12 點"], [19, "81.25%", "晚上 7 點"]])(
    "centers the label over a bar at hour %i, where it has room on both sides",
    (hour, left, spoken) => {
      render(rhythmCard("page", peakAt(hour)));
      const label = screen.getByTestId("peak-label");
      expect(label).toHaveTextContent(`${spoken}播最多`);
      expect(label.style.left).toBe(left);
      expect(label).toHaveClass("-translate-x-1/2");
    },
  );

  it.each([0, 1, 3])("holds the label to the left end of the chart for a bar at hour %i, so that it stays in the panel", (hour) => {
    render(rhythmCard("page", peakAt(hour)));
    const label = screen.getByTestId("peak-label");
    expect(label).toHaveClass("left-0");
    expect(label).not.toHaveClass("-translate-x-1/2");
  });

  it.each([20, 22, 23])("holds the label to the right end of the chart for a bar at hour %i, so that it stays in the panel", (hour) => {
    render(rhythmCard("page", peakAt(hour)));
    const label = screen.getByTestId("peak-label");
    expect(label).toHaveClass("right-0");
    expect(label).not.toHaveClass("-translate-x-1/2");
  });

  it("marks the axis 0:00, 6:00, 12:00, 18:00 and 24:00, each under its own hour", () => {
    render(rhythmCard("page"));
    const ticks = [...screen.getByTestId("rhythm-axis").querySelectorAll<HTMLElement>("[data-tick]")];
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0:00", "6:00", "12:00", "18:00", "24:00"]);
    expect(ticks.map((tick) => tick.style.left)).toEqual(["0%", "25%", "50%", "75%", "100%"]);
    // The ends hold to the ends of the chart, the rest are centered under their hours.
    expect(ticks[0]).not.toHaveClass("-translate-x-1/2");
    expect(ticks[0]).not.toHaveClass("-translate-x-full");
    expect(ticks[1]).toHaveClass("-translate-x-1/2");
    expect(ticks[4]).toHaveClass("-translate-x-full");
    for (const tick of ticks) expect(tick).toHaveClass("whitespace-nowrap");
  });

  it("hides the drawing from a screen reader and gives it the numbers in a table instead", () => {
    render(rhythmCard("page"));
    for (const drawn of [screen.getByTestId("hour-bar-22"), screen.getByTestId("rhythm-axis"), screen.getByTestId("chart-tip")]) {
      expect(drawn.closest("[aria-hidden='true']")).not.toBeNull();
    }
    const table = screen.getByRole("table", { name: "每個小時播了多久" });
    expect(table.closest("[aria-hidden='true']")).toBeNull();
    expect(table).toHaveClass("sr-only");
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
    expect(tip).toBeEmptyDOMElement();
    await userEvent.hover(screen.getByTestId("hour-bar-22"));
    expect(tip).toHaveTextContent("22:00–23:00：102 小時");
    await userEvent.hover(screen.getByTestId("hour-bar-21"));
    expect(tip).toHaveTextContent("21:00–22:00：90 小時");
    await userEvent.unhover(screen.getByTestId("hour-bar-21"));
    expect(tip).toBeEmptyDOMElement();
  });

  it("shows the number of a bar that is tapped, which has no pointer to leave", () => {
    render(rhythmCard("page"));
    fireEvent.click(screen.getByTestId("hour-bar-1"));
    expect(screen.getByTestId("chart-tip")).toHaveTextContent("01:00–02:00：10 小時");
    fireEvent.click(screen.getByTestId("hour-bar-22"));
    expect(screen.getByTestId("chart-tip")).toHaveTextContent("22:00–23:00：102 小時");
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

  it.each(["story", "post"] as const)("gives the chart of the %s image no focus and no keys", (mode) => {
    render(rhythmCard(mode));
    const chart = screen.getByTestId("rhythm-chart");
    expect(chart).not.toHaveAttribute("tabindex");
    expect(chart).not.toHaveAttribute("role");
    expect(chart).not.toHaveAttribute("aria-label");
  });

  it("sets the tip above the chart, as a balanced line that keeps its place while it is empty", () => {
    render(rhythmCard("page"));
    const tip = screen.getByTestId("chart-tip");
    expect(tip).toHaveClass("min-h-[18px]", "text-balance");
    expect(tip.compareDocumentPosition(screen.getByTestId("rhythm-chart")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("balances the headline and the sentences, and keeps every number with its unit", () => {
    render(rhythmCard("page"));
    const headline = screen.getByRole("heading", { name: "最常在晚上 9 點開台" });
    expect(headline).toHaveClass("text-balance", "font-black", "break-keep");
    expect(gluedIn(headline)).toEqual(["9 點"]);
    const weekday = byWholeText("週四開得最勤，這一年開了 33 場。");
    expect(weekday).toHaveClass("text-balance");
    expect(gluedIn(weekday)).toEqual(["33 場"]);
    expect(screen.getByText("每個小時播了多久（台北時間），點長條看數字")).toHaveClass("text-balance");
    expect(screen.getByText("作息")).toHaveClass("text-balance");
  });

  it("keeps the numbers of the tip with their units too", async () => {
    render(rhythmCard("page"));
    await userEvent.hover(screen.getByTestId("hour-bar-22"));
    expect(gluedIn(byWholeText("22:00–23:00：102 小時"))).toEqual(["102 小時"]);
  });

  it("draws the panel of the chart and nothing darker or lighter than the night's panel", () => {
    render(rhythmCard("page"));
    const panel = screen.getByTestId("rhythm-chart").closest("figure")!;
    expect(panel).toHaveClass("bg-[rgba(255,255,255,0.06)]", "border-[rgba(255,255,255,0.12)]", "rounded-[24px]");
  });

  it("draws the story image with the chart, the note without the hint to tap, and nothing to press", async () => {
    const { container } = render(rhythmCard("story"));
    // 38 px, not 40: the wording for starts that are scattered, 「最常在晚上 8 點播」, is 324 px at 40, 4 px more than the 320 px of the
    // frame's body, and WebKit leaves it on one line, past the edge, where Chromium wraps it. At 38 it is 308 and goes on one line in
    // both, and the wording that has 「開台」 (346 px) and the longest hour (「最常在半夜 12 點半開台」) still take two.
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toHaveClass("text-[38px]");
    expect(byWholeText("週四開得最勤，這一年開了 33 場。")).toBeInTheDocument();
    expect(byWholeText("晚上 10 點播最多")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^hour-bar-/)).toHaveLength(12);
    expect(screen.getByText("每個小時播了多久（台北時間）")).toBeInTheDocument();
    expect(screen.queryByText(/點長條看數字/)).toBeNull();
    expect(screen.queryByTestId("chart-tip")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    await userEvent.hover(screen.getByTestId("hour-bar-22"));
    await userEvent.click(screen.getByTestId("hour-bar-22"));
    expect(container.textContent).not.toContain("22:00–23:00");
  });

  it("draws the post image with a headline of one line and a shorter chart", () => {
    const post = render(rhythmCard("post"));
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toHaveClass("whitespace-nowrap");
    expect(byWholeText("週四開得最勤，這一年開了 33 場。")).toBeInTheDocument();
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[100px]");
    expect(screen.getByText("每個小時播了多久（台北時間）")).toBeInTheDocument();
    expect(post.container.querySelectorAll("a, button")).toHaveLength(0);
    post.unmount();
    render(rhythmCard("story"));
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[124px]");
  });

  it("sets the chart of the page 130 px high", () => {
    render(rhythmCard("page"));
    expect(screen.getByTestId("rhythm-chart")).toHaveClass("h-[130px]");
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

describe("the records card", () => {
  const rowOf = (kind: string) => screen.getByTestId(`record-${kind}`);
  const LONGEST = "8/15（六）19:00 開台〈【耐久】唱到天亮〉";
  const SIGN_OFF = "10/17（六）20:44 開台〈深夜聊天台〉";

  it("shows the headline and the three rows: the longest stream, the longest day and the latest sign-off", () => {
    render(recordsCard("page"));
    expect(screen.getByText("紀錄")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "這一年最拚的時候" })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^record-/).map((row) => row.getAttribute("data-testid"))).toEqual([
      "record-longest", "record-busiestDay", "record-latestSignOff",
    ]);
    expect(within(rowOf("longest")).getByText("最長的一場")).toBeInTheDocument();
    expect(byWholeText("11.6 小時")).toBeInTheDocument();
    expect(byWholeText(LONGEST)).toBeInTheDocument();
    expect(within(rowOf("busiestDay")).getByText("播最久的一天")).toBeInTheDocument();
    expect(byWholeText("13.2 小時")).toBeInTheDocument();
    expect(byWholeText("8/15（六）開的 2 場加起來")).toBeInTheDocument();
    expect(within(rowOf("latestSignOff")).getByText("最晚收播")).toBeInTheDocument();
    expect(byWholeText("隔天清晨 6:20")).toBeInTheDocument();
    expect(byWholeText(SIGN_OFF)).toBeInTheDocument();
  });

  it("links the longest stream to its page and the Twitch stream to the channel, each in a new tab", () => {
    render(recordsCard("page"));
    expect(screen.getAllByRole("link", { name: "看這一場" })).toHaveLength(1);
    const watch = screen.getByRole("link", { name: "看這一場" });
    expect(watch).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaLong001");
    // Review Focus 3: a Twitch stream has no page of its own once it is over, so the link goes to the channel.
    const twitch = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(twitch).toHaveAttribute("href", "https://www.twitch.tv/mina_fictional");
    expect(within(rowOf("longest")).getByRole("link")).toBe(watch);
    expect(within(rowOf("latestSignOff")).getByRole("link")).toBe(twitch);
    for (const link of [watch, twitch]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link).toHaveClass("py-3", "-my-3");
    }
    expect(within(rowOf("busiestDay")).queryByRole("link")).toBeNull();
  });

  // The fix PR of the release check: at 320 px the line that a row's name shares with 「前往 Twitch 頻道」 is 198 px, and the link takes
  // 128.8 of it with its 12 px of room to tap on the left (`pl-3`). An 8 px gap on top of that left 61.2 px for 「最長的一場」, which
  // takes 62.5, and WebKit broke it as 「最長的 / 一場」. The link's room to tap is the only space between the name and the link.
  it("leaves the name of a row all the room its link does not take", () => {
    render(recordsCard("page"));
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveClass("pl-3");
      expect(link.parentElement!.className).not.toMatch(/(^|\s)gap-/);
    }
  });

  // Review Focus 3: a channel may have no Twitch page at all, and then there is no link, rather than a dead one.
  it("leaves the link out of a Twitch stream when the channel has no Twitch page", () => {
    const doc = yearDocument();
    doc.channel.twitchUrl = null;
    render(recordsCard("page", recapContext(doc)));
    expect(screen.queryByRole("link", { name: "前往 Twitch 頻道" })).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["看這一場"]);
    expect(byWholeText("隔天清晨 6:20")).toBeInTheDocument();
    expect(byWholeText(SIGN_OFF)).toBeInTheDocument();
  });

  it("draws the link of a row at the right of its name, and its icon is for the eye only", () => {
    render(recordsCard("page"));
    const link = screen.getByRole("link", { name: "看這一場" });
    expect(link.parentElement).toHaveClass("flex", "justify-between");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("lets each row stand alone: no latest sign-off, no row for it", () => {
    const doc = yearDocument();
    doc.records!.latestSignOff = null;
    render(recordsCard("page", recapContext(doc)));
    expect(screen.getAllByTestId(/^record-/).map((row) => row.getAttribute("data-testid"))).toEqual(["record-longest", "record-busiestDay"]);
    expect(screen.queryByText("最晚收播")).toBeNull();
  });

  it("leaves out the longest day when it only repeats the longest stream", () => {
    const doc = yearDocument();
    doc.records!.busiestDay = { date: "2026-08-15", minutes: doc.records!.longest.minutes, sessions: 1 };
    render(recordsCard("page", recapContext(doc)));
    expect(screen.getAllByTestId(/^record-/).map((row) => row.getAttribute("data-testid"))).toEqual(["record-longest", "record-latestSignOff"]);
  });

  it("draws a month, which has the two rows its stream and its sign-off give", () => {
    render(recordsCard("page", recapContext(monthDocument())));
    expect(screen.getByRole("heading", { name: "這個月最拚的時候" })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^record-/).map((row) => row.getAttribute("data-testid"))).toEqual(["record-longest", "record-latestSignOff"]);
    expect(byWholeText("8.0 小時")).toBeInTheDocument();
    expect(byWholeText("隔天半夜 4 點")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "前往 Twitch 頻道" })).toHaveLength(2);
  });

  it("marks each row with an icon of its own, which a screen reader skips", () => {
    render(recordsCard("page"));
    const icons = ["longest", "busiestDay", "latestSignOff"].map((kind) => rowOf(kind).firstElementChild!);
    for (const icon of icons) {
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon.querySelector("svg")).toBeInTheDocument();
    }
    expect(icons.map((icon) => [...icon.querySelector("svg")!.classList])).toEqual([
      ["lucide", "lucide-hourglass"], ["lucide", "lucide-calendar"], ["lucide", "lucide-moon"],
    ]);
  });

  it("balances the headline and the labels, keeps every number with its unit, and sets the title as the VTuber's own words", () => {
    render(recordsCard("page"));
    const headline = screen.getByRole("heading", { name: "這一年最拚的時候" });
    expect(headline).toHaveClass("text-balance", "font-black", "break-keep");
    for (const label of ["最長的一場", "播最久的一天", "最晚收播", "紀錄"]) expect(screen.getByText(label)).toHaveClass("text-balance");
    // The whole of 「11.6 小時」 is one glued span (Ruling R35), so the query finds that span, and the value is the paragraph around it.
    const value = byWholeText("11.6 小時").closest("p")!;
    expect(value).toHaveClass("text-balance", "text-[24px]", "font-black", "tabular-nums");
    expect(gluedIn(value)).toEqual(["11.6 小時"]);
    // The title is clamped, so its number is held to its unit by a no-break space and not by a span (the next test).
    expect(byWholeText("8/15（六）開的 2 場加起來").textContent).toBe("8/15（六）開的 2 場加起來");
    // A stream's title is not balanced (that would cut it in two), but a browser that can keeps its last line from being a character or two.
    expect(byWholeText(LONGEST)).toHaveClass("text-pretty");
    expect(byWholeText(LONGEST)).not.toHaveClass("text-balance");
  });

  it("keeps all of a title in the title of its element, which is clamped", () => {
    render(recordsCard("page"));
    expect(byWholeText(LONGEST)).toHaveAttribute("title", LONGEST);
    expect(byWholeText(LONGEST)).toHaveClass("line-clamp-3");
  });

  // The review of Task 15, Ruling R39: snapdom draws the 「…」 of a clamp only on an element with nothing but text in it, and every
  // title here has a number and its unit (「19:00 開」), so a span for the pair would leave a long title cut off in Chromium's image with
  // no sign of it. The title is text in every mode, the pair is held by a no-break space, and the attribute stays the VTuber's own words.
  it.each(MODES)("sets the title of each row in the %s card as plain text under its clamp, with no element inside it", (mode) => {
    const { container } = render(recordsCard(mode));
    const titles = [...container.querySelectorAll<HTMLElement>("p[title]")];
    expect(titles.map((title) => title.getAttribute("title"))).toEqual([LONGEST, "8/15（六）開的 2 場加起來", SIGN_OFF]);
    expect(titles.map((title) => title.textContent)).toEqual([
      "8/15（六）19:00 開台〈【耐久】唱到天亮〉", "8/15（六）開的 2 場加起來", "10/17（六）20:44 開台〈深夜聊天台〉",
    ]);
    for (const title of titles) {
      expect(title.className).toMatch(/\bline-clamp-[13]\b/);
      expect(title.childElementCount).toBe(0);
      expect(title.childNodes).toHaveLength(1);
    }
  });

  // Ruling R43: 「8 小時」 and 「3 週年」 in a title are held to their numbers by a no-break space, and the two characters of the unit
  // are held to each other by a word joiner (U+2060), so that a clamped line cannot break inside the unit and leave a lone 「時」 or 「年」.
  // The paragraph is still one text node, and the attribute that holds the whole title is the VTuber's own words.
  it.each(MODES)("holds the two characters of 「小時」 and 「週年」 in a title together in the %s card, and keeps the attribute plain", (mode) => {
    const title = "【3 週年】耐久 8 小時，唱到天亮";
    const doc = yearDocument();
    doc.records!.longest = { ...doc.records!.longest, title };
    const { container } = render(recordsCard(mode, recapContext(doc)));
    const detail = container.querySelector<HTMLElement>("p[title]")!;
    expect(detail.getAttribute("title")).toBe(`8/15（六）19:00 開台〈${title}〉`);
    expect(detail.textContent).toBe("8/15（六）19:00\u00a0開台〈【3\u00a0週\u2060年】耐久 8\u00a0小\u2060時，唱到天亮〉");
    // The whole-text query reads the words the view wrote: a no-break space is a space to it, and a word joiner is nothing.
    expect(byWholeText(`8/15（六）19:00 開台〈${title}〉`)).toBe(detail);
    expect(detail.childElementCount).toBe(0);
    expect(detail.childNodes).toHaveLength(1);
  });

  it("draws each row as a panel of the night, 22 px round", () => {
    render(recordsCard("page"));
    for (const kind of ["longest", "busiestDay", "latestSignOff"]) {
      expect(rowOf(kind)).toHaveClass("rounded-[22px]", "bg-[rgba(255,255,255,0.06)]", "border-[rgba(255,255,255,0.12)]");
    }
  });

  it("draws the story image with the three rows and the titles whole as text, with no link", () => {
    const { container } = render(recordsCard("story"));
    expect(screen.getAllByTestId(/^record-/)).toHaveLength(3);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("看這一場")).toBeNull();
    expect(screen.queryByText("前往 Twitch 頻道")).toBeNull();
    expect(byWholeText(LONGEST)).toHaveAttribute("title", LONGEST);
    expect(byWholeText(LONGEST)).not.toHaveClass("line-clamp-1");
    expect(byWholeText("11.6 小時")).toBeInTheDocument();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  it("draws the post image with a headline of one line and the titles clamped to one", () => {
    const { container } = render(recordsCard("post"));
    expect(screen.getAllByTestId(/^record-/)).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "這一年最拚的時候" })).toHaveClass("whitespace-nowrap");
    expect(byWholeText(LONGEST)).toHaveClass("line-clamp-1");
    expect(byWholeText(SIGN_OFF)).toHaveClass("line-clamp-1");
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });
});

describe("the three cards together", () => {
  const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
    rhythm: (ctx, mode) => rhythmCard(mode, ctx),
    calendar: (ctx, mode) => calendarCard(mode, ctx),
    records: (ctx, mode) => recordsCard(mode, ctx),
  };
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
  // These cards draw no picture at all, only icons and boxes, so there is none to wait.
  it.each(Object.keys(CARDS))("draws no picture in the %s card, which a share image would have to wait for", (id) => {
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

  it("are what every card that has a panel or a pill is made with", () => {
    const ctx = recapContext();
    const cards: [string, ReactElement][] = [
      ["cover", <CoverCard key="cover" view={coverView(ctx)} mode="page" />],
      ["totals", <TotalsCard key="totals" view={totalsView(ctx)} mode="page" />],
      ["summary", <SummaryCard key="summary" view={summaryView(ctx)} mode="page" />],
      ["rhythm", rhythmCard("page")],
      ["calendar", calendarCard("page")],
      ["records", recordsCard("page")],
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
  it("draws the rhythm, the calendar and the records from their views", () => {
    const ctx = recapContext();
    const rhythm = render(<CardBody view={rhythmView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    expect(screen.getByTestId("hour-bar-22")).toBeInTheDocument();
    rhythm.unmount();
    const calendar = render(<CardBody view={calendarView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "最長連續開了 14 天" })).toBeInTheDocument();
    expect(screen.getAllByTestId("calendar-month")).toHaveLength(12);
    calendar.unmount();
    render(<CardBody view={recordsView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "這一年最拚的時候" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toBeInTheDocument();
  });

  it("passes the mode on to each card", () => {
    const ctx = recapContext();
    for (const view of [rhythmView(ctx), calendarView(ctx), recordsView(ctx)]) {
      const { container, unmount } = render(<CardBody view={view} mode="story" ctx={ctx} />);
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      expect(screen.queryByTestId("chart-tip")).toBeNull();
      unmount();
    }
  });
});
