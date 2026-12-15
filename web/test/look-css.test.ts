import { describe, expect, it } from "vitest";
import { checkPalette, contrastRatio } from "@/lib/recap/palette";
import { VIVID } from "./fixtures/timeline";
import { allDeclarationsOf, customPropertiesOf, declarationsOf, propertyOf } from "./recap/css";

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
      "--tl-dots": "transparent",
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
    expect(allDeclarationsOf("body").join(" ")).toContain("linear-gradient(135deg");
  });

  it("draws the focus ring in the look's colour", () => {
    expect(declarationsOf(".tl-page :focus-visible")).toBe("outline: 2px solid var(--tl-focus); outline-offset: 2px;");
  });
});
