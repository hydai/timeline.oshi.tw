import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarCard } from "@/app/components/recap/cards/CalendarCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { LongestCard } from "@/app/components/recap/cards/LongestCard";
import { nameTier, nameUnits } from "@/app/components/recap/cards/nameWidth";
import { NightCard } from "@/app/components/recap/cards/NightCard";
import { PANEL, PANEL_PILL } from "@/app/components/recap/cards/panel";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { StampsCard } from "@/app/components/recap/cards/StampsCard";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { stampDelays } from "@/app/components/recap/motion";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews, summaryView } from "@/lib/recap/views/labels";
import { calendarView, longestView, nightView, rhythmView, stampsView } from "@/lib/recap/views/time";
import { monthDocument, recapContext, twitch, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The rhythm, calendar, stamp, longest stream and late night cards (UI §6.3, §6.4, spec §7.5 to §7.7, §13), each in the three modes of UI §7.4: the
// page, and the story and post images, which show no tip, no table and no link. Every expected string is written out by hand from the spec and the fixture,
// 汐月ミナ's 2026 and her 2026-11. jsdom lays nothing out, so what a browser does with these classes (the bars, the balanced lines,
// the glued numbers) is shown in the task's screenshots and measurements, not here.

const MODES: CardMode[] = ["page", "story", "post"];
/** U+00A0 NO-BREAK SPACE and U+2060 WORD JOINER: what `glueUnits` writes at the space of a pair and between the two characters of a unit. */
const NBSP = "\u00a0";
const WJ = "\u2060";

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

/** The size in px that an element's `text-[Npx]` class gives its text. */
const sizeOf = (element: Element) => Number(/text-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)?.[1]);

/** Every size in px that a class of an element of the render sets for its text. */
const sizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll("[class]")].flatMap((element) =>
    [...(element.getAttribute("class") ?? "").matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)].map((match) => Number(match[1])),
  );

/**
 * R15: the colours of a redrawn card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
 * every palette shares (the sticker yellow, the gold, the amber, white), and for shading only, black, white or a fixed colour at a reduced
 * opacity, which the card names in `shading`. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
 */
function expectOnlyRolesAndFixedColours(container: HTMLElement, { shading = [] }: { shading?: string[] } = {}) {
  const written = [...container.querySelectorAll("[class], [style]")].map((element) => `${element.getAttribute("class") ?? ""} ${element.getAttribute("style") ?? ""}`).join(" ");
  const hexes = [...written.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toUpperCase());
  for (const hex of hexes) expect(["#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF", "#FFF"]).toContain(hex);
  const rgbs = [...written.matchAll(/rgba?\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
  for (const rgb of rgbs) expect(["rgb(253,230,138)", "rgb(251,191,36)", "rgb(245,158,11)", "rgb(255,255,255)", ...shading]).toContain(rgb);
  expect(written).not.toMatch(/\b(?:bg|text|border|fill|stroke|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/);
  expect(written).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)|\bshadow|backdrop|mix-blend|bg-clip|recap-gradient-text|text-shadow|filter|blur/);
}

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

// The stamp card (spec §7.5, §10, §13, §14) is what a month's calendar is in the deck: a card with a title bar and a stamp on each day that
// was streamed, a band of the accent under the longest streak, and an amber ring round the busiest day. It is drawn on the light surface,
// in the roles of the VTuber's palette, which a test can only read as the classes that name them: what the colours come to is shown in the
// task's screenshots, with the palettes of the trial deck.
describe("the stamp card of a month", () => {
  const month = () => recapContext(monthDocument());
  const stampsCard = (mode: CardMode, ctx: RecapContext = month()) => <StampsCard view={stampsView(ctx)} mode={mode} />;
  const dayOf = (date: string) => screen.getByTestId(`day-${date}`);
  const stampsIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(".recap-stamp")];
  /** A month that starts on a Saturday, so that it takes six rows: 2026-08, with a stream on every third day. */
  function august() {
    const doc = monthDocument();
    doc.period = { id: "2026-08", kind: "month", from: "2026-08-01", to: "2026-08-31", tz: "Asia/Taipei", state: "frozen" };
    doc.calendar = { dayMinutes: Array.from({ length: 31 }, (_, index) => (index % 3 === 0 ? 120 : 0)), byMonth: null, streak: { days: 1, from: "2026-08-01", to: "2026-08-01" } };
    doc.totals.activeDays = 11;
    doc.records = null;
    return recapContext(doc);
  }

  it("shows the lead, the days, the streak, the card and the busiest day on the page", () => {
    render(stampsCard("page"));
    expect(byWholeText("11 月，汐月ミナ有")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "11 月有 17 天開台" });
    expect(within(heading).getByText("17")).toBeInTheDocument();
    expect(within(heading).getByText("天開台")).toBeInTheDocument();
    expect(byWholeText("11/14 到 11/21 連開 8 天")).toBeInTheDocument();
    const card = screen.getByRole("img", { name: "11 月有 17 天開台" });
    expect(card).toBe(screen.getByTestId("stamp-card"));
    expect(within(card).getByText("汐月ミナ 集點卡")).toBeInTheDocument();
    expect(within(card).getByText("2026.11")).toBeInTheDocument();
    expect(byWholeText("11/22 播最久，播了 8.0 小時")).toBeInTheDocument();
  });

  it("sets the days in the number font at 76 px, in the strong colour, with the unit beside it", () => {
    render(stampsCard("page"));
    const heading = screen.getByRole("heading", { name: "11 月有 17 天開台" });
    expect(heading).toHaveClass("flex", "items-baseline");
    const number = within(heading).getByText("17");
    expect(number).toHaveClass("recap-num", "text-[76px]", "text-recap-strong", "tabular-nums");
    expect(number.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
    expect(within(heading).getByText("天開台")).toHaveClass("text-[30px]", "whitespace-nowrap");
  });

  it("puts the streak on a tilted pill of the accent, in the ink, from three days", () => {
    render(stampsCard("page"));
    expect(byWholeText("11/14 到 11/21 連開 8 天")).toHaveClass("bg-recap-accent", "text-recap-ink", "rounded-full", "-rotate-2");
  });

  it("draws no pill for a streak of under three days, and still bands it", () => {
    const doc = monthDocument(); doc.calendar!.streak = { days: 2, from: "2026-11-15", to: "2026-11-16" };
    const { container } = render(stampsCard("page", recapContext(doc)));
    expect(screen.queryByText(/連開/)).toBeNull();
    expect(screen.queryByTestId("stamps-streak")).toBeNull();
    expect([...container.querySelectorAll<HTMLElement>("[data-testid='stamp-band']")].map((band) => [band.dataset.from, band.dataset.to])).toEqual([["2026-11-15", "2026-11-16"]]);
  });

  it("draws the card white, with a line of the palette round it, and a title bar in the palette's base", () => {
    render(stampsCard("page"));
    const card = screen.getByTestId("stamp-card");
    expect(card).toHaveClass("bg-white", "border-2", "border-recap-line", "overflow-hidden", "rounded-[18px]");
    const bar = within(card).getByText("汐月ミナ 集點卡").parentElement!;
    expect(bar).toHaveClass("bg-recap-base", "text-recap-on-base");
    expect(within(bar).getByText("2026.11")).toHaveClass("recap-num-label", "text-[12px]");
    expect(within(bar).getByText("汐月ミナ 集點卡")).toHaveClass("text-[14px]");
  });

  it("heads the seven columns with the weekdays from Sunday, which only the eye reads", () => {
    render(stampsCard("page"));
    const header = screen.getByTestId("stamp-weekdays");
    expect(header).toHaveAttribute("aria-hidden", "true");
    expect(header).toHaveClass("grid", "grid-cols-7", "text-recap-strong", "text-[12px]");
    expect([...header.children].map((cell) => cell.textContent)).toEqual(["日", "一", "二", "三", "四", "五", "六"]);
  });

  it("lays the days out in rows of seven from Sunday, with blanks where the month does not reach", () => {
    render(stampsCard("page"));
    const weeks = screen.getAllByTestId("stamp-week");
    expect(weeks).toHaveLength(5);
    const cellsOf = (week: HTMLElement) => [...week.querySelectorAll("[data-testid^='day-'], [data-testid='stamp-blank']")];
    expect(weeks.map((week) => cellsOf(week).map((cell) => cell.textContent))).toEqual([
      ["1", "2", "3", "4", "5", "6", "7"], ["8", "9", "10", "11", "12", "13", "14"], ["15", "16", "17", "18", "19", "20", "21"],
      ["22", "23", "24", "25", "26", "27", "28"], ["29", "30", "", "", "", "", ""],
    ]);
    for (const week of weeks) expect(week).toHaveClass("relative", "grid", "grid-cols-7");
    for (const blank of screen.getAllByTestId("stamp-blank")) expect(blank).toHaveAttribute("aria-hidden", "true");
  });

  it("draws six rows for a month that starts on a Saturday, with six blanks before its first day", () => {
    render(stampsCard("page", august()));
    const weeks = screen.getAllByTestId("stamp-week");
    expect(weeks).toHaveLength(6);
    expect(within(weeks[0]!).getAllByTestId("stamp-blank")).toHaveLength(6);
    expect(within(weeks[0]!).getByTestId("day-2026-08-01")).toBeInTheDocument();
    expect(within(weeks[5]!).getAllByTestId("stamp-blank")).toHaveLength(5);
    expect(screen.getAllByTestId(/^day-/)).toHaveLength(31);
  });

  it("stamps the 17 days that were streamed in the palette's base and prints the other 13 in the strong colour alone", () => {
    const { container } = render(stampsCard("page"));
    const stamps = stampsIn(container);
    expect(stamps.map((stamp) => stamp.textContent)).toEqual(["1", "4", "7", "10", "14", "15", "16", "17", "18", "19", "20", "21", "22", "24", "26", "28", "30"]);
    for (const stamp of stamps) {
      expect(stamp).toHaveClass("recap-stamp", "recap-num-label", "rounded-full", "bg-recap-base", "text-recap-on-base");
      expect(stamp.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
    }
    expect(dayOf("2026-11-01")).toHaveAttribute("data-stamped", "true");
    for (const date of ["2026-11-02", "2026-11-03", "2026-11-29"]) {
      expect(dayOf(date)).toHaveAttribute("data-stamped", "false");
      expect(dayOf(date).querySelector(".recap-stamp")).toBeNull();
      expect(dayOf(date)).toHaveClass("recap-num-label", "text-recap-strong");
    }
  });

  // The keyframes of the stamp own its `transform` and its `opacity`, and hold the last frame (globals.css), so a tilt on the stamp would be
  // thrown away when it lands: it goes on the element around it.
  it("tilts each stamp on the element around it, since the animation owns the stamp's transform and opacity", () => {
    const { container } = render(stampsCard("page"));
    const stamps = stampsIn(container);
    for (const stamp of stamps) {
      expect(stamp.className).not.toMatch(/rotate|scale|translate|opacity/);
      expect(stamp.getAttribute("style") ?? "").not.toMatch(/transform|rotate|opacity/);
      expect(stamp.parentElement!.getAttribute("style")).toMatch(/rotate\(-?\d+deg\)/);
    }
    expect(new Set(stamps.map((stamp) => stamp.parentElement!.getAttribute("style"))).size).toBeGreaterThan(5);
  });

  it("lays a band of the accent under the streak, one to each row that it runs over, and behind the days", () => {
    const { container } = render(stampsCard("page"));
    const bands = [...container.querySelectorAll<HTMLElement>("[data-testid='stamp-band']")];
    // 11/14 is a Saturday, the last cell of its row, and 11/15 to 11/21 is the whole of the next row.
    expect(bands.map((band) => [band.dataset.from, band.dataset.to])).toEqual([["2026-11-14", "2026-11-14"], ["2026-11-15", "2026-11-21"]]);
    for (const band of bands) {
      expect(band).toHaveClass("bg-recap-accent", "rounded-full");
      expect(band.parentElement).toHaveAttribute("aria-hidden", "true");
      expect(band.parentElement).toHaveClass("absolute", "inset-0", "z-0", "grid", "grid-cols-7");
    }
    expect(bands[0]!.closest("[data-testid='stamp-week']")).toBe(dayOf("2026-11-14").closest("[data-testid='stamp-week']"));
    expect(bands[1]!.closest("[data-testid='stamp-week']")).toBe(dayOf("2026-11-21").closest("[data-testid='stamp-week']"));
    // The day cells are above it, the stamps and the plain numbers alike.
    for (const day of screen.getAllByTestId(/^day-/)) expect(day).toHaveClass("relative", "z-10");
    for (const date of ["2026-11-14", "2026-11-18", "2026-11-21"]) expect(dayOf(date)).toHaveAttribute("data-streak", "true");
    expect(dayOf("2026-11-22")).toHaveAttribute("data-streak", "false");
  });

  it("puts the band in the columns of its days", () => {
    const { container } = render(stampsCard("page"));
    const columns = [...container.querySelectorAll<HTMLElement>("[data-testid='stamp-band']")].map((band) => band.getAttribute("style"));
    // The 14th is the seventh column, and 15 to 21 are all seven. A band takes a column to the next after its last: 「7 / 8」 and 「1 / 8」.
    expect(columns[0]).toMatch(/grid-column:\s*7\s*\/\s*8/);
    expect(columns[1]).toMatch(/grid-column:\s*1\s*\/\s*8/);
  });

  it("draws no band in a month with no streak of two days", () => {
    const doc = monthDocument(); doc.calendar!.streak = { days: 1, from: "2026-11-16", to: "2026-11-16" };
    const { container } = render(stampsCard("page", recapContext(doc)));
    expect(container.querySelectorAll("[data-testid='stamp-band']")).toHaveLength(0);
  });

  it("rings the busiest day in amber as part of its stamp, and says it under the card with the same ring", () => {
    const { container } = render(stampsCard("page"));
    const rings = container.querySelectorAll<HTMLElement>("[data-testid='busiest-ring']");
    expect(rings).toHaveLength(1);
    const ring = rings[0]!;
    expect(dayOf("2026-11-22")).toHaveAttribute("data-busiest", "true");
    expect(dayOf("2026-11-22")).toContainElement(ring);
    // It is inside the stamp, so it lands with it, and a card still pending does not show it.
    expect(ring.closest(".recap-stamp")).not.toBeNull();
    expect(ring).toHaveClass("rounded-full", "border-[2.5px]", "border-[#F59E0B]", "absolute");
    expect(ring).toHaveAttribute("aria-hidden", "true");
    const line = screen.getByTestId("stamps-busiest");
    expect(line).toHaveTextContent("11/22 播最久，播了 8.0 小時");
    const mark = within(line).getByTestId("busiest-mark");
    expect(mark).toHaveClass("rounded-full", "border-[2.5px]", "border-[#F59E0B]");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(line).toHaveClass("text-[15px]");
  });

  it("counts the streams of a busiest day that had more than one", () => {
    const doc = monthDocument(); doc.records!.busiestDay = { date: "2026-11-21", minutes: 384, sessions: 2 };
    render(stampsCard("page", recapContext(doc)));
    expect(byWholeText("11/21 播最久，2 場加起來 6.4 小時")).toBeInTheDocument();
    expect(dayOf("2026-11-21")).toHaveAttribute("data-busiest", "true");
    expect(dayOf("2026-11-22")).toHaveAttribute("data-busiest", "false");
  });

  // Review Focus 4: the busiest day is `records.busiestDay`, so a month with no records has neither the ring nor the sentence.
  it("leaves the ring and the last sentence out of a month with no records, and draws the rest", () => {
    const doc = monthDocument(); doc.records = null;
    const { container } = render(stampsCard("page", recapContext(doc)));
    expect(container.querySelector("[data-testid='busiest-ring']")).toBeNull();
    expect(container.querySelector("[data-testid='busiest-mark']")).toBeNull();
    expect(screen.queryByTestId("stamps-busiest")).toBeNull();
    expect(screen.queryByText(/播最久/)).toBeNull();
    expect(stampsIn(container)).toHaveLength(17);
    expect(screen.getByRole("heading", { name: "11 月有 17 天開台" })).toBeInTheDocument();
    expect(byWholeText("11/14 到 11/21 連開 8 天")).toBeInTheDocument();
  });

  it("tells a screen reader the month in one label, and keeps the hours of each day in a table that only the page has", () => {
    render(stampsCard("page"));
    const card = screen.getByRole("img", { name: "11 月有 17 天開台" });
    const table = screen.getByRole("table");
    // The table is hidden by a block around it: a table box cannot shrink to the 1 px of `sr-only`, and its height would scroll the card.
    expect(table.parentElement).toHaveClass("sr-only");
    expect(card).not.toContainElement(table);
    expect(within(table).getByText("每天播了多久")).toBeInTheDocument();
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(31);
    expect(within(rows[0]!).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["日期", "播了多久"]);
    expect(within(rows[1]!).getByRole("rowheader")).toHaveTextContent("11/1（日）");
    expect(within(rows[1]!).getByRole("cell")).toHaveTextContent("2.0 小時");
    expect(within(rows[2]!).getByRole("rowheader")).toHaveTextContent("11/2（一）");
    expect(within(rows[2]!).getByRole("cell")).toHaveTextContent("沒開台");
    expect(within(rows[22]!).getByRole("rowheader")).toHaveTextContent("11/22（日）");
    expect(within(rows[22]!).getByRole("cell")).toHaveTextContent("8.0 小時");
  });

  it.each(["story", "post"] as const)("leaves the table out of the %s image", (mode) => {
    const { container } = render(stampsCard(mode));
    expect(container.querySelector("table, .sr-only")).toBeNull();
    expect(screen.getByRole("img", { name: "11 月有 17 天開台" })).toBeInTheDocument();
  });

  it("hides the picture of the star from a screen reader, and draws the mockup's one gold star", () => {
    const { container } = render(stampsCard("page"));
    const stars = container.querySelectorAll("[data-sparkle]");
    expect(stars).toHaveLength(1);
    expect(stars[0]).toHaveAttribute("aria-hidden", "true");
    // R20: the light card keeps the yellows of its mockup, which a base surface may not.
    expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
  });

  it("balances the lead, breaks it as a headline does, and keeps every number with its unit", () => {
    render(stampsCard("page"));
    const lead = byWholeText("11 月，汐月ミナ有");
    expect(lead).toHaveClass("text-[18px]", "text-balance", "break-keep", "wrap-anywhere");
    expect(gluedIn(lead)).toEqual(["11 月"]);
    expect(gluedIn(byWholeText("11/14 到 11/21 連開 8 天"))).toEqual(["11/14 到", "11/21 連", "8 天"]);
    const busiest = byWholeText("11/22 播最久，播了 8.0 小時");
    expect(gluedIn(busiest)).toEqual(["11/22 播", "8.0 小時"]);
    expect(busiest).toHaveClass("text-balance");
  });

  // R23. The published names run to 22 characters of CJK and Latin, 14.4 full-width characters wide, and the next to 8.6 (nameUnits), and the
  // title bar says the name and 「集點卡」, 17.9 wide, between the card's two edges and beside its date. It must show the whole name, on the page
  // and in both images, for every name up to the longest that is published: the title steps down a size for a name that is not short (a
  // step that never goes under 11 px on the page or 10 px in an image), and takes a second line, balanced, where the first is not enough. Only
  // a longer name is cut, to two lines. jsdom lays nothing out, so these tests pin what it can see: the size that a name's tier gives the title,
  // that no class of the title cuts it, and that the bar grows for the second line instead; the fit itself is measured in a browser, in the
  // report of the task.
  describe("the title bar", () => {
    /** The shape of the longest published name: 5 kana and 17 other characters, 14.35 wide. */
    const NAME_LONGEST = "星乃ミナト / Hoshino Minato";
    /** 4 kana and 18 other characters, 13.9 wide. */
    const NAME_LONG = "汐月ミナ Shiozuki Minatoki";
    /** The shape of the next published, 8.6 wide: 2 kana and 12 other characters. */
    const NAME_NEXT = "ミナ Minato Yume";
    /** The structure of the second published name, 8.65 wide: 4 kana, a mark between two spaces, and 3 kana. */
    const NAME_SECOND = "星野ミナ / 月夜ユ";
    /** The structure of the third, 6.2 wide: 4 kana and 4 Latin letters, with no space. */
    const NAME_THIRD = "星野ミナMina";
    /** Longer than any that is published: 23.8 wide. */
    const NAME_BEYOND = "汐月ミナ / Shiozuki Mina 2nd Season Official";
    const NAMES_UP_TO_LONGEST = ["汐月ミナ", "ミ".repeat(7), "ミナ Mina", NAME_THIRD, NAME_NEXT, NAME_SECOND, NAME_LONG, NAME_LONGEST, "ミ".repeat(15)];
    /** The run structure of a name: W for a run of kana or Chinese characters, L for a run of Latin letters (each with its length), _ for a space, P for another mark. */
    const shapeOf = (name: string) => {
      const kind = (char: string) => (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(char) ? "W" : /[A-Za-z]/.test(char) ? "L" : char === " " ? "_" : "P");
      const runs: Array<[string, number]> = [];
      for (const char of name) {
        const last = runs.at(-1);
        if (last && last[0] === kind(char)) last[1] += 1;
        else runs.push([kind(char), 1]);
      }
      return runs.map(([k, length]) => (k === "W" || k === "L" ? `${k}${length}` : k)).join(" ");
    };
    /** The size of the title for a name of up to 7 wide (`full`) and for a wider one (`long`), in each mode: the post sits a step below the page. */
    const TITLE_SIZE = {
      page: { full: "text-[14px]", long: "text-[12px]" },
      story: { full: "text-[14px]", long: "text-[12px]" },
      post: { full: "text-[12px]", long: "text-[11px]" },
    } as const;
    const named = (name: string) => {
      const doc = monthDocument();
      doc.channel.displayName = name;
      return recapContext(doc);
    };
    /** The element that says the title of a card that is drawn for `name`. */
    const titleOf = (name: string) => screen.getByTitle(`${name} 集點卡`);

    it("is tried on names of the shapes that are published: 14.35, 13.9, 8.65, 8.6 and 6.2 wide, and one longer than any", () => {
      // The run structures of the three widest published names, and the widths that go with them (the names here are made up).
      expect(shapeOf(NAME_LONGEST)).toBe("W5 _ P _ L7 _ L6");
      expect(shapeOf(NAME_SECOND)).toBe("W4 _ P _ W3");
      expect(shapeOf(NAME_THIRD)).toBe("W4 L4");
      expect(nameUnits(NAME_SECOND)).toBeCloseTo(8.65);
      expect(nameUnits(NAME_THIRD)).toBeCloseTo(6.2);
      expect(Array.from(NAME_LONGEST)).toHaveLength(22);
      expect(nameUnits(NAME_LONGEST)).toBeCloseTo(14.35);
      expect(Array.from(NAME_LONG)).toHaveLength(22);
      expect(nameUnits(NAME_LONG)).toBeCloseTo(13.9);
      expect(nameUnits(NAME_NEXT)).toBeCloseTo(8.6);
      expect(nameUnits(NAME_BEYOND)).toBeCloseTo(23.8);
      expect(NAMES_UP_TO_LONGEST.map((name) => nameTier(name))).toEqual(["full", "full", "full", "full", "long", "long", "long", "long", "long"]);
      expect(nameTier(NAME_BEYOND)).toBe("beyond");
    });

    it.each(MODES)("sets the title at the size of the mockup for a name up to 7 wide, and a step smaller for a wider one, in the %s", (mode) => {
      const { full, long } = TITLE_SIZE[mode];
      for (const name of NAMES_UP_TO_LONGEST.concat(NAME_BEYOND)) {
        const { unmount } = render(stampsCard(mode, named(name)));
        const [fits, other] = nameTier(name) === "full" ? [full, long] : [long, full];
        expect(titleOf(name), name).toHaveClass(fits);
        expect(titleOf(name), name).not.toHaveClass(other);
        unmount();
      }
    });

    it("never sets the title under 11 px on the page, or under 10 px in an image", () => {
      const floor = { page: 11, story: 10, post: 10 };
      for (const mode of MODES) {
        for (const size of Object.values(TITLE_SIZE[mode])) expect(Number(/\[(\d+)px\]/.exec(size)![1]), `${mode} ${size}`).toBeGreaterThanOrEqual(floor[mode]);
      }
    });

    it.each(MODES)("never cuts a name up to the longest published, and gives the title a second line instead, in the %s", (mode) => {
      for (const name of NAMES_UP_TO_LONGEST) {
        const { unmount } = render(stampsCard(mode, named(name)));
        const title = titleOf(name);
        expect(title.textContent, name).toBe(`${name} 集點卡`);
        expect(title.className, name).not.toMatch(/truncate|line-clamp|text-ellipsis|text-clip|overflow-|whitespace-/);
        // It wraps between words, balanced, as a headline does (R25): never inside a run of kana or Chinese characters, and inside a run
        // only where the run cannot fit a line, which no published name does here.
        expect(title, name).toHaveClass("min-w-0", "text-balance", "break-keep", "wrap-anywhere");
        expect(title.className, name).not.toMatch(/word-break|break-normal|break-all/);
        // The bar has a least height and no height of its own, so that a second line makes it taller, and the date stays on it, whole.
        const bar = title.parentElement!;
        expect(bar, name).toHaveClass("flex", "items-center", "justify-between", "bg-recap-base", "text-recap-on-base");
        expect(bar.className, name).toMatch(/(?:^|\s)min-h-\d+/);
        expect(bar.className, name).not.toMatch(/(?:^|\s)h-\d/);
        expect(within(bar).getByText("2026.11"), name).toHaveClass("flex-none", "whitespace-nowrap");
        unmount();
      }
    });

    it.each(MODES)("cuts only a name longer than any published, to two lines, with the whole of it in the title, in the %s", (mode) => {
      render(stampsCard(mode, named(NAME_BEYOND)));
      const title = titleOf(NAME_BEYOND);
      expect(title).toHaveClass("line-clamp-2", "break-keep");
      expect(title).toHaveAttribute("title", `${NAME_BEYOND} 集點卡`);
      // The clamp of an image shows its 「…」 only on an element that holds nothing but text.
      expect(title.children).toHaveLength(0);
      expect(title.textContent).toBe(`${NAME_BEYOND} 集點卡`);
    });

    // R25. Spec §12: a line breaks only between words, with `keep-all` for CJK. A text that carries the VTuber's name takes the line breaking of
    // a headline (HEADLINE: balanced, kept whole between spaces, and anywhere only for a run that cannot fit a line), and not the
    // `[word-break:normal]` that is for the words that a headline sets apart (shows, categories, stream titles), which can be long with no space
    // in them. Without it 「…ミナ」 and 「ト / Hoshino Minato有」 were two lines of a lead at 360 px, and a lone 「有」 or 「卡」 was one break away.
    it.each(MODES)("breaks the lead and the title as a headline does, only between words, for every name up to the longest, in the %s", (mode) => {
      for (const name of NAMES_UP_TO_LONGEST.concat(NAME_BEYOND)) {
        const { unmount } = render(stampsCard(mode, named(name)));
        for (const [what, element] of [["lead", byWholeText(`11 月，${name}有`)], ["title", titleOf(name)]] as const) {
          for (const rule of HEADLINE.split(" ")) expect(element, `${what} ${name} ${rule}`).toHaveClass(rule);
          expect(element.className, `${what} ${name}`).not.toMatch(/word-break|break-normal|break-all/);
        }
        unmount();
      }
    });

    it("says the title in a plain string, so that the card's own words are what a screen reader and a test find", () => {
      render(stampsCard("page"));
      expect(titleOf("汐月ミナ")).toHaveTextContent("汐月ミナ 集點卡");
      expect(screen.getByText("汐月ミナ 集點卡")).toBe(titleOf("汐月ミナ"));
    });

    // M5: a number in the name is held to its unit, as everywhere else the name is shown (glueUnits), so that 「2 號機」 is never cut after 「2」.
    // The title holds nothing but text, which is what lets the clamp of a name beyond the longest draw its 「…」 (R39), and `title` is plain.
    it.each(MODES)("holds a number in the name to its unit in the title, which holds nothing but text, in the %s", (mode) => {
      render(stampsCard(mode, named("汐月ミナ 2 號機")));
      const title = titleOf("汐月ミナ 2 號機");
      expect(title.textContent).toBe("汐月ミナ 2\u00a0號機 集點卡");
      expect(title.children).toHaveLength(0);
      expect(title).toHaveAttribute("title", "汐月ミナ 2 號機 集點卡");
    });
  });

  // R24. A streak that runs over several rows has a band in each, and the bands of two rows must not touch: the mockup draws one band, and
  // a streak of three rows that merges into one lumpy block is not a band under each stamp. A band grows 4 px past its days at the sides,
  // which frames them, and so little above and below that the rows' gap, 6 px on the page and 4 px in a post, leaves 2 px between two.
  describe("the bands of the streak", () => {
    const PX = (token: string) => (token === "px" ? 1 : Number(token) * 4);
    const SCALE = "(\\d+(?:\\.\\d+)?|px)";
    it.each(MODES)("leave 2 px between the bands of two rows and frame their days by 4 px at the sides, in the %s", (mode) => {
      const { container } = render(stampsCard(mode));
      const bands = [...container.querySelectorAll<HTMLElement>("[data-testid='stamp-band']")];
      expect(bands.length).toBeGreaterThan(1);
      // The rows' own gap: the rows are the children of one box, and their cells are square, so a row is as tall as its stamps.
      const rows = bands[0]!.closest("[data-testid='stamp-week']")!.parentElement!;
      const gap = PX(new RegExp(`(?:^|\\s)gap-y-${SCALE}(?:\\s|$)`).exec(rows.className)![1]!);
      for (const band of bands) {
        const sides = PX(new RegExp(`(?:^|\\s)-mx-${SCALE}(?:\\s|$)`).exec(band.className)![1]!);
        const above = PX(new RegExp(`(?:^|\\s)-my-${SCALE}(?:\\s|$)`).exec(band.className)![1]!);
        expect(sides, mode).toBeGreaterThanOrEqual(4);
        expect(gap - 2 * above, mode).toBeGreaterThanOrEqual(2);
        expect(band.className, mode).not.toMatch(/(?:^|\s)-m-/);
      }
    });
  });

  describe("the stamps that land one by one", () => {
    const NO_PREFERENCE = "(prefers-reduced-motion: no-preference)";

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** A browser that has not been asked for less motion, and a watcher of elements that the test tells what is in view (as cards-basics.test.tsx does). */
    function stubBrowser() {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === NO_PREFERENCE, media: query, addEventListener: () => {}, removeEventListener: () => {},
      }));
      const watchers: Array<{ watched: Element[]; callback: IntersectionObserverCallback }> = [];
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          readonly watched: Element[] = [];
          constructor(readonly callback: IntersectionObserverCallback) {
            watchers.push(this);
          }
          observe(element: Element) {
            this.watched.push(element);
          }
          unobserve() {}
          disconnect() {}
        },
      );
      return {
        seeAll() {
          act(() => {
            for (const watcher of watchers) {
              watcher.callback(
                watcher.watched.map((target) => ({ target, intersectionRatio: 1, isIntersecting: true }) as IntersectionObserverEntry),
                watcher as unknown as IntersectionObserver,
              );
            }
          });
        },
      };
    }

    it("waits for the card to come into view, and then stamps in the order of the days, 30 ms apart", () => {
      const browser = stubBrowser();
      const { container } = render(stampsCard("page"));
      const root = container.querySelector("[data-motion]")!;
      expect(root).toHaveAttribute("data-motion", "pending");
      const stamps = stampsIn(container);
      expect(stamps).toHaveLength(17);
      expect(stamps.map((stamp) => stamp.style.animationDelay)).toEqual(stampDelays(17).map((delay) => `${delay}ms`));
      expect(stamps[0]!.style.animationDelay).toBe("0ms");
      expect(stamps[1]!.style.animationDelay).toBe("30ms");
      expect(stamps[16]!.style.animationDelay).toBe("480ms");
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      // The delays are the same once it plays: the stylesheet runs the animation with them.
      expect(stamps.map((stamp) => stamp.style.animationDelay)).toEqual(stampDelays(17).map((delay) => `${delay}ms`));
    });

    it("lands the last stamp of a month that has one on every day by 720 ms, so that the card is done within 900", () => {
      const doc = monthDocument();
      doc.calendar!.dayMinutes = new Array<number>(30).fill(60);
      doc.totals.activeDays = 30;
      const { container } = render(stampsCard("page", recapContext(doc)));
      const delays = stampsIn(container).map((stamp) => Number.parseFloat(stamp.style.animationDelay));
      expect(delays).toHaveLength(30);
      expect(delays.at(-1)).toBeLessThanOrEqual(720);
      expect(delays[1]).toBeLessThanOrEqual(30);
    });

    it.each(["story", "post"] as const)("draws every stamp in the %s image at once, whatever the page does, with nothing that moves", (mode) => {
      const browser = stubBrowser();
      const page = render(stampsCard("page"));
      const frame = render(stampsCard(mode));
      // Each card has its own root, and the image's is not inside the page's: a stamp of the image is not hidden by the page's phase (Ruling R12).
      expect(page.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "pending");
      expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
      expect(stampsIn(frame.container)).toHaveLength(17);
      expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
      browser.seeAll();
      expect(page.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "play");
      expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
      expect(frame.container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    });

    it("draws every stamp at once for a reader who asked for less motion", () => {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
      const { container } = render(stampsCard("page"));
      expect(container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
      expect(stampsIn(container)).toHaveLength(17);
    });
  });

  it("draws the story as the page is, and keeps the last sentence there", () => {
    const { container } = render(stampsCard("story"));
    expect(byWholeText("11 月，汐月ミナ有")).toBeInTheDocument();
    expect(byWholeText("11/14 到 11/21 連開 8 天")).toBeInTheDocument();
    expect(byWholeText("11/22 播最久，播了 8.0 小時")).toBeInTheDocument();
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
    expect(within(screen.getByRole("heading", { name: "11 月有 17 天開台" })).getByText("17")).toHaveClass("text-[76px]");
  });

  // Spec §11 lists what a post has of this card: the lead, the number and a smaller card, and takes the last sentence off. The pill is not in
  // the list, and with the 450 px of a post, the frame's own rows, and a month of six rows, there is no room for it.
  it("draws the post with the lead, the number and a smaller card, and without the pill and the last sentence", () => {
    const { container } = render(stampsCard("post"));
    expect(byWholeText("11 月，汐月ミナ有")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "11 月有 17 天開台" })).toBeInTheDocument();
    expect(screen.getByTestId("stamp-card")).toBeInTheDocument();
    expect(stampsIn(container)).toHaveLength(17);
    expect(screen.queryByTestId("stamps-streak")).toBeNull();
    expect(screen.queryByText(/連開/)).toBeNull();
    expect(screen.queryByTestId("stamps-busiest")).toBeNull();
    expect(screen.queryByText(/播最久/)).toBeNull();
    // Without the sentence there is no mark in the card for the sentence to name, but the card keeps its band and its ring.
    expect(container.querySelector("[data-testid='busiest-mark']")).toBeNull();
    expect(container.querySelectorAll("[data-testid='stamp-band']")).toHaveLength(2);
    expect(container.querySelectorAll("[data-testid='busiest-ring']")).toHaveLength(1);
  });

  it("sizes the post below the story, the number and the stamps both", () => {
    const sizeOf = (mode: CardMode, pick: (container: HTMLElement) => Element | null) => {
      const { container, unmount } = render(stampsCard(mode));
      const size = Number(/text-\[(\d+)px\]/.exec(pick(container)?.className ?? "")?.[1]);
      unmount();
      return size;
    };
    const number = (container: HTMLElement) => container.querySelector("h2 .recap-num");
    const stamp = (container: HTMLElement) => container.querySelector(".recap-stamp");
    expect(sizeOf("post", number)).toBeLessThan(sizeOf("story", number));
    expect(sizeOf("post", stamp)).toBeLessThan(sizeOf("story", stamp));
  });

  it("shows the story no more than the page, and the post no more than the story", () => {
    for (const ctx of [month(), august()]) {
      const [page, story, post] = MODES.map((mode) => {
        const { container, unmount } = render(stampsCard(mode, ctx));
        const texts = textsOf(container);
        unmount();
        return texts;
      });
      expect(story!.filter((text) => !page!.includes(text))).toEqual([]);
      expect(post!.filter((text) => !story!.includes(text))).toEqual([]);
    }
  });

  it.each(MODES)("keeps clear of the words no card may carry, in the %s", (mode) => {
    const { container } = render(stampsCard(mode));
    for (const word of BANNED_WORDS) expect(container.textContent).not.toContain(word);
  });

  // R15: the colours of the card are the roles of the palette, whatever the palette. The only colours a card writes itself are the four that
  // every palette shares: the sticker yellow, the gold, the amber of the ring, and white. Spec §12: no bold, and a share image has no
  // shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    const { container } = render(stampsCard(mode));
    const written = [...container.querySelectorAll("[class], [style]")].map((element) => `${element.getAttribute("class") ?? ""} ${element.getAttribute("style") ?? ""}`).join(" ");
    const hexes = [...written.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toUpperCase());
    for (const hex of hexes) expect(["#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF", "#FFF"]).toContain(hex);
    const rgbs = [...written.matchAll(/rgba?\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
    for (const rgb of rgbs) expect(["rgb(253,230,138)", "rgb(251,191,36)", "rgb(245,158,11)", "rgb(255,255,255)"]).toContain(rgb);
    expect(written).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)|\bshadow|backdrop|mix-blend|bg-clip|recap-gradient-text|text-shadow|filter|blur/);
  });

  it("draws every stamp of a month of six rows too, in every mode", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(stampsCard(mode, august()));
      expect(screen.getAllByTestId("stamp-week")).toHaveLength(6);
      expect(stampsIn(container)).toHaveLength(11);
      unmount();
    }
  });

  it("is the card the deck draws for the calendar of a month, and a year keeps its calendar", () => {
    const monthCtx = month();
    const yearCtx = recapContext();
    const monthCalendar = cardViews(monthCtx).find((view) => view.id === "calendar")!;
    const yearCalendar = cardViews(yearCtx).find((view) => view.id === "calendar")!;
    expect(monthCalendar).toMatchObject({ variant: "stamps", label: "集點卡" });
    expect("variant" in yearCalendar).toBe(false);
    expect(yearCalendar.label).toBe("年曆");
    expect(surfaceOf(monthCalendar)).toBe("light");
    expect(surfaceOf(yearCalendar)).toBe("night");
    const stamped = render(<CardBody view={monthCalendar} mode="page" ctx={monthCtx} />);
    expect(screen.getByTestId("stamp-card")).toBeInTheDocument();
    expect(screen.queryAllByTestId("calendar-month")).toHaveLength(0);
    stamped.unmount();
    render(<CardBody view={yearCalendar} mode="page" ctx={yearCtx} />);
    expect(screen.getAllByTestId("calendar-month")).toHaveLength(12);
    expect(screen.queryByTestId("stamp-card")).toBeNull();
  });
});

// The longest stream's card (spec §7.6, §11, §12, §14) is a number and a ticket on the soft surface: the hours of the longest stream, in the
// number font at the top of spec §12's range with 「小時」 on a tilted pill, and the stream as a ticket with its picture, its title, when it
// began and ended, a tear with two punches and a stub numbered by the day. It is drawn in the roles of the VTuber's palette, which a test can
// only read as the classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the longest stream's card", () => {
  const month = () => recapContext(monthDocument());
  const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
  const THUMBNAIL = "https://i.ytimg.com/vi/minaLong001/hqdefault.jpg";
  const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
  const ticketOf = () => screen.getByTestId("longest-ticket");
  const pictureOf = () => screen.getByTestId("longest-picture");
  /** The title of the stream in the ticket, which is the one paragraph that keeps the whole of it in `title`. */
  const titleOf = (container: HTMLElement) => container.querySelector<HTMLElement>("p[title]")!;
  /** The longest stream of a month, with its title and times changed. */
  function streamed(title: string, start = "2026-11-22T12:00:00Z", end = "2026-11-22T20:00:00Z") {
    const doc = monthDocument();
    doc.records!.longest = twitch("twitch:1101", title, start, end);
    return recapContext(doc);
  }

  it("shows the lead, the hours with their unit, and the ticket with the stream on it, on the page", () => {
    render(longestCard("page", month()));
    expect(byWholeText("11 月最長的一場，播了")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "8.0 小時" });
    expect(within(heading).getByText("8.0")).toBeInTheDocument();
    expect(within(heading).getByText("小時")).toBeInTheDocument();
    const ticket = ticketOf();
    expect(within(ticket).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toBeInTheDocument();
    expect(within(ticket).getByText("入場券")).toBeInTheDocument();
    expect(within(ticket).getByText("No.2026-11-22")).toBeInTheDocument();
  });

  it("reads a year's the same way", () => {
    render(longestCard("page"));
    expect(byWholeText("2026 年最長的一場，播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "11.6 小時" })).toBeInTheDocument();
    expect(within(ticketOf()).getByText("【耐久】唱到天亮")).toBeInTheDocument();
    expect(byWholeText("8/15 19:00 開播，播到隔天 06:36")).toBeInTheDocument();
    expect(within(ticketOf()).getByText("No.2026-08-15")).toBeInTheDocument();
  });

  it("sets the hours in the number font, in the ink, with the unit on a tilted pill of the palette's base", () => {
    render(longestCard("page", month()));
    const heading = screen.getByRole("heading", { name: "8.0 小時" });
    const number = within(heading).getByText("8.0");
    expect(number).toHaveClass("recap-num", "text-[132px]", "text-recap-ink", "tabular-nums");
    expect(number.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
    expect(within(heading).getByText("小時")).toHaveClass("-rotate-6", "rounded-full", "bg-recap-base", "text-recap-on-base", "whitespace-nowrap", "text-[24px]");
  });

  // Spec §12: the lead is 18 px, the big number 76 to 132, and the page's smallest text 11. The mockup's pill, 24 px, is a label of the number.
  it.each(["page", "story"] as const)("keeps to the sizes of spec §12 in the %s card, for the shortest number and the longest", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(longestCard(mode, ctx));
      const lead = container.querySelector("p")!;
      expect(sizeOf(lead)).toBe(18);
      const number = within(screen.getByRole("heading", { level: 2 })).getByText(/^\d+\.\d$/);
      expect(sizeOf(number)).toBeGreaterThanOrEqual(76);
      expect(sizeOf(number)).toBeLessThanOrEqual(132);
      for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(11);
      unmount();
    }
  });

  it("sets a number of more characters smaller, so that it and its pill fit a 320 px line", () => {
    const sized = (ctx: RecapContext) => {
      const { unmount } = render(longestCard("page", ctx));
      const size = sizeOf(within(screen.getByRole("heading", { level: 2 })).getByText(/^\d+\.\d$/));
      unmount();
      return size;
    };
    const long = monthDocument(); long.records!.longest = { ...long.records!.longest, minutes: 105 * 60 + 12 };
    expect(sized(month())).toBeGreaterThan(sized(recapContext()));
    expect(sized(recapContext())).toBeGreaterThan(sized(recapContext(long)));
    expect(sized(recapContext(long))).toBeGreaterThanOrEqual(76);
  });

  // M13: a 320 px screen leaves the card 280 px for its content, where a frame has 320. A number of four characters (「11.6」 to 「24.0」, every
  // stream of 10 hours or more) at 112 px and its pill ran 24 px past the area there, which scrolled sideways (measured at 320 x 640). Under 360
  // px the page sets it at the size of five characters; a frame is 360 px wide whatever the screen, so an image keeps its size.
  it.each(MODES)("sets a number of four characters a step smaller on a screen under 360 px only on the page, in the %s", (mode) => {
    render(longestCard(mode, recapContext()));
    const number = within(screen.getByRole("heading", { level: 2 })).getByText("11.6");
    if (mode === "page") expect(number).toHaveClass("text-[112px]", "max-[359px]:text-[92px]");
    else expect(number.className).not.toMatch(/max-\[/);
  });

  it("draws the ticket white and 18 px round, with a picture over a title, the times and a stub under a tear", () => {
    render(longestCard("page", month()));
    const ticket = ticketOf();
    expect(ticket).toHaveClass("bg-white", "rounded-[18px]", "overflow-hidden", "text-recap-ink");
    // The parts of the ticket, in the order they are read: the picture, the title, the times, the tear, and the stub.
    const order = [pictureOf(), within(ticket).getByText("週日聊天台"), byWholeText("11/22 20:00 開播，播到隔天 04:00"), screen.getByTestId("longest-tear"), within(ticket).getByText("入場券")];
    for (const [earlier, later] of order.slice(1).map((part, at) => [order[at]!, part] as const)) {
      expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toHaveClass("text-[13px]", "text-recap-strong", "text-balance");
    expect(within(ticket).getByText("入場券")).toHaveClass("text-[14px]");
    expect(within(ticket).getByText("No.2026-11-22")).toHaveClass("recap-num-label", "text-[12px]", "text-recap-strong", "whitespace-nowrap");
  });

  // The mockup's dash is the colour of its punches and of its page (#CDC3FF), which is the palette's soft: the tear reads as one cut.
  it("tears the ticket along a dashed line of the palette's soft, with a punch cut out of each side in the surface's own colour", () => {
    render(longestCard("page", month()));
    const tear = screen.getByTestId("longest-tear");
    expect(tear).toHaveAttribute("aria-hidden", "true");
    expect(tear.children).toHaveLength(3);
    const [line, left, right] = [...tear.children];
    expect(line).toHaveClass("border-t-2", "border-dashed", "border-recap-soft");
    for (const punch of [left!, right!]) expect(punch).toHaveClass("h-5", "w-5", "rounded-full", "bg-surface-bg");
    expect(left).toHaveClass("-left-2.5");
    expect(right).toHaveClass("-right-2.5");
    // The punches go past the ticket's sides, and the ticket cuts them off: they cannot make the card scroll sideways.
    expect(ticketOf()).toHaveClass("overflow-hidden");
  });

  it("puts the avatar on a square of the palette's base for a Twitch stream, which has no thumbnail", () => {
    const { container } = render(longestCard("page", month()));
    const picture = pictureOf();
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(picture).toHaveClass("bg-recap-base", "rounded-[10px]", "overflow-hidden");
    expect(within(picture).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("puts the thumbnail of a YouTube stream there, asked for with no referrer, and late on the page only", () => {
    const page = render(longestCard("page"));
    const thumbnail = pictureOf().querySelector("img")!;
    expect(thumbnail).toHaveAttribute("src", THUMBNAIL);
    expect(thumbnail).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(thumbnail).toHaveAttribute("loading", "lazy");
    expect(thumbnail).toHaveClass("h-full", "w-full", "object-cover");
    expect(screen.queryByTestId("palette-avatar")).toBeNull();
    page.unmount();
    // An image of the card is drawn from a stage off the screen, where a late picture is never asked for.
    for (const mode of ["story", "post"] as const) {
      const { unmount } = render(longestCard(mode));
      expect(pictureOf().querySelector("img")).toHaveAttribute("src", THUMBNAIL);
      expect(pictureOf().querySelector("img")).not.toHaveAttribute("loading");
      unmount();
    }
  });

  it("falls back to the avatar when the thumbnail does not load, and to the channel's initial when that does not either", () => {
    render(longestCard("page"));
    fireEvent.error(pictureOf().querySelector("img")!);
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(within(pictureOf()).getByTestId("palette-avatar")).toBeInTheDocument();
    fireEvent.error(pictureOf().querySelector("img")!);
    expect(pictureOf().querySelector("img")).toBeNull();
    expect(within(pictureOf()).getByText("汐")).toBeInTheDocument();
  });

  it("draws the avatar that the share panel put in the view in place of the address, and the initial of a channel with none", () => {
    const inlined = "data:image/png;base64,AAAA";
    const swapped = render(<LongestCard view={{ ...longestView(month()), avatar: inlined }} mode="story" />);
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", inlined);
    swapped.unmount();
    const none = monthDocument(); none.channel.avatar = null;
    const { container } = render(longestCard("story", recapContext(none)));
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(within(pictureOf()).getByText("汐")).toBeInTheDocument();
  });

  it("tries a new thumbnail when the card is given another one, though the last did not load", () => {
    const { rerender } = render(longestCard("page"));
    fireEvent.error(pictureOf().querySelector("img")!);
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", AVATAR);
    const other = yearDocument(); other.records!.longest = { ...other.records!.longest, thumbnail: "https://i.ytimg.com/vi/other/hqdefault.jpg" };
    rerender(longestCard("page", recapContext(other)));
    expect(pictureOf().querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/other/hqdefault.jpg");
  });

  // Spec §7.6: the title is written whole, on two lines at most. The share image draws the 「…」 of a clamp only on an element with nothing
  // inside it but text (Ruling R39), so the title is one text node, its numbers held to their units by no-break spaces and its pairs of
  // characters by word joiners (glueUnits), and the attribute that holds the whole of it is the VTuber's own words.
  it.each(MODES)("sets the title as plain text under its clamp, two lines or in a post one, with the whole of it in `title`, in the %s card", (mode) => {
    const { container } = render(longestCard(mode, streamed("【3 週年】耐久 8 小時，唱到天亮")));
    const title = titleOf(container);
    expect(title.getAttribute("title")).toBe("【3 週年】耐久 8 小時，唱到天亮");
    expect(title.textContent).toBe(`【3${NBSP}週${WJ}年】耐久 8${NBSP}小${WJ}時，唱到天亮`);
    expect(byWholeText("【3 週年】耐久 8 小時，唱到天亮")).toBe(title);
    expect(title.childElementCount).toBe(0);
    expect(title.childNodes).toHaveLength(1);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "text-recap-ink", "wrap-anywhere");
    expect(title).toHaveClass(mode === "post" ? "text-[14px]" : "text-[16px]");
  });

  // R25: a stream's title is the VTuber's own words, which are one run of characters with no space in it; held to a word it would never
  // break, so the title breaks like any text, and only a run that cannot fit its line is broken wherever it has to.
  it("lets the title break between any two characters, as the VTuber wrote it", () => {
    const { container } = render(longestCard("page", streamed("【遊戲】今天一定要破關！不破不睡")));
    const title = titleOf(container);
    expect(title.className).not.toMatch(/break-keep|whitespace-nowrap|truncate/);
  });

  it("links a Twitch stream to the channel, under the ticket, in a new tab, on a target of 44 px", () => {
    render(longestCard("page", month()));
    const link = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(link).toHaveAttribute("href", TWITCH_CHANNEL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveClass("-my-3", "py-3", "text-recap-strong");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(ticketOf()).not.toContainElement(link);
    expect(ticketOf().compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("links a YouTube stream to its page", () => {
    render(longestCard("page"));
    const link = screen.getByRole("link", { name: "看這一場" });
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaLong001");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("leaves the link out for a Twitch stream when the channel has no Twitch page, rather than leave a dead one", () => {
    const doc = monthDocument(); doc.channel.twitchUrl = null;
    render(longestCard("page", recapContext(doc)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws the ticket in the story with the title on two lines, and the post with it on one, and neither with a link", () => {
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(longestCard(mode, month()));
      expect(byWholeText("11 月最長的一場，播了")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "8.0 小時" })).toBeInTheDocument();
      expect(within(ticketOf()).getByText("週日聊天台")).toBeInTheDocument();
      expect(byWholeText("11/22 20:00 開播，播到隔天 04:00")).toBeInTheDocument();
      expect(within(ticketOf()).getByText("No.2026-11-22")).toBeInTheDocument();
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      expect(screen.queryByText(/前往 Twitch|看這一場/)).toBeNull();
      unmount();
    }
  });

  it("sizes the post below the story, the lead, the number and the ticket's picture all", () => {
    const measure = (mode: CardMode) => {
      const { container, unmount } = render(longestCard(mode, month()));
      const lead = sizeOf(container.querySelector("p")!);
      const number = sizeOf(within(screen.getByRole("heading", { level: 2 })).getByText("8.0"));
      const picture = Number(/h-\[(\d+)px\]/.exec(pictureOf().className)?.[1]);
      unmount();
      return { lead, number, picture };
    };
    const [story, post] = [measure("story"), measure("post")];
    expect(post.lead).toBeLessThan(story.lead);
    expect(post.number).toBeLessThan(story.number);
    expect(post.picture).toBeLessThan(story.picture);
    expect(measure("page")).toEqual(story);
  });

  it("keeps the post to 10 px or more, the least that a share image draws", () => {
    const { container } = render(longestCard("post", month()));
    for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(10);
  });

  it("puts one to three stars on the card, of the palette's accent, which every surface shows", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(longestCard(mode, month()));
      const stars = container.querySelectorAll<SVGElement>("[data-sparkle]");
      expect(stars.length).toBeGreaterThanOrEqual(1);
      expect(stars.length).toBeLessThanOrEqual(3);
      for (const star of stars) expect(star.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
      unmount();
    }
  });

  // As on the night's card: what is only for the eye and out of the flow paints over what is not, and the link under the ticket is in the flow. The
  // star and the tear's dash and punches let a click through (jsdom cannot hit-test, so it is the class that is pinned).
  it.each(MODES)("lets a click through the star and the tear, which are only for the eye, in the %s card", (mode) => {
    const { container } = render(longestCard(mode, month()));
    const sparkles = container.querySelectorAll("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    for (const sparkle of sparkles) expect(sparkle).toHaveClass("pointer-events-none");
    const tear = screen.getByTestId("longest-tear");
    expect(tear).toHaveClass("pointer-events-none");
    // The dash and the punches take `pointer-events` from the tear.
    expect(tear.querySelectorAll(".absolute")).toHaveLength(3);
    for (const layer of tear.querySelectorAll(".absolute")) expect(layer.closest(".pointer-events-none")).toBe(tear);
  });

  it("does not move: its root has no motion phase, and no class that plays one", () => {
    const { container } = render(longestCard("page", month()));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/recap-stamp|recap-pop|animate-/);
  });

  // R15: the colours of the card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
  // every palette shares. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(longestCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      unmount();
    }
  });

  it("has no sr-only table, which a bare one would make the card scroll for", () => {
    const { container } = render(longestCard("page", month()));
    expect(container.querySelector("table")).toBeNull();
  });

  it("is the card the deck draws for the longest stream, on the soft surface", () => {
    const ctx = month();
    const view = cardViews(ctx).find((candidate) => candidate.id === "longest")!;
    expect(surfaceOf(view)).toBe("soft");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("longest-ticket")).toBeInTheDocument();
  });
});

// The late night's card (spec §5.6, §7.7, §11, §12) is the latest sign-off in the sky: a moon and stars in the VTuber's accent, a pill with the
// part of the day over the clock in big figures, and under them a city whose one lit window, in the sticker yellow, is the stream. The sky is
// the card's own surface, which the deck and a share frame both paint, and so is the city, in black over whatever sky it is (R26): the card
// has the lit window and its windows, and what the stylesheet paints for the city is pinned in surfaces.test.ts.
describe("the late night's card", () => {
  const month = () => recapContext(monthDocument());
  const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
  const windowOf = () => screen.getByTestId("night-window");
  /** The pill and the clock, which are the two halves of the heading. */
  const partsOf = () => {
    const heading = screen.getByRole("heading", { level: 2 });
    return { heading, day: heading.children[0]!, clock: heading.children[1]! };
  };
  /** The latest sign-off of a month, with its title and times changed. */
  function signedOff(title: string, start = "2026-11-22T12:00:00Z", end = "2026-11-22T20:00:00Z") {
    const doc = monthDocument();
    doc.records!.latestSignOff = twitch("twitch:1201", title, start, end);
    return recapContext(doc);
  }

  it("shows the lead, the part of the day over the clock, the stream in the lit window, and its link on the page", () => {
    render(nightCard("page", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    const { heading, day, clock } = partsOf();
    expect(heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(day).toHaveTextContent("隔天半夜");
    expect(clock).toHaveTextContent("4:00");
    expect(within(windowOf()).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播")).toBeInTheDocument();
    expect(byWholeText("也是 11 月最長的一場")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toHaveAttribute("href", TWITCH_CHANNEL);
  });

  it("reads a year's, whose latest sign-off is not its longest stream, with no sentence about the longest", () => {
    render(nightCard("page"));
    expect(partsOf().heading).toHaveAccessibleName("隔天清晨 6:20");
    expect(partsOf().day).toHaveTextContent("隔天清晨");
    expect(partsOf().clock).toHaveTextContent("6:20");
    expect(within(windowOf()).getByText("深夜聊天台")).toBeInTheDocument();
    expect(byWholeText("10/17 20:44 開播")).toBeInTheDocument();
    expect(screen.queryByText(/最長的一場/)).toBeNull();
    expect(within(windowOf()).queryByText(/也是/)).toBeNull();
  });

  it("says 「也是 2026 年最長的一場」 for a year whose latest sign-off is its longest stream", () => {
    const doc = yearDocument(); doc.records!.latestSignOff = { ...doc.records!.longest };
    render(nightCard("page", recapContext(doc)));
    expect(byWholeText("也是 2026 年最長的一場")).toBeInTheDocument();
  });

  // P16: spec §7.7's order wins over the mockup's: the part of the day is first, the clock under it. The mockup's pill is under the clock.
  it("puts the pill of the part of the day first and the clock after it", () => {
    render(nightCard("page", month()));
    const { day, clock } = partsOf();
    expect(day.compareDocumentPosition(clock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(byWholeText("最晚的一次，播到").compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("outlines the part of the day in the sticker yellow, and sets the clock in it, in the number font", () => {
    render(nightCard("page", month()));
    const { day, clock } = partsOf();
    expect(day).toHaveClass("rounded-full", "border-[1.5px]", "border-[#FDE68A]", "text-[#FDE68A]", "text-[16px]", "whitespace-nowrap");
    expect(clock).toHaveClass("recap-num", "text-[#FDE68A]", "text-[132px]", "tabular-nums");
    expect(clock.className).not.toMatch(/font-(?:bold|black|semibold|extrabold)/);
  });

  // Spec §12: the lead is 18 px, the big number 76 to 132. The mockup's lead is 22 px and its window title 19, which spec §12 has no size for.
  it.each(["page", "story"] as const)("keeps to the sizes of spec §12 in the %s card, for a clock of four characters and of five", (mode) => {
    for (const ctx of [month(), signedOff("x", "2026-11-22T12:00:00Z", "2026-11-22T16:05:00Z")]) {
      const { container, unmount } = render(nightCard(mode, ctx));
      expect(sizeOf(container.querySelector("p")!)).toBe(18);
      expect(sizeOf(partsOf().clock)).toBeGreaterThanOrEqual(76);
      expect(sizeOf(partsOf().clock)).toBeLessThanOrEqual(132);
      for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(11);
      unmount();
    }
  });

  it("sets a clock of five characters smaller than one of four, so that it fits a 320 px line", () => {
    const four = render(nightCard("page", month()));
    const sizeOfFour = sizeOf(partsOf().clock);
    four.unmount();
    render(nightCard("page", signedOff("x", "2026-11-22T12:00:00Z", "2026-11-22T16:05:00Z")));
    expect(partsOf().clock).toHaveTextContent("12:05");
    expect(sizeOf(partsOf().clock)).toBeLessThan(sizeOfFour);
  });

  it("paints the moon, the four stars of the sky and the sparkles in the palette's accent, for the eye only", () => {
    const { container } = render(nightCard("page", month()));
    const moon = screen.getByTestId("night-moon");
    expect(moon).toHaveAttribute("aria-hidden", "true");
    expect(moon).toHaveClass("fill-recap-accent");
    const sky = screen.getByTestId("night-stars");
    expect(sky).toHaveAttribute("aria-hidden", "true");
    expect(sky.children).toHaveLength(4);
    for (const star of sky.children) expect(star).toHaveClass("rounded-full", "bg-recap-accent");
    const sparkles = container.querySelectorAll<SVGElement>("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    expect(sparkles.length).toBeLessThanOrEqual(3);
    for (const sparkle of sparkles) expect(sparkle.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
  });

  // The card has the whole of its area (R26), so the lead, the pill and the clock sit as high as 6 px under the top of it, on the smallest screen
  // with a title of two lines, and as low as 117 px at 390 x 844 and lower on a taller screen, and a star has to be where none of them can be:
  // 57% across or more, where the lead (which ends two fifths across) and the pill are not, and either above the clock, whose top is 81 px down
  // at the highest, or at the right edge, which the clock does not reach. A star at the end of the lead's line was seen to read as a stop, and
  // one behind the clock shows in its digits.
  it("keeps the stars of the sky off the lead, the pill and the clock, whatever the room that the card has", () => {
    render(nightCard("page", month()));
    const SMALLEST_ROOT = 498;
    const stars = [...screen.getByTestId("night-stars").children].map((star) => {
      const top = /(?:^|\s)top-\[(\d+)(px|%)\]/.exec(star.className)!;
      const left = /(?:^|\s)left-\[(\d+)%\]/.exec(star.className)!;
      return { top: top[2] === "px" ? Number(top[1]) : (Number(top[1]) / 100) * SMALLEST_ROOT, left: Number(left[1]) };
    });
    expect(stars).toHaveLength(4);
    for (const { top, left } of stars) {
      expect(left, `${left}% across`).toBeGreaterThanOrEqual(57);
      expect(top < 81 || left >= 90, `${Math.round(top)} px down, ${left}% across`).toBe(true);
    }
  });

  // What is only for the eye is out of the flow, so it is positioned, and a positioned box paints over (and takes the click that is meant for) what is
  // not: the layer of the stars covers the whole card, and the link under the windows is in the flow. A click on the link was seen, in the browser,
  // to land on that layer. jsdom cannot hit-test, so the class is what is pinned: on each layer, and on every absolutely positioned element of the card,
  // which has it itself or is in a layer that has it (a star takes `pointer-events` from the layer of the stars).
  it.each(MODES)("lets a click through each layer that is only for the eye, so that the link under the windows can be pressed, in the %s card", (mode) => {
    const { container } = render(nightCard(mode, month()));
    expect(screen.getByTestId("night-stars")).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("night-moon")).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("night-glow")).toHaveClass("pointer-events-none");
    const sparkles = container.querySelectorAll("[data-sparkle]");
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    for (const sparkle of sparkles) expect(sparkle).toHaveClass("pointer-events-none");
    // The layer of the stars and its four stars, the moon, the two sparkles and the glow: nine, and no more is out of the flow.
    const layers = container.querySelectorAll(".absolute");
    expect(layers).toHaveLength(9);
    for (const layer of layers) expect(layer.closest(".pointer-events-none"), layer.getAttribute("class") ?? "").not.toBeNull();
  });

  it("draws the stream in a window of the sticker yellow, in a glow of it, with the title in the ink and the rest in the strong colour", () => {
    render(nightCard("page", month()));
    const panel = windowOf();
    expect(panel).toHaveClass("bg-[#FDE68A]", "rounded-[8px]", "text-recap-ink");
    // The glow is the light that the window gives, a block behind it that a reader of the screen skips.
    const glow = screen.getByTestId("night-glow");
    expect(glow).toHaveAttribute("aria-hidden", "true");
    expect(glow).toHaveClass("bg-[rgba(253,230,138,0.14)]", "rounded-[16px]");
    expect(glow.parentElement).toBe(panel.parentElement);
    expect(within(panel).getByText("週日聊天台")).toHaveClass("text-[18px]", "text-recap-ink");
    expect(byWholeText("11/22 20:00 開播")).toHaveClass("text-[14px]", "text-recap-strong", "text-balance");
    expect(byWholeText("也是 11 月最長的一場")).toHaveClass("text-[14px]", "text-recap-strong", "text-balance");
  });

  it.each(MODES)("sets the title of the stream as plain text under its clamp, two lines or in a post one, with the whole of it in `title`, in the %s card", (mode) => {
    const { container } = render(nightCard(mode, signedOff("【3 週年】耐久 8 小時，唱到天亮")));
    const title = container.querySelector<HTMLElement>("p[title]")!;
    expect(title.getAttribute("title")).toBe("【3 週年】耐久 8 小時，唱到天亮");
    expect(title.textContent).toBe(`【3${NBSP}週${WJ}年】耐久 8${NBSP}小${WJ}時，唱到天亮`);
    expect(title.childElementCount).toBe(0);
    expect(title).toHaveClass(mode === "post" ? "line-clamp-1" : "line-clamp-2", "text-pretty", "text-recap-ink", "wrap-anywhere");
    expect(title.className).not.toMatch(/break-keep|whitespace-nowrap|truncate/);
  });

  // R26: the city is the sky's own paper (globals.css, pinned in surfaces.test.ts), for a card's content is cut off at the edge of its area and
  // cannot reach the edge of the page or the image. What the card does is stand on it: it has the whole of its area, with the lead and the
  // clock over the room that is left and the window and its windows under it, on the bottom.
  it("draws no city of its own, and stands the window on the bottom of its area, with the lead and the clock above it", () => {
    render(nightCard("page", month()));
    expect(screen.queryByTestId("night-skyline")).toBeNull();
    const root = screen.getByTestId("night");
    expect(root).toHaveClass("relative", "flex", "flex-1", "flex-col");
    const head = screen.getByTestId("night-head");
    const scene = screen.getByTestId("night-scene");
    // An automatic margin on each shares the room that is left between the top of the area, the heading and the window, and keeps the window
    // on the bottom, at the same height over the city whatever the screen or the title is.
    expect(head).toHaveClass("mt-auto");
    expect(scene).toHaveClass("mt-auto");
    expect(head.parentElement).toBe(root);
    expect(scene.parentElement).toBe(root);
    expect(head.compareDocumentPosition(scene) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(head).toContainElement(byWholeText("最晚的一次，播到"));
    expect(head).toContainElement(partsOf().heading);
    expect(head).not.toContainElement(windowOf());
    expect(scene).toContainElement(windowOf());
    expect(scene).toContainElement(screen.getByTestId("night-windows"));
    expect(scene).toContainElement(screen.getByRole("link", { name: "前往 Twitch 頻道" }));
  });

  // The link's tap target is 12 px past the link on each side, and past the card's own box that would make the area scroll: so the page's
  // card keeps 12 px under the link. An image has no link, and so nothing under its window.
  it("keeps 12 px under the link on the page, where its tap target hangs, and no padding in an image", () => {
    for (const [mode, padded] of [["page", true], ["story", false], ["post", false]] as const) {
      const { unmount } = render(nightCard(mode, month()));
      const root = screen.getByTestId("night");
      if (padded) expect(root).toHaveClass("pb-3");
      else expect(root.className).not.toMatch(/(?:^|\s)p[a-z]?-/);
      unmount();
    }
  });

  it("lights two of the ten windows of the city in the sticker yellow and leaves the others as faint as the sky lets them be", () => {
    render(nightCard("page", month()));
    const windows = screen.getByTestId("night-windows");
    expect(windows).toHaveAttribute("aria-hidden", "true");
    expect(windows.children).toHaveLength(10);
    const lit = [...windows.children].filter((window) => window.classList.contains("bg-[#FDE68A]"));
    const unlit = [...windows.children].filter((window) => window.classList.contains("bg-[rgba(255,255,255,0.08)]"));
    expect(lit).toHaveLength(2);
    expect(unlit).toHaveLength(8);
    for (const window of windows.children) expect(window).toHaveClass("rounded-[3px]");
  });

  it("links the stream under the window, in white, in a new tab, on a target of 44 px", () => {
    render(nightCard("page", month()));
    const link = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveClass("text-white", "-my-3", "py-3");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(windowOf().compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(windowOf()).not.toContainElement(link);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("links a YouTube stream to its page, and nothing when the channel has no Twitch page", () => {
    const doc = yearDocument(); doc.records!.latestSignOff = { ...doc.records!.longest };
    const youtube = render(nightCard("page", recapContext(doc)));
    expect(screen.getByRole("link", { name: "看這一場" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaLong001");
    youtube.unmount();
    const none = monthDocument(); none.channel.twitchUrl = null;
    render(nightCard("page", recapContext(none)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws the story as the page is, and says 「也是 11 月最長的一場」 there too, since the image may be posted alone", () => {
    const { container } = render(nightCard("story", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    expect(partsOf().heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(within(windowOf()).getByText("週日聊天台")).toBeInTheDocument();
    expect(byWholeText("11/22 20:00 開播")).toBeInTheDocument();
    expect(byWholeText("也是 11 月最長的一場")).toBeInTheDocument();
    expect(screen.getByTestId("night-windows").children).toHaveLength(10);
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  // Spec §11: a post has the lead, the time, a lower sky and the title on one line, which is less than the story has.
  it("draws the post with the lead, the time, a lower sky and the title on one line, and nothing more", () => {
    const { container } = render(nightCard("post", month()));
    expect(byWholeText("最晚的一次，播到")).toBeInTheDocument();
    expect(partsOf().heading).toHaveAccessibleName("隔天半夜 4 點");
    expect(within(windowOf()).getByText("週日聊天台")).toHaveClass("line-clamp-1");
    expect(screen.queryByText(/開播/)).toBeNull();
    expect(screen.queryByText(/也是/)).toBeNull();
    // The sky is lower: one row of windows where the story has two.
    expect(screen.getByTestId("night-windows").children).toHaveLength(5);
    expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  it("sizes the post below the story, the lead and the clock both", () => {
    const measure = (mode: CardMode) => {
      const { container, unmount } = render(nightCard(mode, month()));
      const sizes = { lead: sizeOf(container.querySelector("p")!), clock: sizeOf(partsOf().clock) };
      unmount();
      return sizes;
    };
    const [story, post] = [measure("story"), measure("post")];
    expect(post.lead).toBeLessThan(story.lead);
    expect(post.clock).toBeLessThan(story.clock);
    expect(measure("page")).toEqual(story);
  });

  it("keeps the post to 10 px or more, the least that a share image draws", () => {
    const { container } = render(nightCard("post", month()));
    for (const size of sizesIn(container)) expect(size).toBeGreaterThanOrEqual(10);
  });

  it("does not move: its root has no motion phase, and no class that plays one", () => {
    const { container } = render(nightCard("page", month()));
    expect(container.querySelector("[data-motion]")).toBeNull();
    expect(container.innerHTML).not.toMatch(/recap-stamp|recap-pop|animate-/);
  });

  // R15, with the shading rule: the colours of the card are the roles of the palette and the fixed colours, and white or a fixed colour at a
  // reduced opacity, which is how the glow and the windows that are not lit are shaded. The black of the city is the sky's (globals.css), and the
  // card has none: a card that drew it again would be drawing a city inside its area, the box that R26 took away.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    for (const ctx of [month(), recapContext()]) {
      const { container, unmount } = render(nightCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container, { shading: ["rgba(255,255,255,0.08)", "rgba(253,230,138,0.14)"] });
      unmount();
    }
  });

  it("has no sr-only table, which a bare one would make the card scroll for", () => {
    const { container } = render(nightCard("page", month()));
    expect(container.querySelector("table")).toBeNull();
  });

  it("is the card the deck draws for the late night, in the sky", () => {
    const ctx = month();
    const view = cardViews(ctx).find((candidate) => candidate.id === "night")!;
    expect(surfaceOf(view)).toBe("sky");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("night-window")).toBeInTheDocument();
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

  // The cover and the totals are drawn on their own surfaces now (Task 8), with the palette's colours: they have no panel of the night's.
  it("are what every card that has a panel or a pill is made with", () => {
    const ctx = recapContext();
    const cards: [string, ReactElement][] = [
      ["summary", <SummaryCard key="summary" view={summaryView(ctx)} mode="page" />],
      ["rhythm", rhythmCard("page")],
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
