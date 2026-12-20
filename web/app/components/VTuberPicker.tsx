"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Building2, CalendarClock, Check, ChevronDown, Search, Users, X } from "lucide-react";
import {
  UNGROUPED_FILTER_VALUE,
  type GroupChoice,
  type GroupFilterValue,
  type VTuberChoice,
} from "@/lib/filter";
import { describeChannelStatus, type ChannelStatus } from "@/lib/channel-status";
import type { LiveFace } from "@/lib/sections";
import ChannelAvatar from "./ChannelAvatar";
import { useChannelPalette } from "./LooksContext";
import NumberText from "./NumberText";
import { paletteVars } from "./recap/surfaces";
import { PILL } from "./recipes";
import { LiveTag } from "./StreamCard";
import { usePopover } from "./usePopover";

export interface VTuberPickerProps {
  query: string;
  onQueryChange: (query: string) => void;
  groups: GroupChoice[];
  memberTotalCount: number;
  selectedGroup: GroupFilterValue;
  onGroupSelect: (group: GroupFilterValue) => void;
  vtubers: VTuberChoice[];
  selectedChannelId: string | null;
  onChannelSelect: (channelId: string | null) => void;
  onClear: () => void;
  statuses: Map<string, ChannelStatus>;
  nowMs: number;
  /** Who is live, the latest start first: the faces on the button while nobody in particular is chosen. */
  liveFaces: LiveFace[];
  /**
   * The room that the picker takes in the bar of the page that holds it: the classes that size its root, which keeps `relative min-w-0` whatever they are. They are the home page's
   * (`HOME_ROOM`) unless the page gives its own, which take their place and do not add to them.
   */
  className?: string;
}

type Option =
  | { type: "all" }
  | { type: "group"; group: GroupChoice }
  | { type: "vtuber"; vtuber: VTuberChoice };

interface Section {
  key: string;
  label: string | null;
  options: Option[];
}

/**
 * The panel is a bottom sheet on a narrow screen and on a short one (a phone held
 * sideways), where a dropdown would leave no room for the list. The `dropdown:` variant
 * in globals.css is this query's complement, and so is the media query that rounds the
 * sheet's top corners only (`.tl-sheet`), which a test holds to this text.
 */
export const SHEET_MEDIA = "(max-width: 639.98px), (max-height: 559.98px)";

/**
 * The room of the root when the page gives none, which is what the home page's filter bar gives the picker. On one row (from 768 px) the button is 260 px wide, and 320 px from 1024: the types are
 * 44 px high and wider now, and with 340 px they would run into the share button.
 */
const HOME_ROOM = "flex-1 md:max-w-[320px] md:flex-none md:basis-[260px] lg:basis-[320px]";

/** How many faces the button shows: of those who are live, or of the members of a chosen company. */
export const MAX_FACES = 3;

/**
 * How many of the faces a phone narrower than 360 px has room for. At 320 px the button is 224 px wide, and three faces of 26 px that lie over each other by
 * 8 px take 62 of them, which leaves 「所有 VTuber」 80 px for its 85 px, and it is cut short with an ellipsis. Two faces leave it whole.
 */
const NARROW_FACES = 2;

/** How the face at `at`, in the order of the button, is shown: one past the first `NARROW_FACES` is `hidden`, and `flex` from 360 px, since a width is a min-width here. */
const faceDisplay = (at: number) => (at < NARROW_FACES ? "flex" : "hidden min-[360px]:flex");

/** The detail beside the label of the button: 12 px and quiet, and only from 640 px, where the button has the room. */
const DETAIL = "hidden flex-none text-[12px] text-[var(--tl-muted)] sm:inline";

/** The detail when it is a name, the company of a VTuber or of a search: nothing at all without one, since an empty item would still be given its gap. */
const nameDetail = (name: string | null | undefined) => (name ? <span className={DETAIL}>{name}</span> : null);

/** A mouse can aim and type; a touch screen should not get a keyboard it did not ask for. */
const finePointer = () => typeof window.matchMedia !== "function" || window.matchMedia("(pointer: fine)").matches;

/** A chip of the sheet's row, brought into the row's view as far as the row's scroll padding says (`.picker-chips`: 16 px from the start and 48 px from the end), which keeps it clear of the fade and its ring whole. A chip that is inside already stays. */
const bringChipIntoView = (chip: Element) => chip.scrollIntoView({ block: "nearest", inline: "nearest" });

const byName = (left: VTuberChoice, right: VTuberChoice) => left.name.localeCompare(right.name, "zh-TW");

/** Live members lead their company; everyone else keeps a stable alphabetical place. */
function liveFirst(statuses: Map<string, ChannelStatus>) {
  return (left: VTuberChoice, right: VTuberChoice) =>
    Number(Boolean(statuses.get(right.channelId)?.live)) - Number(Boolean(statuses.get(left.channelId)?.live)) ||
    byName(left, right);
}

/** While searching, whoever is live or on next outranks the alphabet. */
function byActivity(statuses: Map<string, ChannelStatus>) {
  const rank = (vtuber: VTuberChoice): [number, number] => {
    const status = statuses.get(vtuber.channelId);
    if (status?.live) return [0, 0];
    if (status?.nextStart) return [1, Date.parse(status.nextStart)];
    return [2, 0];
  };
  return (left: VTuberChoice, right: VTuberChoice) => {
    const [leftTier, leftAt] = rank(left);
    const [rightTier, rightAt] = rank(right);
    return leftTier - rightTier || leftAt - rightAt || byName(left, right);
  };
}

/**
 * Browsing reads company by company, live members first and the rest in a stable order,
 * so a face is where it was last time; searching collapses that into one list, most
 * relevant first, led by any company whose name was typed. A VTuber whose company is not
 * among the groups is no company's: they come after the companies in a section with no
 * heading, which holds everybody when there are no groups at all.
 */
function buildSections(
  vtubers: VTuberChoice[],
  groups: GroupChoice[],
  selectedGroup: GroupFilterValue,
  statuses: Map<string, ChannelStatus>,
  query: string,
): Section[] {
  const toOptions = (list: VTuberChoice[]): Option[] => list.map((vtuber) => ({ type: "vtuber", vtuber }));
  const q = query.trim().toLowerCase();
  if (q) {
    const companies: Option[] = groups
      .filter((group) => group.value !== selectedGroup && group.name.toLowerCase().includes(q))
      .map((group) => ({ type: "group", group }));
    return [{ key: "results", label: null, options: [...companies, ...toOptions([...vtubers].sort(byActivity(statuses)))] }];
  }
  const everyone: Section = { key: "all", label: null, options: [{ type: "all" }] };
  if (selectedGroup) {
    return [everyone, { key: "members", label: null, options: toOptions([...vtubers].sort(liveFirst(statuses))) }];
  }
  const members = new Map<string, VTuberChoice[]>();
  for (const vtuber of vtubers) {
    const key = vtuber.group ?? UNGROUPED_FILTER_VALUE;
    members.set(key, [...(members.get(key) ?? []), vtuber]);
  }
  const sections: Section[] = [
    everyone,
    ...groups
      .filter((group) => members.has(group.value))
      .map((group) => ({
        // A company may be named `all` or `others`: the prefix keeps its section apart from the picker's own sections of those keys.
        key: `company:${group.value}`,
        label: group.name,
        options: toOptions(members.get(group.value)!.sort(liveFirst(statuses))),
      })),
  ];
  const offered = new Set(groups.map((group) => group.value));
  const others = vtubers.filter((vtuber) => !offered.has(vtuber.group ?? UNGROUPED_FILTER_VALUE));
  if (others.length > 0) sections.push({ key: "others", label: null, options: toOptions(others.sort(liveFirst(statuses))) });
  return sections;
}

function GroupChip({ id, label, count, active, onSelect }: {
  id: string; label: string; count: number; active: boolean; onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={`${id}-count`}
      aria-pressed={active}
      onClick={onSelect}
      // The look is `.picker-chip`'s in globals.css (its size, its colours, the fill of a pressed chip, a pointer's tint): a rule in no layer, which a utility here would lose to. It has no transition, so that the
      // ring that the page draws round a focused chip is not faded in. The classes are layout: a chip keeps its own width in a row that scrolls (`flex-none`), and a name wider than the sheet is cut with
      // an ellipsis and does not widen the row (`max-w-full`, `truncate`).
      className="picker-chip inline-flex max-w-full flex-none items-center gap-1.5"
    >
      <span className="truncate">{label}</span>
      <span id={`${id}-count`} className="picker-chip-count tl-num">
        {count}<span className="sr-only">位</span>
      </span>
    </button>
  );
}

type Status = { text: string; tone: "live" | "upcoming" | "neutral" };

/**
 * A VTuber as a face: `size` px of picture inside a ring of 2 px in their base (`.tl-face`), which the face carries on itself as `--recap-base`, as a bead of the rail does. On the
 * button of the picker it is 22 px, and 26 px on the first row of the list, where the faces are 30 across with their rings.
 */
function Face({ channelId, name, avatar, display, size = 22 }: { channelId: string; name: string; avatar: string | null; display: string; size?: number }) {
  const palette = useChannelPalette(channelId);
  return (
    <span className={`tl-face flex-none ${display}`} style={{ "--recap-base": palette.base } as CSSProperties}>
      <ChannelAvatar src={avatar} name={name} size={size} />
    </span>
  );
}

/**
 * An avatar ringed in the base of its VTuber (`.tl-avatar-ring`, as on a card). The line of the ring is theirs. The gap between the ring and the avatar is
 * the colour that the avatar stands on, `--ring-gap`, which the card of a row says (`.tl-card.picker-row`) or the well of the button: a clear gap would show the line through it.
 */
function RingedAvatar({ channelId, src, name, size }: { channelId: string; src: string | null; name: string; size: number }) {
  const palette = useChannelPalette(channelId);
  return (
    <span className="flex flex-none" style={{ "--ring-line": palette.base } as CSSProperties}>
      <ChannelAvatar src={src} name={name} size={size} className="tl-avatar-ring" />
    </span>
  );
}

/**
 * The classes of a row by its look, which are the name of the card that it is (globals.css) and the room that it takes: `plain` is white, in the colours of the page; `live` is in the colours of a VTuber who is on air, which
 * the row carries; and `all` is the first row, which is white with the card's block (`tl-card-raised`) and has a little more room.
 */
const ROW_LOOKS = {
  plain: "tl-card-plain gap-2.5 py-1.5 pr-3 pl-2",
  live: "tl-card-live gap-2.5 py-1.5 pr-3 pl-2",
  all: "tl-card-plain tl-card-raised gap-2.5 py-2 pr-3.5 pl-3",
};

function OptionRow({ id, look, style, label, status, secondary, avatar, selected, cursor, muted, onSelect, onHover }: {
  id: string;
  look: keyof typeof ROW_LOOKS;
  /** The palette of a VTuber who is live, as the `--recap-*` that `.tl-card-live` reads its colours from. */
  style?: CSSProperties;
  label: string;
  status: Status | null;
  secondary: string | null;
  avatar: ReactNode;
  selected: boolean;
  /** The row that the keys have reached, which is ringed: it is the one that `aria-activedescendant` points at, and only once the keyboard has been used. */
  cursor: boolean;
  muted: boolean;
  onSelect: () => void;
  onHover: (event: MouseEvent) => void;
}) {
  // Spelled out for screen readers in one string: the visible line runs its parts
  // together, and a dimmed row says "nothing of this type" only to the eye.
  const description = [status?.text, secondary, muted ? "沒有符合的內容" : null].filter(Boolean).join("，");
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <div
      id={id}
      role="option"
      aria-label={label}
      aria-selected={selected}
      aria-describedby={descriptionId}
      onClick={onSelect}
      onMouseMove={onHover}
      style={style}
      // The browser never focuses a row, so the ring of the key cursor is asked for here: `.tl-page .picker-row[data-cursor]` draws the page's own ring (globals.css).
      data-cursor={cursor ? "" : undefined}
      // A row is a card (`.tl-card`; `.picker-row` is its smaller radius and block, and the kind of card is `look`'s). Its colour, border, radius and shadow are rules in globals.css that no layer holds, which a utility here would lose
      // to, so the classes are its layout. It has no transition and no focus: the arrow keys walk it from the search box, which keeps the focus (`aria-activedescendant`).
      className={`picker-row tl-card flex min-h-[60px] cursor-pointer items-center ${ROW_LOOKS[look]}`}
    >
      <span className={`flex flex-none ${muted ? "opacity-50" : ""}`}>{avatar}</span>
      <span className="min-w-0 flex-1">
        {/* The name is in the card's title colour, and in its other text when the VTuber has nothing of the type that is chosen: the dimmer of the two, in a live row as in a white one. */}
        <span className={`block truncate text-[15px] ${muted ? "text-[var(--card-text)]" : "text-[var(--card-title)]"}`}>{label}</span>
        {descriptionId && <span id={descriptionId} className="sr-only">{description}</span>}
        {(status || secondary) && (
          <span className="flex min-w-0 items-center gap-1 text-[12.5px] text-[var(--card-text)]" aria-hidden>
            {/* What is live is said with the timeline's LIVE sticker, in the line, and not with words: the sticker's text is on the VTuber's base, which is what it is checked on. */}
            {status?.tone === "live" && <LiveTag />}
            {status?.tone === "upcoming" && <CalendarClock size={12} strokeWidth={2.4} className="flex-none" />}
            {status && status.tone !== "live" && <NumberText text={status.text} className="truncate" />}
            {status && secondary && <span>·</span>}
            {secondary && <NumberText text={secondary} className="truncate" />}
          </span>
        )}
      </span>
      {selected && (
        <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]" aria-hidden>
          <Check size={14} strokeWidth={2.8} />
        </span>
      )}
    </div>
  );
}

/**
 * A VTuber's row: a white card, or while they are live a card in their own colours, which it takes from the palette that the build listed for them as the cards of the timeline do (`paletteVars`).
 * The avatar is 38 px, ringed in their base. A white row carries none of the palette: it is the page's colours.
 */
function VTuberOption({ vtuber, status, secondary, ...row }: {
  vtuber: VTuberChoice;
  status: Status | null;
  secondary: string | null;
  id: string;
  selected: boolean;
  cursor: boolean;
  onSelect: () => void;
  onHover: (event: MouseEvent) => void;
}) {
  const palette = useChannelPalette(vtuber.channelId);
  const live = status?.tone === "live";
  return (
    <OptionRow
      {...row}
      look={live ? "live" : "plain"}
      style={live ? (paletteVars(palette) as CSSProperties) : undefined}
      label={vtuber.name}
      status={status}
      secondary={secondary}
      avatar={<RingedAvatar channelId={vtuber.channelId} src={vtuber.avatar} name={vtuber.name} size={38} />}
      muted={vtuber.itemCount === 0}
    />
  );
}

/**
 * One place to find a VTuber: search by name or handle, narrow by company, and see at a
 * glance who is live or on next. It replaces three separate controls — a search box, a
 * company dropdown and an avatar grid — that each answered part of the same question.
 */
export default function VTuberPicker({
  query,
  onQueryChange,
  groups,
  memberTotalCount,
  selectedGroup,
  onGroupSelect,
  vtubers,
  selectedChannelId,
  onChannelSelect,
  onClear,
  statuses,
  nowMs,
  liveFaces,
  className = HOME_ROOM,
}: VTuberPickerProps) {
  const { open, setOpen, close, sheet, ref, panelRef, triggerRef } = usePopover<HTMLDivElement>({
    maxHeight: 560,
    sheetMedia: SHEET_MEDIA,
  });
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const listId = `${baseId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  // What scrolls the list: the rows, and the note above them when nobody is found.
  const scrollerRef = useRef<HTMLDivElement>(null);

  // The input keeps its own text so an IME composition is never cut short by a re-render.
  const [draft, setDraft] = useState(query);
  const composing = useRef(false);
  // What the field has sent through `onQueryChange` and the page has not handed back as `query` yet, oldest first. A page may hand a text back a render late, as Next's router hands an address back, and by
  // then the reader has typed on: a text of the field's own that comes back so is no news to it, and must not take the field back to a search that it has left.
  const unanswered = useRef<string[]>([]);
  useEffect(() => {
    const at = unanswered.current.indexOf(query);
    if (at >= 0) {
      unanswered.current.splice(0, at + 1);
      return;
    }
    unanswered.current.length = 0;
    if (!composing.current) setDraft(query);
    // A search that the page changes on its own, as Back or Forward does over the hub's address, is a new search as much as one typed here. Its first result has the cursor, with no ring since no key asked for it, and the list goes
    // back to its top. A text of the field's own never comes this far: that one was handled as it was typed.
    setActiveIndex(0);
    setKeyed(false);
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
  }, [query]);

  const searching = query.trim() !== "";
  // The selected VTuber rides along even when the search excludes it, only to be named.
  const listed = useMemo(() => vtubers.filter((vtuber) => vtuber.matches), [vtubers]);
  const sections = useMemo(
    () => buildSections(listed, groups, selectedGroup, statuses, query),
    [groups, listed, query, selectedGroup, statuses],
  );
  const options = useMemo(() => sections.flatMap((section) => section.options), [sections]);
  const optionId = (option: Option) =>
    `${baseId}-${option.type === "all" ? "all" : option.type === "group" ? `group-${groups.indexOf(option.group)}` : option.vtuber.channelId}`;
  const isSelected = (option: Option) =>
    option.type === "all" ? selectedChannelId === null
      : option.type === "vtuber" && option.vtuber.channelId === selectedChannelId;
  const matchCount = options.filter((option) => option.type === "vtuber").length;
  const companyCount = options.length - matchCount;

  // The keyboard cursor. It moves only when the panel opens, the search or company
  // changes, or an arrow key is pressed — never because results refreshed underneath it.
  const [activeIndex, setActiveIndex] = useState(0);
  const active = options.length > 0 ? Math.min(activeIndex, options.length - 1) : -1;
  // Whether the row of the cursor is ringed. It is once the keys have been used on the field: an arrow that moves the cursor, or text that changes (the cursor goes back to the first result, and the ring says whom Enter picks).
  // It is so only where a pointer can type, since a touch screen's Enter puts the keyboard away and picks nobody, and a ring there would say what is not so. It is off when the panel opens, where the field has the focus and
  // the cursor stands on the chosen row without anybody having asked for it; when a pointer moves over a row, which then has the cursor and the tint of a hover; and when the focus leaves the field, since Enter then presses
  // what has the focus (a chip, the clear button, 「完成」) and picks nobody from the list.
  // The list says so too, with `data-keyed`: a pointer that is parked over it is `:hover` on whatever row an arrow scrolls under it, and a stylesheet cannot tell that from a pointer that has moved, so the tint of a hover is for
  // a list without the mark, and the keys' ring and the pointer's tint are never on two rows at once.
  const [keyed, setKeyed] = useState(false);
  // Where the last `mousemove` that the scroller saw was (on a row, on a company's sticker, in the gap between two cards, or in its own padding), so that a pointer that has not moved can be told from one that has:
  // WebKit reports a `mousemove` to the row that an arrow has scrolled under a parked pointer, at the place where the pointer has been all along, and that is no move. The scroller writes the place and a row only reads it: the scroller
  // holds the list and its own padding, in which a pointer can rest without the list or a row ever seeing it. React gives a `mousemove` to the row first, which compares it with the place of the one before, and to the scroller last,
  // which writes the new one. It is kept for as long as the picker is, and not cleared when the panel opens: the pointer does not move when the panel closes.
  const pointerAt = useRef<{ x: number; y: number } | null>(null);
  const scrollOnOpen = useRef<string | null>(null);
  // Set when the chip that is pressed is to be brought into view: when the panel opens, and when a company is picked from the results. A chip that is pressed by hand is under the finger already.
  const revealChip = useRef(false);
  const moveTo = (index: number) => {
    setActiveIndex(index);
    setKeyed(finePointer());
    document.getElementById(optionId(options[index]!))?.scrollIntoView({ block: "nearest" });
  };
  const search = (text: string) => {
    unanswered.current.push(text);
    setActiveIndex(0);
    // The cursor goes back to the first result, and the list goes back to its top with it: the keys may have left the list scrolled far down, and the ringed row would be out of sight. It is done here, as the search is made, and not
    // in an effect on `query`: the page may hand the search back a render late, when the reader has gone on to the arrows, and an effect would take the list to its top again from under them.
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    onQueryChange(text);
  };

  useEffect(() => {
    if (!open) return;
    if (finePointer()) inputRef.current?.focus();
    else panelRef.current?.focus();
    if (scrollOnOpen.current) document.getElementById(scrollOnOpen.current)?.scrollIntoView({ block: "nearest" });
    scrollOnOpen.current = null;
  }, [open, panelRef]);

  // The row of chips scrolls sideways on the sheet, so the chip that is pressed may be past its edge: it is brought in as far as the row's scroll padding says, which keeps it clear of the fade at the right.
  // The effect runs when the panel has opened and when the chip that is pressed has changed, and acts only if one of the two cases above has asked for it.
  useEffect(() => {
    if (!open || !revealChip.current) return;
    revealChip.current = false;
    const pressed = chipsRef.current?.querySelector('[aria-pressed="true"]');
    if (pressed) bringChipIntoView(pressed);
  }, [open, selectedGroup]);
  // A chip that the keys focus is brought into view the same way. The browser's own scroll for a focus stops at the edge of what is visible, and leaves a chip half under the fade, with its ring cut. It is for the sheet, where the
  // row scrolls, and for the focus that has the ring (`:focus-visible`, which Tab gives and a press does not): a press is under the finger already, and a row that moved the chip from under it between the press and its release
  // would lose the click.
  const revealFocusedChip = (event: FocusEvent) => {
    if (sheet && event.target.matches(":focus-visible")) bringChipIntoView(event.target);
  };

  const choose = (option: Option) => {
    if (option.type === "group") {
      // Drop the search first so Back does not land on it after the company.
      setDraft("");
      search("");
      revealChip.current = true;
      onGroupSelect(option.group.value);
      return;
    }
    onChannelSelect(option.type === "all" ? null : option.vtuber.channelId);
    close(true);
  };

  const pickGroup = (group: GroupFilterValue) => {
    setActiveIndex(0);
    // The list goes back to its top with the cursor, as in `search()`: a company is a change of what it holds, and the keys may have left it scrolled far down.
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    onGroupSelect(group);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and arrows during an IME composition belong to the IME.
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !finePointer()) {
      // A phone's search key should reveal the results, not jump to the first of them.
      event.preventDefault();
      inputRef.current?.blur();
      return;
    }
    if (options.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo((active + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo((active - 1 + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(options[active]!);
    }
  };

  // The sheet covers the page, so Tab cycles inside it rather than into what it hides.
  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!sheet || event.key !== "Tab" || !panelRef.current) return;
    const focusable = [...panelRef.current.querySelectorAll<HTMLElement>("button, input")]
      .filter((element) => !element.hasAttribute("disabled"));
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    const current = document.activeElement;
    if (event.shiftKey && (current === first || current === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const toggle = () => {
    if (!open) {
      // A composition cut short by closing never reports its end; start the input afresh.
      composing.current = false;
      unanswered.current.length = 0;
      setDraft(query);
      // Open on the current choice while browsing, and on the best match while searching.
      const index = searching ? 0 : Math.max(0, options.findIndex(isSelected));
      setActiveIndex(index);
      setKeyed(false);
      scrollOnOpen.current = options[index] ? optionId(options[index]) : null;
      revealChip.current = true;
    }
    setOpen(!open);
  };

  const clearSearch = () => {
    setDraft("");
    search("");
    inputRef.current?.focus();
  };

  const groupName = selectedGroup === UNGROUPED_FILTER_VALUE
    ? "個人勢"
    : groups.find((group) => group.value === selectedGroup)?.name ?? selectedGroup;
  const selectedVTuber = selectedChannelId
    ? vtubers.find((vtuber) => vtuber.channelId === selectedChannelId)
    : undefined;
  const filtered = Boolean(query || selectedGroup || selectedChannelId);
  // A page that offers no company knows nobody's, as the recap hub without a snapshot (the home page always offers 個人勢), and then 「個人勢」 would be said of everybody: nothing is written.
  const companyOf = (vtuber: VTuberChoice) => (groups.length > 0 ? vtuber.group ?? "個人勢" : null);

  // Nobody in particular chosen: the faces of those who are live, if anyone is, and then how many VTubers there are to choose from. A search leaves the
  // faces for the search icon, a chosen VTuber for their own face, and a chosen company for the faces of its members.
  let leading: ReactNode = liveFaces.length > 0 ? (
    <span className="flex flex-none items-center" aria-hidden>
      {liveFaces.slice(0, MAX_FACES).map((face, at) => <Face key={face.channelId} {...face} display={faceDisplay(at)} />)}
    </span>
  ) : null;
  let label = "所有 VTuber";
  // What the button says beside the label, from 640 px up: the company of a VTuber or of a search, which is a name, or how many a company has, which is a
  // count, so that its digits are Nunito's like every number in words.
  let detail: ReactNode = null;
  // A search still narrowing the chosen VTuber must stay visible, or the rail looks empty for no reason.
  let narrowing: string | null = null;
  if (selectedChannelId) {
    label = selectedVTuber?.name ?? "VTuber";
    if (query) narrowing = `「${query}」`;
    else if (selectedVTuber) detail = nameDetail(companyOf(selectedVTuber));
    leading = <RingedAvatar key={selectedChannelId} channelId={selectedChannelId} src={selectedVTuber?.avatar ?? null} name={label} size={26} />;
  } else if (query) {
    label = `「${query}」`;
    detail = nameDetail(groupName);
    leading = <Search size={16} className="flex-none text-[var(--tl-muted)]" aria-hidden />;
  } else if (selectedGroup) {
    label = groupName ?? "";
    detail = <NumberText text={`${groups.find((group) => group.value === selectedGroup)?.size ?? listed.length} 位`} className={DETAIL} />;
    leading = (
      <span className="flex flex-none items-center" aria-hidden>
        {[...listed].sort(byName).slice(0, MAX_FACES).map((vtuber, at) => (
          <Face key={vtuber.channelId} channelId={vtuber.channelId} name={vtuber.name} avatar={vtuber.avatar} display={faceDisplay(at)} />
        ))}
      </span>
    );
  }

  return (
    <div ref={ref} className={`relative min-w-0 ${className}`}>
      {/* The well that the button is in: the colour of a control in a panel, and the gap of the ring of a chosen VTuber's face. */}
      <div className="flex h-11 items-center rounded-[18px] bg-[var(--tl-well)] [--ring-gap:var(--tl-well)]">
        {/* Both buttons keep 8 px of room when a key scrolls them into view (`scroll-my-2`). The page gives that room to what a key focuses, but not to what is in a `.tl-bar`, since the home page's bar sticks and is always in view; the hub's bar does not stick. */}
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={toggle}
          className="flex h-11 min-w-0 flex-1 scroll-my-2 items-center gap-2 rounded-[18px] px-3 text-left"
        >
          <span className="sr-only">VTuber 篩選：</span>
          {leading}
          <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--tl-fg)]">{label}</span>
          {narrowing && (
            <span className="max-w-[45%] flex-none truncate text-[12px] text-[var(--tl-fg)]">{narrowing}</span>
          )}
          {detail}
          {!filtered && (
            <span className="tl-num flex-none text-[13px] text-[var(--tl-muted)]">{memberTotalCount}<span className="sr-only">位</span></span>
          )}
          <ChevronDown size={18} strokeWidth={2.2} className="flex-none" aria-hidden />
        </button>
        {filtered && (
          <button
            type="button"
            aria-label="清除 VTuber 與團體篩選"
            title="清除 VTuber 與團體篩選"
            onClick={onClear}
            className="grid h-11 w-11 flex-none scroll-my-2 place-items-center rounded-[18px] text-[var(--tl-muted)] transition-[color,background-color] hover:text-[var(--tl-fg)]"
          >
            <X size={16} strokeWidth={2.4} aria-hidden />
          </button>
        )}
      </div>

      {open && (
        <>
          {/* The sheet's scrim; as a dropdown the panel needs none. Its colour is `.picker-scrim`'s: the ink of the look, and no black. */}
          <div className="picker-scrim fixed inset-0 z-40 dropdown:hidden" aria-hidden onClick={() => close(true)} />
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label="選擇 VTuber 或團體"
            aria-modal={sheet || undefined}
            tabIndex={-1}
            onKeyDown={onPanelKeyDown}
            className={[
              // A panel with the block of a card behind it, which is a sheet where the screen is small (`.tl-sheet` rounds its top corners only) and a dropdown elsewhere.
              // What takes the focus by script has no ring (`.tl-page [tabindex="-1"]:focus-visible`), so the panel needs nothing for it here.
              "tl-panel tl-pop tl-sheet picker-panel fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col",
              "pb-[env(safe-area-inset-bottom)]",
              "dropdown:absolute dropdown:inset-x-auto dropdown:bottom-auto dropdown:left-0 dropdown:top-[calc(100%+8px)]",
              "dropdown:h-auto dropdown:max-h-[560px] dropdown:w-[460px] dropdown:pb-0",
            ].join(" ")}
          >
            <div className="flex flex-none items-center justify-between px-4 pt-3.5 pb-3 dropdown:hidden">
              <span className="text-[20px] text-[var(--tl-fg)]">篩選 VTuber</span>
              <button
                type="button"
                onClick={() => close(true)}
                className="h-11 rounded-full bg-[var(--tl-solid-bg)] px-5 text-[15px] text-[var(--tl-solid-fg)]"
              >
                完成
              </button>
            </div>

            {/* The search and the chips are one block, with the line of the look under it across the whole of the panel. */}
            <div className="flex-none border-b-[1.5px] border-[var(--tl-line)]">
              {/* The room of the search: 16 px at each side on the sheet, which has its header above it, and 12 px round it in a dropdown, which has none. With no chips under it, it keeps the 12 px that their row would give it. */}
              <div className={`px-4 dropdown:px-3 dropdown:pt-3 ${groups.length > 0 ? "" : "pb-3"}`}>
                {/* The search is one box with its icon and its clear button laid over it. */}
                <div className="relative">
                  <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--tl-muted)]" aria-hidden />
                  <input
                    ref={inputRef}
                    role="combobox"
                    aria-label="搜尋 VTuber"
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={active >= 0 ? optionId(options[active]!) : undefined}
                    type="text"
                    enterKeyHint="search"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="名字、@handle 或團體"
                    value={draft}
                    onChange={(event) => {
                      // Searched even mid-composition: Android keyboards compose plain letters
                      // too, and a search that waited would not narrow until a word was done.
                      setDraft(event.target.value);
                      search(event.target.value);
                      setKeyed(finePointer());
                    }}
                    onCompositionStart={() => {
                      composing.current = true;
                    }}
                    onCompositionEnd={() => {
                      composing.current = false;
                    }}
                    onKeyDown={onInputKeyDown}
                    // The ring of the key cursor is for the keys that are in the field, so it goes when the focus does. The cursor stays where it was, and the next arrow draws the ring again.
                    onBlur={() => setKeyed(false)}
                    // 16 px is what iOS Safari lets a field be without zooming the page when it takes the focus. Its colour and its line are utilities, since no rule of globals.css beats them but its focus,
                    // which is `.picker-search`'s: a border in the ring's colour, and no ring to be seen (the outline is transparent, and only the forced colours of Windows draw it).
                    className="picker-search h-11 w-full min-w-0 rounded-[18px] border-[1.5px] border-[var(--tl-line)] bg-[var(--tl-card)] pl-[42px] pr-11 text-base text-[var(--tl-fg)] placeholder:text-[var(--tl-muted)]"
                  />
                  {draft && (
                    <button
                      type="button"
                      aria-label="清除搜尋"
                      onClick={clearSearch}
                      className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-[18px] text-[var(--tl-muted)] hover:text-[var(--tl-fg)]"
                    >
                      <X size={14} strokeWidth={2.4} aria-hidden />
                    </button>
                  )}
                </div>
              </div>
              {/* With no company offered there is nothing to narrow by, so no chips: not even 「全部團體」 alone. */}
              {groups.length > 0 && (
                <div
                  ref={chipsRef}
                  role="group"
                  aria-label="所屬團體"
                  onFocus={revealFocusedChip}
                  className="picker-chips flex gap-2 overflow-x-auto py-3 pl-4 dropdown:flex-wrap dropdown:gap-1.5 dropdown:overflow-x-visible dropdown:px-3 dropdown:pt-2.5 dropdown:pb-3"
                >
                  <GroupChip
                    id={`${baseId}-chip-all`}
                    label="全部團體"
                    count={memberTotalCount}
                    active={!selectedGroup}
                    onSelect={() => pickGroup(null)}
                  />
                  {groups.map((group, index) => (
                    <GroupChip
                      key={group.value}
                      id={`${baseId}-chip-${index}`}
                      label={group.name}
                      count={group.memberCount}
                      active={selectedGroup === group.value}
                      onSelect={() => pickGroup(group.value)}
                    />
                  ))}
                </div>
              )}
            </div>

            <p role="status" className="sr-only">
              {searching
                ? matchCount + companyCount > 0
                  ? `找到 ${matchCount} 位 VTuber${companyCount ? `、${companyCount} 個團體` : ""}`
                  : `找不到符合「${query}」的 VTuber`
                : ""}
            </p>

            {/* 12 px of room at each side and above the first row, 10 px in a dropdown, and 12 px under the last: the spec has none there, but the block that stands behind a row, and the ring of a row that the keys reach, would be cut at the end of the scroll.
                The scroll padding is the same 12 px, so that a row that a key brings into view (`block: "nearest"`) stops that far inside the edge of the list, which leaves its ring and its block whole there too. */}
            <div
              ref={scrollerRef}
              onMouseMove={(event) => {
                pointerAt.current = { x: event.clientX, y: event.clientY };
              }}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-py-3 px-3 pt-3 pb-3 dropdown:pt-2.5"
            >
              {searching && options.length === 0 && (
                <div className="px-4 pb-6 pt-5 text-center">
                  <p className="text-[15px] text-[var(--tl-fg)]">找不到「{query}」</p>
                  {selectedGroup && memberTotalCount > 0 ? (
                    <>
                      <p className="mt-1 text-[12px] text-[var(--tl-muted)]">{groupName}沒有符合的成員。</p>
                      <button type="button" onClick={() => pickGroup(null)} className={`${PILL} mt-3`}>
                        <NumberText text={`在全部團體中搜尋（${memberTotalCount} 位符合）`} />
                      </button>
                    </>
                  ) : (
                    <p className="mt-1 text-[12px] text-[var(--tl-muted)]">試試名字的一部分、頻道的 @handle，或團體名稱。</p>
                  )}
                </div>
              )}
              {/* The rows are 6 px apart, in the list and in each of its sections (`gap-1.5`). `picker-list` and `data-keyed` are what the stylesheet's rule for the tint of a hover reads: no row is tinted while the keys have the cursor. */}
              <div
                id={listId}
                role="listbox"
                aria-label="VTuber"
                data-keyed={keyed ? "" : undefined}
                className="picker-list flex flex-col gap-1.5"
              >
                {sections.map((section) => {
                  const rows = section.options.map((option) => {
                    const index = options.indexOf(option);
                    const shared = {
                      id: optionId(option),
                      selected: isSelected(option),
                      cursor: keyed && index === active,
                      onSelect: () => choose(option),
                      // A pointer that moves over a row takes the cursor there, and takes the ring off: the row has the tint of the hover instead. While the keys have the cursor, a `mousemove` at the place of the last one is no move,
                      // and takes nothing: the cursor stays where the keys put it, and so does the ring.
                      onHover: (event: MouseEvent) => {
                        const last = pointerAt.current;
                        if (keyed && last && last.x === event.clientX && last.y === event.clientY) return;
                        setActiveIndex(index);
                        setKeyed(false);
                      },
                    };
                    if (option.type === "all") {
                      // Only those who are in the list are counted, the live ones as well: the page gives at most three faces however many are live, so the number is read from the statuses and not from them.
                      const liveListed = listed.filter((vtuber) => statuses.get(vtuber.channelId)?.live).length;
                      return (
                        <OptionRow
                          key="all"
                          {...shared}
                          look="all"
                          label={selectedGroup ? `${groupName} 全部成員` : "全部 VTuber"}
                          status={null}
                          secondary={`${selectedGroup ? listed.length : memberTotalCount} 位${liveListed > 0 ? ` · ${liveListed} 位直播中` : ""}`}
                          avatar={liveFaces.length > 0 ? (
                            // The faces of the button, at 26 px, all of them shown whatever the width: the row has the room that the button does not.
                            <span className="flex flex-none items-center" aria-hidden>
                              {liveFaces.slice(0, MAX_FACES).map((face) => <Face key={face.channelId} {...face} size={26} display="flex" />)}
                            </span>
                          ) : (
                            // No margin, unlike the avatars' and the company's box: the 3.5 px round those is the room of a ring, which this disc has none of. With it the disc would take 45 px (38 px and 3.5 px above and below), more
                            // than the row's text column of about 42 px, so the row would be about 3 px higher while nobody is live than when somebody is (the faces are 30 across), and would jump when the last stream ends. Without it the
                            // row is as high either way: its text column, 16 px of padding and its border. That comes to 60.25 px in Chromium and 60.88 px in WebKit, which draws the border at 1.5 px. A VTuber's row is 60 px in both, and
                            // `min-h-[60px]` is the floor of every row. The disc's centre lines up with the avatars' to half a pixel.
                            <span className="grid h-[38px] w-[38px] place-items-center rounded-full bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]" aria-hidden>
                              <Users size={16} strokeWidth={2.4} />
                            </span>
                          )}
                          muted={false}
                        />
                      );
                    }
                    if (option.type === "group") {
                      return (
                        <OptionRow
                          key={`group-${option.group.value}`}
                          {...shared}
                          look="plain"
                          label={option.group.name}
                          status={{ tone: "neutral", text: `團體 · ${option.group.size} 位` }}
                          secondary={null}
                          avatar={(
                            <span className="m-[3.5px] grid h-[38px] w-[38px] place-items-center rounded-xl border-[1.5px] border-[var(--tl-line)] bg-[var(--tl-well)] text-[var(--tl-fg)]" aria-hidden>
                              <Building2 size={16} strokeWidth={2.2} />
                            </span>
                          )}
                          muted={false}
                        />
                      );
                    }
                    const { vtuber } = option;
                    return (
                      <VTuberOption
                        key={vtuber.channelId}
                        {...shared}
                        vtuber={vtuber}
                        status={describeChannelStatus(statuses.get(vtuber.channelId), nowMs)}
                        secondary={searching ? companyOf(vtuber) : null}
                      />
                    );
                  });
                  return section.label ? (
                    <div key={section.key} role="group" aria-label={section.label} className="flex flex-col gap-1.5">
                      {/* The company's sticker (the timeline's, as the rail's days have it), how many, and a line that runs on to the end of the row. A name wider than the list is cut and does not wrap, so that the list
                          never scrolls sideways. The group says its name to a screen reader, so this is for the eye alone. */}
                      <div className="flex items-center gap-2 px-1 pt-2.5 pb-1" aria-hidden>
                        <span className="tl-sticker min-w-0 truncate">{section.label}</span>
                        <NumberText text={`${section.options.length} 位`} className="flex-none text-[12.5px] text-[var(--tl-muted)]" />
                        <span className="h-[1.5px] min-w-3 flex-1 bg-[var(--tl-line)]" />
                      </div>
                      {rows}
                    </div>
                  ) : (
                    <div key={section.key} className="flex flex-col gap-1.5">{rows}</div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
