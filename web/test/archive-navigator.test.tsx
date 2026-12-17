import { afterEach, describe, it, expect, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ArchiveNavigator from "@/app/components/ArchiveNavigator";
import type { ArchiveIndex } from "@/lib/types";

const index: ArchiveIndex = {
  version: "1.0.0",
  generated_at: "2026-08-22T13:00:36.141Z",
  months: [
    { month: "2026-08", streams: 266, milestones: 0 },
    { month: "2026-07", streams: 371, milestones: 2 },
    { month: "2025-12", streams: 417, milestones: 1 },
    { month: "2025-11", streams: 407, milestones: 0 },
    { month: "2024-03", streams: 354, milestones: 0 },
  ],
};

function setup(over: Partial<React.ComponentProps<typeof ArchiveNavigator>> = {}) {
  const onSelect = vi.fn();
  const onRetry = vi.fn();
  render(
    <ArchiveNavigator
      index={index}
      kind="recent"
      month="2025-12"
      onSelect={onSelect}
      onRetry={onRetry}
      loading={false}
      error={false}
      {...over}
    />,
  );
  return { onSelect, onRetry };
}

describe("ArchiveNavigator", () => {
  it("offers every year oldest-first, with the year's own total", () => {
    setup();

    const years = screen.getAllByRole("button", { name: /^\d{4} 年$/ });
    expect(years.map((button) => button.textContent)).toEqual([
      "2024354", "2025824", "2026637",
    ]);
  });

  it("marks the selected month's year as the current one", () => {
    setup();

    expect(screen.getByRole("button", { name: "2025 年" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "2026 年" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows all twelve months of the selected year with what each holds", () => {
    setup();

    expect(screen.getAllByRole("button", { name: /^2025 年 \d+ 月$/ })).toHaveLength(12);
    expect(screen.getByRole("button", { name: "2025 年 12 月" })).toHaveTextContent("417 場");
  });

  it("disables months with nothing in them instead of loading an empty rail", () => {
    setup();

    expect(screen.getByRole("button", { name: "2025 年 6 月" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "2025 年 11 月" })).toBeEnabled();
  });

  it("counts the chosen kind, so a month full of streams can still read as empty", () => {
    setup({ kind: "milestone", month: "2026-07" });

    expect(screen.getByRole("button", { name: "2026 年 8 月" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "2026 年 7 月" })).toHaveTextContent("2 筆");
  });

  it("jumps to a year's newest month when the year is picked", async () => {
    const { onSelect } = setup();

    await userEvent.click(screen.getByRole("button", { name: "2026 年" }));

    expect(onSelect).toHaveBeenCalledWith("2026-08");
  });

  it("reports the month that was picked", async () => {
    const { onSelect } = setup();

    await userEvent.click(screen.getByRole("button", { name: "2025 年 11 月" }));

    expect(onSelect).toHaveBeenCalledWith("2025-11");
  });

  it("names the month on screen so the rail is never unlabelled", () => {
    setup();

    expect(screen.getByRole("status")).toHaveTextContent("2025 年 12 月");
    expect(screen.getByRole("status")).toHaveTextContent("417 場");
  });

  it("steps to the next month with something in it, skipping the gap", async () => {
    const { onSelect } = setup();

    await userEvent.click(screen.getByRole("button", { name: "更新的月份" }));

    expect(onSelect).toHaveBeenCalledWith("2026-07");
  });

  it("steps backwards the same way", async () => {
    const { onSelect } = setup();

    await userEvent.click(screen.getByRole("button", { name: "更早的月份" }));

    expect(onSelect).toHaveBeenCalledWith("2025-11");
  });

  it("disables the step buttons at the ends of the archive", () => {
    setup({ month: "2024-03" });

    expect(screen.getByRole("button", { name: "更早的月份" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "更新的月份" })).toBeEnabled();
  });

  it("says it is loading rather than showing a silently empty month", () => {
    setup({ loading: true });

    expect(screen.getByRole("status")).toHaveTextContent("載入中");
  });

  it("offers a retry when the month failed to load", async () => {
    const { onRetry } = setup({ error: true });

    await userEvent.click(screen.getByRole("button", { name: "重新載入這個月" }));

    expect(onRetry).toHaveBeenCalled();
  });

  // The archive navigator in the look of the page (site redesign §7.9): a panel with the block of a card behind it, its chosen month solid in the colour of a filled
  // control, and the rest as outlines, or as plain words where a month holds nothing.
  it("marks the chosen month solid", () => {
    setup();

    const chosen = screen.getByRole("button", { name: "2025 年 12 月" });
    expect(chosen).toHaveAttribute("aria-pressed", "true");
    expect(chosen).toHaveClass("bg-[var(--tl-solid-bg)]", "text-[var(--tl-solid-fg)]");
    // Only the one is solid: the months that hold something are outlines, the one that holds nothing is plain words, and the year, which is marked as well, is not
    // the filled one.
    for (const cell of screen.getAllByRole("button", { name: /^2025 年 \d+ 月$/ })) {
      if (cell !== chosen) expect(cell.className).not.toMatch(/tl-solid/);
    }
    expect(screen.getByRole("button", { name: "2025 年" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "2025 年" }).className).not.toMatch(/tl-solid/);
    expect(screen.getByRole("button", { name: "2025 年 11 月" })).toHaveClass("border-[var(--tl-line)]");
  });

  it("moves the solid month with the choice", () => {
    const first = render(
      <ArchiveNavigator index={index} kind="recent" month="2025-12" onSelect={vi.fn()} onRetry={vi.fn()} loading={false} error={false} />,
    );
    expect(screen.getByRole("button", { name: "2025 年 12 月" })).toHaveClass("bg-[var(--tl-solid-bg)]");
    first.unmount();

    // With no month chosen it opens on the newest, which is the one that is solid.
    render(<ArchiveNavigator index={index} kind="recent" month={null} onSelect={vi.fn()} onRetry={vi.fn()} loading={false} error={false} />);
    expect(screen.getByRole("button", { name: "2026 年 8 月" })).toHaveClass("bg-[var(--tl-solid-bg)]");
    expect(screen.getAllByRole("button", { pressed: true }).filter((button) => /tl-solid/.test(button.className))).toHaveLength(1);
  });

  it("is a panel of the page with the block of a card behind it, and draws nothing in the old glass", () => {
    const { container } = render(
      <ArchiveNavigator index={index} kind="recent" month="2025-12" onSelect={vi.fn()} onRetry={vi.fn()} loading={false} error={false} />,
    );

    const panel = container.firstElementChild as HTMLElement;
    expect(panel).toHaveClass("tl-panel", "tl-block");
    // The panel's rules are in no layer: colour, border, radius and shadow are not asked for beside them.
    expect(panel.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|glass/);
    expect(container.querySelectorAll(".glass, .glass-toolbar")).toHaveLength(0);
    // The words of the page's look and no token of the old one: the colours are the look's own.
    expect(container.innerHTML).not.toMatch(/--(?:bg|text|border|accent)-|text-text-|text-accent|border-accent|bg-accent/);
  });

  it("keeps every control at least 44 px high, and leaves its ring and its fades to the page", () => {
    setup({ error: true });

    const controls = screen.getAllByRole("button");
    // 12 months, 3 years, the two steps and the retry.
    expect(controls).toHaveLength(12 + 3 + 2 + 1);
    for (const control of controls) {
      expect(control.className).toMatch(/(?:^|\s)(?:h-11|min-h-11|h-\[52px\]|tl-pill-button)(?=\s|$)/);
      // The ring that `.tl-page :focus-visible` draws is the only one: no control asks for another. `transition-colors` would fade the outline's colour in
      // from the text's, so a control moves its text and its fill, and nothing else.
      expect(control.className).not.toMatch(/focus-visible|ring-|outline-|\btransition-(?:colors|all)\b/);
    }
  });

  it("keeps the words of a month that holds nothing, and of a step that goes nowhere, as legible as the rest", () => {
    setup({ month: "2024-03" });

    // A disabled control is not dimmed with an opacity, which would take its words below 4.5:1: it is plain words, and the page's quiet colour is legible on the panel.
    const empty = screen.getByRole("button", { name: "2024 年 6 月" });
    expect(empty).toBeDisabled();
    expect(empty).toHaveClass("text-[var(--tl-muted)]", "border-transparent");
    const end = screen.getByRole("button", { name: "更早的月份" });
    expect(end).toBeDisabled();
    for (const control of [empty, end, screen.getByRole("button", { name: "更新的月份" })]) {
      expect(control.className).not.toMatch(/\bopacity-|\bdisabled:opacity-/);
      expect(control.querySelector("[class*='opacity-']")).toBeNull();
    }
  });

  it("sets every number in Nunito, and asks for no weight of its own", () => {
    const { container } = render(
      <ArchiveNavigator index={index} kind="recent" month="2025-12" onSelect={vi.fn()} onRetry={vi.fn()} loading={false} error={false} />,
    );

    const digits: string[] = [];
    const walk = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (/\d/.test(node.textContent ?? "") && !node.parentElement!.closest(".tl-num, .tl-num-big")) digits.push(node.textContent!);
    }
    expect(digits).toEqual([]);
    // The weight of Huninn is 400: nothing asks for another.
    expect(container.innerHTML).not.toMatch(/font-(?:bold|semibold|extrabold)/);
  });

  it("offers its retry as the page's pill button, 44 px high", async () => {
    const { onRetry } = setup({ error: true });

    const retry = screen.getByRole("button", { name: "重新載入這個月" });
    expect(retry).toHaveClass("tl-pill-button");
    expect(retry.className).not.toMatch(/\b(?:bg|border|rounded)-|focus-visible|ring-|outline-/);
    await userEvent.click(retry);
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders nothing when the archive holds none of this kind", () => {
    const { container } = render(
      <ArchiveNavigator
        index={{ ...index, months: [] }}
        kind="recent"
        month={null}
        onSelect={vi.fn()}
        onRetry={vi.fn()}
        loading={false}
        error={false}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});

// The years are a strip that scrolls sideways, and a phone shows four of them: the strip is brought to the year that is chosen when it is drawn and when the choice moves to another year,
// or the years that it holds change, and it stays where it is when the choice moves inside a year. jsdom lays out nothing, so the strip is given what a phone lays out: 358 px of room, and
// a chip of 62 px every 68 px from the 4 px that the strip's padding leaves, shifted by `scrollLeft` as a browser shifts them. That a key which focuses a chip leaves its ring whole is
// proved in a browser, because it is the browser that scrolls then, and so is that a press on the few px of a chip that the strip cuts reaches the chip.
describe("ArchiveNavigator's strip of years", () => {
  afterEach(() => vi.restoreAllMocks());

  const YEARS = ["2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];
  const wide: ArchiveIndex = {
    ...index,
    months: [...YEARS.map((year) => ({ month: `${year}-05`, streams: 40, milestones: 3 })), { month: "2026-03", streams: 25, milestones: 0 }],
  };
  const CHIP = 62;
  const GAP = 6;
  const PADDING = 4;
  const RING = 4; // 2 px out and 2 px wide
  const isChip = (element: Element) => /^\d{4} 年$/.test(element.getAttribute("aria-label") ?? "");
  const isStrip = (element: Element) => [...element.children].some(isChip);

  function layOut(room: number) {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
      return isStrip(this) ? room : 0;
    });
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
      return isStrip(this) ? PADDING + this.children.length * (CHIP + GAP) - GAP + PADDING : 0;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (isStrip(this)) return new DOMRect(0, 0, room, 52);
      if (!isChip(this)) return new DOMRect();
      const strip = this.parentElement!;
      return new DOMRect(PADDING + [...strip.children].indexOf(this) * (CHIP + GAP) - strip.scrollLeft, 4, CHIP, 44);
    });
  }
  const props = { kind: "recent" as const, onSelect: vi.fn(), onRetry: vi.fn(), loading: false, error: false };
  const strip = () => screen.getByRole("button", { name: "2026 年" }).parentElement as HTMLElement;
  const chip = (year: string) => screen.getByRole("button", { name: `${year} 年` }).getBoundingClientRect();
  /**
   * What a browser says of the chip that has the focus: `:focus-visible` is what a key's focus matches, and the focus that a pointer or a finger gives a chip on its way to a click does not. jsdom has no
   * such difference between them, so a test says which of the two its focus is.
   */
  function focusedBy(how: "a key" | "a press") {
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? how === "a key" : matches.call(this, selector);
    });
  }

  it("starts at the chosen year when it is drawn: the newest, which a phone has out of sight, is whole with its ring, and the page is not moved", () => {
    layOut(358);
    const intoView = vi.spyOn(Element.prototype, "scrollIntoView");
    render(<ArchiveNavigator index={wide} month={null} {...props} />);

    expect(strip().scrollLeft).toBeGreaterThan(0);
    expect(chip("2026").right).toBeLessThanOrEqual(358 - RING);
    expect(chip("2026").left).toBeGreaterThanOrEqual(RING);
    // The strip's own scroll: `scrollIntoView` would scroll the page to the strip as well.
    expect(intoView).not.toHaveBeenCalled();
  });

  it("brings the strip to the year that the choice moves to, with 8 px to spare at the side that it came from", () => {
    layOut(358);
    const view = render(<ArchiveNavigator index={wide} month="2026-05" {...props} />);
    const newest = strip().scrollLeft;
    expect(newest).toBeGreaterThan(0);

    view.rerender(<ArchiveNavigator index={wide} month="2018-05" {...props} />);
    expect(strip().scrollLeft).toBe(0);
    expect(chip("2018").left).toBeGreaterThanOrEqual(RING);

    // A year out of sight to the right is brought in so that it is 8 px from the edge, the room that a key's scroll to a chip leaves (`scroll-px-2`), and a strip is no longer than that.
    view.rerender(<ArchiveNavigator index={wide} month="2024-05" {...props} />);
    expect(chip("2024").right).toBe(358 - 8);
    expect(chip("2024").left).toBeGreaterThan(8);
    view.rerender(<ArchiveNavigator index={wide} month="2019-05" {...props} />);
    expect(chip("2019").left).toBe(8);
  });

  it("leaves the strip where it is when the chosen year is already in view with room for its ring, and when the choice moves inside the year", () => {
    layOut(358);
    const view = render(<ArchiveNavigator index={wide} month="2018-05" {...props} />);
    expect(strip().scrollLeft).toBe(0);

    // 2020 is the third chip: it ends 146 px in, in view and clear of the edge.
    view.rerender(<ArchiveNavigator index={wide} month="2020-05" {...props} />);
    expect(strip().scrollLeft).toBe(0);

    view.rerender(<ArchiveNavigator index={wide} month="2026-05" {...props} />);
    const scrolled = strip().scrollLeft;
    expect(scrolled).toBeGreaterThan(0);
    // Whoever scrolls the strip by hand and then picks a month of the year that is chosen finds it where they left it.
    strip().scrollLeft = scrolled - 40;
    view.rerender(<ArchiveNavigator index={wide} month="2026-03" {...props} />);
    expect(strip().scrollLeft).toBe(scrolled - 40);
  });

  it("brings the strip to the chosen year again when the years that it holds change, as they do with the type of the page and the VTuber", () => {
    layOut(358);
    const view = render(<ArchiveNavigator index={wide} month="2026-05" {...props} />);
    const scrolled = strip().scrollLeft;
    strip().scrollLeft = 0;

    // The same year, chosen among other chips: the strip is not where it was.
    view.rerender(<ArchiveNavigator index={{ ...wide, months: wide.months.filter((summary) => summary.month !== "2018-05") }} month="2026-05" {...props} />);
    expect(strip().scrollLeft).toBeGreaterThan(0);
    expect(strip().scrollLeft).toBeLessThan(scrolled);
    expect(chip("2026").right).toBeLessThanOrEqual(358 - RING);
  });

  // The browser leaves a chip where it is when most of it is in view, which is the one that a key focuses with its edge past the strip's: the ring, 4 px out, is cut there. So the strip
  // brings the chip in itself, with the same room as when it brings in the chosen year.
  it("brings a chip that a key focuses whole into the strip, whether it is cut at the right or at the left", () => {
    layOut(330);
    focusedBy("a key");
    render(<ArchiveNavigator index={wide} month="2018-05" {...props} />);
    expect(strip().scrollLeft).toBe(0);

    // The fifth chip ends at 338 px, 8 px past the strip, and most of it is in view: a browser would not scroll, and its ring would be cut.
    act(() => screen.getByRole("button", { name: "2022 年" }).focus());
    expect(chip("2022").right).toBe(330 - 8);
    expect(strip().scrollLeft).toBe(16);

    // The strip is scrolled by hand until the third chip starts 4 px past its edge, with most of the chip in view: it comes in with 8 px to spare.
    strip().scrollLeft = 144;
    expect(chip("2020").left).toBe(-4);
    act(() => screen.getByRole("button", { name: "2020 年" }).focus());
    expect(chip("2020").left).toBe(8);
    expect(strip().scrollLeft).toBe(132);
  });

  it("leaves the strip where it is for a chip that a key focuses when it is in view with room for its ring", () => {
    layOut(330);
    focusedBy("a key");
    render(<ArchiveNavigator index={wide} month="2018-05" {...props} />);
    const write = vi.spyOn(Element.prototype, "scrollLeft", "set");

    // The second chip is in view and 72 px from the edge.
    act(() => screen.getByRole("button", { name: "2019 年" }).focus());
    expect(write).not.toHaveBeenCalled();
    expect(strip().scrollLeft).toBe(0);
  });

  // A press focuses the chip that it lands on, on its way to a click. The strip cuts a chip at its edge and leaves a few px of it in view; a strip that scrolls on that press takes the chip from under the
  // pointer, the click goes to the strip and the year is not chosen, so only a key's focus brings a chip in.
  it("leaves the strip where it is for a chip that a press focuses, so that the few px of a cut chip stay under the pointer for its click", () => {
    layOut(330);
    render(<ArchiveNavigator index={wide} month="2018-05" {...props} />);
    focusedBy("a press");
    const write = vi.spyOn(Element.prototype, "scrollLeft", "set");

    // The fifth chip ends 8 px past the strip's right edge, with most of it in view.
    act(() => screen.getByRole("button", { name: "2022 年" }).focus());
    expect(chip("2022").right).toBe(338);

    // The strip is scrolled by hand until the third chip starts 4 px past its left edge.
    strip().scrollLeft = 144;
    write.mockClear();
    act(() => screen.getByRole("button", { name: "2020 年" }).focus());
    expect(chip("2020").left).toBe(-4);

    expect(write).not.toHaveBeenCalled();
    expect(strip().scrollLeft).toBe(144);
  });

  it("moves nothing when the years fit the strip, as they do on a wide screen: the strip's scroll is not so much as written", () => {
    // 9 chips and the strip's padding need 614 px.
    layOut(700);
    focusedBy("a key");
    const write = vi.spyOn(Element.prototype, "scrollLeft", "set");
    render(<ArchiveNavigator index={wide} month="2026-05" {...props} />);

    act(() => screen.getByRole("button", { name: "2026 年" }).focus());

    expect(write).not.toHaveBeenCalled();
    expect(strip().scrollLeft).toBe(0);
  });

  it("keeps 8 px of room at the sides of the strip for the scroll that a key makes to a chip", () => {
    render(<ArchiveNavigator index={wide} month="2026-05" {...props} />);

    expect(strip()).toHaveClass("scroll-px-2", "overflow-x-auto");
  });
});
