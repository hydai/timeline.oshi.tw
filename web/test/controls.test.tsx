import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CommandBar from "@/app/components/CommandBar";
import { LooksContext } from "@/app/components/LooksContext";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import ShareButton from "@/app/components/ShareButton";
import { LiveSticker, LiveTag } from "@/app/components/StreamCard";
import TimelineTypeFilter from "@/app/components/TimelineTypeFilter";
import VTuberPicker, { type VTuberPickerProps } from "@/app/components/VTuberPicker";
import { NO_LOOKS, type ChannelPalettes } from "@/lib/channel-looks";
import { UNGROUPED_FILTER_VALUE, type VTuberChoice } from "@/lib/filter";
import type { ChannelStatus } from "@/lib/channel-status";
import type { LiveFace } from "@/lib/sections";
import { BRIGHT, PASTEL, VIVID } from "./fixtures/timeline";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// 2026-09-27 16:00 in Taipei.
const NOW = Date.parse("2026-09-27T08:00:00Z");

const kotone: VTuberChoice = { channelId: "channel-kotone", name: "琴音", avatar: "https://example.com/kotone.png", group: "辰光企劃", itemCount: 3, matches: true };
const velora: VTuberChoice = { channelId: "channel-velora", name: "霧Velora", avatar: null, group: "辰光企劃", itemCount: 0, matches: true };
const fenu: VTuberChoice = { channelId: "channel-fenu", name: "Fenu", avatar: null, group: null, itemCount: 1, matches: true };

const groups = [
  { value: "辰光企劃", name: "辰光企劃", memberCount: 2, size: 2 },
  { value: "空團體", name: "空團體", memberCount: 0, size: 0 },
  { value: UNGROUPED_FILTER_VALUE, name: "個人勢", memberCount: 1, size: 1 },
];

/** A screen whose size can change while the page is open, as when a phone is rotated. */
function mockResizableScreen() {
  let small = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => {
    const sized = query.includes("max-width");
    return {
      get matches() {
        return query.includes("pointer: fine") ? true : sized ? small : false;
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, listener: () => void) => {
        if (sized) listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: vi.fn(),
    };
  });
  return {
    resize(toSmall: boolean) {
      small = toSmall;
      for (const listener of [...listeners]) listener();
    },
  };
}

/** jsdom has no media queries; answer the two the picker asks. */
function mockScreen({ small, touch }: { small: boolean; touch: boolean }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("pointer: fine") ? !touch : query.includes("max-width") ? small : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

const statuses = new Map<string, ChannelStatus>([
  ["channel-kotone", { live: true, nextStart: null }],
  ["channel-fenu", { live: false, nextStart: "2026-09-27T12:00:00Z" }],
]);

/** The page's context, which has the palettes that the build listed: the picker asks it for the colours of each VTuber it draws. */
function inLooks(palettes: ChannelPalettes) {
  return ({ children }: { children: ReactNode }) => <LooksContext.Provider value={{ ...NO_LOOKS, palettes }}>{children}</LooksContext.Provider>;
}

function pickerProps(overrides: Partial<VTuberPickerProps> = {}): VTuberPickerProps {
  return {
    query: "",
    onQueryChange: vi.fn(),
    groups,
    memberTotalCount: 3,
    selectedGroup: null,
    onGroupSelect: vi.fn(),
    vtubers: [kotone, velora, fenu],
    selectedChannelId: null,
    onChannelSelect: vi.fn(),
    onClear: vi.fn(),
    statuses,
    nowMs: NOW,
    liveFaces: [],
    ...overrides,
  };
}

function renderPicker(overrides: Partial<VTuberPickerProps> = {}, palettes: ChannelPalettes = {}) {
  const props = pickerProps(overrides);
  const view = render(<VTuberPicker {...props} />, { wrapper: inLooks(palettes) });
  return { props, ...view };
}

/** Someone who is live, in the fixtures' fictional names, with a picture of their own. */
const faceOf = (id: string): LiveFace => ({ channelId: id, name: `測試用名字 ${id}`, avatar: `https://example.test/${id}.png` });
/** What a ringed avatar of the picker says its ring is made in: the base of its VTuber, which the avatar's wrapper carries. */
const ringOf = (avatar: Element | null) => avatar!.parentElement!.style.getPropertyValue("--ring-line");

const trigger = () => screen.getByRole("button", { name: /^VTuber 篩選/ });
const dialog = () => screen.getByRole("dialog", { name: "選擇 VTuber 或團體" });
const searchBox = () => screen.getByRole("combobox", { name: "搜尋 VTuber" });
/** A chip of the panel's row of companies, by its name. */
const chipOf = (name: string) => within(within(dialog()).getByRole("group", { name: "所屬團體" })).getByRole("button", { name });
/** The second line of a row, under the name: what the VTuber is doing, or how many there are. It is for the eye (`aria-hidden`), and a screen reader reads the row's description instead. */
const lineOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[class*='text-[12.5px]']")!;

/** `scrollIntoView` watched: the spy, and for an element what each of the calls on it asked for. */
function watchScroll() {
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  return { scroll, askedOf: (element: Element) => scroll.mock.calls.filter((_, at) => scroll.mock.contexts[at] === element) };
}

/**
 * What a browser answers to `:focus-visible`, which it decides from how the focus arrived: yes for Tab, no for a press. jsdom only guesses it from the last events, and its guess says yes to a press that follows a text field
 * and no to a Tab that follows a chip, so a test says it.
 */
function focusVisibleIs(answer: boolean) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? answer : matches.call(this, selector);
  });
}

describe("VTuberPicker", () => {
  it("keeps its panel closed until the trigger is pressed", async () => {
    renderPicker();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(trigger());

    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(dialog()).toBeInTheDocument();
  });

  it("names the current VTuber, group, or search on the trigger", () => {
    const { rerender, props } = renderPicker({ selectedChannelId: "channel-fenu" });
    expect(trigger()).toHaveAccessibleName(/Fenu/);

    rerender(<VTuberPicker {...props} selectedChannelId={null} selectedGroup="辰光企劃" />);
    expect(trigger()).toHaveAccessibleName(/辰光企劃/);

    rerender(<VTuberPicker {...props} selectedChannelId={null} query="琴" />);
    expect(trigger()).toHaveAccessibleName(/琴/);
  });

  it("names a search that still narrows the selected VTuber, and leaves that VTuber out of its results", async () => {
    const excluded: VTuberChoice = { ...fenu, itemCount: 0, matches: false };
    renderPicker({ selectedChannelId: "channel-fenu", query: "琴", vtubers: [excluded, kotone] });

    expect(trigger()).toHaveAccessibleName(/Fenu/);
    expect(trigger()).toHaveAccessibleName(/「琴」/);

    await userEvent.click(trigger());
    expect(screen.queryByRole("option", { name: "Fenu" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "琴音" })).toBeInTheDocument();
  });

  it("shows each chosen VTuber's own avatar on the trigger", () => {
    const pictured: VTuberChoice = { ...fenu, avatar: "https://example.com/fenu.png" };
    const { props, rerender } = renderPicker({ selectedChannelId: "channel-kotone", vtubers: [kotone, pictured] });
    fireEvent.error(trigger().querySelector("img")!);

    rerender(<VTuberPicker {...props} selectedChannelId="channel-fenu" />);

    expect(trigger().querySelector("img")).toHaveAttribute("src", "https://example.com/fenu.png");
  });

  it("lists VTubers under their groups with what each is doing", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const company = within(dialog()).getByRole("group", { name: "辰光企劃" });
    expect(within(company).getAllByRole("option").map((option) => option.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("琴音"), expect.stringContaining("霧Velora")]),
    );
    expect(within(within(dialog()).getByRole("group", { name: "個人勢" })).getByRole("option", { name: "Fenu" }))
      .toBeInTheDocument();

    expect(screen.getByRole("option", { name: "琴音" })).toHaveAccessibleDescription("直播中");
    expect(screen.getByRole("option", { name: "Fenu" })).toHaveAccessibleDescription("今天 20:00 開台");
    // Nothing of the selected type: still offered, but flagged.
    expect(screen.getByRole("option", { name: "霧Velora" })).toHaveAccessibleDescription("沒有符合的內容");
  });

  it("puts a company's live members first, and the rest in name order", async () => {
    // zh-TW collates by stroke count, so 一葉 and 小夜 both sort ahead of 琴音 by name.
    const ichiyo: VTuberChoice = { channelId: "channel-ichiyo", name: "一葉", avatar: null, group: "辰光企劃", itemCount: 1, matches: true };
    const sayo: VTuberChoice = { channelId: "channel-sayo", name: "小夜", avatar: null, group: "辰光企劃", itemCount: 1, matches: true };
    renderPicker({ vtubers: [sayo, kotone, ichiyo] });
    await userEvent.click(trigger());

    const company = within(dialog()).getByRole("group", { name: "辰光企劃" });
    expect(within(company).getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["琴音", "一葉", "小夜"]);
  });

  it("tells a screen reader when a live VTuber has nothing of the selected type", async () => {
    renderPicker({ vtubers: [{ ...kotone, itemCount: 0 }] });
    await userEvent.click(trigger());

    // Sighted readers see the row dimmed; the description has to say the same.
    expect(screen.getByRole("option", { name: "琴音" })).toHaveAccessibleDescription("直播中，沒有符合的內容");
  });

  it("picks a VTuber and closes", async () => {
    const { props } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("option", { name: "Fenu" }));

    expect(props.onChannelSelect).toHaveBeenCalledWith("channel-fenu");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers every VTuber again", async () => {
    const { props } = renderPicker({ selectedChannelId: "channel-fenu" });
    await userEvent.click(trigger());

    expect(screen.getByRole("option", { name: "Fenu" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("option", { name: "全部 VTuber" }));

    expect(props.onChannelSelect).toHaveBeenCalledWith(null);
  });

  it("filters by group from the chips and stays open to show the members", async () => {
    const { props } = renderPicker({ selectedGroup: "辰光企劃" });
    await userEvent.click(trigger());

    expect(screen.getByRole("button", { name: "辰光企劃" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "辰光企劃" })).toHaveAccessibleDescription("2位");
    expect(screen.getByRole("button", { name: "全部團體" })).toHaveAccessibleDescription("3位");
    await userEvent.click(screen.getByRole("button", { name: "個人勢" }));
    expect(props.onGroupSelect).toHaveBeenCalledWith(UNGROUPED_FILTER_VALUE);
    await userEvent.click(screen.getByRole("button", { name: "全部團體" }));
    expect(props.onGroupSelect).toHaveBeenLastCalledWith(null);

    expect(dialog()).toBeInTheDocument();
  });

  it("searches as the user types", async () => {
    const { props } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.type(searchBox(), "Fe");

    expect(searchBox()).toHaveValue("Fe");
    expect(props.onQueryChange).toHaveBeenLastCalledWith("Fe");
  });

  it("keeps searching while an IME composes, but leaves its keys to the IME", async () => {
    const { props } = renderPicker({ query: "F", vtubers: [fenu] });
    await userEvent.click(trigger());
    const input = searchBox();

    // Android keyboards compose even plain letters, so a search that waited for the
    // composition to end would not narrow anything until a word was committed.
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "Fe" } });
    expect(props.onQueryChange).toHaveBeenLastCalledWith("Fe");

    // Enter confirms the IME candidate and Escape cancels it; neither may act on the panel.
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    expect(props.onChannelSelect).not.toHaveBeenCalled();
    expect(dialog()).toBeInTheDocument();
  });

  it("starts clean after a composition was cut short", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());
    fireEvent.compositionStart(searchBox());
    fireEvent.change(searchBox(), { target: { value: "ㄕ" } });
    // Clicking away mid-composition removes the input before compositionend arrives.
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<VTuberPicker {...props} query="Fenu" />);
    await userEvent.click(trigger());
    expect(searchBox()).toHaveValue("Fenu");
    await userEvent.type(searchBox(), "x");
    expect(props.onQueryChange).toHaveBeenLastCalledWith("Fenux");
  });

  // A page may hand the search back a render late, as Next's router hands an address back, and by then the reader has typed on: what comes back is a search that the field has already left.
  it("keeps what the reader has typed on to when the page hands an earlier search back late", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.type(searchBox(), "Fe");

    rerender(<VTuberPicker {...props} query="F" />);
    expect(searchBox()).toHaveValue("Fe");
    await userEvent.type(searchBox(), "n");
    rerender(<VTuberPicker {...props} query="Fe" />);
    expect(searchBox()).toHaveValue("Fen");
    rerender(<VTuberPicker {...props} query="Fen" />);
    expect(searchBox()).toHaveValue("Fen");
    expect(props.onQueryChange).toHaveBeenLastCalledWith("Fen");

    // A search that the field did not send is the page's own, as a Back is, and the field takes it.
    rerender(<VTuberPicker {...props} query="" />);
    expect(searchBox()).toHaveValue("");
  });

  it("answers each of the texts that it sent once, even when it sent one twice", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.type(searchBox(), "Fe{Backspace}");
    expect(vi.mocked(props.onQueryChange).mock.calls).toEqual([["F"], ["Fe"], ["F"]]);

    // The page hands back the first "F", then "Fe": neither is news while the last "F" is yet to come.
    rerender(<VTuberPicker {...props} query="F" />);
    rerender(<VTuberPicker {...props} query="Fe" />);
    expect(searchBox()).toHaveValue("F");
  });

  it("takes a search that it did not send, and forgets the texts that it had sent before", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.type(searchBox(), "Fe");

    rerender(<VTuberPicker {...props} query="Fenu" />);
    expect(searchBox()).toHaveValue("Fenu");
    // "Fe" is the page's own now, as a Forward to it would be, and not an answer that the field is waiting for.
    rerender(<VTuberPicker {...props} query="Fe" />);
    expect(searchBox()).toHaveValue("Fe");
  });

  it("takes the page's search when it opens, whatever the field had sent before it closed", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.type(searchBox(), "Fe");
    rerender(<VTuberPicker {...props} query="F" />);
    fireEvent.pointerDown(document.body);

    await userEvent.click(trigger());
    expect(searchBox()).toHaveValue("F");
    rerender(<VTuberPicker {...props} query="Fe" />);
    expect(searchBox()).toHaveValue("Fe");
  });

  it("suggests a company whose name matches the search, and switches to it", async () => {
    const { props } = renderPicker({ query: "辰光", vtubers: [] });
    await userEvent.click(trigger());

    const suggestion = screen.getByRole("option", { name: "辰光企劃" });
    expect(suggestion).toHaveAccessibleDescription("團體 · 2 位");
    await userEvent.click(suggestion);

    // The search is dropped before the company is chosen, so Back returns to neither.
    expect(props.onQueryChange).toHaveBeenLastCalledWith("");
    expect(props.onGroupSelect).toHaveBeenCalledWith("辰光企劃");
    expect(vi.mocked(props.onQueryChange).mock.invocationCallOrder.at(-1))
      .toBeLessThan(vi.mocked(props.onGroupSelect).mock.invocationCallOrder[0]!);
    expect(dialog()).toBeInTheDocument();
  });

  it("offers to look in every company when the chosen one has no match", async () => {
    const { props } = renderPicker({ query: "fen", selectedGroup: "辰光企劃", vtubers: [], memberTotalCount: 1 });
    await userEvent.click(trigger());

    await userEvent.click(screen.getByRole("button", { name: /在全部團體中搜尋/ }));
    expect(props.onGroupSelect).toHaveBeenCalledWith(null);
  });

  it("sets the number in that offer in Nunito, as the numbers in words are", async () => {
    renderPicker({ query: "fen", selectedGroup: "辰光企劃", vtubers: [], memberTotalCount: 12 });
    await userEvent.click(trigger());

    // The digits are plain ASCII, which the type of the page would draw in Huninn: they are `.tl-num` and the words round them are not.
    const offer = screen.getByRole("button", { name: /在全部團體中搜尋/ });
    expect(offer).toHaveTextContent("在全部團體中搜尋（12 位符合）");
    expect([...offer.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["12"]);
  });

  it("offers to look in every company with the page's pill", async () => {
    renderPicker({ query: "fen", selectedGroup: "辰光企劃", vtubers: [], memberTotalCount: 12 });
    await userEvent.click(trigger());

    // The pill (`tl-pill-button`) has the card's colour, the line, the round and the 44 px in a rule that is in no layer: only its room and the room above it are asked for beside it.
    const offer = screen.getByRole("button", { name: /在全部團體中搜尋/ });
    expect(offer).toHaveClass("tl-pill-button", "px-5", "mt-3");
    expect(offer.className).not.toMatch(/(?<![\w-])(?:bg|border|rounded|min-h|text-\[14px\])/);
  });

  it("announces how many VTubers match the search", async () => {
    renderPicker({ query: "i", vtubers: [velora, fenu, kotone] });
    await userEvent.click(trigger());

    expect(within(dialog()).getByRole("status")).toHaveTextContent("找到 3 位");
  });

  it("brings the current VTuber into view when opened, and returns to the top on a new company", async () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    renderPicker({ selectedChannelId: "channel-fenu" });
    await userEvent.click(trigger());

    expect(scroll.mock.contexts).toContain(screen.getByRole("option", { name: "Fenu" }));

    await userEvent.click(screen.getByRole("button", { name: "辰光企劃" }));
    expect(searchBox()).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "全部 VTuber" }).id,
    );
  });

  // On a phone the chips are one row that scrolls, so the chip that is pressed may be out of sight: it is brought into view when the panel opens, and when a company is picked from the results, which is the
  // one time that the chip pressed changes with nobody's finger on it. The list scrolls to its own rows with the same call, so the spy is read for the calls on the chip, and not for a single call.
  it("brings the chosen company's chip into view when the panel opens, and after a company is picked from the results", async () => {
    const { scroll, askedOf } = watchScroll();
    const { props, rerender } = renderPicker({ selectedGroup: "辰光企劃" });
    await userEvent.click(trigger());

    expect(chipOf("辰光企劃")).toHaveAttribute("aria-pressed", "true");
    expect(askedOf(chipOf("辰光企劃"))).toContainEqual([{ block: "nearest", inline: "nearest" }]);

    // A search for a company's name lists the company, and the company that is picked there is the one that the row of chips then presses.
    rerender(<VTuberPicker {...props} selectedGroup={null} query="辰光" />);
    await userEvent.click(screen.getByRole("option", { name: "辰光企劃" }));
    expect(props.onGroupSelect).toHaveBeenCalledWith("辰光企劃");
    scroll.mockClear();
    rerender(<VTuberPicker {...props} selectedGroup="辰光企劃" query="" />);

    expect(chipOf("辰光企劃")).toHaveAttribute("aria-pressed", "true");
    expect(askedOf(chipOf("辰光企劃"))).toContainEqual([{ block: "nearest", inline: "nearest" }]);
  });

  it("leaves the row of chips where it is when a chip is pressed by hand, which is under the finger already", async () => {
    const { scroll, askedOf } = watchScroll();
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());

    scroll.mockClear();
    await userEvent.click(chipOf("個人勢"));
    rerender(<VTuberPicker {...props} selectedGroup={UNGROUPED_FILTER_VALUE} />);

    expect(chipOf("個人勢")).toHaveAttribute("aria-pressed", "true");
    expect(askedOf(chipOf("個人勢"))).toEqual([]);
  });

  // The browser's own scroll for a focus stops at the edge of what is visible, so a chip that Tab reaches can stand half under the fade at the end of the sheet's row, with its ring cut. The chip is brought into view as a pressed one
  // is (the same call, which lands it inside the row's scroll padding and moves nothing that is in view already). The call is on the chip: the row is what scrolls, and the panel and the page are not asked to.
  it("brings a chip that Tab focuses into the sheet's row as far as its scroll padding says, as a pressed chip is", async () => {
    mockScreen({ small: true, touch: false });
    focusVisibleIs(true);
    const { scroll, askedOf } = watchScroll();
    renderPicker();
    await userEvent.click(trigger());

    scroll.mockClear();
    await userEvent.tab();
    expect(chipOf("全部團體")).toHaveFocus();
    expect(askedOf(chipOf("全部團體"))).toEqual([[{ block: "nearest", inline: "nearest" }]]);

    await userEvent.tab();
    expect(chipOf("辰光企劃")).toHaveFocus();
    expect(askedOf(chipOf("辰光企劃"))).toEqual([[{ block: "nearest", inline: "nearest" }]]);

    // Nothing but the chips was asked: not the row, not the panel, not the page.
    expect(scroll.mock.contexts).toEqual([chipOf("全部團體"), chipOf("辰光企劃")]);
  });

  // A press is under the finger already, and a row that moves the chip from under it between the press and its release loses the click: Chromium and Firefox give a button the focus when it is pressed, and the click then goes
  // to the row and presses nothing. The focus that a press takes is not the one that has the ring (`:focus-visible`, which a browser says for Tab and not for a press), so it is left alone, on the sheet as in a dropdown.
  it("leaves the sheet's row where it is when a press gives a chip the focus", async () => {
    mockScreen({ small: true, touch: false });
    focusVisibleIs(false);
    const { scroll, askedOf } = watchScroll();
    renderPicker();
    await userEvent.click(trigger());

    scroll.mockClear();
    await userEvent.click(chipOf("個人勢"));
    expect(chipOf("個人勢")).toHaveFocus();
    expect(askedOf(chipOf("個人勢"))).toEqual([]);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("asks for no scroll when Tab reaches a chip in a dropdown, where the chips wrap and nothing scrolls", async () => {
    mockScreen({ small: false, touch: false });
    focusVisibleIs(true);
    const { scroll } = watchScroll();
    renderPicker();
    await userEvent.click(trigger());

    scroll.mockClear();
    await userEvent.tab();
    expect(chipOf("全部團體")).toHaveFocus();
    await userEvent.tab();
    expect(chipOf("辰光企劃")).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("opens as a modal sheet on a small screen, and keeps focus inside it", async () => {
    mockScreen({ small: true, touch: true });
    renderPicker();
    await userEvent.click(trigger());

    expect(dialog()).toHaveAttribute("aria-modal", "true");
    expect(document.documentElement.style.overflow).toBe("hidden");
    // A touch screen gets no keyboard until someone asks to type.
    expect(searchBox()).not.toHaveFocus();

    screen.getByRole("button", { name: "個人勢" }).focus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "完成" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "個人勢" })).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "完成" }));
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("becomes a modal sheet when the screen shrinks while it is open, and lets go when it grows", async () => {
    const screenSize = mockResizableScreen();
    renderPicker();
    await userEvent.click(trigger());
    expect(dialog()).not.toHaveAttribute("aria-modal");

    act(() => screenSize.resize(true));
    expect(dialog()).toHaveAttribute("aria-modal", "true");
    expect(document.documentElement.style.overflow).toBe("hidden");

    act(() => screenSize.resize(false));
    expect(dialog()).not.toHaveAttribute("aria-modal");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("on a touch screen, lets the keyboard's search key only put the keyboard away", async () => {
    mockScreen({ small: true, touch: true });
    const { props } = renderPicker({ query: "fe", vtubers: [fenu] });
    await userEvent.click(trigger());
    searchBox().focus();

    await userEvent.keyboard("{Enter}");

    expect(props.onChannelSelect).not.toHaveBeenCalled();
    expect(searchBox()).not.toHaveFocus();
  });

  it("orders search results by what is happening now, and picks with the keyboard", async () => {
    const { props } = renderPicker({ query: "i", vtubers: [velora, fenu, kotone] });
    await userEvent.click(trigger());

    expect(screen.getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["琴音", "Fenu", "霧Velora"]);
    expect(screen.queryByRole("option", { name: "全部 VTuber" })).not.toBeInTheDocument();

    searchBox().focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");
    expect(props.onChannelSelect).toHaveBeenCalledWith("channel-fenu");
  });

  it("explains a search with no match and offers to clear it", async () => {
    const { props } = renderPicker({ query: "zzz", vtubers: [] });
    await userEvent.click(trigger());

    expect(within(dialog()).getByText(/找不到「zzz」/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "清除搜尋" }));
    expect(props.onQueryChange).toHaveBeenLastCalledWith("");
  });

  it("closes on Escape and hands focus back to the trigger", async () => {
    renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("closes on an outside click", async () => {
    render(
      <div>
        <VTuberPicker
          query="" onQueryChange={vi.fn()} groups={groups} memberTotalCount={3}
          selectedGroup={null} onGroupSelect={vi.fn()} vtubers={[fenu]}
          selectedChannelId={null} onChannelSelect={vi.fn()} onClear={vi.fn()}
          statuses={statuses} nowMs={NOW} liveFaces={[]}
        />
        <button type="button">別的地方</button>
      </div>,
    );
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: "別的地方" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clears the VTuber, group, and search at once from the trigger", async () => {
    const { props, rerender } = renderPicker();
    expect(screen.queryByRole("button", { name: "清除 VTuber 與團體篩選" })).not.toBeInTheDocument();

    rerender(<VTuberPicker {...props} selectedGroup="辰光企劃" query="琴" />);
    await userEvent.click(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" }));
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });

  it("falls back to the name initial when an avatar is missing or fails to load", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const kotoneOption = screen.getByRole("option", { name: "琴音" });
    const fenuOption = screen.getByRole("option", { name: "Fenu" });
    const kotoneAvatar = kotoneOption.querySelector("img");

    expect(kotoneAvatar).toHaveAttribute("src", "https://example.com/kotone.png");
    expect(fenuOption.querySelector("img")).not.toBeInTheDocument();
    expect(within(fenuOption).getByText("F")).toBeInTheDocument();

    fireEvent.error(kotoneAvatar!);

    expect(kotoneOption.querySelector("img")).not.toBeInTheDocument();
    expect(within(kotoneOption).getByText("琴")).toBeInTheDocument();
  });

  // The picker is in the home page's filter bar and in the recap hub's, and each bar says how much room it gives: the root keeps `relative min-w-0`, and takes the rest from the page.
  it("takes the room that the page gives it", () => {
    const { props, rerender } = renderPicker();
    const root = () => trigger().closest(".relative")!;

    // By default it is the home page's: it shares its row, and it is 260 px wide from 768 px and 320 px from 1024.
    expect(root()).toHaveAttribute("class", "relative min-w-0 flex-1 md:max-w-[320px] md:flex-none md:basis-[260px] lg:basis-[320px]");

    rerender(<VTuberPicker {...props} className="w-full md:w-auto md:flex-[1_1_260px]" />);
    // What the page gives takes the place of the home page's room, and does not add to it.
    expect(root()).toHaveAttribute("class", "relative min-w-0 w-full md:w-auto md:flex-[1_1_260px]");
  });

  // A page that knows no company offers none (`groups: []`), as the recap hub does when it has no snapshot to say who is of which: the home page always offers 個人勢.
  it("lists everybody in one section with no heading when no company is known", async () => {
    renderPicker({ groups: [], vtubers: [kotone, velora, fenu].map((vtuber) => ({ ...vtuber, group: null })) });
    await userEvent.click(trigger());

    expect(within(dialog()).queryByRole("group", { name: "所屬團體" })).not.toBeInTheDocument();
    const list = within(dialog()).getByRole("listbox", { name: "VTuber" });
    expect(within(list).queryAllByRole("group")).toEqual([]);
    // Live first, and then by name as zh-TW sets it.
    expect(within(list).getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["全部 VTuber", "琴音", "霧Velora", "Fenu"]);
  });

  // Beside the companies, the picker keys its own sections `all` (the row of 全部 VTuber) and `others` (the VTubers whose company is not offered), and a company may be named the same.
  // A company's section is keyed apart from them, so React draws each once, with no warning of two children with one key.
  it("keeps a company named like one of its own sections apart from that section", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const named = (name: string) => ({ value: name, name, memberCount: 1, size: 1 });
    renderPicker({
      groups: [named("all"), named("others")],
      // The third has a company that is not offered, so it is in the section with no heading, which the picker keys `others`.
      vtubers: [{ ...kotone, group: "all" }, { ...velora, group: "others" }, { ...fenu, group: "未列出的企劃" }],
    });
    await userEvent.click(trigger());

    expect(within(within(dialog()).getByRole("group", { name: "all" })).getByRole("option", { name: /琴音/ })).toBeInTheDocument();
    expect(within(within(dialog()).getByRole("group", { name: "others" })).getByRole("option", { name: /霧Velora/ })).toBeInTheDocument();
    expect(within(dialog()).getByRole("option", { name: /Fenu/ })).toBeInTheDocument();
    expect(error.mock.calls.flat().join(" ")).not.toMatch(/same key/);
  });

  it("leaves 12 px under the search when no company is known", async () => {
    const { props, rerender } = renderPicker();
    await userEvent.click(trigger());

    // The wrapper is the box that the field's own box is in. With the row of chips under it, the row's padding is the room between them, so the wrapper keeps none at its foot.
    const wrapper = () => searchBox().parentElement!.parentElement!;
    expect(wrapper()).toHaveClass("px-4", "dropdown:px-3", "dropdown:pt-3");
    expect(wrapper()).not.toHaveClass("pb-3");

    rerender(<VTuberPicker {...props} groups={[]} />);
    expect(within(dialog()).queryByRole("group", { name: "所屬團體" })).not.toBeInTheDocument();
    expect(wrapper()).toHaveClass("px-4", "dropdown:px-3", "dropdown:pt-3", "pb-3");
  });

  it("lists a VTuber whose company is not offered after the companies, with no heading", async () => {
    // Only 辰光企劃 is offered, so Fenu, who is of no company, has no company's section to be in.
    renderPicker({ groups: groups.slice(0, 1) });
    await userEvent.click(trigger());

    const list = within(dialog()).getByRole("listbox", { name: "VTuber" });
    expect(within(list).getAllByRole("group")).toHaveLength(1);
    const company = within(list).getByRole("group", { name: "辰光企劃" });
    expect(within(company).getAllByRole("option").map((option) => option.getAttribute("aria-label"))).toEqual(["琴音", "霧Velora"]);
    const last = within(list).getAllByRole("option").at(-1)!;
    expect(last).toHaveAttribute("aria-label", "Fenu");
    expect(last.closest("[role=group]")).toBeNull();
  });

  it("leaves that section out when every VTuber's company is offered, as it is on the home page", async () => {
    renderPicker();
    await userEvent.click(trigger());

    // The first row and a group for each company that has someone in it: no section is left empty after them.
    const sections = [...within(dialog()).getByRole("listbox", { name: "VTuber" }).children];
    expect(sections.length).toBeGreaterThan(1);
    for (const section of sections) expect(section.querySelector("[role=option]")).not.toBeNull();
  });

  it("puts the live ones of that section first, and the rest in name order", async () => {
    // Given out of order, with Fenu the one who is live: as given 霧Velora would come first, and by name alone 琴音 would.
    const fenuLive = new Map<string, ChannelStatus>([["channel-fenu", { live: true, nextStart: null }]]);
    renderPicker({ groups: [], statuses: fenuLive, vtubers: [velora, kotone, fenu] });
    await userEvent.click(trigger());

    expect(within(dialog()).getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["全部 VTuber", "Fenu", "琴音", "霧Velora"]);
  });

  it("names no company in its results when none is known", async () => {
    // The VTubers still carry a company here, and the picker says none: with no company offered, none is known.
    renderPicker({ groups: [], query: "e" });
    await userEvent.click(trigger());

    const options = within(dialog()).getAllByRole("option");
    expect(options).toHaveLength(3);
    for (const option of options) expect(option).not.toHaveAccessibleDescription(/個人勢|辰光企劃/);
    expect(screen.getByRole("option", { name: "琴音" })).toHaveAccessibleDescription("直播中");
  });

  it("names a chosen VTuber's company on its button only when a company is offered", () => {
    const { props, rerender } = renderPicker({ selectedChannelId: "channel-kotone" });
    expect(trigger()).toHaveTextContent("辰光企劃");

    rerender(<VTuberPicker {...props} groups={[]} />);
    expect(trigger()).toHaveTextContent("琴音");
    expect(trigger()).not.toHaveTextContent("辰光企劃");
  });

  // The page gives a control that a key scrolls into view 8 px of room, and leaves out what is in a `.tl-bar`: the home page's bar sticks and is always in view. The hub's bar does not stick, so there
  // these two stop at the edge of the screen with their ring cut off, and they keep the room themselves.
  it("keeps its button and its clear button clear of the screen's edge when a key brings them into view", () => {
    renderPicker({ query: "琴" });

    expect(trigger()).toHaveClass("scroll-my-2");
    expect(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" })).toHaveClass("scroll-my-2");
  });
});

describe("the button of the VTuber picker", () => {
  it("shows up to three live faces, the latest start first, then 所有 VTuber and how many", () => {
    renderPicker({ memberTotalCount: 46, liveFaces: [faceOf("c01"), faceOf("c02"), faceOf("c03")] }, { c01: VIVID, c02: BRIGHT, c03: PASTEL });

    const faces = [...trigger().querySelectorAll<HTMLElement>(".tl-face")];
    // They stand in the order that they come in, the first at the left.
    expect(faces.map((face) => face.querySelector("img")!.getAttribute("src"))).toEqual([
      "https://example.test/c01.png", "https://example.test/c02.png", "https://example.test/c03.png",
    ]);
    // Each is ringed in the base of its own VTuber, which the face carries on itself as `--recap-base`, and the ring is the face's own (`.tl-face`).
    expect(faces.map((face) => face.style.getPropertyValue("--recap-base"))).toEqual([VIVID.base, BRIGHT.base, PASTEL.base]);
    // The faces are decoration: the button is still named by its words.
    expect(faces[0]!.closest("[aria-hidden='true']")).not.toBeNull();
    expect(trigger()).toHaveTextContent(/^VTuber 篩選：所有 VTuber46位$/);
    // The count is Nunito's and quiet, and the chevron after it is no more than a picture.
    expect(trigger().querySelector(".tl-num")).toHaveClass("text-[var(--tl-muted)]");
    expect(trigger().querySelector(".tl-num")).toHaveTextContent("46");
    expect(trigger().querySelector("svg.lucide-chevron-down")).toHaveAttribute("aria-hidden", "true");
  });

  it("never draws more than three faces, whatever it is given", () => {
    renderPicker({ liveFaces: ["c01", "c02", "c03", "c04", "c05"].map(faceOf) });

    expect([...trigger().querySelectorAll(".tl-face img")].map((picture) => picture.getAttribute("src"))).toEqual([
      "https://example.test/c01.png", "https://example.test/c02.png", "https://example.test/c03.png",
    ]);
  });

  it("shows the third face from 360 px up only, so that 所有 VTuber is not cut short at 320 px", () => {
    renderPicker({ liveFaces: ["c01", "c02", "c03"].map(faceOf) });

    // Under 360 px the label has about 80 px for 85 px of words once three faces have taken their room: two faces leave it whole, and the third comes back
    // where the button has the room for it. It is `hidden` first and `flex` from 360 px, since a utility for a width is a min-width in this file.
    const [first, second, third] = [...trigger().querySelectorAll<HTMLElement>(".tl-face")];
    for (const face of [first, second]) expect(face!.className).not.toMatch(/\bhidden\b|min-\[360px\]/);
    expect(third).toHaveClass("hidden", "min-[360px]:flex");
    expect(third!.className).not.toMatch(/(?:^|\s)flex(?:\s|$)/);
  });

  it("shows the third member of a chosen company from 360 px up only, as the third live face is", () => {
    const delta: VTuberChoice = { channelId: "channel-delta", name: "Delta", avatar: null, group: "辰光企劃", itemCount: 1, matches: true };
    renderPicker({ selectedGroup: "辰光企劃", vtubers: [kotone, velora, fenu, delta] });

    const faces = [...trigger().querySelectorAll<HTMLElement>(".tl-face")];
    expect(faces).toHaveLength(3);
    expect(faces.map((face) => face.classList.contains("hidden"))).toEqual([false, false, true]);
    expect(faces[2]).toHaveClass("min-[360px]:flex");
  });

  it("shows no faces when nobody is live", () => {
    renderPicker({ memberTotalCount: 46, liveFaces: [] });

    expect(trigger().querySelector(".tl-face")).toBeNull();
    expect(trigger().querySelector("img")).toBeNull();
    expect(trigger()).toHaveTextContent(/^VTuber 篩選：所有 VTuber46位$/);
    expect(trigger().querySelector("svg.lucide-chevron-down")).not.toBeNull();
  });

  it("shows the chosen VTuber's face ringed in their base, and their recap name", () => {
    const chosen: VTuberChoice = { channelId: "c01", name: "測試用名字", avatar: "https://example.test/c01.png", group: null, itemCount: 2, matches: true };
    renderPicker({ selectedChannelId: "c01", vtubers: [chosen], liveFaces: [faceOf("c02")] }, { c01: BRIGHT, c02: VIVID });

    // Their face and not the faces of who is live, and their name and not the words of nothing chosen.
    expect(trigger().querySelector(".tl-face")).toBeNull();
    const avatar = trigger().querySelector(".tl-avatar-ring");
    expect(avatar!.querySelector("img")).toHaveAttribute("src", "https://example.test/c01.png");
    expect(ringOf(avatar)).toBe(BRIGHT.base);
    expect(trigger()).toHaveTextContent("測試用名字");
    expect(trigger()).not.toHaveTextContent("所有 VTuber");
  });

  it("rings a VTuber that the build has no palette for in the house's neutral base", () => {
    const chosen: VTuberChoice = { channelId: "c01", name: "測試用名字", avatar: null, group: null, itemCount: 2, matches: true };
    renderPicker({ selectedChannelId: "c01", vtubers: [chosen] });

    expect(ringOf(trigger().querySelector(".tl-avatar-ring"))).toBe(NEUTRAL_PALETTE.base);
  });

  // A long name wraps on a card (cards.test.tsx) and is cut on the button, by design: the button is in the bar that sticks to the top of the page, and a second line there would make the bar
  // taller. The ellipsis is the look of the button alone: the name is whole in the button's accessible name and in the page's heading.
  // The panel's list rows cut a long name too, with `truncate` (VTuberPicker.tsx).
  it("cuts a long name in one line with an ellipsis, as it always did, and does not wrap it as a card does", () => {
    const long: VTuberChoice = { channelId: "c01", name: "測試用名字 / A Very Long Test Name", avatar: null, group: "測試用團體", itemCount: 2, matches: true };
    const { unmount } = renderPicker({ selectedChannelId: "c01", vtubers: [long] });

    const label = within(trigger()).getByText(long.name);
    expect(label).toHaveClass("min-w-0", "flex-1", "truncate");
    expect(label.className).not.toMatch(/text-balance|wrap-anywhere|line-clamp/);
    expect(trigger()).toHaveAccessibleName(/^VTuber 篩選：測試用名字 \/ A Very Long Test Name/);
    unmount();

    // A search that still narrows the chosen VTuber is said beside the name, and is cut as well, at 45 percent of the button at most.
    renderPicker({ selectedChannelId: "c01", vtubers: [long], query: "測試用搜尋字詞" });
    const narrowing = within(trigger()).getByText("「測試用搜尋字詞」");
    expect(narrowing).toHaveClass("max-w-[45%]", "flex-none", "truncate");
    expect(within(trigger()).getByText(long.name)).toHaveClass("truncate");
  });

  it("shows the faces of a chosen group's members, ringed each in their own base, where the live faces would be", () => {
    const palettes = { "channel-kotone": VIVID, "channel-velora": BRIGHT };
    renderPicker({ selectedGroup: "辰光企劃", liveFaces: [faceOf("c03")] }, palettes);

    // The first three of the members that the picker lists, and not the faces of who is live: Fenu, who has no palette, is ringed in the neutral base.
    const bases = [...trigger().querySelectorAll<HTMLElement>(".tl-face")].map((face) => face.style.getPropertyValue("--recap-base"));
    expect(bases.sort()).toEqual([NEUTRAL_PALETTE.base, VIVID.base, BRIGHT.base].sort());
    expect(trigger().querySelector("img[src='https://example.test/c03.png']")).toBeNull();
    expect(trigger()).toHaveTextContent("辰光企劃");
  });

  it("sets the number of a chosen company's members in Nunito, as the numbers in words are", () => {
    renderPicker({ selectedGroup: "辰光企劃" });

    // 「2 位」 is read from 640 px up, beside the company's name. Its digits are `.tl-num`, and its unit and the name are not.
    const digits = [...trigger().querySelectorAll(".tl-num")];
    expect(digits.map((number) => number.textContent)).toEqual(["2"]);
    expect(digits[0]!.closest("[class*='sm:inline']")).toHaveTextContent("2 位");
  });

  it("leaves a name that has a digit in it in the type of the page: only a count is Nunito's", () => {
    const numbered = { value: "第7組", name: "第7組", memberCount: 2, size: 2 };
    const seventh: VTuberChoice = { ...kotone, group: "第7組" };
    const { props, rerender } = renderPicker({ groups: [numbered], selectedGroup: "第7組", query: "琴", vtubers: [seventh] });
    // A search leads, and its detail is the company's name, 「第7組」, which is a name and not a count.
    expect(trigger()).toHaveTextContent("第7組");
    expect(trigger().querySelector(".tl-num")).toBeNull();

    // So is the company of a chosen VTuber.
    rerender(<VTuberPicker {...props} selectedGroup={null} query="" selectedChannelId="channel-kotone" />);
    expect(trigger()).toHaveTextContent("第7組");
    expect(trigger().querySelector(".tl-num")).toBeNull();
  });

  it("names a search, with the search icon where the faces are", () => {
    renderPicker({ query: "琴", liveFaces: [faceOf("c01")] });

    expect(trigger()).toHaveTextContent("「琴」");
    expect(trigger().querySelector(".tl-face")).toBeNull();
    expect(trigger().querySelector("svg.lucide-search")).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps every control 44 px high, and leaves its focus ring to the page", async () => {
    renderPicker({ query: "琴", selectedGroup: "辰光企劃" });
    await userEvent.click(trigger());

    // The button, the way to clear the filters, and what the panel holds besides the chips: done, the search and its clear.
    const clearFilters = screen.getByRole("button", { name: "清除 VTuber 與團體篩選" });
    const controls = [
      trigger(),
      clearFilters,
      within(dialog()).getByRole("button", { name: "完成" }),
      within(dialog()).getByRole("button", { name: "清除搜尋" }),
      searchBox(),
    ];
    for (const control of controls) expect(control.className).toMatch(/(?<![\w-])h-11(?![\w-])/);
    // A chip is 44 px on a phone and 34 px in a dropdown, 44 px again for a finger: the heights are `.picker-chip`'s (look-css.test.ts), and no utility is beside them.
    const chips = within(within(dialog()).getByRole("group", { name: "所屬團體" })).getAllByRole("button");
    expect(chips).toHaveLength(groups.length + 1);
    for (const chip of chips) expect(chip).toHaveClass("picker-chip");

    for (const control of [...controls, ...chips]) {
      // The ring that `.tl-page :focus-visible` draws is the only one: no control asks for another, and none fades it in (`transition-colors` moves `outline-color` too).
      expect(control.className).not.toMatch(/focus-visible|focus-within|ring-|outline-|\btransition-(?:colors|all)\b/);
    }
    // The button that clears the filters moves its text and its fill when a pointer is over it, and nothing else. A chip moves nothing: a pointer over it tints it at once.
    expect(clearFilters).toHaveClass("transition-[color,background-color]");
    for (const chip of chips) expect(chip.className).not.toMatch(/transition-/);
  });

  // The panel's look (picker redesign §5.1 to §5.6): the scrim, the header of the sheet, the search and the chips. What is drawn is `globals.css`'s, which look-css.test.ts pins; these hold the classes that are
  // the layout of it, and that none of them asks for the look again, since a rule in no layer beats a utility on the same element.
  it("draws the sheet's scrim in the ink of the look, not black", async () => {
    renderPicker();
    await userEvent.click(trigger());

    // The scrim stands before the panel in the same box, and it is for the sheet only: a dropdown needs none.
    const scrim = dialog().previousElementSibling!;
    expect(scrim).toHaveClass("picker-scrim", "fixed", "inset-0", "z-40", "dropdown:hidden");
    expect(scrim.className).not.toMatch(/bg-black/);
    // It is no part of what a screen reader reads, and a press on it closes the sheet.
    expect(scrim).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(scrim);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("titles the sheet at 20 px, with 「完成」 at 15 px", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const title = within(dialog()).getByText("篩選 VTuber");
    expect(title).toHaveClass("text-[20px]");
    expect(within(dialog()).getByRole("button", { name: "完成" })).toHaveClass("h-11", "text-[15px]");
    // 14 px over it, 16 px at each side and 12 px under it, on the sheet only: a dropdown has no header.
    expect(title.parentElement).toHaveClass("px-4", "pt-3.5", "pb-3", "dropdown:hidden");
  });

  it("sets the search in 16 px on the card's colour, with an 18 px magnifier, and leaves its focus to its border", async () => {
    renderPicker();
    await userEvent.click(trigger());

    // 16 px is the least that iOS Safari lets a field be without zooming the page when it takes the focus. The focus is `.picker-search`'s (a border in the ring's colour, and no ring
    // to be seen: the outline is transparent, and only the forced colours of Windows draw it).
    expect(searchBox()).toHaveClass("picker-search", "h-11", "rounded-[18px]", "border-[1.5px]", "bg-[var(--tl-card)]", "pl-[42px]", "text-base");
    expect(searchBox()).not.toHaveClass("text-[15px]");
    expect(searchBox()).not.toHaveClass("bg-[var(--tl-well)]");
    expect(searchBox().parentElement!.querySelector("svg.lucide-search")).toHaveAttribute("width", "18");
  });

  // The list has 12 px of room at its sides and above its first row (10 px in a dropdown), and 12 px under its last, which the spec leaves out: without it the block that stands behind a row, 3 px out, and
  // the ring of a row that the keys reach, 4 px out, are cut off at the end of the scroll.
  it("leaves the list room all round, so that the last row's block and ring are not cut off at the end of the scroll", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const scroller = within(dialog()).getByRole("listbox", { name: "VTuber" }).parentElement!;
    expect(scroller).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain", "px-3", "pt-3", "pb-3", "dropdown:pt-2.5");
    expect(scroller.className.split(" ").filter((name) => /^p-/.test(name))).toEqual([]);
  });

  // The ring of a row that the keys reach is the page's (2 px wide and 2 px out) and its block is 3 px, and `scrollIntoView({ block: "nearest" })` stops a row flush with the edge of what the list shows, where the list would cut
  // both off. The list's scroll padding keeps a row that a key brings into view 12 px inside that edge, as much as the list's own padding.
  it("keeps a row that the keys bring into view 12 px inside the list, so its ring is not cut off", async () => {
    const { scroll, askedOf } = watchScroll();
    renderPicker();
    await userEvent.click(trigger());

    const scroller = within(dialog()).getByRole("listbox", { name: "VTuber" }).parentElement!;
    expect(scroller).toHaveClass("scroll-py-3", "pt-3", "pb-3");

    // The keys scroll a row only as far as it takes to bring it into view (`nearest`), and it is that scroll which stops short of the edge by the scroll padding.
    scroll.mockClear();
    await userEvent.keyboard("{ArrowDown}");
    expect(askedOf(screen.getAllByRole("option")[1]!)).toEqual([[{ block: "nearest" }]]);
  });

  it("puts the chips in one row that scrolls on a phone and wraps in a dropdown", async () => {
    renderPicker({ selectedGroup: "辰光企劃" });
    await userEvent.click(trigger());

    const row = within(dialog()).getByRole("group", { name: "所屬團體" });
    expect(row).toHaveClass(
      "picker-chips", "flex", "gap-2", "overflow-x-auto", "py-3", "pl-4",
      "dropdown:flex-wrap", "dropdown:gap-1.5", "dropdown:overflow-x-visible", "dropdown:px-3", "dropdown:pt-2.5", "dropdown:pb-3",
    );
    // No padding at the right of the row on a phone: what follows its last chip is the spacer that the CSS puts there (a scrolling row may drop its end padding).
    expect(row.className.split(" ").filter((name) => /^p[xr]?-/.test(name))).toEqual([]);

    const chips = within(row).getAllByRole("button");
    expect(chips.map((chip) => chip.getAttribute("aria-label"))).toEqual(["全部團體", ...groups.map((group) => group.name)]);
    for (const chip of chips) {
      // `flex-none` keeps a chip its own width in a row that scrolls, and `max-w-full` with the label's ellipsis keeps a name that is wider than the sheet from widening the row.
      expect(chip).toHaveClass("picker-chip", "inline-flex", "max-w-full", "flex-none", "items-center", "gap-1.5");
      expect(chip.querySelector(".truncate")).toHaveTextContent(chip.getAttribute("aria-label")!);
      expect(chip.querySelector(".picker-chip-count.tl-num")).not.toBeNull();
    }

    // The line under the search and the chips is the foot of the block that holds both, and it runs the width of the panel.
    const block = row.parentElement!;
    expect(block).toHaveClass("border-b-[1.5px]", "border-[var(--tl-line)]");
    expect(searchBox().parentElement!.parentElement!.parentElement).toBe(block);
  });

  it("opens its panel as a card with a block behind it, and the sheet and the dropdown share the card's look", async () => {
    renderPicker();
    await userEvent.click(trigger());

    // `picker-panel` is what lays the card on the page's paper: the rule for it is `.tl-panel.picker-panel` (globals.css), which applies only while the dialog has both classes.
    expect(dialog()).toHaveClass("tl-panel", "tl-pop", "tl-sheet", "picker-panel");
    // The panel's rules are in no layer: nothing of colour, border, radius or shadow is asked for next to them, and the glass is gone.
    expect(dialog().className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|popover-surface/);
  });

  it("rings each VTuber in the list in their base", async () => {
    renderPicker({ vtubers: [kotone, velora, fenu] }, { "channel-kotone": VIVID, "channel-fenu": BRIGHT });
    await userEvent.click(trigger());

    const ring = (name: string) => ringOf(screen.getByRole("option", { name }).querySelector(".tl-avatar-ring"));
    // Kotone is live, Fenu is next and Velora has nothing: every VTuber is ringed, and not only whoever is live.
    expect(ring("琴音")).toBe(VIVID.base);
    expect(ring("Fenu")).toBe(BRIGHT.base);
    // A VTuber that the build has no palette for gets the neutral base.
    expect(ring("霧Velora")).toBe(NEUTRAL_PALETTE.base);
  });

  // A row of the list (picker redesign §5.7 to §5.9) is a card: white, or in the colours of its VTuber while they are live. What is drawn is `globals.css`'s (look-css.test.ts pins it), and a rule in no layer beats a
  // utility on the same element, so the classes of a row are its layout and the name of the card that it is, and no colour, border, radius or shadow of their own.
  it("draws each VTuber as a card, white, and in their own colours while they are live", async () => {
    renderPicker({}, { "channel-kotone": VIVID });
    await userEvent.click(trigger());

    // Kotone is live: the card of a stream on air, in their own colours, which the row carries as `--recap-*` on itself as a card of the timeline does (the card's roles are read from them).
    const live = screen.getByRole("option", { name: "琴音" });
    expect(live).toHaveClass("tl-card", "tl-card-live", "picker-row", "min-h-[60px]", "gap-2.5", "py-1.5", "pr-3", "pl-2");
    expect(live).not.toHaveClass("tl-card-plain");
    expect(live.style.getPropertyValue("--recap-light")).toBe(VIVID.light);

    // Fenu is next and Velora has nothing: white, in the page's own colours, with nothing of their palette carried.
    for (const name of ["Fenu", "霧Velora"]) {
      const row = screen.getByRole("option", { name });
      expect(row).toHaveClass("tl-card", "tl-card-plain", "picker-row", "min-h-[60px]", "gap-2.5", "py-1.5", "pr-3", "pl-2");
      expect(row).not.toHaveClass("tl-card-live");
      expect(row.style.getPropertyValue("--recap-light")).toBe("");
    }

    // The avatars are 38 px, each ringed (`.tl-avatar-ring`) in the base of its own VTuber.
    for (const name of ["琴音", "Fenu", "霧Velora"]) {
      const avatar = screen.getByRole("option", { name }).querySelector<HTMLElement>(".tl-avatar-ring")!;
      expect(avatar.style.width).toBe("38px");
      expect(avatar.style.height).toBe("38px");
    }

    // None of the rows asks for a colour, a border, a radius or a shadow in its classes.
    for (const row of screen.getAllByRole("option")) expect(row.className).not.toMatch(/(?<![\w-])(?:bg|border|rounded|shadow)-/);
  });

  it("says that a live VTuber is live with the timeline's LIVE sticker, in the line", async () => {
    renderPicker({}, { "channel-kotone": VIVID });
    await userEvent.click(trigger());

    const row = screen.getByRole("option", { name: "琴音" });
    // The sticker of a card on air: the base of the VTuber, which the row carries, and its text on it. It stands in the line of the row (`flex-none`), and is not laid over a picture in its corner.
    const sticker = within(row).getByText("LIVE");
    expect(sticker).toHaveClass("bg-recap-base", "text-recap-on-base", "flex-none");
    expect(sticker).not.toHaveClass("absolute");
    // Its dot pulses where motion is welcome, as the card's does.
    expect(sticker.querySelector("[class*='animate-pulse']")).not.toBeNull();
    // Only a VTuber who is live has one, and it is for the eye: a screen reader is told what it always was.
    expect(screen.getAllByText("LIVE")).toEqual([sticker]);
    expect(sticker.closest("[aria-hidden='true']")).not.toBeNull();
    expect(row).toHaveAccessibleDescription("直播中");
    // The site's pink was the dot of a live row: it is in none of them now.
    for (const option of screen.getAllByRole("option")) expect(option.querySelector("[class*='--tl-pink']")).toBeNull();
  });

  it("draws that LIVE in the look of the sticker on a card, and in none of its corner", () => {
    render(<><LiveSticker /><LiveTag /></>);

    const [sticker, tag] = screen.getAllByText("LIVE") as [HTMLElement, HTMLElement];
    const classesOf = (element: HTMLElement) => element.className.split(/\s+/).filter(Boolean);
    // The sticker is in the corner of a thumbnail, and has a little more room from 640 px; the tag is its look and no more, in the line, where it keeps its size.
    const corner = ["absolute", "left-1.5", "top-1.5", "sm:left-[7px]", "sm:top-[7px]", "sm:px-2"];
    expect(classesOf(sticker)).toEqual(expect.arrayContaining(corner));
    expect(classesOf(sticker).filter((name) => !corner.includes(name)).sort()).toEqual(classesOf(tag).filter((name) => name !== "flex-none").sort());
    expect(tag).toHaveClass("flex-none");
    expect(classesOf(tag).filter((name) => corner.includes(name))).toEqual([]);
    // The same dot, which the one place that writes it makes.
    expect(tag.innerHTML).toBe(sticker.innerHTML);
  });

  it("says when the next stream starts, with a calendar, at 12.5 px", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const row = screen.getByRole("option", { name: "Fenu" });
    const calendar = row.querySelector("svg.lucide-calendar-clock");
    expect(calendar).toHaveAttribute("width", "12");
    // The line is the row's second, in the card's own text colour, and the calendar and the words are in it.
    const line = lineOf(row);
    expect(line).toContainElement(calendar as HTMLElement);
    expect(line).toHaveClass("flex", "min-w-0", "items-center", "gap-1", "text-[12.5px]", "text-[var(--card-text)]");
    expect(line).toHaveTextContent("今天 20:00 開台");
    expect(line).toHaveAttribute("aria-hidden", "true");
    // Whoever is not on next has no calendar.
    expect(screen.getByRole("option", { name: "琴音" }).querySelector("svg.lucide-calendar-clock")).toBeNull();
  });

  it("dims a VTuber with nothing of the type: half the avatar, and the name in the row's quiet colour", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const nameIn = (row: HTMLElement, name: string) => within(row).getByText(name);
    const dimmed = screen.getByRole("option", { name: "霧Velora" });
    expect(dimmed.querySelector(".tl-avatar-ring")!.closest(".opacity-50")).not.toBeNull();
    expect(nameIn(dimmed, "霧Velora")).toHaveClass("text-[var(--card-text)]");
    expect(nameIn(dimmed, "霧Velora")).not.toHaveClass("text-[var(--card-title)]");

    // The others keep the avatar whole and the name in the card's title colour.
    for (const name of ["琴音", "Fenu"]) {
      const row = screen.getByRole("option", { name });
      expect(row.querySelector(".tl-avatar-ring")!.closest(".opacity-50")).toBeNull();
      expect(nameIn(row, name)).toHaveClass("block", "truncate", "text-[15px]", "text-[var(--card-title)]");
      expect(nameIn(row, name)).not.toHaveClass("text-[var(--card-text)]");
    }
  });

  it("marks the chosen VTuber with a check of 26 px", async () => {
    renderPicker({ selectedChannelId: "channel-kotone" });
    await userEvent.click(trigger());

    const row = screen.getByRole("option", { name: "琴音" });
    expect(row).toHaveAttribute("aria-selected", "true");
    const check = row.querySelector("svg.lucide-check")!.parentElement!;
    expect(check).toHaveClass("h-[26px]", "w-[26px]");
    expect(check).toHaveAttribute("aria-hidden", "true");
    // Nobody else has one: the line of the row that is chosen is the ink's (look-css.test.ts).
    expect(screen.getAllByRole("option").filter((option) => option.querySelector("svg.lucide-check"))).toEqual([row]);
  });

  it("heads each company with its sticker, how many, and a line", async () => {
    renderPicker();
    await userEvent.click(trigger());

    const company = within(dialog()).getByRole("group", { name: "辰光企劃" });
    const heading = company.firstElementChild as HTMLElement;
    // The group tells a screen reader its name, and the heading is for the eye alone.
    expect(heading).toHaveAttribute("aria-hidden", "true");
    expect(heading).toHaveClass("flex", "items-center", "gap-2", "px-1", "pt-2.5", "pb-1");
    expect(heading.children).toHaveLength(3);
    const [sticker, count, line] = [...heading.children] as [HTMLElement, HTMLElement, HTMLElement];
    // The timeline's own sticker. A name wider than the list is cut with an ellipsis and does not wrap, so that the list never scrolls sideways.
    expect(sticker).toHaveClass("tl-sticker", "min-w-0", "truncate");
    expect(sticker.textContent).toBe("辰光企劃");
    // How many, 12.5 px and quiet, with its number in Nunito.
    expect(count).toHaveClass("flex-none", "text-[12.5px]", "text-[var(--tl-muted)]");
    expect(count.textContent).toBe("2 位");
    expect([...count.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["2"]);
    // And the line, which runs on to the end of the row.
    expect(line).toHaveClass("h-[1.5px]", "min-w-3", "flex-1", "bg-[var(--tl-line)]");
    // The rows come after it, in the group.
    expect(within(company).getAllByRole("option").length).toBe(2);
  });

  it("puts 6 px between the rows, in the list and in each of its sections", async () => {
    // Only 辰光企劃 is offered, so Fenu has no company's section to be in: three sections, the first row's, the company's, and the one with no heading.
    renderPicker({ groups: groups.slice(0, 1) });
    await userEvent.click(trigger());

    const list = within(dialog()).getByRole("listbox", { name: "VTuber" });
    expect(list).toHaveClass("flex", "flex-col", "gap-1.5");
    expect(list.children).toHaveLength(3);
    for (const section of list.children) expect(section).toHaveClass("flex", "flex-col", "gap-1.5");
  });

  it("opens on every VTuber, with the faces of who is live, how many, and how many are live", async () => {
    renderPicker({ liveFaces: [faceOf("channel-kotone")] }, { "channel-kotone": VIVID });
    await userEvent.click(trigger());

    const all = screen.getByRole("option", { name: "全部 VTuber" });
    // A white card with the card's block (`tl-card-raised`), and more room than a VTuber's row at its sides and above and below.
    expect(all).toHaveClass("tl-card", "tl-card-plain", "tl-card-raised", "picker-row", "min-h-[60px]", "gap-2.5", "py-2", "pr-3.5", "pl-3");
    expect(all).not.toHaveClass("tl-card-live");
    // The faces of the button, bigger: 26 px of picture, which is 30 across with the ring that `.tl-face` draws, in the base of their VTuber, one over the other from the left.
    const faces = [...all.querySelectorAll<HTMLElement>(".tl-face")];
    expect(faces).toHaveLength(1);
    expect(faces[0]).toHaveClass("flex");
    expect(faces[0]).not.toHaveClass("hidden");
    expect(faces[0]!.style.getPropertyValue("--recap-base")).toBe(VIVID.base);
    expect((faces[0]!.firstElementChild as HTMLElement).style.width).toBe("26px");
    expect(faces[0]!.querySelector("img")).toHaveAttribute("src", "https://example.test/channel-kotone.png");
    expect(faces[0]!.closest("[aria-hidden='true']")).not.toBeNull();
    expect(all.querySelector("svg.lucide-users")).toBeNull();
    // The button's own face is the 22 px that it always was.
    expect((trigger().querySelector<HTMLElement>(".tl-face")!.firstElementChild as HTMLElement).style.width).toBe("22px");
    // How many, and how many of them are live, in one line with the digits in Nunito.
    expect(lineOf(all).textContent).toBe("3 位 · 1 位直播中");
    expect([...lineOf(all).querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["3", "1"]);
  });

  it("opens on the person icon and the count alone when nobody is live", async () => {
    // Nobody is live in the statuses, and there are no faces to draw: the disc of the row, and only how many there are. The disc is 38 px, the size of an avatar's picture, and has none of the 3.5 px round it that the
    // ring of an avatar takes: it has no ring, and with that room it would take 45 px, more than the row's text column of about 42 px, so the row would be about 3 px higher here than when somebody is live, and would
    // jump when the last stream ends.
    renderPicker({ liveFaces: [], statuses: new Map<string, ChannelStatus>([["channel-fenu", { live: false, nextStart: "2026-09-27T12:00:00Z" }]]) });
    await userEvent.click(trigger());

    const all = screen.getByRole("option", { name: "全部 VTuber" });
    const disc = all.querySelector("svg.lucide-users")!.parentElement!;
    expect(disc).toHaveClass("grid", "h-[38px]", "w-[38px]");
    expect(disc).not.toHaveClass("m-[3.5px]");
    expect(all.querySelector(".tl-face")).toBeNull();
    expect(lineOf(all).textContent).toBe("3 位");
    expect(all).toHaveAccessibleDescription("3 位");
  });

  it("counts who is live from the statuses of the list, and not from the faces it is given", async () => {
    // The page gives a face for each VTuber who is live, three at most (`MAX_FACES`), so the count is read from the statuses and not from the faces. Here the row is given one face for two live VTubers,
    // fewer than the page would give, so that a count read from the faces would say one. The row says two.
    const bothLive = new Map<string, ChannelStatus>([
      ["channel-kotone", { live: true, nextStart: null }],
      ["channel-fenu", { live: true, nextStart: null }],
    ]);
    renderPicker({ liveFaces: [faceOf("channel-kotone")], statuses: bothLive });
    await userEvent.click(trigger());

    const all = screen.getByRole("option", { name: "全部 VTuber" });
    expect(all.querySelectorAll(".tl-face")).toHaveLength(1);
    expect(all.querySelector("svg.lucide-users")).toBeNull();
    expect(lineOf(all).textContent).toBe("3 位 · 2 位直播中");
  });

  it("names a chosen company's members on the first row", async () => {
    // Fenu is live too, but is not in the list (`matches` is false), and the number of live VTubers is of those who are in it, as the number of VTubers is.
    const bothLive = new Map<string, ChannelStatus>([
      ["channel-kotone", { live: true, nextStart: null }],
      ["channel-fenu", { live: true, nextStart: null }],
    ]);
    renderPicker({ selectedGroup: "辰光企劃", vtubers: [kotone, velora, { ...fenu, matches: false }], statuses: bothLive });
    await userEvent.click(trigger());

    const all = screen.getByRole("option", { name: "辰光企劃 全部成員" });
    expect(lineOf(all).textContent).toBe("2 位 · 1 位直播中");
  });

  it("draws a company that the search finds as a white card with a building", async () => {
    renderPicker({ query: "辰光" });
    await userEvent.click(trigger());

    const company = screen.getByRole("option", { name: "辰光企劃" });
    expect(company).toHaveClass("tl-card", "tl-card-plain", "picker-row", "min-h-[60px]", "gap-2.5", "py-1.5", "pr-3", "pl-2");
    for (const other of ["tl-card-live", "tl-card-raised"]) expect(company).not.toHaveClass(other);
    // The building stands in a box of the avatar's size, which has the room that the ring of an avatar takes round it.
    const box = company.querySelector("svg.lucide-building-2")!.parentElement!;
    expect(box).toHaveClass("h-[38px]", "w-[38px]", "m-[3.5px]", "grid", "place-items-center");
    expect(box).toHaveAttribute("aria-hidden", "true");
    expect(lineOf(company)).toHaveTextContent("團體 · 2 位");
    expect(company).toHaveAccessibleDescription("團體 · 2 位");
  });

  it("leaves the gap of a row's ring to the row's card", async () => {
    renderPicker({}, { "channel-kotone": VIVID });
    await userEvent.click(trigger());

    // A clear gap would show the line of the ring through it, so the gap is the colour of what is under the avatar, which is the card (`.tl-card.picker-row`, look-css.test.ts): the same on a row that is under the
    // pointer, which does not change its colour here, and no row takes a well.
    const noneOf = () => {
      for (const row of screen.getAllByRole("option")) expect(row.className).not.toMatch(/--ring-gap|--tl-well/);
    };
    noneOf();
    await userEvent.hover(screen.getByRole("option", { name: "琴音" }));
    noneOf();
    // The button's well is the colour that a chosen VTuber's face stands on there, and keeps its own gap.
    expect(trigger().parentElement).toHaveClass("bg-[var(--tl-well)]", "[--ring-gap:var(--tl-well)]");
  });
});

// The key cursor (picker redesign §5.9 and §9): the row that `aria-activedescendant` points at, ringed with the page's own ring. The browser never focuses a row, so the ring is asked for with `data-cursor`, which the
// component writes on that row only once the keys have been used on the search field, and only where a pointer can type. The ring itself is `.tl-page .picker-row[data-cursor]`'s (look-css.test.ts); these hold when it
// is asked for, and for which row.
describe("the key cursor of the VTuber picker", () => {
  /** The rows that carry the ring. */
  const ringed = () => [...document.querySelectorAll("[data-cursor]")].map((row) => row.id);
  /** The rows of the list, in the order they are drawn. */
  const rows = () => screen.getAllByRole("option");
  /** The list that the rows stand in: it says, with `data-keyed`, that the keys have the cursor. */
  const list = () => within(dialog()).getByRole("listbox", { name: "VTuber" });

  it("rings the key cursor only after an arrow or typing, and not when the panel opens", async () => {
    mockScreen({ small: false, touch: false });
    renderPicker();
    await userEvent.click(trigger());

    // A mouse can type, so the field has the focus as the panel opens and the cursor stands on the first row: nobody has asked for a ring there yet.
    expect(searchBox()).toHaveFocus();
    expect(ringed()).toEqual([]);

    await userEvent.keyboard("{ArrowDown}");
    expect(rows()[1]).toHaveAttribute("data-cursor", "");
    expect(ringed()).toEqual([rows()[1]!.id]);
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);

    // Typing takes the cursor back to the first result, and the ring goes with it: it says whom Enter will pick.
    await userEvent.keyboard("F");
    expect(rows()[0]).toHaveAttribute("data-cursor", "");
    expect(ringed()).toEqual([rows()[0]!.id]);
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
  });

  // The test above has pressed an arrow before it types, so it cannot tell the ring that the text asks for from the one that the arrow left.
  it("rings the first result as soon as the text of the field changes, with no arrow pressed", async () => {
    mockScreen({ small: false, touch: false });
    renderPicker();
    await userEvent.click(trigger());
    expect(ringed()).toEqual([]);

    await userEvent.keyboard("F");

    expect(ringed()).toEqual([rows()[0]!.id]);
  });

  it("lets the pointer take the cursor, and drops the ring", async () => {
    mockScreen({ small: false, touch: false });
    renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{ArrowDown}");
    expect(ringed()).toHaveLength(1);

    // The cursor goes where the pointer moves, as it always has, and what marks that row is the tint that a pointer's hover gives it: the ring is not drawn.
    fireEvent.mouseMove(rows()[2]!);
    expect(ringed()).toEqual([]);
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[2]!.id);

    // The keys take it from there, and draw the ring again.
    await userEvent.keyboard("{ArrowDown}");
    expect(ringed()).toEqual([rows()[3]!.id]);
  });

  // The ring says whom Enter will pick, and that is true only while the keys are in the field: once the focus has gone to a chip, to the clear button or to 「完成」, Enter presses that, and picks nobody from the list.
  it("takes the ring off when the search field loses focus, and brings it back with the next arrow", async () => {
    mockScreen({ small: false, touch: false });
    renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{ArrowDown}");
    expect(ringed()).toEqual([rows()[1]!.id]);

    // The focus moves on as a key moves it: Tab takes it to the first of the chips.
    await userEvent.tab();
    expect(chipOf("全部團體")).toHaveFocus();
    expect(ringed()).toEqual([]);

    // Back in the field the cursor stands where it was, and the ring stays off until a key moves the cursor.
    await userEvent.tab({ shift: true });
    expect(searchBox()).toHaveFocus();
    expect(ringed()).toEqual([]);
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);

    await userEvent.keyboard("{ArrowDown}");
    expect(ringed()).toEqual([rows()[2]!.id]);
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[2]!.id);
  });

  it("opens again without the ring", async () => {
    mockScreen({ small: false, touch: false });
    renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{ArrowDown}");
    expect(ringed()).toHaveLength(1);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(trigger());

    expect(dialog()).toBeInTheDocument();
    expect(ringed()).toEqual([]);
  });

  it("draws no key cursor on a touch screen", async () => {
    mockScreen({ small: true, touch: true });
    renderPicker();
    await userEvent.click(trigger());

    // A touch screen's Enter only puts the keyboard away and picks nobody, so a ring there would say what is not so. The cursor still moves (a keyboard may be attached), and it is not drawn: not after the text
    // changes, and not after an arrow. Each is looked at before the next step, since an arrow that is guarded would put out a ring that the text had left.
    await userEvent.type(searchBox(), "F");
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
    expect(ringed()).toEqual([]);

    await userEvent.keyboard("{ArrowDown}");
    expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);
    expect(ringed()).toEqual([]);
  });

  // The keys and the pointer have the cursor one at a time (§10), and the page's stylesheet cannot tell which has it: a pointer that is parked over the list is `:hover` on whatever row an arrow scrolls under it, so
  // that two rows would stand out, one ringed and one tinted. So the list says it, with `data-keyed` on the element that the rows stand in, for as long as the ring is drawn, and the tint of a hover is for a list without it.
  // `picker-list` is the class that the stylesheet's rule for that tint names.
  describe("the list that says the keys have the cursor", () => {
    it("is marked after an arrow and after typing, for as long as the ring is drawn, and not when the panel opens", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      expect(list()).toHaveClass("picker-list");
      expect(list()).not.toHaveAttribute("data-keyed");
      expect(ringed()).toEqual([]);

      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");
      expect(ringed()).toEqual([rows()[1]!.id]);

      // Typing marks it too: the pointer takes the mark off first, so that it is the text that puts it back.
      fireEvent.mouseMove(rows()[2]!);
      expect(list()).not.toHaveAttribute("data-keyed");
      await userEvent.type(searchBox(), "F");
      expect(list()).toHaveAttribute("data-keyed", "");
      expect(ringed()).toEqual([rows()[0]!.id]);
    });

    it("is not marked once a pointer has moved over a row, which takes the cursor and has the tint of the hover", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");

      fireEvent.mouseMove(rows()[2]!);
      expect(list()).not.toHaveAttribute("data-keyed");
      expect(ringed()).toEqual([]);

      // The next arrow is the keys' again.
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");
      expect(ringed()).toEqual([rows()[3]!.id]);
    });

    it("is not marked once the search field has lost the focus, since Enter then presses what has it", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");

      await userEvent.tab();
      expect(chipOf("全部團體")).toHaveFocus();
      expect(list()).not.toHaveAttribute("data-keyed");

      // Back in the field it stays unmarked, like the ring, until a key moves the cursor.
      await userEvent.tab({ shift: true });
      expect(searchBox()).toHaveFocus();
      expect(list()).not.toHaveAttribute("data-keyed");
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");
    });

    it("is not marked when the panel opens again, after Escape and after a press outside the panel", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");
      expect(ringed()).toHaveLength(1);

      // Escape gives the focus back to the button, so the search field loses it on the way out.
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await userEvent.click(trigger());
      expect(list()).not.toHaveAttribute("data-keyed");
      expect(ringed()).toEqual([]);

      // A press outside takes the panel away with the field in it, and a browser need not report a blur for a field that is removed: what puts the mark off then is that the panel opens again.
      await userEvent.keyboard("{ArrowDown}");
      expect(list()).toHaveAttribute("data-keyed", "");
      expect(ringed()).toHaveLength(1);
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await userEvent.click(trigger());
      expect(list()).not.toHaveAttribute("data-keyed");
      expect(ringed()).toEqual([]);
    });

    // No ring is drawn there (the test above), so the list is not marked either: the mark says that the ring is drawn.
    it("is never marked on a touch screen", async () => {
      mockScreen({ small: true, touch: true });
      renderPicker();
      await userEvent.click(trigger());
      expect(list()).not.toHaveAttribute("data-keyed");

      await userEvent.type(searchBox(), "F");
      expect(list()).not.toHaveAttribute("data-keyed");

      await userEvent.keyboard("{ArrowDown}");
      expect(list()).not.toHaveAttribute("data-keyed");
    });
  });

  // A browser can report a `mousemove` that no hand made. WebKit does, when an arrow scrolls the list under a pointer that is parked: the row that is under the pointer now gets a `mousemove` at the place where the pointer has been all along,
  // which would take the cursor off the key that moved it, and the ring with it, on some of the presses. So while the keys have the cursor, a `mousemove` at the place of the last one that the list's scroller saw (its clientX and clientY)
  // is no move and takes nothing; any other takes the cursor, as it always has. fireEvent gives a move its place, and the rows the tests move over are the four of the fixtures:
  // the first is 「全部 VTuber」.
  describe("a pointer that has not moved", () => {
    it("leaves the cursor and the ring to the keys when a mousemove comes at the place of the last one, and gives them up to one that has moved", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());

      // The pointer moves over a row and rests there. That is a move, and it takes the cursor.
      fireEvent.mouseMove(rows()[1]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);

      // An arrow takes the cursor to the next row, with the ring, and the list is the keys'.
      await userEvent.keyboard("{ArrowDown}");
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[2]!.id);
      expect(ringed()).toEqual([rows()[2]!.id]);
      expect(list()).toHaveAttribute("data-keyed", "");

      // The list scrolls under the pointer, and the row that is there now gets a mousemove at the place where the pointer has been all along, as many times as the browser likes, over whichever row: no move, and the keys keep the cursor.
      for (const row of [rows()[3]!, rows()[3]!, rows()[1]!]) {
        fireEvent.mouseMove(row, { clientX: 40, clientY: 300 });
        expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[2]!.id);
        expect(ringed()).toEqual([rows()[2]!.id]);
        expect(list()).toHaveAttribute("data-keyed", "");
      }

      // A pointer that has moved, if only by a few pixels, takes the cursor to the row under it, and the ring goes, with the keys' mark on the list.
      fireEvent.mouseMove(rows()[3]!, { clientX: 44, clientY: 303 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[3]!.id);
      expect(ringed()).toEqual([]);
      expect(list()).not.toHaveAttribute("data-keyed");
    });

    it("counts a move along one axis as a move", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      fireEvent.mouseMove(rows()[1]!, { clientX: 40, clientY: 300 });

      // Down only, and then to the right only: each is compared with the place of the one before it.
      for (const [x, y] of [[40, 304], [43, 304]] as const) {
        await userEvent.keyboard("{ArrowDown}");
        expect(ringed()).toHaveLength(1);
        fireEvent.mouseMove(rows()[3]!, { clientX: x, clientY: y });
        expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[3]!.id);
        expect(ringed()).toEqual([]);
      }
    });

    it("takes the cursor at the place of the last mousemove when the keys do not have it, as the hover always has", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());

      fireEvent.mouseMove(rows()[1]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);

      // There is no cursor of the keys to keep: a row that comes under a pointer at the same place is the hover's, as it is when a search narrows the list under it.
      fireEvent.mouseMove(rows()[3]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[3]!.id);
      expect(ringed()).toEqual([]);
    });

    it("takes the cursor from the keys at the first mousemove that a row sees, since there is no earlier place to compare it with", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      await userEvent.keyboard("{ArrowDown}");
      expect(ringed()).toEqual([rows()[1]!.id]);

      fireEvent.mouseMove(rows()[3]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[3]!.id);
      expect(ringed()).toEqual([]);
      expect(list()).not.toHaveAttribute("data-keyed");
    });

    it("remembers where the pointer was when the panel closes and opens again, since closing does not move it", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      fireEvent.mouseMove(rows()[1]!, { clientX: 40, clientY: 300 });

      // Escape gives the focus back to the button, and Enter on it opens the panel again: the hand has not touched the mouse.
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard("{ArrowDown}");
      expect(ringed()).toEqual([rows()[1]!.id]);

      fireEvent.mouseMove(rows()[3]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);
      expect(ringed()).toEqual([rows()[1]!.id]);
    });

    // The pointer does not always rest on a row: it may rest on a company's sticker, in the 6 px gap between two cards, or in the padding above the first row (10 px in a dropdown, 12 px in a sheet), and none of these is a row's. It is
    // the scroller, which holds the list and its padding, that sees a `mousemove` at each of them, and it gives the place all the same, so that the report that WebKit makes on the row that an arrow's scroll has put under the pointer is
    // told as no move here as well, and does not take the cursor once.
    it.each([
      ["a company's sticker", () => within(list()).getByText("辰光企劃")],
      ["the gap between two cards", () => list()],
      ["the list's own padding, above its first row", () => list().parentElement!],
    ])("counts a pointer that rests on %s as one that has not moved, though no row has seen it", async (_where, place) => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());

      // Where the pointer rests is no row, so the cursor stays where the panel opened it, with no ring.
      fireEvent.mouseMove(place(), { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
      expect(ringed()).toEqual([]);

      await userEvent.keyboard("{ArrowDown}");
      expect(ringed()).toEqual([rows()[1]!.id]);
      expect(list()).toHaveAttribute("data-keyed", "");

      // The row that the scroll has put under the pointer is reported at the place where the pointer rested: no move, and the keys keep the cursor, the ring and the mark.
      fireEvent.mouseMove(rows()[3]!, { clientX: 40, clientY: 300 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);
      expect(ringed()).toEqual([rows()[1]!.id]);
      expect(list()).toHaveAttribute("data-keyed", "");

      // A move to any other place takes the cursor (no row records a place).
      fireEvent.mouseMove(rows()[3]!, { clientX: 44, clientY: 303 });
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[3]!.id);
      expect(ringed()).toEqual([]);
      expect(list()).not.toHaveAttribute("data-keyed");
    });
  });

  // A search puts the cursor back on the first result, and it is the keys that may have left the list scrolled far down: the ringed row would be out of sight, with the list showing rows from the middle of its length.
  // A company is a change of what the list holds, as a search is: a chip that is pressed puts the cursor on the first row and takes the list back to its top.
  // jsdom has no layout and scrolls nothing, so the scroll that a key asks of a row is stood in for by one that leaves the list 915 px down, as a browser's does for a long list. A scroll of anything but a row is left alone.
  describe("the list when the search or the company changes", () => {
    const scrollerOf = () => list().parentElement!;
    function leaveTheListDown(scroller: HTMLElement) {
      vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
        if (this.getAttribute("role") === "option") scroller.scrollTop = 915;
      });
    }

    it("goes back to its top when a letter is typed, where the first result has the cursor", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);
      expect(ringed()).toEqual([rows()[2]!.id]);

      await userEvent.keyboard("F");
      expect(scroller.scrollTop).toBe(0);
      expect(ringed()).toEqual([rows()[0]!.id]);
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
    });

    it("goes back to its top when the search is cleared with its button", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker({ query: "Fe" });
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);

      await userEvent.click(within(dialog()).getByRole("button", { name: "清除搜尋" }));
      expect(scroller.scrollTop).toBe(0);
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
    });

    // A company that is picked from the results drops the search, which is a search like any other.
    it("goes back to its top when a company is picked from the results", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker({ query: "辰光" });
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);

      await userEvent.click(screen.getByRole("option", { name: "辰光企劃" }));
      expect(scroller.scrollTop).toBe(0);
    });

    it("leaves a list that is at its top there, with the focus in the field and the ring on the first result", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      expect(scroller.scrollTop).toBe(0);

      await userEvent.keyboard("F");
      expect(scroller.scrollTop).toBe(0);
      expect(searchBox()).toHaveFocus();
      expect(ringed()).toEqual([rows()[0]!.id]);
    });

    // A page may hand the search back a render late, as Next's router hands an address back, when the reader has gone on to the arrows. It is the typing that takes the list to its top, as the cursor goes to the first result, and the
    // page's answer does not take it there once more from under the keys.
    it("goes to its top as the search is typed, and not when the page hands the search back", async () => {
      mockScreen({ small: false, touch: false });
      const { props, rerender } = renderPicker();
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);

      // The page has said nothing yet: the search that it holds is the one it held before the letter.
      await userEvent.keyboard("F");
      expect(scroller.scrollTop).toBe(0);

      await userEvent.keyboard("{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);
      rerender(<VTuberPicker {...props} query="F" />);
      expect(scroller.scrollTop).toBe(915);
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[1]!.id);
    });

    // What the page holds when the reader's text comes back to the search that it has just handed back is that very search, and the text is a search like any other: the cursor goes to the first result, and so does the list.
    it("goes back to its top when the text comes back to the search that the page holds", async () => {
      mockScreen({ small: false, touch: false });
      const { props, rerender } = renderPicker();
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("Fe");
      rerender(<VTuberPicker {...props} query="F" />);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);

      await userEvent.keyboard("{Backspace}");
      expect(searchBox()).toHaveValue("F");
      expect(scroller.scrollTop).toBe(0);
    });

    // The page may change the search on its own while the panel is open, as Back or Forward does over the hub's address. That is a new search as much as one typed in the field: the cursor goes to its first result, and the list
    // goes back to its top. No key asked for that row, so it has no ring.
    it("goes back to its top when the page changes the search on its own, with the cursor on the first result and no ring", async () => {
      mockScreen({ small: false, touch: false });
      const { props, rerender } = renderPicker({ query: "Fe" });
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);
      expect(ringed()).toEqual([rows()[2]!.id]);

      rerender(<VTuberPicker {...props} query="辰光" />);
      expect(searchBox()).toHaveValue("辰光");
      expect(scroller.scrollTop).toBe(0);
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
      expect(ringed()).toEqual([]);
      expect(list()).not.toHaveAttribute("data-keyed");
    });

    it("goes back to its top when a company chip is pressed, where the first row has the cursor", async () => {
      mockScreen({ small: false, touch: false });
      renderPicker();
      await userEvent.click(trigger());
      const scroller = scrollerOf();
      leaveTheListDown(scroller);
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");
      expect(scroller.scrollTop).toBe(915);

      await userEvent.click(chipOf("辰光企劃"));
      expect(scroller.scrollTop).toBe(0);
      expect(searchBox()).toHaveAttribute("aria-activedescendant", rows()[0]!.id);
    });
  });
});

describe("ShareButton", () => {
  it("copies the view at once when it is the only link to share", async () => {
    const onShare = vi.fn();
    render(<ShareButton viewHref="/?type=live" channelHref={null} onShare={onShare} />);

    await userEvent.click(screen.getByRole("button", { name: "分享目前篩選" }));

    expect(onShare).toHaveBeenCalledWith("/?type=live");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("asks which link on a VTuber's page, and walks the choices with the arrow keys", async () => {
    const onShare = vi.fn();
    render(<ShareButton viewHref="/v/pia?type=live" channelHref="/v/pia" onShare={onShare} />);

    await userEvent.click(screen.getByRole("button", { name: "分享" }));
    expect(screen.getByRole("menuitem", { name: "分享這位 VTuber" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "分享目前篩選" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(onShare).toHaveBeenCalledWith("/v/pia?type=live");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "分享" })).toHaveFocus();
  });

  it("tells a screen reader what each link is, not only its name", async () => {
    render(<ShareButton viewHref="/v/pia?type=live" channelHref="/v/pia" onShare={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "分享" }));

    expect(screen.getByRole("menuitem", { name: "分享這位 VTuber", description: "頻道頁，打開時永遠是最新動態" }))
      .toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "分享目前篩選", description: "連同目前的類型與月份" }))
      .toBeInTheDocument();
  });

  it("closes when Tab moves on, as a menu does", async () => {
    render(<ShareButton viewHref="/v/pia?type=live" channelHref="/v/pia" onShare={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "分享" }));
    await userEvent.tab();

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "分享" })).toHaveAttribute("aria-expanded", "false");
  });

  it("is a round panel 44 px across, in either form, and asks for nothing of its own beside the panel", () => {
    const alone = render(<ShareButton viewHref="/?type=live" channelHref={null} onShare={vi.fn()} />);
    const copy = screen.getByRole("button", { name: "分享目前篩選" });
    alone.unmount();
    render(<ShareButton viewHref="/v/pia?type=live" channelHref="/v/pia" onShare={vi.fn()} />);
    const menu = screen.getByRole("button", { name: "分享" });

    for (const button of [copy, menu]) {
      // The round is the panel's own modifier, as the theme toggle's is: a radius asked for on the element would lose to the panel's.
      expect(button).toHaveClass("tl-panel", "tl-round", "h-11", "w-11");
      expect(button.style.borderRadius).toBe("");
      // The panel's rule is in no layer, so colour, border, radius and shadow are not asked for next to it, and the page draws the ring, which does not fade in: the
      // button moves its text, and nothing else.
      expect(button.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|focus-visible|ring-|outline-|glass|\btransition-(?:colors|all)\b/);
      expect(button).toHaveClass("transition-[color,background-color]");
      expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("opens its menu as a panel with a block behind it, and its items leave their ring to the page", async () => {
    render(<ShareButton viewHref="/v/pia?type=live" channelHref="/v/pia" onShare={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "分享" }));

    const menu = screen.getByRole("menu", { name: "分享" });
    expect(menu).toHaveClass("tl-panel", "tl-pop");
    expect(menu.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|popover-surface/);
    for (const item of within(menu).getAllByRole("menuitem")) {
      expect(item.className).not.toMatch(/focus-visible|ring-|outline-|\btransition-(?:colors|all)\b/);
      // The fill moves under a pointer, and the ring that the page draws when a key brings the focus does not fade in.
      expect(item).toHaveClass("transition-[color,background-color]");
    }
  });
});

describe("CommandBar", () => {
  it("is a sticky panel with the block of the bar behind it, and holds the picker, the types and the actions in that order", () => {
    const { container } = render(<CommandBar picker={<span>誰</span>} typeFilter={<span>什麼</span>} actions={<span>分享</span>} />);

    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveClass("tl-panel", "tl-bar", "sticky");
    // The panel's and the bar's rules are in no layer: only layout is asked for beside them, and the glass is gone.
    expect(bar.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|glass/);
    expect(bar.textContent).toBe("誰什麼分享");
  });

  // The scroll margin that a key's focus gets outside the bar (globals.css) stops at the bar's box: what is in it has none, so the page stays where it is when the focus comes back to the picker's button or
  // moves into what the bar opens. The picker's panel and the share menu are drawn in that box, and not beside it.
  it("draws what it opens inside its own box: the picker's panel and the share menu", async () => {
    mockScreen({ small: false, touch: false });
    const { container } = render(
      <CommandBar
        picker={<VTuberPicker {...pickerProps()} />}
        typeFilter={<span>什麼</span>}
        actions={<ShareButton viewHref="/v/c01?type=live" channelHref="/v/c01" onShare={vi.fn()} />}
      />,
      { wrapper: inLooks({}) },
    );
    const bar = container.firstElementChild as HTMLElement;

    await userEvent.click(trigger());
    expect(bar).toContainElement(dialog());
    await userEvent.click(screen.getByRole("button", { name: "分享" }));
    expect(bar).toContainElement(screen.getByRole("menu", { name: "分享" }));
  });
});

describe("TimelineTypeFilter", () => {
  it("counts only 直播中 among the types", () => {
    render(
      <TimelineTypeFilter
        counts={{ live: 2, upcoming: 4, recent: 16930, milestone: 123 }}
        selected={null}
        onSelect={vi.fn()}
      />,
    );

    const live = screen.getByRole("button", { name: "正在直播" });
    expect(live).toHaveTextContent("2");
    // The label names the button; the count still has to reach a screen reader.
    expect(live).toHaveAccessibleDescription("2場");
    // The count is a round sticker in the colours that the look gives it: the site's pink on the home page and the VTuber's base on theirs.
    const sticker = within(live).getByText("2");
    expect(sticker).toHaveClass("tl-num", "bg-[var(--tl-count-bg)]", "text-[var(--tl-count-fg)]");
    // What is to come has no count, and neither have the lifetime totals, such as 16,930 finished streams, which say nothing about what to open next.
    for (const name of ["全部類型", "預定直播", "已完成直播", "重要里程碑"]) {
      expect(screen.getByRole("button", { name })).not.toHaveTextContent(/\d/);
      expect(screen.getByRole("button", { name })).not.toHaveAttribute("aria-describedby");
    }
  });

  it("shows no count while nobody is live", () => {
    render(<TimelineTypeFilter counts={{ live: 0, upcoming: 4, recent: 8, milestone: 1 }} selected={null} onSelect={vi.fn()} />);

    // The sticker counts from 1, as the mockups draw it: nobody live is no number at all, and no 「0場」 for a screen reader to be told either.
    const live = screen.getByRole("button", { name: "正在直播" });
    expect(live).toHaveTextContent("直播中");
    expect(live).not.toHaveTextContent(/\d/);
    expect(live.querySelector(".tl-num")).toBeNull();
    expect(live).not.toHaveAttribute("aria-describedby");
    // The name of the type is what it was.
    expect(live).toHaveAttribute("aria-label", "正在直播");
    expect(live).toHaveAccessibleName("正在直播");
  });

  it("draws the chosen type as a filled pill, and the others as plain words", () => {
    render(<TimelineTypeFilter counts={{ live: 2, upcoming: 4, recent: 8, milestone: 1 }} selected="upcoming" onSelect={vi.fn()} />);

    expect(screen.getByRole("button", { name: "預定直播" })).toHaveClass("bg-[var(--tl-solid-bg)]", "text-[var(--tl-solid-fg)]");
    for (const name of ["全部類型", "正在直播", "已完成直播", "重要里程碑"]) {
      expect(screen.getByRole("button", { name }).className).not.toMatch(/tl-solid/);
    }
  });

  it("keeps its smaller label for the tightest phones, and leaves its ring to the page", () => {
    render(<TimelineTypeFilter counts={{ live: 2, upcoming: 4, recent: 8, milestone: 1 }} selected={null} onSelect={vi.fn()} />);

    // The labels and the names of the types are what they were.
    const tabs = screen.getAllByRole("button");
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual(["全部類型", "正在直播", "預定直播", "已完成直播", "重要里程碑"]);
    ["全部", "直播中", "預定", "已完成", "里程碑"].forEach((label, at) => expect(within(tabs[at]!).getByText(label)).toBeInTheDocument());
    for (const tab of tabs) {
      // At 320 px a type has a 12 px label and a gap of 2 px, so that none is cut short; from 360 px it has room for more.
      expect(tab).toHaveClass("text-[12px]", "gap-0.5", "min-[360px]:gap-1");
      expect(tab.className).not.toMatch(/focus-visible|ring-|outline-/);
    }
  });

  it("is the pill itself, with the 44 px of its hit area made by a pseudo-element, so that the page's ring sits 2 px from the pill", () => {
    render(<TimelineTypeFilter counts={{ live: 2, upcoming: 4, recent: 8, milestone: 1 }} selected="recent" onSelect={vi.fn()} />);

    const tabs = screen.getAllByRole("button");
    const number = (tab: HTMLElement, pattern: RegExp) => Number(pattern.exec(tab.className)?.[1]);
    for (const tab of tabs) {
      // The button's own box is the painted pill. The page's ring is an outline 2 px out from the box, and a border or a padding that is not painted would
      // put it further from the pill: a box of 44 px with a transparent border puts it 5 px above and below the pill.
      expect(tab.className).not.toMatch(/\bborder|bg-clip|\bh-11\b/);
      const pill = number(tab, /\bh-\[(\d+)px\]/);
      // The hit area reaches past the pill by the same amount above and below, and it is 44 px high; the pill is not narrower than the 44 px that a target needs.
      const reach = number(tab, /\bafter:-inset-y-\[(\d+)px\]/);
      expect(pill + 2 * reach).toBeGreaterThanOrEqual(44);
      expect(tab).toHaveClass("relative", "after:absolute", "after:inset-x-0", "min-w-11");
    }
    // The ring appears at once. `transition-colors` also moves `outline-color`, and the ring of the chosen type would fade in from the colour of its own label,
    // white on a pale well, so that it is not to be seen for the first 150 ms: the tab moves its text and its fill, and nothing else.
    for (const tab of tabs) {
      expect(tab).toHaveClass("transition-[color,background-color]");
      expect(tab.className).not.toMatch(/\btransition-(colors|all)\b/);
    }
    // The well is the pill's room and no more: 3 px round the pills, which the hit area fills and does not pass, and 2 px between them, as the mockup has them.
    const well = tabs[0]!.parentElement!;
    expect(well).toHaveClass("gap-0.5");
    const room = number(well, /\bp-\[(\d+)px\]/);
    expect(room).toBe(3);
    expect(number(tabs[0]!, /\bafter:-inset-y-\[(\d+)px\]/)).toBe(room);
    expect(number(tabs[0]!, /\bh-\[(\d+)px\]/) + 2 * room).toBe(44);
  });

  it("reflects the selection and emits the selected kind", async () => {
    const onSelect = vi.fn();
    render(
      <TimelineTypeFilter
        counts={{ live: 2, upcoming: 4, recent: 8, milestone: 1 }}
        selected="upcoming"
        onSelect={onSelect}
      />,
    );

    expect(screen.getByRole("button", { name: "預定直播" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(screen.getByRole("button", { name: "重要里程碑" }));
    expect(onSelect).toHaveBeenCalledWith("milestone");

    await userEvent.click(screen.getByRole("button", { name: "全部類型" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});

// The page draws the ring of a focused control itself (`.tl-page :focus-visible`), and it comes in at once. `transition-colors` and `transition-all` also move
// `outline-color`, so on a control that has either the ring fades in from the colour of the control's own text over 150 ms, and a ring that starts as white on a pale
// well is not to be seen at first. A control of the timeline moves its text and its fill (`transition-[color,background-color]`), or it does not move. The tests above
// say so of each control that they draw; this one reads every component, so that a control that none of them draws is read as well.
describe("the ring of a focused control", () => {
  const FOLDER = join(import.meta.dirname, "../app/components");
  const FADES = /\btransition-(?:colors|all)\b/;
  /** The files of the timeline's components, as paths under the folder: all of them but those of the recap's own folder, which is not the timeline's and which the redesign leaves as it was. */
  const files = readdirSync(FOLDER, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => relative(FOLDER, join(entry.parentPath, entry.name)))
    .filter((file) => file.split(sep)[0] !== "recap")
    .sort();
  /** The source of a component, with its comments blanked out and its lines where they were: a comment may name the class that a control must not have. */
  const code = (file: string) => readFileSync(join(FOLDER, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (comment) => comment.replace(/[^\n]/g, ""));
  /**
   * What may still fade, by file, as the line of the file that has it: nothing. The one allowance was the row of the picker's list, which faded its well in; it is a card now, with no
   * transition at all, and the rows are no focus target (the last test), so the record is empty. It stays for an allowance that a control may need, which the last test then holds to a line that is still there.
   */
  const KEPT: Record<string, string> = {};

  it("reads the components of the page, and not the recap's own", () => {
    expect(files.length).toBeGreaterThan(25);
    expect(files).toEqual(expect.arrayContaining(["TimelinePage.tsx", "ThemeToggle.tsx", "ShareButton.tsx", "VTuberPicker.tsx", "StreamCard.tsx", "useShareLink.tsx", "RecapBanner.tsx"]));
    expect(files.filter((file) => file.split(sep)[0] === "recap")).toEqual([]);
  });

  it("finds no control in any of them that fades its ring in", () => {
    const found = files.flatMap((file) => code(file).split("\n").flatMap((line, at) => (
      FADES.test(line) && !(KEPT[file] && line.includes(KEPT[file])) ? [`${file}:${at + 1}: ${line.trim()}`] : []
    )));
    expect(found).toEqual([]);
  });

  it("allows nothing to fade, and keeps the rows of the list out of the focus order", async () => {
    for (const [file, kept] of Object.entries(KEPT)) {
      expect(files, file).toContain(file);
      expect(code(file), file).toContain(kept);
    }
    renderPicker();
    await userEvent.click(trigger());
    const rows = screen.getAllByRole("option");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      // A row is walked with the arrow keys from the search box, which keeps the focus (`aria-activedescendant`), and it fades nothing: a card has no transition (a hover tints it at once).
      expect(row.matches("a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]"), row.textContent ?? "").toBe(false);
      expect(row.className, row.textContent ?? "").not.toMatch(/\btransition/);
    }
  });
});
