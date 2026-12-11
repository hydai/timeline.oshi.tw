// What the card tests share (R28): how a card's text is sized, which colours a redrawn card may write, and a browser that has not been asked for
// less motion. They stood in each of cards-basics, cards-time and the tests of the collector's card, and now they stand here, once. This is no
// test file: it has no `.test.` in its name, and the runner does not collect it.
import { act } from "@testing-library/react";
import { expect, vi } from "vitest";

/** The size in px that an element's `text-[Npx]` class gives its text. */
export const sizeOf = (element: Element) => Number(/text-\[(\d+(?:\.\d+)?)px\]/.exec(element.className)?.[1]);

/** Every size in px that a class of an element of the render sets for its text. */
export const sizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll("[class]")].flatMap((element) =>
    [...(element.getAttribute("class") ?? "").matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)].map((match) => Number(match[1])),
  );

/** Every size in px that the style of an element of the render sets for its text: the medal's words are sized by its own size, which no class can say. */
export const styleSizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[style]")].flatMap((element) => (element.style.fontSize ? [Number.parseFloat(element.style.fontSize)] : []));

/**
 * R15: the colours of a redrawn card are the roles of the palette, whatever the palette. The only colours it writes itself are the four that
 * every palette shares (the sticker yellow, the gold, the amber, white), and for shading only, black, white or a fixed colour at a reduced
 * opacity, which the card names in `shading`. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
 */
export function expectOnlyRolesAndFixedColours(container: HTMLElement, { shading = [] }: { shading?: string[] } = {}) {
  const written = [...container.querySelectorAll("[class], [style]")].map((element) => `${element.getAttribute("class") ?? ""} ${element.getAttribute("style") ?? ""}`).join(" ");
  const hexes = [...written.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toUpperCase());
  for (const hex of hexes) expect(["#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF", "#FFF"]).toContain(hex);
  const rgbs = [...written.matchAll(/rgba?\([^)]*\)/gi)].map((match) => match[0].replaceAll(/\s+/g, ""));
  for (const rgb of rgbs) expect(["rgb(253,230,138)", "rgb(251,191,36)", "rgb(245,158,11)", "rgb(255,255,255)", ...shading]).toContain(rgb);
  expect(written).not.toMatch(/\b(?:bg|text|border|fill|stroke|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/);
  expect(written).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)|\bshadow|backdrop|mix-blend|bg-clip|recap-gradient-text|text-shadow|filter|blur/);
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
