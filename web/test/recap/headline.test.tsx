import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CalendarCard } from "@/app/components/recap/cards/CalendarCard";
import type { CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { RecordsCard } from "@/app/components/recap/cards/RecordsCard";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { calendarView, recordsView, rhythmView } from "@/lib/recap/views/time";
import { monthDocument, recapContext } from "../fixtures/recap";

// The headline every card shares (Ruling R33). jsdom lays nothing out, so what the three classes do to the lines (no cut inside
// a word, no overflow of a long run) is shown by the measurements in the reports of the tasks that use them; what is checked
// here is that every card's headline carries them, from the one definition.

const MODES: CardMode[] = ["page", "story", "post"];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

const CARDS: [string, (mode: CardMode) => ReactElement][] = [
  ["rhythm", (mode) => <RhythmCard view={rhythmView(recapContext())} mode={mode} />],
  ["calendar", (mode) => <CalendarCard view={calendarView(recapContext())} mode={mode} />],
  ["calendar of a month", (mode) => <CalendarCard view={calendarView(recapContext(monthDocument()))} mode={mode} />],
  ["records", (mode) => <RecordsCard view={recordsView(recapContext())} mode={mode} />],
];

describe("the headline class", () => {
  it("balances the lines, keeps the characters of a word together, and breaks inside a run only where the run cannot fit", () => {
    expect(HEADLINE.split(" ").sort()).toEqual(["break-keep", "text-balance", "wrap-anywhere"]);
  });

  it.each(CARDS)("is on the headline of the %s card in the page, the story and the post", (_name, card) => {
    for (const mode of MODES) {
      const { unmount } = render(card(mode));
      expect(screen.getByRole("heading", { level: 2 })).toHaveClass(...HEADLINE.split(" "));
      unmount();
    }
  });
});
