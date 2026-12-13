import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { nameTier, nameUnits } from "@/app/components/recap/cards/nameWidth";
import { StampsCard } from "@/app/components/recap/cards/StampsCard";
import { stampDelays } from "@/app/components/recap/motion";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { stampsView } from "@/lib/recap/views/time";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext } from "../fixtures/recap";
import { expectOnlyRolesAndFixedColours, sizeOf as sizeOfElement, stubBrowser } from "./card-helpers";
import { BANNED_WORDS } from "./copy-guard";
import { breaksBeforeHeld, byWholeText, textsOf } from "./text-queries";

// The stamp card (spec §7.5, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no tip, no table and no link. Every
// expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026-11. jsdom lays nothing out, so what a browser does with these
// classes (the balanced lines, the glued numbers) is shown in the task's screenshots and measurements, not here.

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

/** The glued parts of an element: the numbers that NoBreakUnits holds to their units, and the name that a lead holds whole. */
const gluedIn = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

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

  // Its words break between phrases and not inside one (spec §12: `break-keep`), as the year's pill does.
  it("puts the streak on a tilted pill of the accent, in the ink, from three days", () => {
    render(stampsCard("page"));
    expect(byWholeText("11/14 到 11/21 連開 8 天")).toHaveClass("bg-recap-accent", "text-recap-ink", "rounded-full", "-rotate-2", "text-balance", "break-keep");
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

  // A month of six rows has a narrower card than one of five, and so smaller cells: a story is a picture of fixed size, with no room for a sixth row
  // of the cells that five rows have. Each width is pinned by the class that sets it: 324 and 268 px on the page and in the story, 244 and 216 in a post.
  it.each([
    ["page", "max-w-[324px]", "max-w-[268px]"],
    ["story", "max-w-[324px]", "max-w-[268px]"],
    ["post", "max-w-[244px]", "max-w-[216px]"],
  ] as const)("sets the card of a month of five rows at one width and the card of a month of six rows at a narrower one, in the %s", (mode, five, six) => {
    const fiveRows = render(stampsCard(mode));
    expect(screen.getAllByTestId("stamp-week")).toHaveLength(5);
    expect(screen.getByTestId("stamp-card")).toHaveClass(five);
    expect(screen.getByTestId("stamp-card")).not.toHaveClass(six);
    fiveRows.unmount();
    render(stampsCard(mode, august()));
    expect(screen.getAllByTestId("stamp-week")).toHaveLength(6);
    expect(screen.getByTestId("stamp-card")).toHaveClass(six);
    expect(screen.getByTestId("stamp-card")).not.toHaveClass(five);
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
    // The light card keeps the yellows of its mockup, which a base surface may not.
    expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
  });

  it("balances the lead, breaks it as a headline does, and keeps every number with its unit", () => {
    render(stampsCard("page"));
    const lead = byWholeText("11 月，汐月ミナ有");
    expect(lead).toHaveClass("text-[18px]", "text-balance", "break-keep", "wrap-anywhere");
    expect(gluedIn(lead)).toEqual(["11 月", "汐月ミナ"]);
    expect(gluedIn(byWholeText("11/14 到 11/21 連開 8 天"))).toEqual(["11/14 到", "11/21 連", "8 天"]);
    const busiest = byWholeText("11/22 播最久，播了 8.0 小時");
    expect(gluedIn(busiest)).toEqual(["11/22 播", "8.0 小時"]);
    expect(busiest).toHaveClass("text-balance");
  });

  /** The lead of the card for a VTuber named `name`, whose text is the view's: the runs that it holds in spans that do not wrap, and its places to break. */
  function stampsLead(name: string) {
    const doc = monthDocument();
    doc.channel.displayName = name;
    const view = stampsView(recapContext(doc));
    const { container } = render(<StampsCard view={view} mode="page" />);
    const lead = container.querySelector("p")!;
    expect(lead.textContent, name).toBe(view.lead);
    return { lead, held: gluedIn(lead), breaks: breaksBeforeHeld(lead) };
  }

  // The lead holds the name whole, as a NameLead does (heldName): where the name does not fit on the line, the whole of it goes to the next, after the
  // 「，」, where a place to break (`<wbr>`) lets WebKit break as well, which it does not do before a held name under `keep-all`.
  it("holds a name with a separator dot whole in the lead, with a place to break right before it, and its text is the lead's", () => {
    const { lead, held, breaks } = stampsLead("星野 · ルナ");
    expect(lead.textContent).toBe("11 月，星野 · ルナ有");
    expect(held).toEqual(["11 月", "星野 · ルナ"]);
    expect(breaks).toEqual([["，", "星野 · ルナ"]]);
  });

  // A name of two spellings is two names, each held whole, and the plain space after its slash is the one place where it breaks.
  it("holds each spelling of a name of two spellings whole in the lead, with a plain space after the slash", () => {
    const { lead, held, breaks } = stampsLead(NAME_22);
    expect(held).toEqual(["11 月", "愛海ヒソラ /", "Manaumi Hisora"]);
    expect(breaks).toEqual([["，", "愛海ヒソラ /"]]);
    const [, first, second] = lead.querySelectorAll("span.whitespace-pre");
    expect(first!.nextSibling).toBe(second!.previousSibling);
    expect(first!.nextSibling!.textContent).toBe(" ");
  });

  // Not one beyond the longest that is published, and not one with a spelling wider than the narrowest line of a lead, 27 capitals of about 18 em: such
  // a lead holds what it held before, the numbers with their units and the slash with the character before it, and has no place to break of its own.
  it.each([
    ["a name beyond the longest that is published", NAME_BEYOND, ["11 月", "ナ /"]],
    ["a name wider than the narrowest line of a lead", "HOSHINOMINATOSHIOZUKIRUNARU", ["11 月"]],
  ])("leaves %s as the lead had it", (_, name, runs) => {
    const { lead, held, breaks } = stampsLead(name);
    expect(held).toEqual(runs);
    expect(breaks).toEqual([]);
    expect(lead.textContent).toBe(`11 月，${name}有`);
  });

  // Spec §12: the sentence under the card breaks between its phrases, after its 「，」, as every sentence of the cards does, and not inside a phrase, where
  // a line of CJK text may break between any two characters. `break-keep` holds a phrase's characters together, and a line still breaks after its
  // punctuation, as CSS has it (keep-all holds letters, and not punctuation). jsdom lays out no lines, so what is pinned is the classes.
  it("breaks the busiest day's sentence only between its phrases", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(stampsCard(mode));
      expect(byWholeText("11/22 播最久，播了 8.0 小時")).toHaveClass("text-balance", "break-keep");
      unmount();
    }
  });

  // The published names run to 22 characters of CJK and Latin, 14.4 full-width characters wide, and the next to 8.6 (nameUnits), and the
  // title bar says the name and 「集點卡」, 17.9 wide, between the card's two edges and beside its date. It must show the whole name, on the page
  // and in both images, for every name up to the longest that is published: the title steps down a size for a name that is not short (a
  // step that never goes under 11 px on the page or 10 px in an image), and takes a second line, balanced, where the first is not enough. Only
  // a longer name is cut, to two lines. jsdom lays nothing out, so these tests pin what it can see: the size that a name's tier gives the title,
  // that no class of the title cuts it, and that the bar grows for the second line instead; the fit itself is measured in a browser, in the
  // report of the task.
  describe("the title bar", () => {
    /** The shape of the longest published name, 22 characters and 14.35 wide: 2 Han and 3 kana, 13 Latin letters, 3 spaces and a slash. */
    const NAME_LONGEST = "星乃ミナト / Hoshino Minato";
    /** 2 Han and 2 kana, 16 Latin letters and 2 spaces, 13.9 wide. */
    const NAME_LONG = "汐月ミナ Shiozuki Minatoki";
    /** The shape of the next published, 8.6 wide: 2 kana and 12 other characters. */
    const NAME_NEXT = "ミナ Minato Yume";
    /** The structure of the second published name, 8.65 wide: 2 Han and 2 kana, a slash between two spaces, and 2 Han and 1 kana. */
    const NAME_SECOND = "星野ミナ / 月夜ユ";
    /** The structure of the third, 6.2 wide: 2 Han, 2 kana and 4 Latin letters, with no space. */
    const NAME_THIRD = "星野ミナMina";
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

    // The size is read from the title that is drawn, for each name that the card is tried on, and not from the table above, which the card does not read.
    it.each(MODES)("never sets the title under 11 px on the page, or under 10 px in an image, whatever the name, in the %s", (mode) => {
      const floor = mode === "page" ? 11 : 10;
      for (const name of NAMES_UP_TO_LONGEST.concat(NAME_BEYOND)) {
        const { unmount } = render(stampsCard(mode, named(name)));
        // A title that names no size is one that this test has not read: it is NaN, and fails.
        expect(sizeOfElement(titleOf(name)), `${mode} ${name}`).toBeGreaterThanOrEqual(floor);
        unmount();
      }
    });

    it.each(MODES)("never cuts a name up to the longest published, and gives the title a second line instead, in the %s", (mode) => {
      for (const name of NAMES_UP_TO_LONGEST) {
        const { unmount } = render(stampsCard(mode, named(name)));
        const title = titleOf(name);
        // The space before a slash is a no-break space, so that no line starts with the slash.
        expect(title.textContent, name).toBe(`${name.replace(" /", "\u00a0/")} 集點卡`);
        expect(title.className, name).not.toMatch(/truncate|line-clamp|text-ellipsis|text-clip|overflow-|whitespace-/);
        // It wraps between words, balanced, as a headline does: never inside a run of kana or Chinese characters, and inside a run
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
      expect(title.textContent).toBe(`${NAME_BEYOND.replace(" /", "\u00a0/")} 集點卡`);
    });

    // Spec §12: a line breaks only between words, with `keep-all` for CJK. A text that carries the VTuber's name takes the line breaking of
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

    // A number in the name is held to its unit, as everywhere else the name is shown (glueUnits), so that 「2 號機」 is never cut after 「2」.
    // The title holds nothing but text, which is what lets the clamp of a name beyond the longest draw its 「…」, and `title` is plain.
    it.each(MODES)("holds a number in the name to its unit in the title, which holds nothing but text, in the %s", (mode) => {
      render(stampsCard(mode, named("汐月ミナ 2 號機")));
      const title = titleOf("汐月ミナ 2 號機");
      expect(title.textContent).toBe("汐月ミナ 2\u00a0號機 集點卡");
      expect(title.children).toHaveLength(0);
      expect(title).toHaveAttribute("title", "汐月ミナ 2 號機 集點卡");
    });
  });

  // A streak that runs over several rows has a band in each, and the bands of two rows must not touch: the mockup draws one band, and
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
    afterEach(() => {
      vi.unstubAllGlobals();
    });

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
      // Each card has its own root, and the image's is not inside the page's: a stamp of the image is not hidden by the page's phase.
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

  // The colours of the card are the roles of the palette, whatever the palette. The only colours a card writes itself are the four that
  // every palette shares: the sticker yellow, the gold, the amber of the ring, and white. Spec §12: no bold, and a share image has no
  // shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the four fixed colours alone, with no bold, shadow, backdrop, blend or clipped gradient, in the %s", (mode) => {
    const { container } = render(stampsCard(mode));
    expectOnlyRolesAndFixedColours(container);
  });

  it("draws every stamp of a month of six rows too, in every mode", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(stampsCard(mode, august()));
      expect(screen.getAllByTestId("stamp-week")).toHaveLength(6);
      expect(stampsIn(container)).toHaveLength(11);
      unmount();
    }
  });

  // Release 2's Task 5: a year's calendar is the stamp book (cards-time.test.tsx), which the deck tells from the stamp card by its `variant`.
  it("is the card the deck draws for the calendar of a month, and a year's is the stamp book", () => {
    const monthCtx = month();
    const yearCtx = recapContext();
    const monthCalendar = cardViews(monthCtx).find((view) => view.id === "calendar")!;
    const yearCalendar = cardViews(yearCtx).find((view) => view.id === "calendar")!;
    expect(monthCalendar).toMatchObject({ variant: "stamps", label: "集點卡" });
    expect(yearCalendar).toMatchObject({ variant: "book", label: "集點冊" });
    expect(surfaceOf(monthCalendar)).toBe("light");
    expect(surfaceOf(yearCalendar)).toBe("light");
    const stamped = render(<CardBody view={monthCalendar} mode="page" ctx={monthCtx} />);
    expect(screen.getByTestId("stamp-card")).toBeInTheDocument();
    expect(screen.queryByTestId("book")).toBeNull();
    stamped.unmount();
    render(<CardBody view={yearCalendar} mode="page" ctx={yearCtx} />);
    expect(screen.getAllByTestId("book-row")).toHaveLength(12);
    expect(screen.queryByTestId("stamp-card")).toBeNull();
  });
});
