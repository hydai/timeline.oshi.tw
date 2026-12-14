"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// The three motions of the redrawn cards (spec §10): a number that counts up (CountUp), stamps for the month's 集點卡, day by day, and
// for the year's 集點冊, row by row, and a pop for the highlight's medal and for the year's medals, one after another. The stamp and the pop
// are CSS (globals.css), switched on by the `data-motion` that a card sets from `useMotionPhase`; their start delays are inline
// `animation-delay`s, from `stampDelays`, `bookRowDelays` and `popDelays`.

/** How long the big number takes to count up. */
export const COUNT_UP_MS = 800;
/** How long one stamp takes to land. */
export const STAMP_MS = 180;
/** How long one medal takes to pop. */
export const POP_MS = 400;
/** How long after a medal the next one starts to pop. */
export const POP_STAGGER_MS = 80;

/**
 * What a motion is doing: `still` draws the final state and moves nothing, which is a share image, the reader who asked for less
 * motion, and the server's first draw; `pending` waits for its card to come into view; `play` is moving, or has moved: a card plays once.
 */
export type MotionPhase = "still" | "pending" | "play";

const NO_PREFERENCE = "(prefers-reduced-motion: no-preference)";

function subscribeToSetting(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(NO_PREFERENCE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const settingAllowsMotion = () => typeof window.matchMedia === "function" && window.matchMedia(NO_PREFERENCE).matches;

/**
 * Whether the reader has not asked for less motion. It asks whether `no-preference` matches, and not whether `reduce` does, so a browser
 * that cannot tell, with no matchMedia or no such setting, gets no motion. Subscribed, because the setting can change while the page is
 * open. The server's answer is no, and so is the first draw of a page that came from the server, so that the two match; the draw after
 * it has the real one.
 */
export function useMotionAllowed(): boolean {
  return useSyncExternalStore(subscribeToSetting, settingAllowsMotion, () => false);
}

/** The share of a card that has to be in view before its motion starts (spec §10). */
const IN_VIEW = 0.6;

/** The shares of the element at which the browser reports on it: every 5%, 60% among them, so that a card is seen as it scrolls in. */
const REPORT_AT = Array.from({ length: 21 }, (_, step) => step / 20);

/**
 * Whether enough of what is watched for a card (`watchedFor`) is in view: at least 60% of the element, or a part of it that is at least
 * 60% of the viewport's height. The second is for a card on no page whose body is taller than the area that clips it, which shows less
 * than 60% of itself with the whole card on the screen. Waiting for that share would leave its stamps and its medal at opacity 0 for
 * good, which hides what the card says and not only a motion. The viewport is null where the browser cannot say how tall
 * it is (a frame of another origin), and absent from a report that a stub made by hand: the ratio is all there is then.
 */
function inView(entry: IntersectionObserverEntry): boolean {
  if (entry.intersectionRatio >= IN_VIEW) return true;
  const viewport = entry.rootBounds;
  return viewport != null && entry.intersectionRect.height >= IN_VIEW * viewport.height;
}

/**
 * What is watched for a card: the page that it is on, the deck's section as tall as the screen (RecapDeck), or the card itself where it
 * is on none. A card whose body is taller than its CardContent area shows only as much of itself as the area does, the screen's height
 * less 138 px at most, and on a screen under about 345 px tall, a phone on its side, that is less than 60% of the screen as well as of
 * the card: its stamps and its medal would stay at opacity 0 for good. The page shows whole when it is the one on the screen.
 */
function watchedFor(card: Element): Element {
  return card.closest("section") ?? card;
}

/**
 * The phase of the motions of one card: `still` where `enabled` is false (a share image draws the final state) or where motion is not
 * allowed; else `pending` until the card is in view (`inView` of its page, `watchedFor`: 60% of it, or 60% of the viewport's height),
 * and then `play` for the rest of the page's life, however the card is scrolled afterwards. A browser without IntersectionObserver plays
 * at once. The ref goes on the card's root, and the phase is what the card writes in its `data-motion`.
 */
export function useMotionPhase<T extends Element>(enabled: boolean): [ref: (node: T | null) => void, phase: MotionPhase] {
  const active = useMotionAllowed() && enabled;
  const [node, setNode] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  const watching = typeof IntersectionObserver === "function";

  useEffect(() => {
    if (!active || seen || !watching || node === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(inView)) setSeen(true);
      },
      { threshold: REPORT_AT },
    );
    observer.observe(watchedFor(node));
    // Also what stops the watching once the card has played.
    return () => observer.disconnect();
  }, [active, seen, watching, node]);

  return [setNode, !active ? "still" : seen || !watching ? "play" : "pending"];
}

/** The last stamp of a card starts by this, so that it has landed within the 900 ms of spec §10: 900 less the 180 of a stamp. */
const STAMPS_START_BY_MS = 900 - STAMP_MS;
/** How far apart two stamps start, unless there are so many that the last would start after the time above. */
const STAMP_GAP_MS = 30;

/**
 * When each of `count` stamps starts, in ms: the first at once and the others 30 ms after one another, or closer together when there
 * are more than 25 of them, so that the last starts by 720 ms.
 */
export function stampDelays(count: number): number[] {
  const gap = Math.min(STAMP_GAP_MS, STAMPS_START_BY_MS / (count - 1));
  return Array.from({ length: count }, (_, index) => index * gap);
}

/** How far apart two rows of the year's 集點冊 start to stamp (spec §10). */
export const BOOK_ROW_MS = 60;

/**
 * When each of `rows` rows of the 集點冊 starts to stamp, in ms: the first at once and each 60 ms after the one before, every dot of a row
 * with it. A year that runs to 12/31 has twelve, so the last starts at 660 ms and has landed by 840, within the 900 ms of spec §10; one counted
 * only to an earlier day has fewer, and lands sooner.
 */
export function bookRowDelays(rows: number): number[] {
  return Array.from({ length: rows }, (_, row) => row * BOOK_ROW_MS);
}

/**
 * When each of `count` medals of the year's milestones, or of its badges, starts to pop, in ms: the first at once and each POP_STAGGER_MS after the
 * one before. The medals are a row of three at most, so the last starts at 160 ms and has popped by 560; the badges are ten at most, so the last
 * starts at 720 ms and has popped by 1,120.
 */
export function popDelays(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index * POP_STAGGER_MS);
}

/** Fast at first and slower and slower: 0 at the start, 1 at the end, and 0.875 at the middle. */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}
