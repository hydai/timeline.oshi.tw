import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { LongestCard } from "@/app/components/recap/cards/LongestCard";
import { NightCard } from "@/app/components/recap/cards/NightCard";
import { RhythmCard } from "@/app/components/recap/cards/RhythmCard";
import { SeriesCard } from "@/app/components/recap/cards/SeriesCard";
import { StampBookCard } from "@/app/components/recap/cards/StampBookCard";
import { seriesView } from "@/lib/recap/views/content";
import { longestView, nightView, rhythmView, stampBookView } from "@/lib/recap/views/time";
import { monthDocument, recapContext } from "../fixtures/recap";
import { byWholeText } from "./text-queries";

// The headline every card shares (Ruling R33). jsdom lays nothing out, so what the three classes do to the lines (no cut inside
// a word, no overflow of a long run) is shown by the measurements in the reports of the tasks that use them; what is checked
// here is that every card's headline carries them, from the one definition. The redrawn cards of a month have a big number for their
// headline and a lead in front of it, which is the line that carries the words (Task 8 on): theirs is the lead.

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
  ["series", (mode) => <SeriesCard view={seriesView(recapContext())} mode={mode} />],
];

/** The cards whose lead takes the line breaking of a headline, with the lead that each of them has. */
const LEADS: [string, (mode: CardMode) => ReactElement, string][] = [
  ["stamp book", (mode) => <StampBookCard view={stampBookView(recapContext())} mode={mode} />, "2026 年，汐月ミナ有"],
  ["series", (mode) => <SeriesCard view={seriesView(recapContext())} mode={mode} />, "2026 年，汐月ミナ最常開的是"],
  ["longest", (mode) => <LongestCard view={longestView(recapContext(monthDocument()))} mode={mode} />, "11 月最長的一場，播了"],
  ["night", (mode) => <NightCard view={nightView(recapContext(monthDocument()))!} mode={mode} />, "最晚的一次，播到"],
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

  it.each(LEADS)("is on the lead of the %s card in the page, the story and the post", (_name, card, lead) => {
    for (const mode of MODES) {
      const { unmount } = render(card(mode));
      expect(byWholeText(lead)).toHaveClass(...HEADLINE.split(" "));
      unmount();
    }
  });
});
