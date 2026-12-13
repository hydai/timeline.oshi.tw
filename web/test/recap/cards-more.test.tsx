import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { recapContext, yearDebutDocument, yearEdgeDocument } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { textsOf } from "./text-queries";
import { archetypeCard, badgesCard, milestonesCard, platformsCard, seriesCard, year } from "./year-cards";

// The series, platform, milestone, archetype and badge cards (UI §6.7, §6.9, §6.10, §6.12, §6.13, §13) together, in the three modes of
// UI §7.4: the page, and the story and post images, which show no link and no table; and the card body, which draws each from its view.
// Each card's own tests are in its file: cards-series, cards-platforms, cards-milestones, cards-archetype and cards-badges. Every expected
// string is written out by hand from the spec and the fixture, 汐月ミナ's 2026.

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
      case "series": return [
        ...base, ["no shows", year((doc) => { doc.content!.series = []; })], ["no categories", year((doc) => { doc.content!.twitchCategories = []; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
      case "platforms": return [
        ...base, ["the edge year", recapContext(yearEdgeDocument())], ["a whole year", year((doc) => { doc.platforms!.window.from = "2026-01-01"; })],
        ["a third on both", year((doc) => { doc.platforms!.youtube.minutes = 2000; doc.platforms!.twitch.minutes = 2000; doc.platforms!.bothMinutes = 1000; })],
      ];
      case "milestones": return [
        ...base, ["debut", year((doc) => { doc.milestones = [{ type: "debut", date: "2026-06-01", years: 0, stream: null }]; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
      case "archetype": return [
        ...base, ["allday", year((doc) => { doc.archetype!.time = "allday"; doc.archetype!.flavor = "karaoke"; })],
        ["the edge year", recapContext(yearEdgeDocument())], ["no avatar", year((doc) => { doc.channel.avatar = null; })],
      ];
      default: return [
        ...base, ["seven", year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); })],
        ["the edge year", recapContext(yearEdgeDocument())], ["the debut year", recapContext(yearDebutDocument())],
      ];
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
      // A spine that the post's shorter book cuts sooner (「Mine…」 to the story's 「Minecr…」) is the same name, with less of it.
      const lessThanStory = (text: string) => story!.includes(text)
        || (text.endsWith("…") && story!.some((other) => other.endsWith("…") && other.startsWith(text.slice(0, -1))));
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

  // An image of a card is captured from a stage off the screen, where a picture that waits to come near it is never asked for: so the page loads its
  // pictures late, and an image at once. The archetype's member card has the avatar (release 2's Task 9), and a channel with none has its initial
  // there; the other cards draw no picture.
  const PICTURES: Record<string, number> = { series: 0, platforms: 0, milestones: 0, archetype: 1, badges: 0 };
  it.each(Object.keys(CARDS))("loads the pictures of the %s card late on the page, and at once in an image", (id) => {
    for (const [name, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        expect(container.querySelectorAll("picture, video, canvas, iframe"), name).toHaveLength(0);
        const pictures = [...container.querySelectorAll("img")];
        expect(pictures, name).toHaveLength(ctx.doc.channel.avatar === null ? 0 : PICTURES[id]!);
        for (const picture of pictures) {
          if (mode === "page") expect(picture, name).toHaveAttribute("loading", "lazy");
          else expect(picture, name).not.toHaveAttribute("loading", "lazy");
        }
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
  // wrap is one line already. What a browser then makes of the lines is measured in the task's report, which jsdom cannot do. A short line
  // is a heading, a paragraph or a caption of text and glued numbers, or an item of a list made of spans of such text: a category's pill. The
  // place to break after an anniversary (`<wbr>`) that the badges card writes is part of such text.
  it.each(Object.keys(CARDS))("balances every headline and short line of the %s card", (id) => {
    const isGlued = (child: Element) => child.matches("span.whitespace-pre, wbr") && child.children.length === 0;
    const isWords = (child: Element) => child.matches("span") && Boolean(child.textContent?.trim()) && [...child.children].every(isGlued);
    const isPlainText = (element: Element) =>
      Boolean(element.textContent?.trim()) && [...element.children].every(element.matches("li") ? isWords : isGlued);
    for (const [, ctx] of contexts(id)) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const loose = [...container.querySelectorAll("h1, h2, p, figcaption, li")].filter(
          (element) => isPlainText(element) && !element.matches(".text-balance, .whitespace-nowrap, .text-pretty"),
        );
        expect(loose.map((element) => element.textContent)).toEqual([]);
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

  // UI §13: a link reaches 44 px with the padding that a negative margin takes back.
  it.each(["milestones", "archetype", "badges"])("makes every link of the %s page 44 px high", (id) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.className).toMatch(/(^|\s)-my-(3|3\.5|4)(\s|$)/);
    for (const link of links) expect(link.className).toMatch(/(^|\s)py-(3|3\.5|4)(\s|$)/);
  });

  // A link of 12 px words is 16 px high (measured in Chromium), so 12 px of padding above and below makes a link of 40 px and 14 px makes
  // 44. The archetype's sentence is Huninn at 13 px, whose inline box is 14 px high (measured in Chromium, release 2's Task 9): 14 px of
  // padding made it 42, so it has 16 px, for 46, and so has the badges' sentence, which is 13 px as well (release 2's Task 10). The padding
  // above and below an inline link is no part of the line, so this moves nothing.
  // A padding at its sides would: it is room inside the sentence, a gap on each side of 「統計方式」 (the review of Task 14, M-4), so the
  // link has none.
  it.each([["archetype", "4"], ["badges", "4"]])("gives the footer link of the %s page enough padding above and below for 44 px, and none at its sides", (id, pad) => {
    const { container } = render(CARDS[id]!(recapContext(), "page"));
    const links = [...container.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveClass(`py-${pad}`, `-my-${pad}`);
    expect(links[0]!.className).not.toMatch(/(^|\s)(p|px|pl|pr|ps|pe)-/);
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
    expect(screen.getByRole("heading", { name: "8/20 出道 3 週年" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "11/24 是 timeline 上的第 500 場" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaCross01");
    card.unmount();
    card = drawn("archetype");
    expect(screen.getByRole("heading", { name: "黃金時段 × 穩定" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "怎麼分的，統計方式裡有寫。" })).toHaveAttribute("href", "/recap/about#archetype");
    card.unmount();
    drawn("badges");
    expect(screen.getByTestId("badge-grid")).toHaveAttribute("data-columns", "3");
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
