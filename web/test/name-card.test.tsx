import { describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import NameCard from "@/app/components/NameCard";
import VTuberStats from "@/app/components/VTuberStats";

// The name card and the three numbers of a VTuber's page (site redesign §9.1 and §9.2). jsdom lays nothing out and reads no stylesheet, so these tests pin what
// the two write into the DOM: the words and the numbers, the size class that a name takes, and what is left out. What the classes make of the roles is in
// look-css.test.ts, and how it looks and breaks, at 360 px above all, is proved in a browser.

const card = (props: Partial<ComponentProps<typeof NameCard>> = {}) =>
  render(<NameCard name="測試用名字" avatar={null} group={null} sticker={null} {...props} />);
const heading = () => screen.getByRole("heading", { level: 1 });
/** The holo card: the frame that has the gradient, and the block of the VTuber's base behind it, tilted together. */
const holoOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".tl-holo")!;
/** The sticker of the status: the one thing on the card that is tilted 3 degrees. The words on it are set apart by NumberText, so it is found by its tilt. */
const stickerOf = (container: HTMLElement) => container.querySelector<HTMLElement>("[class~='-rotate-3']")!;

describe("NameCard", () => {
  describe("the name", () => {
    it("is the page's heading, in the recap name, with the channel's title under it", () => {
      card({ channelTitle: "Test Ch. c01" });
      expect(screen.getAllByRole("heading")).toHaveLength(1);
      expect(heading()).toHaveAccessibleName("測試用名字");
      const title = heading().nextElementSibling!;
      expect(title).toHaveTextContent("Test Ch. c01");
      // Small and quiet, and at most two lines of it.
      expect(title).toHaveClass("text-[12px]", "text-[var(--tl-muted)]", "line-clamp-2");
    });

    it.each([["the name", "測試用名字"], ["nothing", undefined]])("leaves the title out when it is %s", (_which, channelTitle) => {
      card({ channelTitle });
      expect(screen.getAllByText("測試用名字")).toHaveLength(1);
      expect(heading().nextElementSibling).toBeNull();
    });

    it("is in the VTuber's ink, in light and in dark, at most two lines, balanced, and broken only where it must be", () => {
      card();
      // `--tl-fg` is the ink in light and the light in dark. Where a name has no room it is cut at two lines, and a word with no space in it still breaks.
      expect(heading()).toHaveClass("text-[var(--tl-fg)]", "line-clamp-2", "text-balance", "wrap-anywhere", "leading-[1.15]");
    });

    it("keeps the tails of its last line whole: room under the lines inside the clamp, which the margin takes back so that nothing below it moves", () => {
      card();
      // The clamp cuts at the bottom of the second line, a line being 1.15 times the size of the type, and in Huninn the tail of a g or a j runs 0.011 em below that, and
      // that of a p, a q or a y 0.006 em. The room is 0.06 em: more than the tails need, and less than the 0.111 em at which the ink of a third line begins (for 「, the
      // nearest in the subset), so that a name of three lines is cut with none of its third showing. It is in em, so that it is the same share of the type at every size,
      // and the margin is the room's own size, so that the title, the group and the sticker, which come after the name, stay where they are.
      expect(heading()).toHaveClass("pb-[0.06em]", "-mb-[0.06em]");
    });

    it("steps a long name down, and leaves a short one", () => {
      const long = card({ name: "測試用的非常長名字啊" });
      expect(heading()).toHaveClass("text-[24px]", "sm:text-[30px]");
      expect(heading()).not.toHaveClass("text-[30px]", "sm:text-[38px]");
      long.unmount();

      card({ name: "測試用名字" });
      expect(heading()).toHaveClass("text-[30px]", "sm:text-[38px]");
      expect(heading()).not.toHaveClass("text-[24px]");
    });

    it("steps down from a name of more than nine full-width characters, and not before", () => {
      const nine = card({ name: "測試用的非常長名字" });
      expect(heading()).toHaveClass("text-[30px]");
      nine.unmount();
      card({ name: "測試用的非常長名字啊" });
      expect(heading()).toHaveClass("text-[24px]");
    });

    it("sets the longest names smaller on a phone, so that they still take two lines: 20 px, 22 from 375, 24 from 390, 30 from 640", () => {
      // 12 full-width characters is a long name and not the longest; 13 is the longest.
      const twelve = card({ name: "測試用的非常長名字啊啊啊" });
      expect(heading()).toHaveClass("text-[24px]", "sm:text-[30px]");
      expect(heading()).not.toHaveClass("text-[20px]");
      twelve.unmount();
      card({ name: "測試用的非常長名字 / A Very Long Test Name" });
      expect(heading()).toHaveClass("text-[20px]", "min-[375px]:text-[22px]", "min-[390px]:text-[24px]", "sm:text-[30px]");
      expect(heading()).not.toHaveClass("text-[24px]", "text-[30px]", "text-[38px]");
    });

    it("holds the mark between the parts of a name to the part before it, so that no line begins with it", () => {
      card({ name: "測試用名字 · 第二段 / Second Part" });
      // The name is the same words to read, with the two marks in spans that do not break.
      expect(heading()).toHaveTextContent("測試用名字 · 第二段 / Second Part");
      const held = [...heading().querySelectorAll(".whitespace-pre")].map((span) => span.textContent);
      expect(held).toEqual(["測試用名字 ·", "第二段 /"]);
    });

    it("has nothing to hold in a name without a mark between its parts, or with one that has no space before it", () => {
      card({ name: "測試用名字" });
      expect(heading().querySelector(".whitespace-pre")).toBeNull();
      cleanup();
      card({ name: "測試用·名字" });
      expect(heading().querySelector(".whitespace-pre")).toBeNull();
    });

    // The cards of the recaps' hub let a line break where a name changes script with no space (HeldName's `scriptBreaks`). The name card does not ask for it: its
    // name is the one text it was.
    it("has no place to break where a name changes script, which only the hub's cards ask for", () => {
      card({ name: "測試用Test名字" });
      expect(heading().querySelector("wbr")).toBeNull();
      expect([...heading().childNodes].map((node) => node.textContent)).toEqual(["測試用Test名字"]);
    });
  });

  describe("the holo card", () => {
    it("holds the VTuber's picture in the gradient's frame, tilted 4 degrees to the left, with a block of their base behind it", () => {
      const { container } = card({ avatar: "https://example.test/c01.png" });
      const frame = holoOf(container);
      const tilted = frame.parentElement!;
      expect(tilted).toHaveClass("-rotate-4");
      // The block is a shape, which the base draws, and it is decoration. It is not the gradient's own element, which a shadow would make WebKit draw at low resolution.
      const block = tilted.querySelector(".bg-recap-base")!;
      expect(block).toHaveAttribute("aria-hidden", "true");
      expect(block).not.toBe(frame);
      expect(frame.className).not.toMatch(/shadow/);
      const avatar = within(frame).getByTestId("palette-avatar");
      expect(avatar.querySelector("img")).toHaveAttribute("src", "https://example.test/c01.png");
      // The picture is above the fold, so it is not asked for late, and it is no word of the page's: the heading names the VTuber.
      expect(avatar.querySelector("img")).not.toHaveAttribute("loading");
      expect(avatar).toHaveAttribute("aria-hidden", "true");
    });

    it("shows the VTuber's initial in the frame when there is no picture", () => {
      const { container } = card({ avatar: null });
      expect(within(holoOf(container)).getByTestId("palette-avatar")).toHaveTextContent("測");
    });

    it("writes the debut month at the foot of the frame, in Nunito and the VTuber's ink", () => {
      const { container } = card({ debutMonth: "2021-08" });
      const label = screen.getByText("2021.08 出道");
      expect(label).toHaveClass("tl-num", "text-[11px]", "text-recap-ink");
      expect(holoOf(container)).toContainElement(label);
      const avatar = within(holoOf(container)).getByTestId("palette-avatar");
      expect(avatar.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("writes nothing under the picture when the debut month is not known", () => {
      const { container } = card();
      expect(screen.queryByText(/出道/)).not.toBeInTheDocument();
      expect(holoOf(container).children).toHaveLength(1);
    });

    it("holds the place of the debut month while it is not known, in a box of the line's height", () => {
      const { container } = card({ debutPending: true });
      // The words' line is 5 px of room above 11 px of type at a line height of 1, which is 16 px, and the place is the same 5 px above a block 11 px high. So the frame
      // is the height that it will have when the month comes, and a screen reader, which has nothing to read yet, skips it.
      expect(holoOf(container).children).toHaveLength(2);
      const place = holoOf(container).children[1]!;
      expect(place).toHaveAttribute("aria-hidden", "true");
      expect(place).toHaveClass("pt-[5px]");
      expect(place.children).toHaveLength(1);
      expect(place.children[0]).toHaveClass("h-[11px]");
      expect(screen.queryByText(/出道/)).not.toBeInTheDocument();
    });

    // The place of the month is as high as the line that takes its turn, so the frame is not a line taller when the month comes. The test above pins the place and this pins the line: the room above its
    // words, their size and their line height make the 16 px that the place copies, and a change to one of them would bring back the jump by the difference.
    it("writes the debut month in the line that its place copies, 5 px of room above 11 px of type at a line height of 1", () => {
      card({ debutMonth: "2021-08" });
      expect(screen.getByText("2021.08 出道")).toHaveClass("pt-[5px]", "text-[11px]", "leading-none");
    });

    it("holds no place for the debut month once it is given, though the page is still waiting for the archive's index", () => {
      const { container } = card({ debutMonth: "2021-08", debutPending: true });
      expect(holoOf(container).children).toHaveLength(2);
      const line = holoOf(container).children[1]!;
      expect(line).toHaveTextContent("2021.08 出道");
      expect(line).not.toHaveAttribute("aria-hidden");
    });

    it("has two stars beside it, one in the VTuber's accent and one in gold, which are for the eye only", () => {
      const { container } = card();
      const stars = [...container.querySelectorAll<SVGElement>("[data-sparkle]")];
      expect(stars).toHaveLength(2);
      expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*var\(--recap-accent\)/);
      expect(stars[1]!.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
      for (const star of stars) {
        expect(star).toHaveAttribute("aria-hidden", "true");
        expect(star).toHaveClass("pointer-events-none");
        // They are put down where the card has room for them, and move with nothing.
        expect(star).toHaveClass("absolute");
      }
    });
  });

  describe("the group", () => {
    it("is a pill of the card's colour and the page's line, with the strong colour's words", () => {
      card({ group: "測試用團體" });
      const pill = screen.getByText("測試用團體");
      expect(pill).toHaveClass("rounded-full", "bg-[var(--tl-card)]", "border-[var(--tl-line)]", "text-[var(--tl-muted)]", "text-[13px]");
      // It follows the name, and is in the column that the name is in.
      expect(heading().parentElement).toContainElement(pill);
      expect(heading().compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("is not drawn without a group, and leaves no empty pill", () => {
      card({ group: null });
      expect(heading().parentElement!.children).toHaveLength(1);
    });
  });

  describe("the status sticker", () => {
    it("is a pill of the VTuber's base with the words that go on it, tilted 3 degrees, and has a dot while they are live", () => {
      const { container } = card({ sticker: { tone: "live", text: "直播中 · 26 分" } });
      const sticker = stickerOf(container);
      expect(sticker).toHaveTextContent("直播中 · 26 分");
      expect(sticker).toHaveClass("-rotate-3", "rounded-full", "bg-recap-base", "text-recap-on-base", "text-[15px]");
      // Where it is too long for the column, at 360 px, it takes two lines of the same length and not a line and a rest.
      expect(sticker).toHaveClass("text-balance");
      // The dot is a shape in the sticker's own text colour, and there is no clock in it. The 26 is Nunito's, held to its unit.
      const dot = sticker.querySelector("[aria-hidden='true'].rounded-full")!;
      expect(dot).toHaveClass("bg-current");
      expect(sticker.querySelector("svg")).toBeNull();
      expect([...sticker.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["26"]);
      expect([...sticker.querySelectorAll(".whitespace-pre")].map((held) => held.textContent)).toContain("26 分");
    });

    it("has a clock instead of the dot when the VTuber is not live", () => {
      const { container } = card({ sticker: { tone: "upcoming", text: "還有 30 分開台" } });
      const sticker = stickerOf(container);
      expect(sticker).toHaveTextContent("還有 30 分開台");
      expect(sticker).toHaveClass("-rotate-3", "bg-recap-base", "text-recap-on-base");
      const clock = sticker.querySelector("svg.lucide-clock")!;
      expect(clock).toHaveAttribute("aria-hidden", "true");
      expect(sticker.querySelector(".rounded-full[aria-hidden]")).toBeNull();
    });

    it("is not drawn without one", () => {
      const { container } = card({ sticker: null });
      expect(container.querySelector("[class~='-rotate-3']")).toBeNull();
    });

    it("comes last in the column of the name: the name, its title, the group, the sticker", () => {
      card({ channelTitle: "Test Ch. c01", group: "測試用團體", sticker: { tone: "upcoming", text: "明天 22:00 開台" } });
      const column = [...heading().parentElement!.children];
      expect(column.map((part) => part.tagName)).toEqual(["H1", "P", "P", "P"]);
      expect(column.map((part) => part.textContent)).toEqual(["測試用名字", "Test Ch. c01", "測試用團體", "明天 22:00 開台"]);
    });
  });

  it("moves with no animation: nothing that plays when it comes", () => {
    const { container } = card({ sticker: { tone: "live", text: "直播中" } });
    expect(container.innerHTML).not.toMatch(/animate-|transition|motion-/);
  });
});

describe("VTuberStats", () => {
  const stats = (props: Partial<ComponentProps<typeof VTuberStats>> = {}) =>
    render(<VTuberStats month={12} activeDays={8} scheduled={3} career={{ value: 5, unit: "年" }} {...props} />);
  const tilesOf = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(".tl-panel")];
  /** What a tile says: its number and its unit, then its label. */
  const wordsOf = (tile: HTMLElement) => ({ number: tile.querySelector(".tl-num-big")?.textContent ?? null, label: tile.lastElementChild!.textContent });

  it("has three tiles side by side: the days of this month, the streams to come, and how long since the debut", () => {
    const { container } = stats();
    const tiles = tilesOf(container);
    expect(tiles.map((tile) => tile.textContent)).toEqual(["8天12 月有開台", "3場接下來", "5年出道到現在"]);
    expect(tiles.map((tile) => wordsOf(tile).number)).toEqual(["8", "3", "5"]);
    expect(container.firstElementChild).toHaveClass("grid", "grid-cols-3", "gap-2");
  });

  it("sets each number in Nunito 900 at 26 px in the strong colour, its unit at 13 px, and its label at 12.5 px in the ink", () => {
    const { container } = stats();
    for (const tile of tilesOf(container)) {
      const number = tile.querySelector(".tl-num-big")!;
      expect(number).toHaveClass("text-[26px]", "leading-none");
      const row = number.parentElement!;
      // The row has the colour of the strong text, and its unit sits on the number's baseline.
      expect(row).toHaveClass("flex", "items-baseline", "text-[var(--tl-muted)]");
      expect(number.nextElementSibling).toHaveClass("text-[13px]");
      expect(tile.lastElementChild).toHaveClass("text-[12.5px]", "text-[var(--tl-fg)]");
    }
  });

  it("names the month it is given", () => {
    const { container } = stats({ month: 3 });
    expect(wordsOf(tilesOf(container)[0]!).label).toBe("3 月有開台");
    // The 3 is a number of Nunito's, held to its 月.
    expect(tilesOf(container)[0]!.lastElementChild!.querySelector(".whitespace-pre")).toHaveTextContent("3 月");
  });

  it("writes the unit of a career that is under a year in months", () => {
    const { container } = stats({ career: { value: 3, unit: "個月" } });
    expect(tilesOf(container)[2]!.textContent).toBe("3個月出道到現在");
  });

  it("keeps two tiles, each half the width, without a debut", () => {
    const { container } = stats({ career: null });
    expect(tilesOf(container).map((tile) => wordsOf(tile).label)).toEqual(["12 月有開台", "接下來"]);
    expect(container.firstElementChild).toHaveClass("grid-cols-2");
    expect(container.firstElementChild).not.toHaveClass("grid-cols-3");
  });

  it("writes 0 as it is", () => {
    const { container } = stats({ activeDays: 0, scheduled: 0 });
    expect(tilesOf(container).map((tile) => tile.textContent)).toEqual(["0天12 月有開台", "0場接下來", "5年出道到現在"]);
  });

  it("holds a place while the days are counted, and shows no 0 first", () => {
    const { container } = stats({ activeDays: null });
    const [days, ...others] = tilesOf(container);
    // The place is a block of the page's line that a screen reader skips, and it is told that the number is being read.
    const place = days!.querySelector("[aria-hidden='true']")!;
    expect(place).toHaveClass("bg-[var(--tl-line)]");
    expect(days!.querySelector(".sr-only")).toHaveTextContent("讀取中");
    expect(days!.querySelector(".tl-num-big")).toBeNull();
    expect(days).not.toHaveTextContent(/0|天/);
    expect(wordsOf(days!).label).toBe("12 月有開台");
    // It is the days' alone: the other two have their numbers.
    expect(others.map((tile) => wordsOf(tile).number)).toEqual(["3", "5"]);
    for (const tile of others) expect(tile.querySelector(".sr-only")).toBeNull();
  });

  it("has the place as high as a number, so that nothing moves when the number comes", () => {
    const { container } = stats({ activeDays: null });
    expect(container.querySelector("[aria-hidden='true']")).toHaveClass("h-[26px]");
  });

  it("holds a third place while it is not known whether the VTuber has a debut, so that the row has three tiles and no number", () => {
    const { container } = stats({ career: "pending" });
    const tiles = tilesOf(container);
    expect(container.firstElementChild).toHaveClass("grid-cols-3");
    expect(container.firstElementChild).not.toHaveClass("grid-cols-2");
    expect(tiles.map((tile) => wordsOf(tile).label)).toEqual(["12 月有開台", "接下來", "出道到現在"]);
    // The place is the days' own: a block of the page's line, as high as a number, which a screen reader skips, and the words that it is being read. It has no
    // number, no unit and no 0, since the unit, years or months, is not known either.
    const third = tiles[2]!;
    expect(third.querySelector("[aria-hidden='true']")).toHaveClass("bg-[var(--tl-line)]", "h-[26px]");
    expect(third.querySelector(".sr-only")).toHaveTextContent("讀取中");
    expect(third.querySelector(".tl-num-big")).toBeNull();
    expect(third.textContent).toBe("讀取中出道到現在");
    // The other two have their numbers.
    expect(tiles.slice(0, 2).map((tile) => wordsOf(tile).number)).toEqual(["8", "3"]);
  });

  it("holds both places while the days and the debut are both being read", () => {
    const { container } = stats({ activeDays: null, career: "pending" });
    expect(tilesOf(container).map((tile) => tile.textContent)).toEqual(["讀取中12 月有開台", "3場接下來", "讀取中出道到現在"]);
  });
});
