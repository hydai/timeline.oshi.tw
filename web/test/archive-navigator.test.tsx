import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
