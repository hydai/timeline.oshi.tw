import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { HOLOGRAPHIC_FRAME } from "@/app/components/recap/cards/holographic";
import { widthEm } from "@/app/components/recap/cards/nameWidth";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { NoBreakUnits } from "@/app/components/recap/NoBreakUnits";
import type { RecapDocument } from "@/lib/recap/types";
import type { RecapContext } from "@/lib/recap/views/context";
import { summaryView } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectOnlyRolesAndFixedColours, sizeOf, sizesIn } from "./card-helpers";
import { breaksBeforeHeld, byWholeText, textBeforeBreaks, textsOf } from "./text-queries";
import { untitledMonthDocument } from "./untitled-month";

// The collector's card of a month and of a year, in the three modes of UI §7.4: the page, and the story and post images. Every expected
// string is written out by hand from the spec and the fixture, 汐月ミナ's 2026 and her 2026-11.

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
    // A small number label is Nunito 800 (spec §12), as the cover's number and the ticket's stub are, and not the big numbers' 900.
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

  // The title pill gets a sticker-yellow star for every title, not the mockup's moon, which only fits 夜行性.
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
    unmount();
    // The same year with a stream in every band says 「每個時段都有播」.
    render(collector(mode, recapContext(yearEdgeDocument())));
    expect(byWholeText("3/15 起，每個時段都有播，平均每週 6.3 場")).toBe(screen.getByTestId("summary-reason"));
  });

  /** The edge year, 全天候 with 6.3 sessions a week, with these shares of the day, and its window from `from`: 3/15 unless it says otherwise. */
  const edgeWith = ([morning, afternoon, prime, night]: [number, number, number, number], from = "2026-03-15") => {
    const doc = yearEdgeDocument();
    doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
    doc.archetype!.window.from = from;
    return recapContext(doc);
  };

  /** The text of each held span (`span.whitespace-pre`) of an element, in order. */
  const heldSpansOf = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

  /**
   * The runs of an element's text that a line cannot break inside, as the card writes it: a span that does not wrap is one run whole, and the plain text breaks
   * at its spaces and after its 「，」 and 「、」. The reason keeps a phrase's characters together (`break-keep`), and a browser breaks such a line after those marks
   * and at those spaces and nowhere else. A `<wbr>` is a place to break right after the 「，」 that stands before it, which the text has already.
   */
  const runsOf = (element: Element): string[] => {
    const runs: string[] = [];
    let run = "";
    const end = () => {
      if (run !== "") runs.push(run);
      run = "";
    };
    for (const node of element.childNodes) {
      if (node instanceof HTMLElement) {
        run += node.textContent;
        continue;
      }
      for (const char of node.textContent ?? "") {
        if (char === " ") {
          end();
          continue;
        }
        run += char;
        if (char === "，" || char === "、") end();
      }
    }
    end();
    return runs;
  };

  // The list of bands that an allday year's reason names is held whole, as a lead holds the VTuber's name (NoBreakUnits' `whole`): one span that does not wrap, in the
  // three sizes of the card, and a line ends before it or after it and never inside it. WebKit does not break between a 「，」 and a held span, so the 「，」 before the list
  // has a place to break (`<wbr>`) right after it. Only the list is held: 「都有播」 after it is plain text, which no line breaks from the list under `break-keep`.
  it.each(MODES)("holds the list of bands in the reason of the %s card whole, with a place to break before it after the start of its window", (mode) => {
    const cases: Array<[text: string, ctx: RecapContext, held: string[], breaks: Array<[before: string, held: string | null]>]> = [
      [
        "3/15 起，午後、黃金時段和深夜都有播，平均每週 6.3 場", edgeWith([0, 0.3, 0.4, 0.3]),
        ["3/15 起", "午後、黃金時段和深夜", "6.3 場"], [["，", "午後、黃金時段和深夜"]],
      ],
      [
        "10 月起，晨間、午後和黃金時段都有播，平均每週 6.3 場", edgeWith([0.2, 0.4, 0.4, 0], "2026-10-01"),
        ["10 月", "晨間、午後和黃金時段", "6.3 場"], [["起，", "晨間、午後和黃金時段"]],
      ],
      [
        "3/15 起，午後和深夜都有播，平均每週 6.3 場", edgeWith([0, 0.5, 0, 0.5]),
        ["3/15 起", "午後和深夜", "6.3 場"], [["，", "午後和深夜"]],
      ],
    ];
    for (const [text, ctx, held, breaks] of cases) {
      const { unmount } = render(collector(mode, ctx));
      const reason = screen.getByTestId("summary-reason");
      expect(byWholeText(text), text).toBe(reason);
      expect(heldSpansOf(reason), text).toEqual(held);
      expect(breaksBeforeHeld(reason), text).toEqual(breaks);
      unmount();
    }
  });

  // A reason that starts with the list, as one whose window starts on the year's first day does, has no 「，」 before it and no place to break: a line begins there.
  it.each(MODES)("holds the list of bands in the reason of the %s card whole, with no place to break before it at the start of the reason", (mode) => {
    const cases: Array<[text: string, ctx: RecapContext, held: string[]]> = [
      ["午後、黃金時段和深夜都有播，平均每週 6.3 場", edgeWith([0, 0.3, 0.4, 0.3], "2026-01-01"), ["午後、黃金時段和深夜", "6.3 場"]],
      ["午後和深夜都有播，平均每週 6.3 場", edgeWith([0, 0.5, 0, 0.5], "2026-01-01"), ["午後和深夜", "6.3 場"]],
    ];
    for (const [text, ctx, held] of cases) {
      const { unmount } = render(collector(mode, ctx));
      const reason = screen.getByTestId("summary-reason");
      expect(byWholeText(text), text).toBe(reason);
      expect(heldSpansOf(reason), text).toEqual(held);
      expect(reason.querySelector("wbr"), text).toBeNull();
      unmount();
    }
  });

  // WebKit does not break between a 「，」 and any held span, a date's or a numeral's as well as a list's: the reason of a year of the band that decided it, from 10/15, is
  // 「10/15 起，六成的時間在黃金時段播，」 over 「平均每週 4.1 場」 at 320 px in WebKit 27.2, its first line 8.5 px past its 232 px box, where Chromium 156 breaks after the first
  // 「，」. The 「，」 before the numeral 「六成」 has a place to break (`<wbr>`) right after it, as the 「，」 before a list has, whether the window starts on a day, 「10/15 起」, or on the
  // first of a month, 「10 月起」. The span after a space, 「4.1 場」, has none.
  it.each(MODES)("writes a place to break before the held numeral after the 「，」 in the reason of the %s card of a year of the band that decided it", (mode) => {
    const cases: Array<[text: string, from: string, held: string[], breaks: Array<[before: string, held: string | null]>]> = [
      ["10/15 起，六成的時間在黃金時段播，平均每週 4.1 場", "2026-10-15", ["10/15 起", "六成", "4.1 場"], [["，", "六成"]]],
      ["12/15 起，六成的時間在黃金時段播，平均每週 4.1 場", "2026-12-15", ["12/15 起", "六成", "4.1 場"], [["，", "六成"]]],
      ["10 月起，六成的時間在黃金時段播，平均每週 4.1 場", "2026-10-01", ["10 月", "六成", "4.1 場"], [["起，", "六成"]]],
    ];
    for (const [text, from, held, breaks] of cases) {
      const doc = yearDocument();
      doc.archetype!.window.from = from;
      const { unmount } = render(collector(mode, recapContext(doc)));
      const reason = screen.getByTestId("summary-reason");
      expect(byWholeText(text), text).toBe(reason);
      expect(heldSpansOf(reason), text).toEqual(held);
      expect(breaksBeforeHeld(reason), text).toEqual(breaks);
      unmount();
    }
  });

  /** The reasons that name no list of bands, with the runs that a line breaks between: a month's, and a year's of the band that decided it, of one band and of all four. */
  const noListReasons = (): Array<[what: string, doc: RecapDocument, text: string, runs: string[]]> => {
    // The month that earns no title, with what 同步雙開 and 雙棲 take: the first rule that it meets is the title.
    const both = untitledMonthDocument();
    both.totals.byPlatform.bothMinutes = 1800;
    const dual = untitledMonthDocument();
    dual.totals.byPlatform.youtube.sessions = 8;
    dual.totals.byPlatform.twitch.sessions = 20;
    const oneBand = yearEdgeDocument();
    oneBand.archetype!.evidence.shares = { morning: 0, afternoon: 0, prime: 0, night: 1 };
    return [
      ["a month's with no 「，」", both, "YouTube 和 Twitch 同時開了 30 小時", ["YouTube", "和", "Twitch", "同時開了", "30 小時"]],
      ["a month's with a 「，」", dual, "YouTube 播了 8 場，Twitch 播了 20 場", ["YouTube", "播了", "8 場，", "Twitch", "播了", "20 場"]],
      ["a month's of the 500th session", monthDocument(), "11/24 是 timeline 上的第 500 場", ["11/24 是", "timeline", "上的第", "500 場"]],
      ["a year's of the band that decided it", yearDocument(), "10 月起，六成的時間在黃金時段播，平均每週 4.1 場", ["10 月起，", "六成的時間在黃金時段播，", "平均每週", "4.1 場"]],
      ["a year's of one band", oneBand, "3/15 起，只在深夜播，平均每週 6.3 場", ["3/15 起，", "只在深夜播，", "平均每週", "6.3 場"]],
      ["a year's of all four bands", yearEdgeDocument(), "3/15 起，每個時段都有播，平均每週 6.3 場", ["3/15 起，", "每個時段都有播，", "平均每週", "6.3 場"]],
    ];
  };

  // Only a list of bands is held whole: every other reason is written as NoBreakUnits writes it without `whole`. A month's reason is set in the same markup,
  // and one with no 「，」 has nowhere to break but its spaces, so holding it whole would run it out of a line of 232 px.
  it.each(MODES)("writes a reason that names no list of bands in the %s card as NoBreakUnits writes it without `whole`", (mode) => {
    for (const [what, doc, text] of noListReasons()) {
      const { unmount } = render(collector(mode, recapContext(doc)));
      const reason = screen.getByTestId("summary-reason");
      expect(byWholeText(text), what).toBe(reason);
      const without = render(<NoBreakUnits text={text} />);
      expect(reason.innerHTML, what).toBe(without.container.innerHTML);
      without.unmount();
      unmount();
    }
  });

  it("breaks a reason that names no list of bands at its commas and its spaces, in every mode", () => {
    for (const mode of MODES) {
      for (const [what, doc, text, runs] of noListReasons()) {
        const { unmount } = render(collector(mode, recapContext(doc)));
        const reason = screen.getByTestId("summary-reason");
        expect(byWholeText(text), `${what}, ${mode}`).toBe(reason);
        expect(runsOf(reason), `${what}, ${mode}`).toEqual(runs);
        unmount();
      }
    }
  });

  // An allday year that lists three bands names them in its reason, which is longer than 「每個時段都有播」. The longest are 「12/15 起，晨間、午後和黃金時段都有播，
  // 平均每週 12.3 場」, 「12/15 起，午後、黃金時段和深夜都有播，平均每週 12.3 場」 and the one of 晨間, 黃金時段 and 深夜. The list is held whole, so a line breaks after the 「，」
  // before it or after the 「，」 that follows 「都有播」, and the widest run of the reason is the list with 「都有播，」 after it: a run wider than the line runs out of the card,
  // as a phrase of the note would (no-break-units.test.tsx). jsdom lays out no lines, so each run is measured in Huninn's own advances (widthEm) against the line that the reason is set
  // on: the body of the card, 232 px on a page of 320 px (a card of 280 px, less 8 px of frame and 16 of body on each side), 252 px on a page from 360 px and in a story,
  // and 256 px in a post, whose body pads 14 px. The reason is 14 px in the first three and 12 in a post. The list of three bands with 「都有播，」 is 14 em, 196 px at
  // 14 px, with 36 px to spare at 320 px (88 px in a post, at 12 px), and the list of two bands is 11 em with it. A third line of the reason is 20.3 px at 14 px: the photo
  // gives it up, as for any line of the body (LOOK).
  it.each([
    ["12/15 起，晨間、午後和黃金時段都有播，平均每週 12.3 場", [0.2, 0.4, 0.4, 0], ["12/15 起，", "晨間、午後和黃金時段都有播，", "平均每週", "12.3 場"], 14],
    ["12/15 起，午後、黃金時段和深夜都有播，平均每週 12.3 場", [0, 0.4, 0.3, 0.3], ["12/15 起，", "午後、黃金時段和深夜都有播，", "平均每週", "12.3 場"], 14],
    ["12/15 起，晨間、黃金時段和深夜都有播，平均每週 12.3 場", [0.3, 0, 0.4, 0.3], ["12/15 起，", "晨間、黃金時段和深夜都有播，", "平均每週", "12.3 場"], 14],
    ["12/15 起，午後和黃金時段都有播，平均每週 12.3 場", [0, 0.5, 0.5, 0], ["12/15 起，", "午後和黃金時段都有播，", "平均每週", "12.3 場"], 11],
    ["12/15 起，黃金時段和深夜都有播，平均每週 12.3 場", [0, 0, 0.5, 0.5], ["12/15 起，", "黃金時段和深夜都有播，", "平均每週", "12.3 場"], 11],
  ] as const)("keeps each run of the reason 「%s」 inside the line of the card, on a page of 320 px, from 360 px, in a story and in a post", (reason, shares, runs, em) => {
    const longest = yearEdgeDocument();
    longest.archetype!.window.from = "2026-12-15";
    longest.archetype!.evidence.sessionsPerWeek = 12.3;
    const [morning, afternoon, prime, night] = shares;
    longest.archetype!.evidence.shares = { morning, afternoon, prime, night };
    for (const [where, mode, line] of [["a page of 320 px", "page", 232], ["a page from 360 px", "page", 252], ["a story", "story", 252], ["a post", "post", 256]] as const) {
      const { unmount } = render(collector(mode, recapContext(longest)));
      const element = screen.getByTestId("summary-reason");
      expect(byWholeText(reason), where).toBe(element);
      // The runs that the measure reads are the ones that the card draws, so that it cannot pass by measuring something else.
      expect(runsOf(element), where).toEqual(runs);
      const widest = Math.max(...runsOf(element).map(widthEm));
      expect(widest, where).toBeCloseTo(em, 3);
      expect(widest * sizeOf(element), where).toBeLessThan(line);
      unmount();
    }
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

  // Review Focus 5: a long name is two lines at most, balanced. The longest that is published is never cut; a name beyond it is cut to two
  // lines with the whole of it in `title`, a plain string (an image shows the 「…」 of a clamp only on an element that holds nothing but text).
  it.each(MODES)("holds a long name to two balanced lines in the %s card, and cuts only a name beyond the longest that is published", (mode) => {
    const beyond = render(collector(mode, named(NAME_BEYOND)));
    const clamped = screen.getByTestId("summary-name");
    expect(clamped).toHaveClass("line-clamp-2", "text-balance");
    expect(clamped).toHaveAttribute("title", NAME_BEYOND);
    expect(clamped.childElementCount).toBe(0);
    // The space before the slash is a no-break space, so that no line starts with the slash.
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

  // The name breaks as a headline does: between words, balanced, and anywhere only for a run that cannot fit a line, with nothing around the name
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

  // The hours are the totals card's. A month of one stream of 354 minutes prints 5.9 beside its longest stream of 5.9, where whole hours would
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

  // The address breaks after each slash and holds a month's query to its slug, as BreakAfterSlashes says; jsdom lays nothing out, so this pins what the card writes.
  it.each(MODES)("breaks the address after each slash and holds its query to its slug, with its text as it was, in the %s card", (mode) => {
    for (const [ctx, address, held] of [
      [recapContext(), "timeline.oshi.tw/recap/2026/mina", []],
      [recapContext(monthDocument()), "timeline.oshi.tw/recap/2026/mina?month=11", ["?month=11"]],
    ] as const) {
      const { unmount } = render(collector(mode, ctx));
      const url = screen.getByTestId("summary-url");
      expect(url.textContent, address).toBe(summaryView(ctx).url);
      expect(url.textContent, address).toBe(address);
      expect(textBeforeBreaks(url), address).toEqual(["timeline.oshi.tw/", "recap/", "2026/"]);
      // The slug of this address has no hyphen, so a month's query is the one run of it that does not wrap, and a year's address has none.
      expect([...url.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent), address).toEqual(held);
      expect(url, address).toHaveClass("break-words");
      unmount();
    }
  });

  // The note broke inside a phrase on real data, 「非官方統計 · 算到 12/31 · YouTube」 over 「6/12 起 · Twitch 10/1 起」. Each phrase is a span that does not
  // wrap, with its dot at the end of it, and the plain space after each dot is all that lies between two of them: a line breaks only after a dot, and never
  // inside a phrase or before a dot, since a line does not start with a separating dot. The page, the story and the post are one element. The landscape and
  // the link preview draw it alike.
  it("holds each phrase of the note whole, so that a line breaks only after a dot", () => {
    const note = () => screen.getByTestId("summary-note");
    const heldIn = () => [...note().querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);
    /** What the note is made of, in order: its phrases, and the plain spaces between them. */
    const piecesOf = () => [...note().childNodes].map((node) => node.textContent);
    const month = render(collector("page"));
    expect(heldIn()).toEqual(["非官方統計 ·", "算到 11/30 ·", "YouTube 和 Twitch 全月"]);
    expect(piecesOf()).toEqual(["非官方統計 ·", " ", "算到 11/30 ·", " ", "YouTube 和 Twitch 全月"]);
    expect(note()).toHaveTextContent("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
    month.unmount();
    render(collector("page", recapContext()));
    expect(heldIn()).toEqual(["非官方統計 ·", "算到 12/31 ·", "YouTube 全年 ·", "Twitch 10/1 起"]);
    expect(piecesOf()).toEqual(["非官方統計 ·", " ", "算到 12/31 ·", " ", "YouTube 全年 ·", " ", "Twitch 10/1 起"]);
    expect(note()).toHaveTextContent("非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起");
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

  // Spec §12: the page and the story keep to the sizes of the spec (nothing under 11 px), and the post, which is smaller, to the least that an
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

  // Every colour is a role of the palette, through its token, but the sticker yellow of the pill; the face is white. No bold, no shadow.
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
