import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { paletteVars } from "@/app/components/recap/surfaces";
import { SHEET_MEDIA } from "@/app/components/VTuberPicker";
import { checkPalette, contrastRatio, DEFAULT_PALETTE, type Palette } from "@/lib/recap/palette";
import { stripComments } from "../scripts/lib/timeline-font.mjs";
import { BRIGHT, PASTEL, VIVID } from "./fixtures/timeline";
import { allDeclarationsOf, customPropertiesOf, declarationsOf, GLOBALS_CSS, propertyOf, selectorsContaining } from "./recap/css";

// What globals.css makes of a page's look (site redesign §5.2, §5.3 and §7.1): the tokens that the page's root sets for each of the four looks it
// can be in, the rules that paint the page and its panels, and the ring of a focused control. jsdom reads no stylesheet, so these read it as text.

const HOUSE = '.tl-page[data-look="house"]';
const HOUSE_DARK = 'html.dark .tl-page[data-look="house"]';
const VTUBER = '.tl-page[data-look="vtuber"]';
const VTUBER_DARK = 'html.dark .tl-page[data-look="vtuber"]';

describe("the tokens of a look, in globals.css", () => {
  it("sets the house and VTuber tokens, light and dark, as spec §5.2 and §5.3 say", () => {
    expect(customPropertiesOf(HOUSE)).toEqual({
      "--tl-bg": "#F7F5F2",
      "--tl-dots": "#E6E1D9",
      "--tl-fg": "#2A2233",
      "--tl-muted": "#6B6375",
      "--tl-line": "#E6E1D9",
      "--tl-card": "#FFFFFF",
      "--tl-card-shadow": "#E6E1D9",
      "--tl-solid-bg": "#2A2233",
      "--tl-solid-fg": "#FFFFFF",
      "--tl-pink": "#D33086",
      "--tl-count-bg": "#D33086",
      "--tl-count-fg": "#FFFFFF",
      "--tl-bead-ring": "#FFFFFF",
      "--tl-focus": "#2A2233",
    });
    expect(customPropertiesOf(HOUSE_DARK)).toEqual({
      "--tl-bg": "#0B0818",
      "--tl-dots": "rgba(255, 255, 255, 0.07)",
      "--tl-fg": "#FFFFFF",
      "--tl-muted": "rgba(255, 255, 255, 0.72)",
      "--tl-line": "rgba(255, 255, 255, 0.14)",
      "--tl-card": "#1D1A38",
      "--tl-card-shadow": "#0A0818",
      "--tl-solid-bg": "#FFFFFF",
      "--tl-solid-fg": "#1D1A38",
      "--tl-pink": "#F472B6",
      "--tl-count-bg": "#F472B6",
      "--tl-count-fg": "#1D1A38",
      "--tl-bead-ring": "#141130",
      "--tl-focus": "#FFFFFF",
    });
    // The count sticker's two are the VTuber's own: lookVars writes them on the root, since only it knows the route, so no rule of a VTuber's look
    // sets them, light or dark.
    expect(customPropertiesOf(VTUBER)).toEqual({
      "--tl-bg": "var(--recap-light)",
      "--tl-dots": "var(--recap-light-dots)",
      "--tl-fg": "var(--recap-ink)",
      "--tl-muted": "var(--recap-strong)",
      "--tl-line": "var(--recap-line)",
      "--tl-card": "#FFFFFF",
      "--tl-card-shadow": "var(--recap-soft)",
      "--tl-solid-bg": "var(--recap-ink)",
      "--tl-solid-fg": "#FFFFFF",
      "--tl-pink": "#D33086",
      "--tl-bead-ring": "#FFFFFF",
      "--tl-focus": "var(--recap-ink)",
    });
    expect(customPropertiesOf(VTUBER_DARK)).toEqual({
      "--tl-bg": "var(--recap-deep)",
      "--tl-dots": "rgba(255, 255, 255, 0.07)",
      "--tl-fg": "var(--recap-light)",
      "--tl-muted": "var(--recap-soft)",
      "--tl-line": "color-mix(in srgb, var(--recap-soft) 22%, transparent)",
      "--tl-card": "var(--recap-ink)",
      "--tl-card-shadow": "var(--recap-strong)",
      "--tl-solid-bg": "var(--recap-light)",
      "--tl-solid-fg": "var(--recap-ink)",
      "--tl-pink": "#F472B6",
      "--tl-bead-ring": "var(--recap-deep)",
      "--tl-focus": "var(--recap-light)",
    });
  });

  it("keeps the house's count sticker legible on its pink, light and dark", () => {
    const light = customPropertiesOf(HOUSE);
    const dark = customPropertiesOf(HOUSE_DARK);
    expect(contrastRatio(light["--tl-count-fg"]!, light["--tl-count-bg"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark["--tl-count-fg"]!, dark["--tl-count-bg"]!)).toBeGreaterThanOrEqual(4.5);
  });

  // The palette check reads a palette's soft text on #1D1A38, which is the dark card of the home page, because that is where the timeline sets it. It
  // writes the colour by hand, as the card does: nothing but this test holds the two to the same colour.
  it("holds the dark home card to the colour that the palette check reads soft text on", () => {
    const card = customPropertiesOf(HOUSE_DARK)["--tl-card"]!;
    expect(card).toMatch(/^#[0-9A-F]{6}$/i);
    // A palette whose soft is the card's own colour is read on it at 1:1, so the check fails and names the colour it measured against.
    expect(checkPalette({ ...VIVID, soft: card })).toContainEqual(expect.stringMatching(new RegExp(`^soft/${card} `, "i")));
  });
});

describe("the page's paper, in globals.css", () => {
  it("paints the page on its paper and its dots, a screen high at least, as a stacking context of its own", () => {
    expect(propertyOf(".tl-page", "min-height")).toBe("100dvh");
    expect(propertyOf(".tl-page", "position")).toBe("relative");
    expect(propertyOf(".tl-page", "isolation")).toBe("isolate");
    expect(propertyOf(".tl-page", "color")).toBe("var(--tl-fg)");
    expect(propertyOf(".tl-page", "background-color")).toBe("var(--tl-bg)");
    expect(propertyOf(".tl-page", "background-image")).toBe("radial-gradient(circle, var(--tl-dots) 1.5px, transparent 1.6px)");
    expect(propertyOf(".tl-page", "background-size")).toBe("18px 18px");
  });

  // Every page in the house look, which is the home page, a group, a search and a VTuber that the build has no colour for, has the night in dark
  // (TimelinePage). The night stands fixed in front of the paper and covers it, dots and all, so the dots are drawn once more, on a layer over the night.
  // The layer is as tall as the page, so that the dots go by as the page scrolls while the night and its stars stay where they are, and it stands behind
  // everything that is drawn on the page. The night is at -10 (page.test.tsx), and nothing else on the page stands behind what is drawn on it.
  it("draws the paper's dots over the night of the house look in dark, as tall as the page and behind everything that is drawn on it", () => {
    const layer = `${HOUSE_DARK}::before`;
    expect(propertyOf(layer, "content")).toBe('""');
    expect(propertyOf(layer, "position")).toBe("absolute");
    expect(propertyOf(layer, "inset")).toBe("0");
    expect(propertyOf(layer, "background-image")).toBe("radial-gradient(circle, var(--tl-dots) 1.5px, transparent 1.6px)");
    expect(propertyOf(layer, "background-size")).toBe("18px 18px");
    const depth = Number(propertyOf(layer, "z-index"));
    expect(depth, "in front of the night").toBeGreaterThan(-10);
    expect(depth, "behind what is drawn on the page").toBeLessThan(0);
  });

  // A VTuber's look has no night: its dots are on the paper, where nothing covers them, as are the house's in light, so a layer there would draw each
  // dot twice, and white at 7% drawn twice is a brighter dot than a VTuber's page has in dark.
  it("draws the dots over the night in the house look in dark only", () => {
    expect(selectorsContaining("::before").filter((selector) => selector.includes(".tl-page"))).toEqual([`${HOUSE_DARK}::before`]);
  });

  // The night behind the house's page is the recap's, and the recap's rule gives it DM Sans, which nothing on the page draws with. WebKit fetches the file of a web font for any element that is
  // styled with it, a night that is not drawn at all in light included, so the page's rule, which is the more specific of the two, sets the night in the type of the page. The night is in the
  // page's root (page.test.tsx), and the recap's own night, which is in no such root, keeps its DM Sans.
  it("sets the night behind the page in the page's type, and leaves the recap's night in DM Sans", () => {
    expect(propertyOf(".tl-page .recap-night", "font-family")).toBe("inherit");
    expect(propertyOf(".recap-night", "font-family")).toBe('var(--font-dm-sans), "DM Sans", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif');
  });

  it("gives a panel the card's colour, the line's border and the radius of a card", () => {
    expect(declarationsOf(".tl-panel")).toBe("background: var(--tl-card); border: 1.5px solid var(--tl-line); border-radius: 18px;");
  });

  // The body shows when the page is pulled past its end, and it has the gradient of the pages that have no paper of their own. The timeline's page
  // takes the colour of its paper there, and the colour of the night in dark, which the fixed sky behind it is drawn over.
  it("gives the body behind the page the paper's colour, and the night's in dark", () => {
    expect(declarationsOf("body:has(.tl-page)")).toBe("background: #F7F5F2;");
    expect(declarationsOf("html.dark body:has(.tl-page)")).toBe("background: #0B0818;");
  });

  it("keeps the gradient on the body of every page that has no timeline page in it", () => {
    // What the plain body ends up with is the gradient: a later rule for the plain body, which would put the paper under every page, would take it away.
    expect(propertyOf("body", "background")).toMatch(/^linear-gradient\(135deg,/);
    // The paper and the night are the background of the body of a timeline page, and no other rule that names the body sets one.
    const others = selectorsContaining("body").filter((selector) => selector !== "body" && propertyOf(selector, "background") !== undefined);
    expect(others).toEqual(["body:has(.tl-page)", "html.dark body:has(.tl-page)"]);
  });

  it("draws the focus ring in the look's colour", () => {
    expect(declarationsOf(".tl-page :focus-visible")).toBe("outline: 2px solid var(--tl-focus); outline-offset: 2px;");
  });

  // The picker's panel takes the focus by script when it opens on a touch screen (tabindex -1), and it is no control: a ring round the whole sheet is no
  // help to anyone, and the buttons and the search in it have their own.
  it("leaves what a script focuses, and no key reaches, without the ring, so that the picker's sheet is not outlined", () => {
    expect(declarationsOf('.tl-page [tabindex="-1"]:focus-visible')).toBe("outline: none;");
    // It is the more specific of the two rules, so that it wins from wherever it stands in the file.
    expect(GLOBALS_CSS).toContain('.tl-page [tabindex="-1"]:focus-visible');
  });
});

// The cards (site redesign §5.3 and §7.7). A card writes its VTuber's roles on itself, and the class of its kind says which role is its background, its
// border, its shadow, its title and its other text: five custom properties, which `.tl-card` reads. A dark rule names `html.dark` before the class,
// which makes it the more specific of the two, so that it wins from wherever it stands in the file. A percentage is `color-mix(in srgb, X N%, transparent)`.
const CARD_PROPERTIES = ["--card-bg", "--card-border", "--card-shadow", "--card-title", "--card-text"] as const;
/** What a card class sets, from the five values of its table row: background, border, shadow, title and other text. */
const card = (...values: [string, string, string, string, string]) => Object.fromEntries(CARD_PROPERTIES.map((name, at) => [name, values[at]]));
const mix = (role: string, percent: number) => `color-mix(in srgb, var(--recap-${role}) ${percent}%, transparent)`;

describe("the cards, in globals.css", () => {
  it("gives a card the radius, the border and the offset shadow of spec §7.7, from the five properties of its class", () => {
    expect(propertyOf(".tl-card", "background-color")).toBe("var(--card-bg)");
    expect(propertyOf(".tl-card", "border")).toBe("1.5px solid var(--card-border)");
    expect(propertyOf(".tl-card", "border-radius")).toBe("18px");
    expect(propertyOf(".tl-card", "box-shadow")).toBe("4px 4px 0 var(--card-shadow)");
    expect(propertyOf(".tl-card", "color")).toBe("var(--card-text)");
    expect(propertyOf(".tl-card-title", "color")).toBe("var(--card-title)");
    // The class is the colour role of a title and nothing else: it is on the time of a live card, which is no title, so the title's balance is a class of the title (`text-balance`) and no rule here.
    expect(declarationsOf(".tl-card-title")).toBe("color: var(--card-title);");
  });

  it("sets each card's roles, light and dark, as spec §5.3 says", () => {
    // The stream that is on air: the VTuber's own light as the paper, in dark their deep, ringed and shadowed in their base.
    expect(customPropertiesOf(".tl-card-live")).toEqual(card("var(--recap-light)", "var(--recap-line)", "var(--recap-soft)", "var(--recap-ink)", "var(--recap-strong)"));
    expect(customPropertiesOf("html.dark .tl-card-live")).toEqual(
      card("var(--recap-deep)", mix("base", 75), "var(--recap-base)", "var(--recap-light)", "var(--recap-soft)"));

    // A stream that is ahead: white, and in dark the site's own card, or on a VTuber's page the VTuber's ink.
    expect(customPropertiesOf(".tl-card-ahead")).toEqual(card("#FFFFFF", "var(--recap-line)", "var(--recap-soft)", "var(--recap-ink)", "var(--recap-strong)"));
    expect(customPropertiesOf("html.dark .tl-card-ahead")).toEqual(
      card("#1D1A38", mix("base", 60), "var(--recap-deep)", "#F3F1F8", "var(--recap-soft)"));
    expect(customPropertiesOf('html.dark .tl-card-ahead[data-page="vtuber"]')).toEqual(
      card("var(--recap-ink)", mix("soft", 22), "var(--recap-strong)", "var(--recap-light)", "var(--recap-soft)"));

    // A stream that is over takes the page's own tokens in light, which are the VTuber's on their page (the line, the ink and the strong), and has no
    // shadow: a shadow that is clear, so that the lift of a hover has one to move.
    expect(customPropertiesOf(".tl-card-past")).toEqual(card("#FFFFFF", "var(--tl-line)", "transparent", "var(--tl-fg)", "var(--tl-muted)"));
    expect(customPropertiesOf("html.dark .tl-card-past")).toEqual(
      card("#1D1A38", "rgba(255, 255, 255, 0.14)", "transparent", "#FFFFFF", "rgba(255, 255, 255, 0.72)"));
    expect(customPropertiesOf('html.dark .tl-card-past[data-page="vtuber"]')).toEqual(
      card("color-mix(in srgb, var(--recap-deep) 50%, var(--recap-ink))", mix("soft", 16), "transparent", "var(--recap-light)", "var(--recap-soft)"));

    // A milestone: the VTuber's light with dots, in dark their deep with white dots at 7%.
    expect(customPropertiesOf(".tl-card-milestone")).toEqual({
      ...card("var(--recap-light)", "var(--recap-line)", "var(--recap-soft)", "var(--recap-ink)", "var(--recap-strong)"),
      "--card-dots": "var(--recap-light-dots)",
    });
    expect(customPropertiesOf("html.dark .tl-card-milestone")).toEqual({
      ...card("var(--recap-deep)", mix("base", 60), "var(--recap-base)", "var(--recap-light)", "var(--recap-soft)"),
      "--card-dots": "rgba(255, 255, 255, 0.07)",
    });
    expect(propertyOf(".tl-card-milestone", "background-image")).toBe("radial-gradient(circle, var(--card-dots) 1.5px, transparent 1.6px)");
    expect(propertyOf(".tl-card-milestone", "background-size")).toBe("18px 18px");

    // The big card of a VTuber's page: white, with the VTuber's base for its border and the block behind it, and in dark their ink with the same border and block.
    // The spec names only its frame and its button: its title and its other text take the roles of a card on the same ground, ink and strong on white, light and soft on the ink.
    expect(customPropertiesOf(".tl-card-big")).toEqual(card("#FFFFFF", "var(--recap-base)", "var(--recap-base)", "var(--recap-ink)", "var(--recap-strong)"));
    expect(customPropertiesOf("html.dark .tl-card-big")).toEqual(
      card("var(--recap-ink)", "var(--recap-base)", "var(--recap-base)", "var(--recap-light)", "var(--recap-soft)"));
  });

  // The palette check reads the soft text on deep, on ink and on the home page's dark card. The past card of a VTuber's page in dark is on the middle of
  // their deep and their ink, which the check does not read, so this does, for a palette of each route.
  it("keeps the light and soft text of a past card on a VTuber's page legible, for the palette of every route", () => {
    const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    for (const palette of [VIVID, BRIGHT, PASTEL]) {
      const [deep, ink] = [channels(palette.deep), channels(palette.ink)];
      // What `color-mix(in srgb, deep 50%, ink)` gives, as the page shows it: each channel halfway, rounded to a byte.
      const middle = `#${deep.map((value, at) => Math.round((value + ink[at]!) / 2).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
      expect(contrastRatio(palette.light, middle)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.soft, middle)).toBeGreaterThanOrEqual(4.5);
    }
  });

  // The big card has the shape of the recap's banner and not of the small cards: its border is 2 px, its corners 22 px and the block behind it 6 px. A shape is no
  // colour, so it is the same in dark, where only the roles change.
  it("shapes the big card with a 2 px border, a radius of 22 px and a block 6 px behind it, in light and in dark alike", () => {
    expect(propertyOf(".tl-card-big", "border")).toBe("2px solid var(--card-border)");
    expect(propertyOf(".tl-card-big", "border-radius")).toBe("22px");
    expect(propertyOf(".tl-card-big", "box-shadow")).toBe("6px 6px 0 var(--card-shadow)");
    // The three override the card's own rule, which has the same weight, so it comes after it.
    expect(GLOBALS_CSS.indexOf(".tl-card-big {")).toBeGreaterThan(GLOBALS_CSS.indexOf(".tl-card {"));
    expect(allDeclarationsOf("html.dark .tl-card-big").join(" ")).not.toMatch(/(?:^|\s)(?:border|border-radius|box-shadow):/);
    // It is no link and does not lift: nothing that lifts a card is named for it.
    expect(GLOBALS_CSS).not.toMatch(/tl-card-big[^{]*:hover/);
  });

  // The roles of the big card are read off its rules and measured as a palette has them: the title and the text on the fill, in light and in dark, and the words of the
  // button on its fill. The palette checks measure ink and strong on the light, and light and soft on the ink; this reads them on white, which is lighter than the light.
  it("keeps the big card's title, text and button legible, in light and in dark, for the palette of every route", () => {
    /** What a value of a card's property is in a palette: the role of `var(--recap-ink)`, or a hex colour as it is written. */
    const colourIn = (palette: Palette, value: string) => {
      const role = /^var\(--recap-([a-z]+)\)$/.exec(value)?.[1];
      return role ? palette[role as keyof Palette] : value;
    };
    for (const selector of [".tl-card-big", "html.dark .tl-card-big"]) {
      const roles = customPropertiesOf(selector);
      for (const palette of [VIVID, BRIGHT, PASTEL]) {
        const fill = colourIn(palette, roles["--card-bg"]!);
        expect(fill).toMatch(/^#[0-9A-F]{6}$/i);
        expect(contrastRatio(colourIn(palette, roles["--card-title"]!), fill), `${selector} title`).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(colourIn(palette, roles["--card-text"]!), fill), `${selector} text`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const palette of [VIVID, BRIGHT, PASTEL]) {
      // The button in light is white on the ink, and in dark the ink on the light.
      expect(contrastRatio("#FFFFFF", palette.ink)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(palette.ink, palette.light)).toBeGreaterThanOrEqual(7);
    }
  });

  it("lifts a card 2 px on hover where motion is welcome, and keeps its shadow where it was", () => {
    expect(propertyOf(".tl-card-lift:hover", "transform")).toBe("translateY(-2px)");
    // The shadow's y offset grows by the 2 px that the card rises, so that the block behind it does not move.
    expect(propertyOf(".tl-card-lift:hover", "box-shadow")).toBe("4px 6px 0 var(--card-shadow)");
    // Both rules, and the transition, are inside one query, which asks for a pointer that hovers and for a reader who has not asked for less motion.
    // A tap on a phone is no hover, and without the first a tapped card would stay lifted; Tailwind gates its own hover utilities, which the old card
    // had, in the same way. Nothing outside a query lifts a card.
    const queries = [...GLOBALS_CSS.matchAll(/@media([^{]*)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map((match) => ({ text: match[0], condition: match[1]!, body: match[2]! }));
    const lifting = queries.filter(({ body }) => body.includes(".tl-card-lift"));
    expect(lifting).toHaveLength(1);
    expect(lifting[0]!.condition).toMatch(/\(hover: hover\)/);
    expect(lifting[0]!.condition).toMatch(/\(prefers-reduced-motion: no-preference\)/);
    expect(lifting[0]!.condition).toMatch(/\band\b/);
    expect(lifting[0]!.body).toContain(".tl-card-lift:hover");
    expect(lifting[0]!.body).toContain(".tl-card-lift {");
    // What is outside it is the rest of the file, with that one query taken out. Taking out every query would take more: the pattern starts at the `@media` of the `@custom-variant dropdown` line
    // and runs on to the next `{`, so a rule written between that line and `@theme inline {` would be read as part of a query, and be gone from what is left.
    expect(GLOBALS_CSS.replace(lifting[0]!.text, "")).not.toContain(".tl-card-lift");
  });

  it("rings an avatar on a card in the VTuber's base, with a gap of white, or in dark of the card's own colour", () => {
    expect(customPropertiesOf(".tl-card")).toEqual({ "--ring-gap": "#FFFFFF", "--ring-line": "var(--recap-base)" });
    expect(customPropertiesOf("html.dark .tl-card")).toEqual({ "--ring-gap": "var(--card-bg)" });
    // The gap and the line are shadows, which take no room, and the margin is the room that they take: 3.5 px is the gap and the line together.
    expect(propertyOf(".tl-avatar-ring", "box-shadow")).toBe("0 0 0 1.5px var(--ring-gap), 0 0 0 3.5px var(--ring-line)");
    expect(propertyOf(".tl-avatar-ring", "margin")).toBe("3.5px");
    expect(propertyOf(".tl-avatar-ring", "border-radius")).toBe("50%");
  });

  it("rings the medal of a milestone twice: a gap of the avatar ring's colour, then the card's own border", () => {
    expect(propertyOf(".tl-medal", "box-shadow")).toBe("0 0 0 3px var(--ring-gap), 0 0 0 5px var(--card-border)");
  });

  it("sets a thumbnail that a stream has none of on the soft of its VTuber, with white dots and a white ring, in light and in dark alike", () => {
    expect(propertyOf(".tl-thumb-blank", "background-color")).toBe("var(--recap-soft)");
    expect(propertyOf(".tl-thumb-blank", "background-image")).toBe("radial-gradient(circle, color-mix(in srgb, #FFFFFF 45%, transparent) 1.5px, transparent 1.6px)");
    expect(propertyOf(".tl-thumb-blank", "background-size")).toBe("18px 18px");
    // The ring's gap is the tile's own colour, and its line is white. The tile is no card, so that dark's gap for a card does not reach its avatar.
    expect(customPropertiesOf(".tl-thumb-blank")).toEqual({ "--ring-gap": "var(--recap-soft)", "--ring-line": "#FFFFFF" });
    expect(allDeclarationsOf("html.dark .tl-thumb-blank")).toEqual([]);
  });
});

// The rail (site redesign §7.5 and §7.6): the bead on its line, the sticker of a day, and the pill of a button. The line itself is no rule of globals.css:
// it is a bar of utilities in the look's line colour, and timeline-component.test.tsx pins it with the places where it stops. These are the rules that
// globals.css holds.
describe("the rail and its stickers, in globals.css", () => {
  it("makes a bead a disc of 12 px in the base of its VTuber, ringed in the colour that the look gives it", () => {
    expect(propertyOf(".tl-bead", "width")).toBe("12px");
    expect(propertyOf(".tl-bead", "height")).toBe("12px");
    expect(propertyOf(".tl-bead", "border-radius")).toBe("50%");
    expect(propertyOf(".tl-bead", "background-color")).toBe("var(--recap-base)");
    expect(propertyOf(".tl-bead", "box-shadow")).toBe("0 0 0 3px var(--tl-bead-ring)");
  });

  it("makes a sticker a hollow pill tilted 3 degrees to the left, in the colour of a card with the look's line round it", () => {
    expect(propertyOf(".tl-sticker", "background-color")).toBe("var(--tl-card)");
    expect(propertyOf(".tl-sticker", "color")).toBe("var(--tl-fg)");
    expect(propertyOf(".tl-sticker", "border")).toBe("1px solid var(--tl-line)");
    expect(propertyOf(".tl-sticker", "border-radius")).toBe("999px");
    expect(propertyOf(".tl-sticker", "transform")).toBe("rotate(-3deg)");
    expect(propertyOf(".tl-sticker", "white-space")).toBe("nowrap");
    // The border is 1 px and the padding the rest of the 3 px and the 11 px of the design.
    expect(propertyOf(".tl-sticker", "padding")).toBe("2px 10px");
  });

  it("fills today's sticker in the colour of a filled control, border and all", () => {
    expect(propertyOf(".tl-sticker-solid", "background-color")).toBe("var(--tl-solid-bg)");
    expect(propertyOf(".tl-sticker-solid", "color")).toBe("var(--tl-solid-fg)");
    expect(propertyOf(".tl-sticker-solid", "border-color")).toBe("var(--tl-solid-bg)");
    // It comes after the hollow rule that it overrides: the two have the same weight, and the later wins.
    expect(GLOBALS_CSS.indexOf(".tl-sticker-solid {")).toBeGreaterThan(GLOBALS_CSS.indexOf(".tl-sticker {"));
  });

  // A company's name heads its shelf on the recaps' hub as a sticker, and a shelf may be one column wide, which a long name is wider than: that sticker takes a second
  // line. Its Chinese breaks between any two characters, and not only where the page's `keep-all` lets it, which is nowhere inside a run with no space: so the sticker's
  // balance splits it evenly, where `overflow-wrap` broke 「蒼穹工坊」 as three characters over one. A day of the rail is a few characters, and its sticker keeps to one line.
  it("lets a company's sticker take a second line, and the rail's keeps one", () => {
    expect(propertyOf(".tl-sticker.tl-sticker-wrap", "white-space")).toBe("normal");
    expect(propertyOf(".tl-sticker.tl-sticker-wrap", "word-break")).toBe("normal");
    // The two classes are the more specific, and the rule stands after the sticker's own, so the order says so to whoever reads the file.
    expect(GLOBALS_CSS.indexOf(".tl-sticker.tl-sticker-wrap {")).toBeGreaterThan(GLOBALS_CSS.indexOf(".tl-sticker {"));
    expect(propertyOf(".tl-sticker", "white-space")).toBe("nowrap");
  });

  it("keeps a sticker still: no animation and no transition", () => {
    for (const selector of [".tl-sticker", ".tl-sticker-solid", ".tl-bead"]) {
      expect(propertyOf(selector, "animation")).toBeUndefined();
      expect(propertyOf(selector, "transition")).toBeUndefined();
    }
  });
});

// The filter bar (site redesign §7.3) and what opens from it. The bar, the picker's panel and the share menu are panels, and each says what is its own on
// the panel's rule: the radius of the bar, and the block that stands behind each. A control that sits in a panel has the colour of a well.
describe("the filter bar and what opens from it, in globals.css", () => {
  it("rounds a panel to a circle with a modifier of its own, which the theme toggle and the share button both take", () => {
    expect(declarationsOf(".tl-panel.tl-round")).toBe("border-radius: 50%;");
    // It stands after the panel's own rule: the two classes are the more specific, and the order says so to whoever reads the file.
    expect(GLOBALS_CSS.indexOf(".tl-panel.tl-round {")).toBeGreaterThan(GLOBALS_CSS.indexOf(".tl-panel {"));
  });

  it("gives the bar the radius that its room makes concentric, and a line of the card's shadow colour 4 px under it", () => {
    expect(declarationsOf(".tl-panel.tl-bar")).toBe("border-radius: 24px; box-shadow: 0 4px 0 var(--tl-card-shadow);");
  });

  it("gives what floats over the page, the picker's panel and the share menu, the block of a card, 4 px right and down", () => {
    expect(declarationsOf(".tl-panel.tl-pop")).toBe("box-shadow: 4px 4px 0 var(--tl-card-shadow);");
  });

  // The notes of the page, its message boxes and the archive navigator, stand on the page and are no more than a card, so they have the card's block as well. It is the one
  // look under two names, which say where the panel is, and so it is one rule: a second copy of the declarations would be a second place to change it.
  it("gives what stands on the page, the notes and the archive navigator, the same block, from the one rule", () => {
    expect(declarationsOf(".tl-panel.tl-block")).toBe("box-shadow: 4px 4px 0 var(--tl-card-shadow);");
    expect(allDeclarationsOf(".tl-panel.tl-block")).toEqual(allDeclarationsOf(".tl-panel.tl-pop"));
    expect(allDeclarationsOf(".tl-panel.tl-block")).toHaveLength(1);
  });

  it("rounds the picker's panel at its top corners only, on the screens that make it a sheet and no others", () => {
    expect(declarationsOf(".tl-panel.tl-sheet")).toBe("border-radius: 24px 24px 0 0;");
    // The rule is inside the query that the picker asks for its sheet with, word for word: the panel is a sheet where this says so.
    const query = GLOBALS_CSS.match(/@media\s*([^{]*)\{\s*\.tl-panel\.tl-sheet\s*\{/);
    expect(query?.[1]?.trim()).toBe(SHEET_MEDIA);
  });

  it("sets the colour of a control in a panel: the paper in light, and in dark the card with white at 7% over it", () => {
    expect(customPropertiesOf(".tl-page")["--tl-well"]).toBe("var(--tl-bg)");
    expect(customPropertiesOf("html.dark .tl-page")).toEqual({ "--tl-well": "color-mix(in srgb, #FFFFFF 7%, var(--tl-card))" });
  });

  // The text of the page and its quiet text are set on a well, in the button of the picker and under the pointer in its list. In dark the well is the card
  // with white over it, which is lighter than the card that the palette check measures the soft text on, so this reads it.
  it("keeps the plain and the quiet text legible on a well in dark, for the palette of every route", () => {
    const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    for (const palette of [VIVID, BRIGHT, PASTEL]) {
      // What `color-mix(in srgb, #FFFFFF 7%, ink)` gives: each channel 7% of the way to white, rounded to a byte.
      const well = `#${channels(palette.ink).map((value) => Math.round(value * 0.93 + 255 * 0.07).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
      expect(contrastRatio(palette.light, well)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.soft, well)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("rings a face of the picker's button 2 px in the base that it carries, and lays the faces over each other by 8 px", () => {
    expect(declarationsOf(".tl-face")).toBe("border: 2px solid var(--recap-base); border-radius: 50%;");
    expect(declarationsOf(".tl-face + .tl-face")).toBe("margin-left: -8px;");
  });
});

// The bar is sticky, 0.5rem from the top, and covers what scrolls under it. What a key focuses outside it would be put behind it by the page's own scroll, or have its ring cut at the bottom of the
// screen, so such an element keeps the bar's room over it and 8 px under it, and so does the box of the history, which a button scrolls to. jsdom lays out nothing, so this holds the room to the files
// that make the bar: every length of it is read from the class that sets it, and the room is worked out at the sizes of the root's font that a reader who has made the text larger gives it, as the bar is.
describe("the room of the sticky filter bar, in globals.css", () => {
  const source = (file: string) => readFileSync(join(import.meta.dirname, "../app/components", file), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  const THEME = readFileSync(join(import.meta.dirname, "../node_modules/tailwindcss/theme.css"), "utf8");
  /** A step of Tailwind's spacing scale, in rem: `top-2` is two of them. */
  const STEP = Number.parseFloat(THEME.match(/--spacing:\s*([\d.]+)rem/)![1]!);
  /** The width at which `md:` starts, as a media query reads it. */
  const MD = THEME.match(/--breakpoint-md:\s*([\w.]+)/)![1]!;

  /** The classes of the element that has every one of `anchors` among them: the string in quotes round the first place in the file where the first of them stands as a class, and the others with it. */
  const classesWith = (file: string, ...anchors: string[]) => {
    const text = source(file);
    for (let at = text.indexOf(anchors[0]!); at !== -1; at = text.indexOf(anchors[0]!, at + 1)) {
      const classes = text.slice(text.lastIndexOf('"', at) + 1, text.indexOf('"', at)).split(/\s+/);
      if (anchors.every((anchor) => classes.includes(anchor))) return classes;
    }
    throw new Error(`No list of classes in ${file} has ${anchors.join(" and ")} in it`);
  };
  interface Length { rem: number; px: number }
  /** What a size class says, as the rem and the px that it is made of: `h-11` is eleven steps of the scale, and `h-[38px]` says its own pixels. */
  const lengthOf = (classes: string[], utility: string): Length => {
    const value = classes.map((name) => name.match(new RegExp(`^${utility}-(.+)$`))?.[1]).find((found) => found !== undefined);
    if (value === undefined) throw new Error(`No ${utility}- class among ${classes.join(" ")}`);
    const pixels = value.match(/^\[([\d.]+)px\]$/);
    return pixels ? { rem: 0, px: Number(pixels[1]) } : { rem: Number(value) * STEP, px: 0 };
  };
  const px = (length: Length, root: number) => length.rem * root + length.px;

  const BAR = classesWith("CommandBar.tsx", "tl-bar"); // `top-2` and `p-1.5`.
  const ROW = classesWith("CommandBar.tsx", "md:flex-nowrap"); // `flex-wrap`, `gap-1.5`, and one row from `md:` on.
  const TYPES_CELL = classesWith("CommandBar.tsx", "md:order-none"); // The types are the last, and as wide as the bar, on a phone: a row of their own.
  const PICKER = classesWith("VTuberPicker.tsx", "h-11", "[--ring-gap:var(--tl-well)]"); // The well that the picker's button is in: `h-11`.
  const SHARE = classesWith("ShareButton.tsx", "tl-round"); // The share button: `h-11`.
  const WELL = classesWith("TimelineTypeFilter.tsx", "p-[3px]"); // The well of the types, with 3 px round ...
  const TYPE = classesWith("TimelineTypeFilter.tsx", "h-[38px]"); // ... buttons of 38 px.
  const BORDER = Number.parseFloat(propertyOf(".tl-panel", "border")!);
  const UNDER = 8; // What a card keeps under the bar, and what a focused one keeps over the bottom edge of the screen.

  /** The room at a size of the root's font: from the top of the screen to the bottom edge of a bar of `rows` rows, with the line that a browser may draw its panel in at the most, and UNDER more. */
  const room = (rows: 1 | 2, root: number) => {
    const first = Math.max(px(lengthOf(PICKER, "h"), root), px(lengthOf(SHARE, "h"), root));
    const types = 2 * px(lengthOf(WELL, "p"), root) + px(lengthOf(TYPE, "h"), root);
    const height = rows === 2 ? first + px(lengthOf(ROW, "gap"), root) + types : Math.max(first, types);
    return px(lengthOf(BAR, "top"), root) + 2 * BORDER + 2 * px(lengthOf(BAR, "p"), root) + height + UNDER;
  };

  /** What a length that is written with calc(), max() and min() of rem and px comes to in px at a size of the root's font: the forms that the room is written in. */
  const evaluate = (expression: string, root: number) => {
    const tokens = expression.match(/calc|max|min|[\d.]+(?:rem|px)?|[-+*/(),]/g) ?? [];
    let at = 0;
    const list = (): number[] => {
      const values = [sum()];
      while (tokens[at] === ",") { at++; values.push(sum()); }
      return values;
    };
    const factor = (): number => {
      const token = tokens[at++]!;
      if (token === "calc" || token === "(") {
        if (token === "calc") at++; // The bracket after it.
        const value = sum();
        at++; // The bracket that closes.
        return value;
      }
      if (token === "max" || token === "min") {
        at++;
        const values = list();
        at++;
        return Math[token](...values);
      }
      const unit = token.match(/rem$|px$/)?.[0];
      return Number.parseFloat(token) * (unit === "rem" ? root : 1);
    };
    const product = (): number => {
      let value = factor();
      while (tokens[at] === "*" || tokens[at] === "/") value = tokens[at++] === "*" ? value * factor() : value / factor();
      return value;
    };
    function sum(): number {
      let value = product();
      while (tokens[at] === "+" || tokens[at] === "-") value = tokens[at++] === "+" ? value + product() : value - product();
      return value;
    }
    return sum();
  };

  const ROOMS = allDeclarationsOf(".tl-page").flatMap((declarations) => [...declarations.matchAll(/--tl-bar-room:\s*([^;]+);/g)].map(([, value]) => value!.trim()));

  it("reads the lengths that it works the room out of the way a browser does", () => {
    expect(evaluate("calc(0.5rem + 3px)", 20)).toBe(13);
    expect(evaluate("calc(1rem + max(2.75rem, 44px) + 8px)", 12)).toBe(12 + 44 + 8);
    expect(evaluate("calc(1rem + max(2.75rem, 44px) + 8px)", 20)).toBe(20 + 55 + 8);
    expect(evaluate("calc(2 * (1rem - 4px))", 16)).toBe(24);
  });

  it("keeps no padding on the root, and gives what a key focuses outside the bar the bar's room over it and 8 px under it", () => {
    // A padding on the root would be in the way of the bar's own controls, which stand in the padded zone: the focus that comes back to one of them would scroll the page away from under the bar. The one scroll
    // padding of the stylesheet is the picker's row of chips, a box that scrolls sideways by itself and keeps a chip that is brought into view clear of its fade: nothing that the page scrolls has one.
    const padded = [...GLOBALS_CSS.matchAll(/([^{}]+)\{[^{}]*scroll-padding[^{}]*\}/g)].map(([, head]) => head!.replace(/\s+/g, " ").trim());
    expect(padded).toEqual([".picker-chips"]);
    expect(declarationsOf(".tl-page :focus-visible:not(.tl-bar *)")).toBe(`scroll-margin-top: var(--tl-bar-room); scroll-margin-bottom: ${UNDER}px;`);
    // That rule is the one margin of the stylesheet; the marker of a filter change and the box of the history have theirs as classes, in TimelinePage.
    expect(GLOBALS_CSS.match(/scroll-margin[\w-]*:/g)).toEqual(["scroll-margin-top:", "scroll-margin-bottom:"]);
  });

  it("makes the room of a phone the bar's two rows and of the wide screen its one row, with 8 px more, at every size of the root's font", () => {
    // The sizes stand on what the files say: the bar rests at `top-2`, its panel has `p-1.5` and a line of 1.5 px round its rows, which are `gap-1.5` apart, and a phone gives the types a row of their own.
    expect(BORDER).toBe(1.5);
    expect(ROW).toContain("flex-wrap");
    expect(TYPES_CELL).toEqual(expect.arrayContaining(["order-last", "w-full"]));
    expect(ROOMS).toHaveLength(2);
    const [phone, wide] = ROOMS as [string, string];
    expect(evaluate(phone, 16)).toBe(125);
    expect(evaluate(wide, 16)).toBe(75);
    // At 12 px the 44 px of the types is higher than the 2.75rem of the picker's button and the share button, and at 16 px and over it is the other way round: the one row is the higher of them.
    for (const root of [12, 16, 20, 24]) {
      expect(evaluate(phone, root), `a phone at ${root} px`).toBeCloseTo(room(2, root), 9);
      expect(evaluate(wide, root), `a wide screen at ${root} px`).toBeCloseTo(room(1, root), 9);
    }
  });

  it("changes the room where the bar's rows become one, at the width that CommandBar's `md:` is", () => {
    expect(ROW).toContain("md:flex-nowrap");
    expect(MD).toBe("48rem");
    const queries = [...GLOBALS_CSS.matchAll(/@media\s*([^{]*)\{\s*\.tl-page\s*\{([^{}]*)\}/g)]
      .filter(([, , body]) => body!.includes("--tl-bar-room"))
      .map(([, query, body]) => [query!.trim(), body!.replace(/\s+/g, " ").trim()]);
    expect(queries).toEqual([[`(min-width: ${MD})`, `--tl-bar-room: ${ROOMS[1]};`]]);
  });
});

// The holo frame of a VTuber's page (site redesign §9.1 and §9.5): the frame of the picture on the name card, and of the small card on the link to the recap. The gradient is
// fixed, the same for every VTuber, which is why it is written out here and takes none of the roles of a palette.
describe("the holo frame, in globals.css", () => {
  it("is the fixed gradient of five stops at 140 degrees, light and dark alike", () => {
    expect(propertyOf(".tl-holo", "background")).toBe("linear-gradient(140deg, #C4B5FD 0%, #A5F3FC 28%, #FBCFE8 52%, #FDE68A 74%, #C4B5FD 100%)");
    expect(allDeclarationsOf("html.dark .tl-holo")).toEqual([]);
  });

  it("is a gradient and nothing else: no role of the palette, and no shadow on the element that has it", () => {
    expect(declarationsOf(".tl-holo")).not.toMatch(/--recap|--tl-|shadow/);
  });
});

// The recap banner of the home page (site redesign §8.5): the paper of the default pink palette, which it writes on itself as `--recap-*` (paletteVars of DEFAULT_PALETTE), in light,
// and in dark that palette's deep. `.tl-banner` makes of the roles the seven tokens that its block, its text, its label, its link and its close button read, and the
// rules of the faces on it are `.tl-banner-face`'s. The banner always has the default palette, so that is the one whose contrast is measured.
describe("the recap banner, in globals.css", () => {
  const BANNER = ".tl-banner";
  const BANNER_DARK = "html.dark .tl-banner";

  it("gives the block the radius of 22 px, a block 6 px behind it, and the dots of a paper, from the colours of its tokens", () => {
    expect(propertyOf(BANNER, "border-radius")).toBe("22px");
    expect(propertyOf(BANNER, "box-shadow")).toBe("6px 6px 0 var(--banner-shadow)");
    expect(propertyOf(BANNER, "background-color")).toBe("var(--banner-bg)");
    expect(propertyOf(BANNER, "background-image")).toBe("radial-gradient(circle, var(--banner-dots) 1.5px, transparent 1.6px)");
    expect(propertyOf(BANNER, "background-size")).toBe("18px 18px");
    expect(propertyOf(BANNER, "color")).toBe("var(--banner-fg)");
    // A shape is no colour, so it is the same in dark, where only the roles change.
    expect(allDeclarationsOf(BANNER_DARK).join(" ")).not.toMatch(/(?:^|\s)(?:border-radius|box-shadow|background-image|background-size|background-color|color):/);
  });

  it("sets its tokens from the roles, as spec §8.5 says: in light the light with a soft block and an ink button, in dark the deep with a strong block and a light button", () => {
    expect(customPropertiesOf(BANNER)).toEqual({
      "--banner-bg": "var(--recap-light)",
      "--banner-dots": "var(--recap-light-dots)",
      "--banner-shadow": "var(--recap-soft)",
      "--banner-fg": "var(--recap-ink)",
      "--banner-label": "var(--recap-strong)",
      "--banner-button-bg": "var(--recap-ink)",
      "--banner-button-fg": "#FFFFFF",
    });
    expect(customPropertiesOf(BANNER_DARK)).toEqual({
      "--banner-bg": "var(--recap-deep)",
      "--banner-dots": "rgba(255, 255, 255, 0.07)",
      "--banner-shadow": "var(--recap-strong)",
      "--banner-fg": "var(--recap-light)",
      "--banner-label": "var(--recap-soft)",
      "--banner-button-bg": "var(--recap-light)",
      "--banner-button-fg": "var(--recap-ink)",
    });
    // The dark rule names html.dark before the class, which makes it the more specific of the two, so that it wins from wherever it stands in the file.
    expect(GLOBALS_CSS).toContain("html.dark .tl-banner {");
  });

  // What the banner's text is read on is the paper and its dots, both of them, since a letter lies over both. The dots of a light paper are the middle of the light and the soft
  // (`--recap-light-dots`), and those of a dark one are white at 7% over the deep, which is as the page shows them.
  it("keeps its headline, its description, its label, its link and its close button legible on the paper and on its dots, in light and in dark", () => {
    const vars = paletteVars(DEFAULT_PALETTE) as Record<string, string>;
    /** What a token is in the palette: a role as it is, white or a colour that is written out as it is, and an `rgba` of white laid over `under` as the page shows it. */
    const colour = (value: string, under?: string): string => {
      const role = /^var\((--recap-[a-z-]+)\)$/.exec(value)?.[1];
      if (role) return vars[role]!;
      const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
      if (!rgba) return value;
      const alpha = Number(rgba[4]);
      const over = [rgba[1], rgba[2], rgba[3]].map(Number);
      const base = [1, 3, 5].map((at) => Number.parseInt(under!.slice(at, at + 2), 16));
      return `#${over.map((channel, at) => Math.round(channel * alpha + base[at]! * (1 - alpha)).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
    };
    for (const selector of [BANNER, BANNER_DARK]) {
      const tokens = customPropertiesOf(selector);
      const paper = colour(tokens["--banner-bg"]!);
      const dots = colour(tokens["--banner-dots"]!, paper);
      for (const ground of [paper, dots]) {
        expect(ground).toMatch(/^#[0-9A-F]{6}$/);
        // The headline and the description are the block's text colour: 7 and more, as the palette's own checks hold the ink to its light and the light to its deep.
        expect(contrastRatio(colour(tokens["--banner-fg"]!), ground), `${selector} text on ${ground}`).toBeGreaterThanOrEqual(7);
        // The label is small text in a quieter colour: the strong on the light, the soft on the deep.
        expect(contrastRatio(colour(tokens["--banner-label"]!), ground), `${selector} label on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
      // The link's words on its own fill, and the close button's cross, which is the block's text colour, on the paper.
      expect(contrastRatio(colour(tokens["--banner-button-fg"]!), colour(tokens["--banner-button-bg"]!)), `${selector} link`).toBeGreaterThanOrEqual(7);
    }
  });

  it("draws a face as a card of 62 by 80 px in the base of its VTuber with the dots of the base, a block of their strong colour 4 px behind it, and a bar at its foot", () => {
    expect(propertyOf(".tl-banner-face", "background-color")).toBe("var(--recap-base)");
    expect(propertyOf(".tl-banner-face", "background-image")).toBe("radial-gradient(circle, var(--recap-base-dots) 1.5px, transparent 1.6px)");
    expect(propertyOf(".tl-banner-face", "background-size")).toBe("18px 18px");
    expect(propertyOf(".tl-banner-face", "border-radius")).toBe("12px");
    expect(propertyOf(".tl-banner-face", "box-shadow")).toBe("4px 4px 0 var(--recap-strong)");
    expect(propertyOf(".tl-banner-face", "width")).toBe("62px");
    expect(propertyOf(".tl-banner-face", "height")).toBe("80px");
    expect(propertyOf(".tl-banner-face", "padding")).toBe("5px");
    // The bar is drawn in CSS, so it is no element: 30 by 6 px, 4 px under the picture, in the colour that goes on the base at 85%.
    expect(propertyOf(".tl-banner-face::after", "content")).toBe('""');
    expect(propertyOf(".tl-banner-face::after", "width")).toBe("30px");
    expect(propertyOf(".tl-banner-face::after", "height")).toBe("6px");
    expect(propertyOf(".tl-banner-face::after", "margin-top")).toBe("4px");
    expect(propertyOf(".tl-banner-face::after", "border-radius")).toBe("3px");
    expect(propertyOf(".tl-banner-face::after", "background-color")).toBe("color-mix(in srgb, var(--recap-on-base) 85%, transparent)");
    // A face is the same in dark: the base of a VTuber is a shape, and it stands on the deep of the banner as it stands on the light.
    expect(allDeclarationsOf("html.dark .tl-banner-face")).toEqual([]);
  });
});

// The pill button (site redesign §7.9): the look of the button in a note or under history, and of 「看之後的 N 場」, which is where the pill stood before. The
// mockup draws it as a white pill with a thin line, 44 px high, its words at 14 px, and a chevron after them where it has one.
describe("the pill button, in globals.css", () => {
  it("is the card's colour with the look's line round it, the page's ink at 14 px, at least 44 px high, and a full round", () => {
    expect(declarationsOf(".tl-pill-button")).toBe(
      "display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; background-color: var(--tl-card); "
      + "border: 1.5px solid var(--tl-line); border-radius: 999px; color: var(--tl-fg); font-size: 14px;",
    );
    // One rule for one look: the pill that stood here has no rule of its own, and nothing asks for it.
    expect(allDeclarationsOf(".tl-pill")).toEqual([]);
    expect(GLOBALS_CSS).not.toMatch(/\.tl-pill(?![\w-])/);
  });

  it("leaves its padding to the button, so that a button that needs less room can ask for it", () => {
    // The rule is in no layer, so a padding in it could not be changed by a utility beside it.
    expect(propertyOf(".tl-pill-button", "padding")).toBeUndefined();
    expect(propertyOf(".tl-pill-button", "width")).toBeUndefined();
  });

  it("tints under a pointer that hovers, with the page's ink at 6% of the card, and has no fade", () => {
    expect(propertyOf(".tl-pill-button:not(:disabled):hover", "box-shadow")).toBe("inset 0 0 0 999px color-mix(in srgb, var(--tl-fg) 6%, transparent)");
    // The tint is inside the query of a pointer that hovers, as a Tailwind hover utility is: a tap on a phone is no hover and would leave the button tinted. It is a tint over
    // the card, and not another colour for the button, so that the button is the card's colour where there is no pointer, and over the paper as well as over a panel.
    const queries = [...GLOBALS_CSS.matchAll(/@media([^{]*)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map((match) => ({ text: match[0], condition: match[1]!, body: match[2]! }));
    const tinting = queries.filter(({ body }) => body.includes(".tl-pill-button"));
    expect(tinting).toHaveLength(1);
    expect(tinting[0]!.condition.trim()).toBe("(hover: hover)");
    // Only that query is taken out, as in the card's lift above: every query would take the `@theme inline` block with it, and what is written in front of it.
    const outside = GLOBALS_CSS.replace(tinting[0]!.text, "");
    expect(outside).not.toMatch(/\.tl-pill-button[^{]*:hover/);
    // Nothing fades: `transition-colors` would take the outline's colour with it, and the ring of a focused control would fade in.
    expect(propertyOf(".tl-pill-button", "transition")).toBeUndefined();
    expect(propertyOf(".tl-pill-button:not(:disabled):hover", "transition")).toBeUndefined();
  });

  // A disabled button is no dimmer in its words than an enabled one: it has the quiet colour of the page on the colour of a well, which are legible together (the next
  // test measures them), and no opacity, which would take the words below 4.5:1 on the light paper.
  it("shows a disabled one in the quiet colour on a well, with no opacity", () => {
    expect(declarationsOf(".tl-pill-button:disabled")).toBe("background-color: var(--tl-well); color: var(--tl-muted);");
    expect(allDeclarationsOf(".tl-pill-button:disabled").join(" ")).not.toContain("opacity");
  });
});

// The picker's panel (picker redesign §5.1 to §5.6): its scrim, its paper, the focus of its search and its chips. What the components say of them is layout, in classes (controls.test.tsx), since a rule in no layer beats
// a utility on the same element, and these are the rules. A rule in a query is read on its own, as the helpers of this file read it, so the query that holds it is read by the helper below.
const DROPDOWN_MEDIA = /@custom-variant\s+dropdown\s*\(@media\s+([^;]*)\)\s*;/.exec(GLOBALS_CSS)?.[1]?.trim();
const PRESSED_CHIP = '.picker-chip[aria-pressed="true"]';
const PRESSED_COUNT = `${PRESSED_CHIP} .picker-chip-count`;
/** The one rule for a hover on a row of the list: for a list that is not `data-keyed`, which is what VTuberPicker sets while the keys have the cursor. */
const ROW_HOVER = ".tl-page .picker-list:not([data-keyed]) .picker-row:hover";

/** The conditions of the `@media` blocks that hold a rule for exactly `selector`, in the order of the file: none for a rule that no query holds. */
function queriesHolding(selector: string): string[] {
  const named = new RegExp(`(?:^|[{};\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`);
  return [...GLOBALS_CSS.matchAll(/@media([^{]*)\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
    .filter(([, , body]) => named.test(body!))
    .map(([, condition]) => condition!.replace(/\s+/g, " ").trim());
}

describe("the picker's panel, in globals.css", () => {
  const channelsOf = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

  // The scrim is for the sheet only, and it is the ink of the look and not black, so that the paper behind it is dimmed and not turned grey. A dropdown has none.
  it("covers the page behind the sheet in the look's ink, lighter in light than in dark", () => {
    expect(declarationsOf(".picker-scrim")).toBe("background: rgba(42, 34, 51, 0.42);");
    expect(declarationsOf("html.dark .picker-scrim")).toBe("background: rgba(4, 2, 12, 0.62);");
    const parts = (selector: string) => /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(propertyOf(selector, "background") ?? "")!.slice(1).map(Number);
    // The light one is the house's ink, `--tl-fg`, which is what makes it the ink of the look, and it covers less than the dark one does.
    expect(parts(".picker-scrim").slice(0, 3)).toEqual(channelsOf(customPropertiesOf(HOUSE)["--tl-fg"]!));
    expect(parts(".picker-scrim")[3]!).toBeLessThan(parts("html.dark .picker-scrim")[3]!);
    // The dark rule names `html.dark` before the class, which makes it the more specific of the two, so that it wins from wherever it stands in the file.
    expect(GLOBALS_CSS).toContain("html.dark .picker-scrim {");
  });

  // The panel's own rule gives it the card's colour in one `background`, at one class. The picker's is the more specific of the two (two classes), so it wins from wherever it stands, and it is the paper.
  it("lays the picker's panel on the page's paper and dots", () => {
    const panel = ".tl-panel.picker-panel";
    expect(propertyOf(panel, "background-color")).toBe("var(--tl-bg)");
    expect(propertyOf(panel, "background-image")).toBe(propertyOf(".tl-page", "background-image"));
    expect(propertyOf(panel, "background-size")).toBe(propertyOf(".tl-page", "background-size"));
    // The border, the radius and the block are the panel's own, and this rule leaves them.
    expect(declarationsOf(panel).split(";").filter((declaration) => declaration.trim() !== "")).toHaveLength(3);
  });

  // A search that has the focus is drawn with its border in the ring's colour and no ring to be seen: on a desktop it has the focus at once, and a ring round it would always be there. The two rules are `.tl-page`,
  // the field's class and a pseudo-class (0,3,0), which is over the page's ring (0,2,0); the border's utility is in a layer, which a rule in none beats. The ring is made transparent and not taken away with `none`:
  // where the forced colours of Windows are on, the colour of the border is overridden and says nothing of the focus, and a transparent outline is drawn there in the system's colour.
  it("marks a focused search with its border in the ring's colour, and no ring", () => {
    expect(declarationsOf(".tl-page .picker-search:focus")).toBe("border-color: var(--tl-focus);");
    expect(declarationsOf(".tl-page .picker-search:focus-visible")).toBe("outline: 2px solid transparent;");
  });

  it("draws a chip as a white pill with the look's line, filled when pressed, 34 px in a dropdown and 44 px for a finger", () => {
    const [base, dropdown, coarse, ...more] = allDeclarationsOf(".picker-chip");
    expect(base).toBe(
      "height: 44px; padding: 0 14px; border: 1.5px solid var(--tl-line); border-radius: 999px; background-color: var(--tl-card); color: var(--tl-fg); font-size: 14px;",
    );
    // The pressed chip is the look's filled control, border and all.
    expect(declarationsOf(PRESSED_CHIP)).toBe("border-color: var(--tl-solid-bg); background-color: var(--tl-solid-bg); color: var(--tl-solid-fg);");

    // The sizes are one rule each, in the query that says when: 34 px where the panel is a dropdown, and 44 px again there for a finger. The `dropdown:` variant's query is the one that the file's
    // first lines write, and a rule of the dropdown is written with it word for word.
    expect(DROPDOWN_MEDIA).toBe("(min-width: 640px) and (min-height: 560px)");
    expect(dropdown).toBe("height: 34px; padding: 0 12px; font-size: 13.5px;");
    expect(coarse).toBe("height: 44px;");
    expect(more).toEqual([]);
    expect(queriesHolding(".picker-chip")).toEqual([DROPDOWN_MEDIA, `${DROPDOWN_MEDIA} and (pointer: coarse)`]);
    // A chip is no more than a pill: it asks for no transition, so that a ring of focus is not faded in by one, and the page's ring is the one it has.
    expect(allDeclarationsOf(".picker-chip").join(" ")).not.toMatch(/transition|outline/);
  });

  // Under a pointer that hovers (a tap is no hover) a chip takes the pill button's tint, ink at 6% over its colour, as an inset shadow, with no transition. What is under the tint is the chip's own
  // colour, the card's or the fill of a chosen one, where the filled control's ink is the tint's own colour and no change is to be seen.
  it("tints a chip under a pointer that hovers, as the page's pill is, and has no fade", () => {
    expect(propertyOf(".picker-chip:hover", "box-shadow")).toBe("inset 0 0 0 999px color-mix(in srgb, var(--tl-fg) 6%, transparent)");
    expect(propertyOf(".picker-chip:hover", "box-shadow")).toBe(propertyOf(".tl-pill-button:not(:disabled):hover", "box-shadow"));
    expect(declarationsOf(".picker-chip:hover")).not.toMatch(/transition/);
    // The one rule for a hover on a chip is inside the query of a pointer that hovers: a tap on a phone would leave the chip tinted.
    expect(GLOBALS_CSS.match(/\.picker-chip[^{]*:hover/g)).toHaveLength(1);
    expect(queriesHolding(".picker-chip:hover")).toEqual(["(hover: hover)"]);
  });

  // The count is Nunito's (`tl-num`, which the component says) and one pixel under the name: 13 px on a phone and 12.5 px in a dropdown, from `1em`, which is the chip's own size there. It is quiet on the
  // card, and on a chosen chip it is the filled control's words at 72%. Those words are on the filled control's own colour there, and the count of a chip is small text, which needs 4.5:1 on it, in each of
  // the four looks and for the palette of every route: the share is read from the rule and laid over the fill as the page shows it. If a palette is short of 4.5:1, the share is raised, and not the test lowered.
  it("sets the chip's count 1 px under its name, quiet, and legible on a pressed chip", () => {
    expect(declarationsOf(".picker-chip-count")).toBe("color: var(--tl-muted); font-size: calc(1em - 1px);");
    expect(declarationsOf(PRESSED_COUNT)).toBe("color: color-mix(in srgb, var(--tl-solid-fg) 72%, transparent);");

    const share = Number(/color-mix\(in srgb, var\(--tl-solid-fg\) (\d+)%, transparent\)/.exec(propertyOf(PRESSED_COUNT, "color") ?? "")?.[1]);
    expect(share).toBeGreaterThan(0);
    /** What a token of a look is in a palette: the role of `var(--recap-ink)`, or a hex colour as it is written. */
    const colourIn = (palette: Palette, value: string) => {
      const role = /^var\(--recap-([a-z]+)\)$/.exec(value)?.[1];
      return role ? palette[role as keyof Palette] as string : value;
    };
    for (const [name, selector] of [["the house, in light", HOUSE], ["the house, in dark", HOUSE_DARK], ["a VTuber, in light", VTUBER], ["a VTuber, in dark", VTUBER_DARK]] as const) {
      const tokens = customPropertiesOf(selector);
      for (const palette of [VIVID, BRIGHT, PASTEL]) {
        const fill = colourIn(palette, tokens["--tl-solid-bg"]!);
        const words = colourIn(palette, tokens["--tl-solid-fg"]!);
        expect(fill, `${name} fill`).toMatch(/^#[0-9A-F]{6}$/i);
        // Each channel is `share` percent of the way from the fill to the words, rounded to a byte.
        const count = `#${channelsOf(fill).map((value, at) => Math.round(value + (channelsOf(words)[at]! - value) * (share / 100)).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
        expect(contrastRatio(count, fill), `${name} on the palette of the ${palette.route} route: the count of a pressed chip`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  // The sheet's row of chips is the one that scrolls, and it fades at the right, where there is more to see. The fade is on whatever the row's position, so the last chip has to stand clear of it at the end
  // of the scroll: 16 px from the fade, as the first chip is 16 px from the left edge. After the last chip comes a spacer of 40 px, and the row's own gap of 8 px is before it, which makes the 48 px that are
  // the 16 px and the fade's 32. A dropdown wraps, where a spacer could take a line to itself and a fade would cut a chip: both are for the sheet's query.
  it("fades the end of the chips' row on a phone, and leaves the last chip clear of the fade", () => {
    expect(queriesHolding(".picker-chips")).toEqual([SHEET_MEDIA]);
    expect(queriesHolding(".picker-chips::after")).toEqual([SHEET_MEDIA]);
    expect(declarationsOf(".picker-chips")).toBe(
      "mask-image: linear-gradient(to right, #000 calc(100% - 32px), transparent); scroll-padding-inline: 16px 48px; scrollbar-width: none;",
    );
    expect(declarationsOf(".picker-chips::after")).toBe('content: ""; flex: none; width: 40px;');

    // The numbers hold together: a chip that a script brings into view lands 16 px from the left edge and 48 px from the right, where the fade ends, and the last chip at the end of the scroll stands there too.
    const fade = Number(/calc\(100% - (\d+)px\)/.exec(propertyOf(".picker-chips", "mask-image") ?? "")?.[1]);
    const [start, end] = (propertyOf(".picker-chips", "scroll-padding-inline") ?? "").split(" ").map((length) => Number.parseFloat(length));
    const spacer = Number.parseFloat(propertyOf(".picker-chips::after", "width") ?? "");
    const GAP = 8; // `gap-2` of the row, which controls.test.tsx holds.
    expect(end).toBe(start! + fade);
    expect(spacer + GAP).toBe(end);
  });

  // A desktop window that is narrower than 640 px, or shorter than 560 px, is a sheet, and draws the classic scrollbar under a row that scrolls: a track 15 px high of grey, under white chips. The fade already says that the row goes
  // on, and a chip is still reached with a shift-wheel, a trackpad, Tab (which scrolls the chip that it focuses into view) and the search, so the sheet hides the bar. `scrollbar-width` is the standard property; the
  // `::-webkit-scrollbar` rule is for Chrome before 121 and Safari before 18.2, which do not read it. A dropdown wraps its chips and has no bar to hide: both rules are for the sheet's query and for no other.
  it("hides the scrollbar of the chips' row where it scrolls, which is the sheet, and in no other layout", () => {
    expect(propertyOf(".picker-chips", "scrollbar-width")).toBe("none");
    expect(declarationsOf(".picker-chips::-webkit-scrollbar")).toBe("display: none;");
    expect(queriesHolding(".picker-chips")).toEqual([SHEET_MEDIA]);
    expect(queriesHolding(".picker-chips::-webkit-scrollbar")).toEqual([SHEET_MEDIA]);
    // The one rule that the file has for each selector is the one that the query holds, so neither is written for any other layout: the dropdown, where the chips wrap, has neither.
    expect(allDeclarationsOf(".picker-chips")).toHaveLength(1);
    expect(allDeclarationsOf(".picker-chips::-webkit-scrollbar")).toHaveLength(1);
  });
});

// The rows of the picker's list (picker redesign §5.7 to §5.9): cards, which read the card's five roles as the cards of the timeline do. A VTuber who is live is `.tl-card-live`, in their own colours; everybody else, and the
// company that a search finds, is `.tl-card-plain`, in the colours of the page; and the first row has the card's block besides (`.tl-card-raised`). What the component says of them is layout and these names (controls.test.tsx).
describe("the rows of the picker's list, in globals.css", () => {
  // A row is a smaller card than the timeline's, and the one rule says how: two classes are the more specific of the two, so that it wins over `.tl-card`'s 18 px and 4 px from wherever it stands in the file. The gap of
  // the ring of its avatar is the colour of the card, which the rule says on the row itself and not in a utility. In dark `html.dark .tl-card` says the same gap, and the two agree.
  it("draws a row of the picker as a card of 16 px with a block of 3 px, its avatar's ring gapped in the row's colour", () => {
    expect(declarationsOf(".tl-card.picker-row")).toBe("--ring-gap: var(--card-bg); border-radius: 16px; box-shadow: 3px 3px 0 var(--card-shadow);");
    expect(propertyOf(".tl-card.picker-row", "--ring-gap")).toBe(customPropertiesOf("html.dark .tl-card")["--ring-gap"]);
  });

  // A row that is not live takes the page's own tokens, and not `.tl-card-past`, whose dark rule on a VTuber's page is a mix of their deep and ink. The tokens have a dark value of their own (and, on a VTuber's page,
  // a value that is theirs), so the roles need no dark rule, and the first row's block is the card's own block, which is the one token more.
  it("gives a row that is not live the page's card, line and words, with no block, and the first row the card's block", () => {
    expect(customPropertiesOf(".tl-card-plain")).toEqual(card("var(--tl-card)", "var(--tl-line)", "transparent", "var(--tl-fg)", "var(--tl-muted)"));
    expect(customPropertiesOf(".tl-card-plain.tl-card-raised")).toEqual({ "--card-shadow": "var(--tl-card-shadow)" });
    // Two classes are the more specific, so the block is the first row's from wherever the rule stands, over the clear shadow of the one class.
    expect(declarationsOf(".tl-card-plain.tl-card-raised")).toBe("--card-shadow: var(--tl-card-shadow);");
    expect(GLOBALS_CSS).not.toMatch(/html\.dark[^{]*\.tl-card-(?:plain|raised)/);
  });

  it("outlines a chosen row in the ink", () => {
    expect(declarationsOf('.tl-card.picker-row[aria-selected="true"]')).toBe("border-color: var(--tl-fg);");
  });

  // The key cursor (§5.9) is the row that `aria-activedescendant` points at, which the browser never focuses: it is drawn with the ring that the page draws round what a key focuses, and the component asks for it
  // with `data-cursor`. The two rules say the same declarations, so that a ring that the page changes is changed on the row with it, and the row's rule is `.tl-page` as the page's is.
  it("rings the picker's key cursor with the page's own ring", () => {
    expect(declarationsOf(".tl-page .picker-row[data-cursor]")).toBe(declarationsOf(".tl-page :focus-visible"));
  });

  // Under a pointer that hovers (a tap is no hover) a row takes the pill button's tint: the page's ink at 6% over the row's colour, as an inset shadow, with no transition. The shadow is the row's block too, so the block is
  // said again after the tint, and the gap of the ring of its avatar is the colour that the tint makes of the row: the avatar is drawn over the tint, and the untinted gap would show round it as a disc.
  it("tints a row under a pointer that hovers with the ink at 6%, keeping its block and its ring's gap in the tint", () => {
    const hover = ROW_HOVER;
    expect(declarationsOf(hover)).toBe(
      "--ring-gap: color-mix(in srgb, var(--tl-fg) 6%, var(--card-bg)); "
      + "box-shadow: inset 0 0 0 999px color-mix(in srgb, var(--tl-fg) 6%, transparent), 3px 3px 0 var(--card-shadow);",
    );
    // The tint is the pill button's, and what follows it is the row's own block, so that the row does not lose it, or change its size, under the pointer.
    expect(propertyOf(hover, "box-shadow")).toBe(
      `${propertyOf(".tl-pill-button:not(:disabled):hover", "box-shadow")}, ${propertyOf(".tl-card.picker-row", "box-shadow")}`,
    );
    // The gap is that tint laid over the row's colour: the same share of the ink, and no other.
    const share = (value: string | undefined) => /color-mix\(in srgb, var\(--tl-fg\) (\d+)%/.exec(value ?? "")?.[1];
    expect(share(propertyOf(hover, "--ring-gap"))).toBeDefined();
    expect(share(propertyOf(hover, "--ring-gap"))).toBe(share(propertyOf(hover, "box-shadow")));
    // Nothing fades, and the one rule for a hover on a row is inside the query of a pointer that hovers: a tap on a phone would leave the row tinted.
    expect(declarationsOf(hover)).not.toMatch(/transition/);
    expect(GLOBALS_CSS.match(/\.picker-row[^{]*:hover/g)).toHaveLength(1);
    expect(queriesHolding(hover)).toEqual(["(hover: hover)"]);
  });

  // The ring and the tint are for one row at a time (§10): the keys' cursor or the pointer's. A pointer that is parked over the list is `:hover` on whatever row an arrow scrolls under it, which no rule can tell from a pointer
  // that has moved, so the component marks the list with `data-keyed` for as long as the ring is drawn (controls.test.tsx), and the rule for the tint is for a row in a list that has no mark. The rule is read from the stylesheet and
  // tried on two lists in a document, with `:hover`, which jsdom never gives, taken off: a row of the one that is marked is not the rule's, and a row of the one that is not marked is.
  it("tints no row of a list that the keys have the cursor of", () => {
    const [rule, ...others] = selectorsContaining(".picker-row:hover");
    expect(rule).toBe(ROW_HOVER);
    expect(others).toEqual([]);

    const rowOf = (list: string) => {
      const page = document.createElement("div");
      page.innerHTML = `<div class="tl-page"><div class="picker-list"${list}><section><div class="picker-row"></div></section></div></div>`;
      return page.querySelector(".picker-row")!;
    };
    const rowSelector = rule!.replace(":hover", "");
    expect(rowOf("").matches(rowSelector)).toBe(true);
    expect(rowOf(' data-keyed=""').matches(rowSelector)).toBe(false);
  });
});

// The text of the notes and the buttons, which is the page's ink or its quiet colour on a card, on a well, on the paper, or on a filled control, in each of the four looks and
// for the palette of every route. The palette checks measure a palette's own colours on its own light, soft and ink; this measures the colours that the look makes of them
// where the notes and the buttons put them. `--tl-muted` on `--tl-card` is the one that a note is read in, and on the paper the one that the words under history are.
describe("the text of a note and of a button, in every look", () => {
  const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const hexOf = (values: number[]) => `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  /** What a token of a look is, as a hex colour: a role of the palette, a colour written out as it is, and white or another colour with an alpha, laid over `under` as the page shows it. */
  const colour = (value: string, palette: Palette, under?: string): string => {
    const role = /^var\(--recap-([a-z]+)\)$/.exec(value)?.[1];
    if (role) return palette[role as keyof Palette] as string;
    const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
    if (!rgba) return value;
    const alpha = Number(rgba[4]);
    const below = channels(under!);
    return hexOf([rgba[1], rgba[2], rgba[3]].map((channel, at) => Number(channel) * alpha + below[at]! * (1 - alpha)));
  };
  /** The page's ink laid over `under` at `percent`, as the page shows it: each channel that far of the way from the colour under it to the ink, rounded to a byte. */
  const laid = (ink: string, under: string, percent: number) => hexOf(channels(under).map((value, at) => value + (channels(ink)[at]! - value) * (percent / 100)));
  /** A component's code, without its comments. */
  const codeOf = (file: string) => readFileSync(join(import.meta.dirname, "../app/components", file), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  /** The percentages of the page's ink that a text lays over what is under it, where it writes `color-mix(in srgb, var(--tl-fg) N%, transparent)`, with a `_` for each space when it is a class. */
  const tintsIn = (text: string) => [...text.matchAll(/color-mix\(in[ _]srgb,\s*var\(--tl-fg\)[ _](\d+)%,/g)].map((match) => Number(match[1]));
  const LOOKS: Array<{ name: string; selector: string; dark: boolean }> = [
    { name: "the house, in light", selector: HOUSE, dark: false },
    { name: "the house, in dark", selector: HOUSE_DARK, dark: true },
    { name: "a VTuber, in light", selector: VTUBER, dark: false },
    { name: "a VTuber, in dark", selector: VTUBER_DARK, dark: true },
  ];

  for (const { name, selector, dark } of LOOKS) {
    it(`keeps the ink, the quiet colour and the filled control legible on a card, a well, the paper and the fill, in ${name}`, () => {
      const tokens = customPropertiesOf(selector);
      for (const palette of [VIVID, BRIGHT, PASTEL]) {
        const card = colour(tokens["--tl-card"]!, palette);
        expect(card, `${name} card`).toMatch(/^#[0-9A-F]{6}$/i);
        // The well is the paper in light and the card with white at 7% over it in dark, as the page sets it (the rule is pinned above).
        const well = dark ? hexOf(channels(card).map((value) => value * 0.93 + 255 * 0.07)) : colour(tokens["--tl-bg"]!, palette);
        const label = `${name} on the palette of the ${palette.route} route`;

        expect(contrastRatio(colour(tokens["--tl-fg"]!, palette), card), `${label}: ink on a card`).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(colour(tokens["--tl-muted"]!, palette, card), card), `${label}: quiet words on a card`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colour(tokens["--tl-muted"]!, palette, well), well), `${label}: quiet words on a well`).toBeGreaterThanOrEqual(4.5);
        const paper = colour(tokens["--tl-bg"]!, palette);
        expect(contrastRatio(colour(tokens["--tl-muted"]!, palette, paper), paper), `${label}: quiet words on the paper`).toBeGreaterThanOrEqual(4.5);
        // The chosen month, and the other controls that the look fills.
        expect(contrastRatio(colour(tokens["--tl-solid-fg"]!, palette), colour(tokens["--tl-solid-bg"]!, palette)), `${label}: words on a filled control`).toBeGreaterThanOrEqual(7);
      }
    });

    // Under a pointer that hovers, a control is its card with the page's ink laid over it: 8% of it on a month or a year of the archive navigator and on the share link's dismiss button, which write it as
    // a class, and 6% on a pill button, on a chip of the picker and on a row of its list, which globals.css draws as an inset shadow. Each is read from where it is written, so that a tint that is made stronger is measured at its
    // new strength. A row of the list is measured as a white one, since the colours that this reads are the look's own (the card, the ink and the quiet colour): a row that is live is in its VTuber's, which the next test measures.
    it(`keeps the ink and the quiet colour legible on a card under a pointer that hovers, in ${name}`, () => {
      const tokens = customPropertiesOf(selector);
      const written: Record<string, number[]> = {
        "a month or a year of the archive navigator": tintsIn(codeOf("ArchiveNavigator.tsx")),
        "the share link's dismiss button": tintsIn(codeOf("useShareLink.tsx")),
        "a pill button": tintsIn(propertyOf(".tl-pill-button:not(:disabled):hover", "box-shadow") ?? ""),
        "a chip of the picker": tintsIn(propertyOf(".picker-chip:hover", "box-shadow") ?? ""),
        "a white row of the picker's list": tintsIn(propertyOf(ROW_HOVER, "box-shadow") ?? ""),
      };
      for (const palette of [VIVID, BRIGHT, PASTEL]) {
        const card = colour(tokens["--tl-card"]!, palette);
        const ink = colour(tokens["--tl-fg"]!, palette);
        for (const [where, percents] of Object.entries(written)) {
          expect(percents, `${where}: its tint`).not.toEqual([]);
          for (const percent of percents) {
            const hovered = laid(ink, card, percent);
            const label = `${name} on the palette of the ${palette.route} route, ${where} at ${percent}%`;
            expect(contrastRatio(ink, hovered), `${label}: ink on the hovered card`).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(colour(tokens["--tl-muted"]!, palette, hovered), hovered), `${label}: quiet words on the hovered card`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    });

    // A row of the picker's list that is live is a card in its VTuber's own colours (`.tl-card-live`), and the tint that a pointer lays on it is the ink of the page, which is the page's palette and not the row's: the ink of a VTuber's page is
    // theirs, and a search lists the live rows of other VTubers on it. So each palette is the page's against each palette as the row's; the house's ink is a colour, the same whichever palette the page was built with. The name is the row's title
    // colour and the line under it (the company, while searching) its text colour, both read from the rule of the card and not copied, and the tint is read from where it is written, as above.
    it(`keeps the name and the line under it legible on a live row under a pointer that hovers, in ${name}`, () => {
      const tokens = customPropertiesOf(selector);
      const roles = customPropertiesOf(dark ? "html.dark .tl-card-live" : ".tl-card-live");
      const percents = tintsIn(propertyOf(ROW_HOVER, "box-shadow") ?? "");
      expect(percents, "the row's tint").not.toEqual([]);
      const ofThePage = /^var\(--recap-/.test(tokens["--tl-fg"]!);
      for (const page of ofThePage ? [VIVID, BRIGHT, PASTEL] : [VIVID]) {
        const ink = colour(tokens["--tl-fg"]!, page);
        for (const row of [VIVID, BRIGHT, PASTEL]) {
          const background = colour(roles["--card-bg"]!, row);
          for (const percent of percents) {
            const hovered = laid(ink, background, percent);
            for (const [what, role] of [["the name", "--card-title"], ["the line under it", "--card-text"]] as const) {
              const label = `${name}, a live row of the ${row.route} route${ofThePage ? ` on the page of the ${page.route} route` : ""} at ${percent}%: ${what}`;
              expect(contrastRatio(colour(roles[role]!, row), hovered), label).toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      }
    });
  }
});

// What the site's boxes were drawn in before the redesign: `.glass` for a box, `.glass-toolbar` for the filter bar and `.popover-surface` for what floats over the page.
// The timeline draws none of them now. The first is still the look of the pages that were not redrawn, the not-found page and the recap's page about its method, and the
// other two have no user left, so their rules and what only they read are gone.
describe("the old look of the site's boxes, in globals.css", () => {
  it("has no rule for what nothing draws any more: the filter bar's glass and the floating panel's surface, and the tokens that only they read", () => {
    expect(GLOBALS_CSS).not.toMatch(/glass-toolbar|popover-surface/);
    for (const token of ["--bg-popover-glass", "--border-popover", "--shadow-popover", "--highlight-popover"]) {
      expect(GLOBALS_CSS, token).not.toContain(token);
    }
    // The wider rules that were written around the surface go with it: a block that is only about it has nothing left to say.
    expect(GLOBALS_CSS).not.toMatch(/prefers-reduced-transparency/);
  });

  it("keeps the glass, with the two tokens that it reads, for the pages that are still drawn in it", () => {
    expect(propertyOf(".glass", "background")).toBe("var(--bg-surface-glass)");
    expect(propertyOf(".glass", "backdrop-filter")).toBe("blur(12px)");
    expect(propertyOf(".glass", "border")).toBe("1px solid var(--border-glass)");
    expect(customPropertiesOf(":root")["--bg-surface-glass"]).toBeDefined();
    expect(customPropertiesOf(":root")["--border-glass"]).toBeDefined();
    expect(customPropertiesOf("html.dark")["--bg-surface-glass"]).toBeDefined();
  });

  // A token that is still read by what is left is kept: the retry button of the recap's rules and the dismiss button of the recap's share feedback read this one, in the recap's own components.
  it("keeps the hover colour that the recap's own buttons read", () => {
    expect(customPropertiesOf(":root")["--bg-popover-hover"]).toBeDefined();
  });
});

// The old look of the site was named in its classes: the slate text of `text-text-*`, the tokens of its theme (`var(--bg-*)`, `var(--border-*)`, `var(--text-*)`), the pink of its rings and fills,
// `.glass`, `.popover-surface` and the pill radius of `rounded-pill`. The redesign draws the timeline from the tokens of the look (`--tl-*`) and from classes that read them, so what the
// components of the page say is written in the new names alone, and a component that still names the old look is a box that was not redrawn. The recap has its own look and its own folder
// (`components/recap`), which is not read here.
describe("the old look's names, in the timeline's components", () => {
  const FOLDER = join(import.meta.dirname, "../app/components");
  const OLD_LOOK: Array<[string, RegExp]> = [
    ["a slate text colour (text-text-*)", /text-text-/],
    ["a surface token of the old theme (var(--bg-*))", /var\(--bg-/],
    ["a border token of the old theme (var(--border-*))", /var\(--border-/],
    ["a text token of the old theme (var(--text-*))", /var\(--text-/],
    ["the old pink (accent-pink)", /accent-pink/],
    ["the glass", /(?<![\w-])glass/],
    ["the floating panel's surface (popover-surface)", /popover-surface/],
    ["the old pill radius (rounded-pill)", /(?<![\w-])rounded-pill(?![\w-])/],
  ];
  // What is left of it on purpose, by file: the fallback of an avatar, the initial on a gradient from the site's pink to its blue, which the picture of a VTuber replaces
  // wherever there is one. It is one string in one file, and the rest of that file is read like any other.
  const KEPT: Record<string, string> = { "ChannelAvatar.tsx": "from-accent-pink-light" };
  const names = readdirSync(FOLDER, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  /**
   * The source of a component without its comments, which may talk about the old look where a class may not name it. A string is kept whole, so a `"src/*"` does not start a comment.
   * A block comment goes with the newlines inside it, so the line numbers of what is left are not the file's: a finding quotes its line and does not number it.
   */
  const code = (name: string) => stripComments(readFileSync(join(FOLDER, name), "utf8"));
  /** What of the old look a line names. */
  const oldLookIn = (line: string) => OLD_LOOK.filter(([, pattern]) => pattern.test(line)).map(([what]) => what);

  it("reads the components of the page, the hook of the share link among them", () => {
    // Every module that the page imports from this folder is read, the recap's own (`./recap/…`) apart: a file that the page is drawn with cannot be left out of the guard.
    const imported = [...code("TimelinePage.tsx").matchAll(/\bfrom\s+["']\.\/([^"'/]+)["']/g)].map((match) => match[1]!);
    // A pattern that finds none of them would let the line after it pass, so two of them, `Header` and `recipes`, are asked for by name.
    expect(imported).toEqual(expect.arrayContaining(["Header", "recipes"]));
    expect(imported.filter((specifier) => !names.includes(`${specifier}.tsx`) && !names.includes(`${specifier}.ts`))).toEqual([]);
    // The pattern above names no module that is in a folder of this one, so the recap's folder is the only one that the page may import from: a module in another would be left out of the guard.
    expect([...code("TimelinePage.tsx").matchAll(/\bfrom\s+["'](\.\/[^"'/]+\/[^"']*)["']/g)].map((match) => match[1]!).filter((specifier) => !specifier.startsWith("./recap/"))).toEqual([]);
    expect(names).toEqual(expect.arrayContaining(["TimelinePage.tsx", "ArchiveNavigator.tsx", "EmptyState.tsx", "useShareLink.tsx", "VTuberPicker.tsx", "NameCard.tsx"]));
  });

  it("names the old look where it is written, and not inside other words or after a string that holds `/*`", () => {
    for (const text of ["glass", "glass-toolbar", "var(--text-primary)", "rounded-pill"]) expect(oldLookIn(text), text).not.toEqual([]);
    for (const text of ["Hourglass", "hourglass", "rounded-pillow", "not-rounded-pill", "var(--tl-fg)"]) expect(oldLookIn(text), text).toEqual([]);
    // The old theme's `-glass` names are its tokens, `--bg-surface-glass` and `--border-glass`, which the entries of the surface and of the border name already: the hyphen
    // before the glass keeps it from naming one of them a second time.
    expect(oldLookIn("var(--border-glass)")).toEqual(["a border token of the old theme (var(--border-*))"]);

    // The `/*` in a string does not open a comment that runs on to the `*/` of the note below it, so the line between them is kept.
    const [, second] = stripComments('const glob = "src/*";\nconst box = "glass";\n/** a note */\n').split("\n");
    expect(second).toContain("glass");
    expect(oldLookIn(second!)).not.toEqual([]);
  });

  it("finds none of the old look's names in any of them", () => {
    const found = names.flatMap((name) => {
      const source = code(name).replace(KEPT[name] ?? "", "");
      return source.split("\n").flatMap((line) => oldLookIn(line).map((what) => `${name}: ${what}: ${line.trim()}`));
    });
    expect(found).toEqual([]);
  });

  it("allows only the strings that it names, so that an allowance that no longer applies is taken out", () => {
    for (const [name, kept] of Object.entries(KEPT)) {
      expect(names, name).toContain(name);
      expect(code(name), name).toContain(kept);
    }
  });
});

// The feedback of a share link is drawn by the hook (`useShareLink`) in the look of whoever asks for a link. The timeline's page has the tokens of its look on its root, and the hook
// draws from them unless it is told otherwise; the recap draws the same feedback in its night, outside that page, with the classes of its own that it passes to the hook
// (components/recap/shareFeedback.ts), which read the night's tokens. The recap stays as it was when the timeline was redrawn (site redesign §17), so the scope that it puts round
// the feedback, the night's type and colour without any paint, has none of the timeline's tokens: nothing in it is drawn in the look of the page.
describe("the recap's night scope", () => {
  it("has none of the timeline look's tokens, in light or in dark", () => {
    const set = allDeclarationsOf(".recap-night-scope").flatMap((declarations) => [...declarations.matchAll(/(--[\w-]+):/g)].map((match) => match[1]!));
    // What it does set is the night's own, and the test sees it: the focus ring of its controls, and the tokens that it has from the rule that it shares with the night.
    expect(set).toEqual(expect.arrayContaining(["--surface-focus", "--bg-surface", "--border-default"]));
    expect(set.filter((name) => name.startsWith("--tl-"))).toEqual([]);
  });
});
