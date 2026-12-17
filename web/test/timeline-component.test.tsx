import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import Timeline, { CountSticker } from "@/app/components/Timeline";
import { LooksContext } from "@/app/components/LooksContext";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import { NO_LOOKS, type ChannelPalettes } from "@/lib/channel-looks";
import { BRIGHT, live, milestone, NOW, PASTEL, recent, upcoming } from "./fixtures/timeline";

// The rail of the timeline (site redesign §7.5 and §7.6): a row for each item, with its time at the left, a bead on the line, and the card; a sticker for
// each day. jsdom lays nothing out and reads no stylesheet, so these tests pin what the rail writes into the DOM: the words, the classes that say what a
// sticker is, the colour that a bead is given, and the line between the beads with the places where it stops. What the bead's and the sticker's classes
// make of it is in look-css.test.ts; the line between the beads is drawn by Tailwind's utilities, which these tests pin. They pin the count sticker after
// a section's heading (§7.4) too: the unit that it says to a screen reader, and the number alone that it shows.

/** The rail is drawn inside the page's context, which has the palettes that the build listed. */
const inLooks = (ui: ReactElement, palettes: ChannelPalettes = {}) => render(<LooksContext.Provider value={{ ...NO_LOOKS, palettes }}>{ui}</LooksContext.Provider>);

const TONIGHT = "2026-12-15T21:00:00+08:00";
const TOMORROW = "2026-12-16T22:00:00+08:00";
const NEXT_WEEK = "2026-12-21T20:00:00+08:00";

/**
 * The bar of the rail's line that an item row draws in its node column: the only thing in the row in the look's line colour. (The line that follows a
 * sticker has that colour too, but a sticker row is not an item row.)
 */
const BAR = '[class~="bg-[var(--tl-line)]"]';

/**
 * A rail read from the top as the rows it draws: a `sticker`, a `bead` on its own, or a bead `with a line` that goes on to the row below it. The rail is
 * the one box that holds its rows, and a row is a sticker row or an item row, which has the bead.
 */
function drawn(container: HTMLElement): string[] {
  return [...container.firstElementChild!.children].map((row) => {
    if (row.querySelector(".tl-sticker")) return "sticker";
    return row.querySelector(BAR) ? "bead with a line" : "bead";
  });
}

describe("Timeline", () => {
  it("draws today's sticker solid and other days' hollow", () => {
    render(<Timeline items={[upcoming("c01", TONIGHT), upcoming("c02", TOMORROW), upcoming("c03", NEXT_WEEK)]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.getByText("今天")).toHaveClass("tl-sticker", "tl-sticker-solid");
    for (const title of ["明天", "12/21"]) {
      expect(screen.getByText(title)).toHaveClass("tl-sticker");
      expect(screen.getByText(title)).not.toHaveClass("tl-sticker-solid");
    }
    // The date follows its sticker in Nunito: today's and tomorrow's with their day, and a later one as the weekday alone.
    expect(screen.getByText("12/15 週二")).toHaveClass("tl-num");
    expect(screen.getByText("12/16 週三")).toHaveClass("tl-num");
    expect(screen.getByText("週一")).toHaveClass("tl-num");
  });

  it("names the day of a sticker by Taipei's calendar, and says nothing of how many it holds", () => {
    render(<Timeline items={[upcoming("c01", TONIGHT), milestone("c02", "2026-12-15")]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.getByText("今天")).toBeInTheDocument();
    // A day is no longer counted: neither its streams nor its milestones.
    expect(screen.queryByText(/\d 場|個里程碑/)).not.toBeInTheDocument();
  });

  it("writes 全天 for a milestone and 待定 for a stream with no clock", () => {
    render(<Timeline items={[milestone("c01", "2026-12-15"), upcoming("c02", TONIGHT)]} undated={[upcoming("c03", undefined)]} nowMs={NOW} mode="ahead" page="home" />);

    // A milestone is a dated all-day event, and a stream with no announced time has none at all: a clock for either would be a lie.
    expect(screen.getAllByText("全天")).toHaveLength(1);
    expect(screen.getAllByText("待定")).toHaveLength(1);
    expect(screen.getByText("21:00")).toBeInTheDocument();
    expect(screen.getByText("全天")).toHaveClass("tl-num");
    expect(screen.getByText("待定")).toHaveClass("tl-num");
  });

  it("writes no 待定 for a stream that is on air with no known start, which waits for no time, and lets its card say that it is on air", () => {
    const { container } = render(<Timeline items={[live("c01", "2026-12-15T20:04:00+08:00", { actualStart: undefined })]} nowMs={NOW} mode="live" page="home" />);

    // 待定 is for a stream that is still to be told a time. One that is on air is not waiting for one: its time at the left is empty, and its card says 直播中 in the place of
    // the time that it would say how long it has run.
    expect(screen.queryByText("待定")).not.toBeInTheDocument();
    const row = container.firstElementChild!.firstElementChild!;
    expect(row.firstElementChild!.textContent).toBe("");
    expect(screen.getByText("直播中")).toBeInTheDocument();
  });

  it("puts the streams with no believable time last, under a hollow 時間未定 sticker that has no date", () => {
    const { container } = render(
      <Timeline items={[upcoming("c01", TONIGHT)]} undated={[upcoming("c02", undefined)]} nowMs={NOW} mode="ahead" page="home" />,
    );

    const sticker = screen.getByText("時間未定");
    expect(sticker).toHaveClass("tl-sticker");
    expect(sticker).not.toHaveClass("tl-sticker-solid");
    // After the sticker comes the line and nothing else: the group has no day, so it has no date to write.
    expect(sticker.nextElementSibling).toHaveAttribute("aria-hidden", "true");
    expect(sticker.nextElementSibling).toBeEmptyDOMElement();
    expect(sticker.parentElement!.querySelector(".tl-num")).toBeNull();
    // It follows what is scheduled, and its card has no time to tell.
    const titles = [...container.querySelectorAll(".tl-card-title")].map((title) => title.textContent);
    expect(titles).toEqual(["Stream c01", "Stream c02"]);
    expect(sticker.compareDocumentPosition(screen.getByText("Stream c02")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Stream c01").compareDocumentPosition(sticker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("tells no time on the card of a stream under 時間未定, since a start that nobody believes is not one to count down to", () => {
    render(<Timeline items={[]} undated={[upcoming("c01", undefined), upcoming("c02", "2027-06-01T20:00:00+08:00")]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText(/即將開始|後$|天後/)).not.toBeInTheDocument();
    expect(screen.getAllByText("待定")).toHaveLength(2);
  });

  it("puts the clock of its start beside each stream that is on air, with no day", () => {
    render(<Timeline items={[live("c01", "2026-12-15T20:04:00+08:00"), live("c02", "2026-12-15T18:26:00+08:00")]} nowMs={NOW} mode="live" page="home" />);

    expect(screen.getByText("20:04")).toBeInTheDocument();
    expect(screen.getByText("18:26")).toBeInTheDocument();
    expect(screen.queryByText("今天")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("mutes the time of a stream that is over, and not the clock of one that is still to come", () => {
    const MUTED = "text-[var(--tl-muted)]";
    const history = render(<Timeline items={[recent("c01", "2026-12-14T21:00:00+08:00", "2026-12-14T23:00:00+08:00")]} nowMs={NOW} mode="history" page="home" />);
    expect(screen.getByText("21:00")).toHaveClass("tl-num", MUTED);
    history.unmount();

    const ahead = render(<Timeline items={[upcoming("c02", TONIGHT), live("c03", "2026-12-15T20:04:00+08:00")]} nowMs={NOW} mode="ahead" page="home" />);
    for (const clock of ["21:00", "20:04"]) {
      expect(screen.getByText(clock)).toHaveClass("tl-num");
      expect(screen.getByText(clock)).not.toHaveClass(MUTED);
    }
    ahead.unmount();
  });

  it("sets the words that stand for a clock as quietly as the time of a stream that is over, as the mockups draw them", () => {
    render(<Timeline items={[milestone("c01", "2026-12-15")]} undated={[upcoming("c02", undefined)]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.getByText("全天")).toHaveClass("text-[var(--tl-muted)]");
    expect(screen.getByText("待定")).toHaveClass("text-[var(--tl-muted)]");
  });

  it("colours each bead with its VTuber's base, on the bead alone", () => {
    const { container } = inLooks(
      <Timeline
        items={[live("c01", "2026-12-15T20:04:00+08:00"), live("c02", "2026-12-15T19:00:00+08:00"), live("c03", "2026-12-15T18:00:00+08:00")]}
        nowMs={NOW}
        mode="live"
        page="home"
      />,
      { c01: BRIGHT, c02: PASTEL },
    );

    const beads = [...container.querySelectorAll<HTMLElement>(".tl-bead")];
    // c03 has no palette, so its bead is the house neutral's.
    expect(beads.map((bead) => bead.style.getPropertyValue("--recap-base"))).toEqual([BRIGHT.base, PASTEL.base, NEUTRAL_PALETTE.base]);
    // A decoration: nothing for a screen reader to say.
    for (const bead of beads) expect(bead).toHaveAttribute("aria-hidden", "true");
    // The card beside it carries its VTuber's whole palette already, so the row does not carry a second copy: only the cards do.
    const carriers = [...container.querySelectorAll<HTMLElement>("*")].filter((element) => element.style.getPropertyValue("--recap-light") !== "");
    expect(carriers).toHaveLength(3);
    for (const carrier of carriers) expect(carrier).toHaveClass("tl-card");
  });

  it("draws a bead for a milestone too, in the base of its VTuber", () => {
    const { container } = inLooks(<Timeline items={[milestone("c01", "2026-12-15")]} nowMs={NOW} mode="ahead" page="home" />, { c01: PASTEL });

    expect(container.querySelector<HTMLElement>(".tl-bead")!.style.getPropertyValue("--recap-base")).toBe(PASTEL.base);
  });

  it("runs the line from bead to bead, and stops it at the last bead of the rail", () => {
    const { container } = render(
      <Timeline
        items={[live("c01", "2026-12-15T20:04:00+08:00"), live("c02", "2026-12-15T19:00:00+08:00"), live("c03", "2026-12-15T18:00:00+08:00")]}
        nowMs={NOW}
        mode="live"
        page="home"
      />,
    );

    // Three beads have two stretches of line between them, and none below the last.
    expect(drawn(container)).toEqual(["bead with a line", "bead with a line", "bead"]);
    const bars = [...container.querySelectorAll<HTMLElement>(BAR)];
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      // 2 px wide and in the look's line colour, a decoration that has nothing to say, in the column that holds the bead it comes from.
      expect(bar).toHaveClass("w-0.5", "bg-[var(--tl-line)]");
      expect(bar).toHaveAttribute("aria-hidden", "true");
      expect(bar).toBeEmptyDOMElement();
      expect(bar.parentElement!.querySelector(".tl-bead")).not.toBeNull();
    }
  });

  it("stops the line at the last bead of a day and of the group with no time, so that it never runs on to a sticker", () => {
    const { container } = render(
      <Timeline
        items={[upcoming("c01", TONIGHT), upcoming("c02", "2026-12-15T22:00:00+08:00"), upcoming("c03", TOMORROW)]}
        undated={[upcoming("c04", undefined), upcoming("c05", undefined)]}
        nowMs={NOW}
        mode="ahead"
        page="home"
      />,
    );

    expect(drawn(container)).toEqual([
      // Today has two streams, so a stretch of line joins their beads.
      "sticker", "bead with a line", "bead",
      // Tomorrow has one, and a bead alone has no line to go on with: the next row is a sticker.
      "sticker", "bead",
      // The group with no time is a group of its own, with its own line.
      "sticker", "bead with a line", "bead",
    ]);
  });

  it("draws the line of history by the same rule, a stretch of it for each day that has more than one stream", () => {
    const { container } = render(
      <Timeline
        items={[
          recent("c01", "2026-12-14T21:00:00+08:00", "2026-12-14T23:00:00+08:00"),
          recent("c02", "2026-12-14T19:00:00+08:00", "2026-12-14T20:00:00+08:00"),
          recent("c03", "2026-12-13T20:00:00+08:00", "2026-12-13T22:00:00+08:00"),
        ]}
        nowMs={NOW}
        mode="history"
        page="home"
      />,
    );

    expect(drawn(container)).toEqual(["sticker", "bead with a line", "bead", "sticker", "bead"]);
  });

  it("lets the line reach across the gap to the next row, which it is as high as, and through the middle of the bead", () => {
    const { container } = render(<Timeline items={[live("c01", "2026-12-15T20:04:00+08:00"), live("c02", "2026-12-15T19:00:00+08:00")]} nowMs={NOW} mode="live" page="home" />);

    const bar = container.querySelector<HTMLElement>(BAR)!;
    // The bar is laid over its column and takes no room in it, which is what lets it go past the row: the column is the box that its offsets are measured from.
    expect(bar).toHaveClass("absolute");
    expect(bar.parentElement).toHaveClass("relative");
    // The bar runs from the top of its row to the gap below it, which the rows are set apart by: the stretches of a group read as one line.
    expect(bar).toHaveClass("top-0", "-bottom-3");
    expect(container.firstElementChild).toHaveClass("gap-3");
    // And it is 2 px at 8 px from the left of the column, where the bead is 12 px at 3 px: they have the same middle.
    expect(bar).toHaveClass("left-2");
    expect(container.querySelector(".tl-bead")).toHaveClass("left-[3px]");
  });

  it("draws a card of each kind for its item, and tells it which page it is on", () => {
    const { container } = render(
      <Timeline items={[milestone("c01", "2026-12-15"), upcoming("c02", TONIGHT)]} nowMs={NOW} mode="ahead" page="vtuber" />,
    );
    expect(container.querySelector(".tl-card-milestone")).not.toBeNull();
    expect(screen.getByRole("link")).toHaveClass("tl-card-ahead");
    expect(screen.getByRole("link")).toHaveAttribute("data-page", "vtuber");

    const history = render(<Timeline items={[recent("c03", "2026-12-14T21:00:00+08:00", "2026-12-14T23:00:00+08:00")]} nowMs={NOW} mode="history" page="home" />);
    expect(history.container.querySelector(".tl-card-past")).toHaveAttribute("data-page", "home");
  });

  it("says which anniversary a milestone is, from the debut years it is given", () => {
    render(<Timeline items={[milestone("c01", "2026-12-15")]} nowMs={NOW} mode="ahead" page="home" debutYears={new Map([["c01", 2021]])} />);

    expect(screen.getByText((_, element) => element?.classList.contains("tl-card-title") === true && element.textContent === "c01 出道 5 週年")).toBeInTheDocument();
  });

  it("renders no filler row for days with nothing scheduled, and starts at the first day that has something", () => {
    render(<Timeline items={[upcoming("c01", NEXT_WEEK), upcoming("c02", "2026-12-23T20:00:00+08:00")]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.queryByText(/沒有安排/)).not.toBeInTheDocument();
    // Nothing is on today, so there is no sticker for it: a day is drawn when it has something.
    expect(screen.queryByText("今天")).not.toBeInTheDocument();
    expect(screen.getByText("12/21")).toBeInTheDocument();
    expect(screen.getByText("12/23")).toBeInTheDocument();
  });

  it("has no now row and no fold row, in any of its modes", () => {
    const items = [live("c01", "2026-12-15T20:04:00+08:00"), upcoming("c02", TONIGHT), recent("c03", "2026-12-15T10:00:00+08:00", "2026-12-15T12:00:00+08:00")];
    for (const mode of ["live", "ahead", "history"] as const) {
      const { unmount } = render(<Timeline items={items} nowMs={NOW} mode={mode} page="home" />);
      expect(screen.queryByText(/^現在 \d/)).not.toBeInTheDocument();
      expect(screen.queryByText(/個頻道正在直播|目前沒有人開台|場已結束|今天稍早/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      unmount();
    }
  });

  it.each(["live", "ahead", "history"] as const)("shows the empty state when there is nothing (%s)", (mode) => {
    render(<Timeline items={[]} nowMs={NOW} mode={mode} page="home" emptyActions={<button type="button">改看全部類型</button>} />);

    expect(screen.getByText(/沒有符合的直播動態/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
    expect(screen.queryByText("今天")).not.toBeInTheDocument();
  });

  it("shows the empty state when only the undated group is empty and nothing else is there", () => {
    render(<Timeline items={[]} undated={[]} nowMs={NOW} mode="ahead" page="home" />);

    expect(screen.getByText(/沒有符合的直播動態/)).toBeInTheDocument();
  });

  it("keeps React keys unique when a video appears in more than one status", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const repeated = [
      live("c01", "2026-12-15T20:04:00+08:00", { videoId: "same", title: "live copy" }),
      recent("c01", "2026-12-15T10:00:00+08:00", "2026-12-15T12:00:00+08:00", { videoId: "same", title: "recent copy" }),
    ];

    try {
      render(<Timeline items={repeated} nowMs={NOW} mode="history" page="home" />);
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("same key");
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("CountSticker", () => {
  it("says the unit of its count to a screen reader, and shows the number alone", () => {
    const { container } = render(<CountSticker count={2} page="home" />);
    const sticker = container.firstElementChild!;

    // A reader hears 「2場」 and not a bare 「2」: both counts are of streams, the live ones and the scheduled ones.
    expect(sticker.textContent).toBe("2場");
    // The unit is in a span of its own that only a screen reader gets, so what is shown is the number alone: the text that the sticker holds itself is the number.
    expect(sticker.querySelector(".sr-only")).toHaveTextContent("場");
    expect([...sticker.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent)).toEqual(["2"]);
    // A search by text reads that own text, so the sticker is still found by its number.
    expect(screen.getByText("2")).toBe(sticker);
  });
});
