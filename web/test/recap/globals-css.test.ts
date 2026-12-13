import { describe, expect, it } from "vitest";
import { GLOBALS_CSS, allDeclarationsOf, declarationsOf, selectorsContaining } from "./css";

// The focus ring that globals.css draws in the recap: the one of each surface, the one of the night, and where one of them is left out. These tests
// read the stylesheet as text and render nothing, so they stand apart from the deck's.

describe("the focus ring, in globals.css", () => {
  // jsdom reads no stylesheet, so the rules that put the ring on screen are read as text.
  it("draws the ring of what is in the night 2 px wide and 2 px out, in #F9A8D4", () => {
    expect(declarationsOf(".recap-night :focus-visible")).toBe("outline: 2px solid #F9A8D4; outline-offset: 2px;");
  });

  // Spec §6: 2 px wide and 2 px out, in the colour that the surface it is on gives it (ink on the light ones, white on the dark ones).
  it("draws the ring of what is on a surface 2 px wide and 2 px out, in the surface's own colour", () => {
    expect(declarationsOf(".recap-type :focus-visible")).toBe("outline: 2px solid var(--surface-focus); outline-offset: 2px;");
  });

  // Both rules are as specific as each other and neither is in a layer, so the one that comes later in the file is the one that wins where
  // they meet: in the night, which is inside the page's own `.recap-type`, and has no surface tokens of its own to take a colour from.
  it("lets the night's ring win where the night is inside a surface's, by coming after it in the file", () => {
    const surfaces = GLOBALS_CSS.search(/\.recap-type :focus-visible\s*\{/);
    const night = GLOBALS_CSS.search(/\.recap-night :focus-visible\s*\{/);
    expect(surfaces).toBeGreaterThan(-1);
    expect(night).toBeGreaterThan(surfaces);
  });

  it("draws its own ring 2 px inside its edge, where the fade at the bottom does not cut it off, on every surface", () => {
    // `mask-image` clips an element's outline to its border box, so a ring that is 2 px out never shows while the fade is on. A card's area is on its
    // surface, inside the page's `.recap-type`, and never in the night, so the night has no rule for it.
    expect(declarationsOf(".recap-type [data-overflow]:focus-visible")).toBe("outline-offset: -2px;");
    expect(allDeclarationsOf(".recap-night [data-overflow]:focus-visible")).toEqual([]);
  });

  // The review of Task 15: the dismiss button of a share link (useShareLink) is the site's, and it draws a ring of its own, a box-shadow,
  // when the keyboard focuses it. Inside the night the outline above comes with it, which made two rings. A utility in a layer cannot undo the
  // outline, since the rule above is in none, so the button's own ring goes by its attribute, and the night's outline is the ring that stays.
  // The toast is now outside the night, in its scope, which has the same ring.
  it("draws one ring on the dismiss button of a share link: the night's outline, with none of the button's own", () => {
    expect(declarationsOf(".recap-night [data-share-dismiss]:focus-visible")).toBe("box-shadow: none;");
    expect(declarationsOf(".recap-night-scope [data-share-dismiss]:focus-visible")).toBe("box-shadow: none;");
  });

  it("leaves the rest of the site its ring: nothing outside the night and its scope is told to take one off", () => {
    expect(selectorsContaining("data-share-dismiss")).toEqual([
      ".recap-night [data-share-dismiss]:focus-visible",
      ".recap-night-scope [data-share-dismiss]:focus-visible",
    ]);
  });

  it("draws no ring on the share panel's sheet itself, in the night or in its scope: its buttons and links have theirs", () => {
    expect(declarationsOf(".recap-night .share-sheet:focus-visible")).toBe("outline: none;");
    expect(declarationsOf(".recap-night-scope .share-sheet:focus-visible")).toBe("outline: none;");
    expect(selectorsContaining(".share-sheet:focus-visible")).toEqual([
      ".recap-night .share-sheet:focus-visible",
      ".recap-night-scope .share-sheet:focus-visible",
    ]);
  });

  // The share panel and the copy toast are the site's own, in its dark theme, and sit in the deck's light page: the scope gives them the
  // night's tokens, its type and its colour of text and its ring, and paints nothing.
  it("is the night without its paint, for what the night's tokens and ring are wanted: the share panel and the copy toast", () => {
    const scope = allDeclarationsOf(".recap-night-scope").join(" ");
    expect(scope).toContain("color-scheme: dark;");
    expect(scope).toContain("color: #F8FAFC;");
    expect(scope).toContain("--surface-focus: #F9A8D4;");
    expect(scope).toMatch(/font-family: var\(--font-dm-sans\), "DM Sans", "PingFang TC"/);
    expect(scope).not.toMatch(/background/);
    // The tokens of the dark theme, which the rule of `html.dark` and the night has, are the scope's as well.
    expect(selectorsContaining("recap-night-scope")).toContain(".recap-night-scope");
    expect(allDeclarationsOf(".recap-night-scope").join(" ")).toContain("--bg-surface: #1A1B2E;");
    expect(allDeclarationsOf(".recap-night-scope").join(" ")).toContain("--text-primary: #E8EAF0;");
  });
});
