// What the card tests share: how a card's text is sized, which colours a redrawn card may write, what no image may use and the guards that hold
// the share images to it, and a browser that has not been asked for less motion. They stood in each of cards-basics, cards-time and the tests of the
// collector's card, and now they stand here, once. This is no test file: it has no `.test.` in its name, and the runner does not collect it.
import { act } from "@testing-library/react";
import { expect, vi } from "vitest";

/** The size in px that an element's `text-[Npx]` class gives its text. */
export const sizeOf = (element: Element) => Number(/text-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)?.[1]);

/** The sizes in px that the classes of an element set for its text: its `text-[Npx]` classes, a variant's too. */
const classSizesOf = (element: Element) =>
  [...(element.getAttribute("class") ?? "").matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)].map((match) => Number(match[1]));

/** The size in px that the style of an element sets for its text, if it sets one. */
const styleSizesOf = (element: HTMLElement) => (element.style.fontSize ? [Number.parseFloat(element.style.fontSize)] : []);

/** Every size in px that a class of an element of the render sets for its text. */
export const sizesIn = (container: HTMLElement) => [...container.querySelectorAll("[class]")].flatMap(classSizesOf);

/** Every size in px that the style of an element of the render sets for its text: the medal's words are sized by its own size, which no class can say. */
export const styleSizesIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[style]")].flatMap(styleSizesOf);

/** A ring utility (`ring-2`, `inset-ring-1`, `focus-visible:ring-white/10`): a box-shadow that does not say so. A word that only has `ring` in it is none. */
export const RING_UTILITY = /(?<=^|[\s:!])(?:inset-)?ring(?=$|[\s!-])/;

/**
 * What no image can have, which snapdom draws as a hole, a block or a box of text (spec §11, §12), and WebKit draws the whole image at low resolution
 * for: a shadow, a ring utility (a shadow too), a backdrop, a blend of colours and a gradient clipped to its text. `background-clip` is how an
 * inline style says `bg-clip-text`. It is read against the look of an element, its classes and its inline style, and it is the one list that the
 * cards, their frames and the guards of the images hold to.
 */
export const NOT_IN_AN_IMAGE = new RegExp(`shadow|${RING_UTILITY.source}|backdrop|mix-blend|bg-clip|background-clip|recap-gradient-text`, "i");

/** What an element says about how it looks, as the markup has it: its classes and its inline style. */
const lookOf = (element: Element) => `${element.getAttribute("class") ?? ""} ${element.getAttribute("style") ?? ""}`;

/** `frame` and every element inside it. */
const elementsOf = (frame: HTMLElement) => [frame, ...frame.querySelectorAll<HTMLElement>("*")];

/** The elements of `frame`, itself among them, that name something an image cannot have in a class or in an inline style, with what they name. */
export const namingWhatAnImageCannotHave = (frame: HTMLElement) =>
  elementsOf(frame).flatMap((element) => {
    const named = NOT_IN_AN_IMAGE.exec(lookOf(element));
    return named ? [`<${element.tagName.toLowerCase()}> names ${named[0]}`] : [];
  });

/**
 * No element of `frame`, itself included, names in a class or in an inline style something that `NOT_IN_AN_IMAGE` holds. `where` names the card and its
 * size, for a failed expectation.
 */
export function expectImageSafe(frame: HTMLElement, where?: string) {
  expect(namingWhatAnImageCannotHave(frame), where).toEqual([]);
}

/**
 * Spec §12: the smallest type of a frame is 10 px, which is 30 px of the image, so `px` is 10. A size is named by a class or by an inline style, and a text
 * is set in the size of the nearest element that names one, so no element of `frame`, itself included, names a smaller size, whether it holds text of its
 * own or only gives its size to what it holds. A frame that names none is one that this guard has not read, and fails.
 */
export function expectNoTextUnder(frame: HTMLElement, px: number, where?: string) {
  const named = elementsOf(frame).flatMap((element) => [...classSizesOf(element), ...styleSizesOf(element)]);
  expect(named.length, where).toBeGreaterThan(0);
  for (const size of named) expect(size, where).toBeGreaterThanOrEqual(px);
}

/**
 * Spec §6: a card has one to three four-point stars, `min` to `max` of them in `card`. The page is where they are counted, since a frame draws the same card
 * with the same stars or fewer (a post has less room to put them round).
 */
export function expectSparkles(card: HTMLElement, min: number, max: number, where?: string) {
  const sparkles = card.querySelectorAll("[data-sparkle]").length;
  expect(sparkles, where).toBeGreaterThanOrEqual(min);
  expect(sparkles, where).toBeLessThanOrEqual(max);
}

/**
 * R15: the colours of a redrawn card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
 * every palette shares (the sticker yellow, the gold, the amber, white), and for shading only, black, white or a fixed colour at a reduced
 * opacity, which the card names in `shading`. Spec §12: no bold, and nothing that `NOT_IN_AN_IMAGE` names.
 *
 * A hex is one of the fixed four, and an `rgb()` is one of them or shading that is named. An `oklch()` or an `hsl()` is no role either, and none of the
 * fixed four is written so: it is shading that is named, or it is found. `where` names the card, its size and its period, for a failed expectation.
 */
export function expectOnlyRolesAndFixedColours(container: HTMLElement, { shading = [], where }: { shading?: string[]; where?: string } = {}) {
  const written = [...container.querySelectorAll("[class], [style]")].map(lookOf).join(" ");
  const hexes = [...written.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toUpperCase());
  for (const hex of hexes) expect(["#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF", "#FFF"], where).toContain(hex);
  const rgbs = [...written.matchAll(/rgba?\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
  for (const rgb of rgbs) expect(["rgb(253,230,138)", "rgb(251,191,36)", "rgb(245,158,11)", "rgb(255,255,255)", ...shading], where).toContain(rgb);
  const others = [...written.matchAll(/(?:oklch|hsla?)\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
  for (const other of others) expect(shading, `${where ?? "the render"}: ${other} is no role, and no shading that the card names`).toContain(other);
  expect(written, where).not.toMatch(/\b(?:bg|text|border|fill|stroke|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/);
  expect(written, where).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)|filter|blur/);
  expect(written, where).not.toMatch(NOT_IN_AN_IMAGE);
}

const NO_PREFERENCE = "(prefers-reduced-motion: no-preference)";

/**
 * A browser that has not been asked for less motion, and a watcher of elements that the test tells what is in view. The globals it stubs are the
 * test's to take off again (`vi.unstubAllGlobals()` after each test).
 */
export function stubBrowser() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === NO_PREFERENCE,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  const watchers: Array<{ watched: Element[]; callback: IntersectionObserverCallback }> = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly watched: Element[] = [];
      constructor(readonly callback: IntersectionObserverCallback) {
        watchers.push(this);
      }
      observe(element: Element) {
        this.watched.push(element);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return {
    /** Puts the whole of every element that is watched in view. */
    seeAll() {
      act(() => {
        for (const watcher of watchers) {
          watcher.callback(
            watcher.watched.map((target) => ({ target, intersectionRatio: 1, isIntersecting: true }) as IntersectionObserverEntry),
            watcher as unknown as IntersectionObserver,
          );
        }
      });
    },
  };
}
