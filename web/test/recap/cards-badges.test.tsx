import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { surfaceOf } from "@/app/components/recap/surfaces";
import { cardViews } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles, sizeOf, stubBrowser } from "./card-helpers";
import { byWholeText } from "./text-queries";
import { badgesCard, gluedIn, HELD_OR_CUT, year } from "./year-cards";

// The badges card (UI §6.13, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no link and no table.
// Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a browser
// does with these classes (the columns of the grid, the balanced lines, the glued numbers) is shown in the task's screenshots and
// measurements, not here.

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

// The badges (spec §8.8, §10, §11, §17.8, mockup year/13-badges) are the lead that says when and who, the headline that says how many, a sticker-yellow star by
// it, and the badges in a grid: round, a ring of 6 px that turns through the sticker yellow, the palette's accent, light and soft, and a light face with
// the number of the badge's name over its unit, or a word alone. Up to six are 76 px, three to a row, each with its name and what it was for under it;
// seven or more are 56 px, four to a row, with their names alone, and the page lists what each was for under the grid. The page links to how each is
// earned. A post has the names alone, whatever the count. It lies on the base surface, in the roles of the VTuber's palette, which a test can only read as
// the classes that name them: what the colours and the circles come to is shown in the task's screenshots and measurements, with the palettes of the
// trial deck.
describe("the badges card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const debut = () => recapContext(yearDebutDocument());
  /** The year with the marathon as well: seven badges, the least that are four to a row. */
  const seven = () => year((doc) => { doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null }); });
  /**
   * The edge year with the marathon and an anniversary too: ten badges, the most a year has (an anniversary and a debut are never one year's), three
   * rows of four, in the Worker's order.
   */
  function ten() {
    const doc = yearEdgeDocument();
    doc.badges!.splice(3, 0, { id: "marathon", tier: 1, value: 744, from: null, to: null });
    doc.badges!.splice(6, 0, { id: "anniversary", tier: 1, value: 10, from: "2026-08-20", to: "2026-08-20" });
    return recapContext(doc);
  }
  const faces = () => screen.getAllByTestId("badge-face");
  /** What a face says: its number and unit, or its word. */
  const faceOf = (face: HTMLElement) => {
    const word = within(face).queryByTestId("badge-word");
    return word ? word.textContent : [within(face).getByTestId("badge-value").textContent, within(face).getByTestId("badge-unit").textContent];
  };
  const names = () => screen.getAllByTestId("badge-name");
  const descriptions = () => screen.queryAllByTestId("badge-description");
  /** The sizes that an element's classes give its text: its own, then one under 359 px where it has one. */
  const textSizes = (element: Element) => element.className.match(/(?:max-\[359px\]:)?text-\[\d+px\]/g);

  // Spec §8.8, §12: the lead says when and who at 18 px, and the headline how many badges, at 34 px, balanced as every headline is. The deck names the
  // card, so the card does not print its label.
  it("leads with when and who, and heads the card with how many badges", () => {
    render(badgesCard("page"));
    const lead = screen.getByTestId("badges-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    const heading = screen.getByRole("heading", { level: 2, name: "拿到 6 個成就" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(gluedIn(heading)).toEqual(["6 個"]);
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(screen.queryByText("成就")).toBeNull();
    cleanup();
    render(badgesCard("post", edge()));
    expect(screen.getByTestId("badges-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "拿到 8 個成就" })).toHaveClass("text-[30px]", "leading-[1.25]", ...HEADLINE.split(" "));
  });

  // A face has the number of the badge's name over its unit, and the three badges with no number a word alone: 「雙平台」, 「跨年」 and 「出道」. The
  // number is in the numbers' font and the palette's strong, on the light face in ink. The faces restate the names, which a screen reader is given, so
  // they say nothing to it.
  it("faces each badge with its threshold and unit, and the three without a number with a word", () => {
    for (const mode of MODES) {
      for (const [ctx, said] of [
        [recapContext(), [["500", "小時"], ["150", "天"], ["14", "天"], ["50", "場"], ["3", "週年"], ["500", "場"]]],
        [edge(), [["1,000", "小時"], ["150", "天"], ["14", "天"], ["50", "場"], "雙平台", "跨年", ["500", "場"], ["1,000", "小時"]]],
        [debut(), ["跨年", "出道"]],
      ] as const) {
        const { unmount } = render(badgesCard(mode, ctx));
        expect(faces().map(faceOf), mode).toEqual(said);
        for (const face of faces()) {
          expect(face, mode).toHaveAttribute("aria-hidden", "true");
          expect(face, mode).toHaveClass("rounded-full", "border-[6px]", "bg-recap-light", "text-recap-ink");
          const value = within(face).queryByTestId("badge-value");
          if (value) expect(value).toHaveClass("recap-num", "text-recap-strong");
          for (const words of [within(face).queryByTestId("badge-unit"), within(face).queryByTestId("badge-word")]) {
            if (words) expect(words.className).not.toMatch(/recap-num/);
          }
        }
        unmount();
      }
    }
  });

  // The faces must sit inside their circles (the brief's main risk): a 76 px badge has a face of 64 px inside its ring and a 56 px badge one of 44. Every
  // number of a card is set at one size, the one at which its longest fits, as the platform legend's two hours are (Task 7), and every word at one too:
  // 「1,000」 is 64 px at the 24 px of the mockup, so a card with one sets its numbers at 20 px; four to a row, 「1,000」 is 48 px at 18 px and 「雙平台」 54,
  // so 13 px. A number of six characters, which no rule reaches yet, is 17 px three to a row and 11 px four to a row, and 「雙平台」 three to a row is 18 px.
  // The units are 11 px, and 10 px in an image of small badges. (The widths against their circles are measured in the task's report.)
  it("sets every number of a card at the size its longest fits its circle at, and every word likewise", () => {
    const thousand = () => year((doc) => { doc.badges![0]!.tier = 2; });
    /** The year with a lifetime of 10,000 hours in place of its 500 sessions: six badges, three to a row, or with the marathon seven, four to a row. */
    const tenThousand = (columns: 3 | 4) => year((doc) => {
      doc.badges![5] = { id: "lifetimeHours", tier: 1, value: 10000, from: "2026-06-01", to: "2026-06-01" };
      if (columns === 4) doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null });
    });
    const dual = () => year((doc) => { doc.badges![5] = { id: "dualPlatform", tier: 1, value: 20, from: null, to: null }; });
    for (const [ctx, mode, circle, value, word, unit] of [
      [recapContext(), "page", "76px", "24", null, "11"],
      [thousand(), "story", "76px", "20", null, "11"],
      [tenThousand(3), "page", "76px", "17", null, "11"],
      [debut(), "post", "76px", null, "18", null],
      [dual(), "page", "76px", "24", "18", "11"],
      [seven(), "page", "56px", "18", null, "11"],
      [seven(), "story", "56px", "18", null, "10"],
      [edge(), "page", "56px", "13", "13", "11"],
      [edge(), "post", "56px", "13", "13", "10"],
      [tenThousand(4), "story", "56px", "11", null, "10"],
    ] as const) {
      const { unmount } = render(badgesCard(mode, ctx));
      for (const face of faces()) {
        expect(face).toHaveClass(`h-[${circle}]`, `w-[${circle}]`);
        const sizes = ["badge-value", "badge-word", "badge-unit"].map((id) => {
          const part = within(face).queryByTestId(id);
          return part === null ? undefined : textSizes(part);
        });
        if (sizes[0]) expect(sizes[0], mode).toEqual([`text-[${value}px]`]);
        if (sizes[1]) expect(sizes[1], mode).toEqual([`text-[${word}px]`]);
        if (sizes[2]) expect(sizes[2], mode).toEqual([`text-[${unit}px]`]);
      }
      expect(faces().some((face) => within(face).queryByTestId(value === null ? "badge-word" : "badge-value") !== null)).toBe(true);
      unmount();
    }
  });

  // Spec §8.8: up to six badges are three to a row, in rows 14 px apart and columns 8 px apart, each its name at 15 px and what it was for at 12 px in the
  // surface's colour. Both break as the mockup's do, between their words, balanced, with every number held to its unit.
  it("names and describes up to six badges three to a row", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(badgesCard(mode));
      const grid = screen.getByTestId("badge-grid");
      expect(grid).toHaveAttribute("data-columns", "3");
      expect(grid).toHaveClass("grid-cols-3", "gap-x-2", "gap-y-3.5", "mt-5");
      expect(grid).not.toHaveAttribute("aria-hidden");
      expect(screen.getAllByTestId("badge")).toHaveLength(6);
      expect(names().map((name) => name.textContent)).toEqual(["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]);
      expect(descriptions().map((description) => description.textContent)).toEqual([
        "這一年播了 512 小時", "這一年有 168 天開台", "3/2 到 3/15 天天開台", "這一年開了 62 場歌回", "8/20 出道 3 週年那天有開台", "11/24 是 timeline 上的第 500 場",
      ]);
      for (const name of names()) expect(name).toHaveClass("text-[15px]", "mt-2", ...HEADLINE.split(" "));
      for (const description of descriptions()) expect(description).toHaveClass("text-[12px]", ...HEADLINE.split(" "));
      expect(gluedIn(names()[1]!)).toEqual(["150 天"]);
      // 「3/2 到」 is a pair too: a number, the space and the character after it, and a date is one number.
      expect(gluedIn(descriptions()[2]!)).toEqual(["3/2 到", "3/15 天"]);
      expect(screen.queryByTestId("badge-list")).toBeNull();
      unmount();
    }
  });

  // A year of one badge, or of three, has a row of three as any year of up to six has: a lone badge stands in the first of its three columns, and three
  // fill the row. Each has its name, and on the page and in a story what it was for.
  it("sets one badge, or three, in a row of three", () => {
    for (const count of [1, 3]) {
      for (const mode of MODES) {
        const { unmount } = render(badgesCard(mode, year((doc) => { doc.badges = doc.badges!.slice(0, count); })));
        const where = `${count} badges, ${mode}`;
        expect(screen.getByRole("heading", { level: 2, name: `拿到 ${count} 個成就` })).toBeInTheDocument();
        const grid = screen.getByTestId("badge-grid");
        expect(grid, where).toHaveAttribute("data-columns", "3");
        expect(grid, where).toHaveClass("grid-cols-3");
        expect([...grid.children], where).toEqual(screen.getAllByTestId("badge"));
        expect(screen.getAllByTestId("badge"), where).toHaveLength(count);
        for (const face of faces()) expect(face, where).toHaveClass("h-[76px]", "w-[76px]");
        expect(names().map((name) => name.textContent), where).toEqual(["500 小時", "開台 150 天", "連續 14 天"].slice(0, count));
        expect(descriptions(), where).toHaveLength(mode === "post" ? 0 : count);
        unmount();
      }
    }
  });

  // A name or a sentence steps down only as far as its own column needs. A page under 359 px is 280 px across at 320, its columns 88 px three to a row, and
  // 67 four to a row, 4 px apart: 「12 小時耐久」 (71.8 px at 13) is 12 px in a column of 67. A sentence is as wide as its widest run, and the anniversary's
  // breaks after its 「週年」 as well as at its spaces, so its widest run is 「那天有開台」, 60 px at 12, and it is 12 px as its neighbours are, a 10th
  // anniversary's too. An image is 360 px wide whatever the screen, its columns 101.3 and 74 px, and keeps its sizes: no class of it asks how wide the screen is.
  it("steps a name or a sentence down only as far as its column needs, on a page under 359 px as well", () => {
    render(badgesCard("page"));
    expect(descriptions().map(textSizes)).toEqual(Array(6).fill(["text-[12px]"]));
    expect(names().map(textSizes)).toEqual(Array(6).fill(["text-[15px]"]));
    cleanup();
    render(badgesCard("page", ten()));
    expect(screen.getByTestId("badge-grid")).toHaveClass("gap-x-2", "max-[359px]:gap-x-1");
    expect(names().map((name) => [name.textContent, textSizes(name)])).toEqual([
      ["1,000 小時", ["text-[13px]"]], ["開台 150 天", ["text-[13px]"]], ["連續 14 天", ["text-[13px]"]], ["12 小時耐久", ["text-[13px]", "max-[359px]:text-[12px]"]],
      ["歌回 50 場", ["text-[13px]"]], ["雙平台", ["text-[13px]"]], ["週年台", ["text-[13px]"]], ["跨年直播", ["text-[13px]"]], ["累計 500 場", ["text-[13px]"]],
      ["累計 1,000 小時", ["text-[13px]"]],
    ]);
    cleanup();
    const tenth = year((doc) => { doc.badges![4]!.value = 10; });
    render(badgesCard("page", tenth));
    expect(textSizes(descriptions()[4]!)).toEqual(["text-[12px]"]);
    cleanup();
    for (const ctx of [recapContext(), ten(), tenth]) {
      for (const mode of ["story", "post"] as const) {
        const { container, unmount } = render(badgesCard(mode, ctx));
        expect(container.innerHTML, mode).not.toMatch(/max-\[|min-\[|max-(?:sm|md|lg):|(?:^|[\s"])(?:sm|md|lg):/);
        unmount();
      }
    }
    render(badgesCard("story", tenth));
    expect(descriptions().map(textSizes)).toEqual(Array(6).fill(["text-[12px]"]));
    cleanup();
    render(badgesCard("story", ten()));
    expect(names().map(textSizes)).toEqual(Array(10).fill(["text-[13px]"]));
  });

  // At 320 px a 10th anniversary's 「10 週年那天有開台」 is wider than its 88 px column even at the 11 px floor, and break-keep gave it nowhere to break, so it
  // broke anywhere (`wrap-anywhere`): 「8/20 出道」, 「10 週年那天有開」 and 「台」 alone. A line may also break right after the anniversary's 「週年」, where the
  // sentence's two phrases meet: at 320 it is 「8/20 出道」, 「10 週年」 and 「那天有開台」. The words of the sentence are the same.
  it("lets the anniversary's sentence break after its 「週年」, so that no character of it is left alone", () => {
    const tenth = year((doc) => { doc.badges![4]!.value = 10; });
    for (const [ctx, sentence] of [[recapContext(), "8/20 出道 3 週年那天有開台"], [tenth, "8/20 出道 10 週年那天有開台"]] as const) {
      for (const mode of ["page", "story"] as const) {
        const { unmount } = render(badgesCard(mode, ctx));
        const description = descriptions()[4]!;
        expect(description.textContent).toBe(sentence);
        const marks = [...description.querySelectorAll("wbr")];
        expect(marks).toHaveLength(1);
        expect(marks[0]!.previousSibling!.textContent).toMatch(/^\d+ 週年$/u);
        expect(marks[0]!.nextSibling!.textContent).toBe("那天有開台");
        expect(descriptions().filter((_, index) => index !== 4).flatMap((other) => [...other.querySelectorAll("wbr")])).toEqual([]);
        unmount();
      }
    }
    // The list under a grid of four to a row says the same sentence, and breaks it the same way.
    render(badgesCard("page", ten()));
    expect(byWholeText("8/20 出道 10 週年那天有開台", screen.getByTestId("badge-list")).querySelectorAll("wbr")).toHaveLength(1);
  });

  // Review Focus 2, spec §8.8, §17.8: from seven badges they are 56 px, four to a row, with their names alone at 13 px; the page lists each name and what
  // it was for under the grid, a name and its sentence to a line where they fit, at 13 px and 12: the list of eight is 192 px tall where a name over its
  // sentence made it 396 (measured in Chromium). A screen reader is given the list, a term and its definition each, in place of the grid that says the
  // names a second time. An image has the names alone.
  it("sets seven or more four to a row with names only, and lists the descriptions on the page", () => {
    const { container } = render(badgesCard("page", edge()));
    const grid = screen.getByTestId("badge-grid");
    expect(grid).toHaveAttribute("data-columns", "4");
    expect(grid).toHaveClass("grid-cols-4", "gap-y-3.5");
    expect(grid).toHaveAttribute("aria-hidden", "true");
    expect(names().map((name) => name.textContent)).toEqual([
      "1,000 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "雙平台", "跨年直播", "累計 500 場", "累計 1,000 小時",
    ]);
    expect(descriptions()).toEqual([]);
    const list = screen.getByTestId("badge-list");
    expect(list.tagName).toBe("DL");
    expect(list).toHaveClass("grid", "grid-cols-[auto_1fr]", "items-baseline");
    const terms = [...list.children].map((child) => [child.tagName, child.textContent]);
    expect(terms).toEqual([
      ["DT", "1,000 小時"], ["DD", "這一年播了 1,620 小時"], ["DT", "開台 150 天"], ["DD", "這一年有 157 天開台"], ["DT", "連續 14 天"], ["DD", "3/2 到 3/15 天天開台"],
      ["DT", "歌回 50 場"], ["DD", "這一年開了 62 場歌回"], ["DT", "雙平台"], ["DD", "YouTube 和 Twitch 都播了 20 場以上"], ["DT", "跨年直播"], ["DD", "跨年那一刻正在播"],
      ["DT", "累計 500 場"], ["DD", "11/24 是 timeline 上的第 500 場"], ["DT", "累計 1,000 小時"], ["DD", "6/1 在 timeline 上累計到 1,000 小時"],
    ]);
    for (const term of list.querySelectorAll("dt")) expect(term).toHaveClass("text-[13px]", "text-balance", "break-keep");
    for (const definition of list.querySelectorAll("dd")) expect(definition).toHaveClass("text-[12px]", "text-balance", "break-keep");
    // 「這一年」 holds 「一年」 too, a Chinese numeral and its unit (6A).
    expect(gluedIn(list.querySelectorAll("dd")[0]!)).toEqual(["一年", "1,620 小時"]);
    expect(byWholeText("跨年那一刻正在播", container)).toBeInTheDocument();
    cleanup();
    for (const [mode, ctx] of [["story", edge()], ["post", edge()], ["story", seven()]] as const) {
      const { unmount } = render(badgesCard(mode, ctx));
      expect(screen.getByTestId("badge-grid"), mode).toHaveAttribute("data-columns", "4");
      expect(screen.getByTestId("badge-grid"), mode).not.toHaveAttribute("aria-hidden");
      expect(descriptions(), mode).toEqual([]);
      expect(screen.queryByTestId("badge-list"), mode).toBeNull();
      expect(screen.queryByText(/天天開台|這一年播了|最長一場/), mode).toBeNull();
      unmount();
    }
  });

  // Spec §8.8: the rings turn through the sticker yellow, the palette's accent, its light and its soft, and again from the fifth badge.
  it("rings the badges in turn with sticker yellow, accent, light and soft", () => {
    const RINGS = ["border-[#FDE68A]", "border-recap-accent", "border-recap-light", "border-recap-soft"];
    for (const mode of MODES) {
      for (const ctx of [recapContext(), ten()]) {
        const { unmount } = render(badgesCard(mode, ctx));
        expect(faces().map((face) => RINGS.filter((ring) => face.classList.contains(ring))), mode).toEqual(faces().map((_, index) => [RINGS[index % 4]]));
        unmount();
      }
    }
  });

  // Spec §10: on the page the badges pop when the card comes into view, each 80 ms after the one before; an image draws its own card, still,
  // with every badge whole.
  describe("the badges that pop", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("pops the badges 80 ms apart on the page, and draws them still in a share image", () => {
      const browser = stubBrowser();
      const page = render(badgesCard("page", edge()));
      const root = page.container.querySelector("[data-motion]")!;
      expect(root).toBe(screen.getByTestId("badges"));
      expect(root).toHaveAttribute("data-motion", "pending");
      expect(faces().map((face) => [face.classList.contains("recap-pop"), face.style.animationDelay])).toEqual(
        [0, 80, 160, 240, 320, 400, 480, 560].map((delay) => [true, `${delay}ms`]),
      );
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      page.unmount();
      for (const mode of ["story", "post"] as const) {
        const frame = render(badgesCard(mode, edge()));
        expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
        expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
        expect(faces()).toHaveLength(8);
        frame.unmount();
      }
    });
  });

  // Spec §11: a post has the big words and the badges with their names alone, whatever the count, and no list and no link. A name is one line there,
  // stepped down from its size, a pixel at a time, until it fits its column of 101.3 or 74 px, and not under 10 px (as a milestone's caption in a post,
  // Task 8): 「累計 1,000 小時」 is 94.8 px at 13 px and 72.9 at 10.
  it("keeps only the names in a post", () => {
    for (const [ctx, said] of [
      [recapContext(), [["500 小時", "15"], ["開台 150 天", "15"], ["連續 14 天", "15"], ["歌回 50 場", "15"], ["週年台", "15"], ["累計 500 場", "15"]]],
      [edge(), [
        ["1,000 小時", "13"], ["開台 150 天", "13"], ["連續 14 天", "13"], ["歌回 50 場", "13"], ["雙平台", "13"], ["跨年直播", "13"], ["累計 500 場", "13"],
        ["累計 1,000 小時", "10"],
      ]],
    ] as const) {
      const { container, unmount } = render(badgesCard("post", ctx));
      expect(names().map((name) => [name.textContent, String(sizeOf(name))])).toEqual(said);
      for (const name of names()) {
        expect(name).toHaveClass("whitespace-nowrap");
        expect(name.className).not.toMatch(/line-clamp/);
      }
      expect(descriptions()).toEqual([]);
      expect(screen.queryByTestId("badge-list")).toBeNull();
      expect(screen.queryByText(/這一年|天天開台|統計方式/)).toBeNull();
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      unmount();
    }
  });

  // A post's name that is wider than its column even at 10 px is cut there with 「…」, on its one line, with the whole name in its title, and its numbers
  // held to their units in the text itself: a cut line is nothing but text. No rule reaches such a name yet: 「累計 100,000 小時」 four to a row is one.
  it("cuts a post's name that its column cannot hold at 10 px, with the whole name in its title", () => {
    const huge = year((doc) => {
      doc.badges![5] = { id: "lifetimeHours", tier: 1, value: 100000, from: "2026-06-01", to: "2026-06-01" };
      doc.badges!.push({ id: "marathon", tier: 1, value: 744, from: null, to: null });
    });
    render(badgesCard("post", huge));
    const spoken = (element: Element) => (element.textContent ?? "").replaceAll("\u00a0", " ").replaceAll("\u2060", "");
    const cut = names().filter((name) => name.hasAttribute("title"));
    expect(cut.map(spoken)).toEqual(["累計 100,000 小時"]);
    expect(cut[0]).toHaveAttribute("title", "累計 100,000 小時");
    expect(cut[0]).toHaveClass("text-[10px]", "line-clamp-1", "wrap-anywhere");
    expect(cut[0]!.className).not.toMatch(/whitespace-nowrap/);
    expect(cut[0]!.childElementCount).toBe(0);
    expect(cut[0]!.textContent).toContain("100,000\u00a0小");
    for (const name of names().filter((element) => !cut.includes(element))) {
      expect(name).toHaveClass("whitespace-nowrap");
      expect(name.className).not.toMatch(/line-clamp/);
    }
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it.
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(badgesCard(mode, named(name)));
      const lead = screen.getByTestId("badges-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(badgesCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("badges-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("拿到 6 個成就");
    expect(faces()).toHaveLength(6);
  });

  // Spec §6: the mockup's star, the sticker yellow's, by the headline's right end, 20 px in: it stands at the headline's top, clear of the lead over it,
  // which a long name runs to the end of its line. It is for the eye alone.
  it("puts the mockup's sticker-yellow star by the headline, which says nothing to a screen reader", () => {
    for (const [mode, size] of [["page", "24"], ["story", "24"], ["post", "16"]] as const) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(badgesCard(mode, ctx));
        expectSparkles(container, 1, 1, mode);
        const star = container.querySelector("[data-sparkle]")!;
        expect(star.getAttribute("width"), mode).toBe(size);
        expect(star.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
        expect(star).toHaveAttribute("aria-hidden", "true");
        expect(star).toHaveClass("absolute", "top-0", "right-5");
        expect(star.parentElement).toContainElement(screen.getByRole("heading", { level: 2 }));
        unmount();
      }
    }
  });

  // Spec §8.8, §13: the page links its whole last sentence to how each badge is earned, 32 px under the grid or the list (`mt-8`), at 13 px, 44 px high
  // with the padding that its negative margin takes back. An image has no link and no sentence.
  it("links how each badge is earned on the page alone", () => {
    for (const ctx of [recapContext(), edge()]) {
      const { unmount } = render(badgesCard("page", ctx));
      const link = screen.getByRole("link", { name: "每個成就怎麼拿，統計方式裡有寫。" });
      expect(link).toHaveAttribute("href", "/recap/about#badges");
      expect(link).toHaveClass("underline", "-my-4", "py-4");
      expect(link.parentElement).toHaveClass("text-[13px]", "text-center", "text-balance", "break-keep");
      unmount();
    }
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(badgesCard(mode, edge()));
      expect(container.querySelectorAll("a")).toHaveLength(0);
      expect(screen.queryByText(/統計方式/)).toBeNull();
      unmount();
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), seven(), ten(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(badgesCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only one it writes itself is the sticker yellow of a ring and the
  // star. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), ten()]) {
      const { container, unmount } = render(badgesCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the badges, on the base surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "badges")!;
    expect(surfaceOf(view)).toBe("base");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("badges")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByTestId("badge-grid")).toBeInTheDocument();
  });
});
