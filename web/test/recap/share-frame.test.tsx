import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody } from "@/app/components/recap/cards/CardBody";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { LEGACY_CARDS, surfaceOf } from "@/app/components/recap/surfaces";
import { SHARE_SIZES, type ShareSize } from "@/lib/recap/config";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import { landscapePills } from "@/lib/recap/share";
import type { DeckCardId, RecapContext } from "@/lib/recap/views/context";
import { cardViews, summaryView, type CardView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";
import { allDeclarationsOf, selectorsContaining } from "./css";
import { byWholeText } from "./text-queries";

// The frame every share image shares (spec §11): the card itself on its own surface, with who it is on top and the address and the note
// on the numbers at the foot. jsdom lays out nothing, so these tests read what the frame holds and the classes that size it; the lines it
// breaks and the room its body has are measured in a real browser (Task 15's report).

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ctx = recapContext();
const monthCtx = recapContext(monthDocument());
const NAME_22 = "音魂ヒビク / Otodama Hibiku";

/**
 * The view of a card of `context`, as the share panel hands it to the frame. The summary is built alone: the tests of its landscape take
 * the archetype out of a document whose card list still names it, which `cardViews` refuses to build.
 */
const viewOf = (id: DeckCardId, context: RecapContext = ctx): CardView =>
  id === "summary" ? summaryView(context) : cardViews(context).find((view) => view.id === id)!;

/** The frame of a card, with a body that is only a word, so that the chrome is what is read. */
function frame(size: ShareSize, card: DeckCardId = "rhythm", context = ctx) {
  const { container } = render(
    <ShareFrame ctx={context} size={size} view={viewOf(card, context)}>
      <p>本文</p>
    </ShareFrame>,
  );
  return container.firstElementChild as HTMLElement;
}

/** The cards that Tasks 8, 10 and 11 redrew: they lie on their own surface (spec §7.1) with nothing taken off the list of the ones that are not. */
const REDRAWN = ["cover", "tease", "totals", "longest", "night", "bookends"] as const;

/**
 * The card's own surface once it is redrawn (spec §7.1, §8.1), written out by hand, for the cards of a year: the highlight is a month's card, and has
 * its own tests. The year's calendar has no `variant`, so it stays on the night.
 */
const OWN_SURFACE: Record<string, string> = {
  cover: "light", tease: "soft", totals: "base", rhythm: "soft", calendar: "night", longest: "soft", night: "sky", bookends: "light",
  series: "base", platforms: "soft", milestones: "deep", archetype: "light", badges: "base", summary: "light",
};

describe("the size of a frame", () => {
  // A frame is laid out at a third of its image and exported at 3x (plan decision 2): 360 x 640 CSS px for the story, 360 x 450 for
  // the post and 400 x 210 for the landscape.
  it.each([
    ["story", 360, 640],
    ["post", 360, 450],
    ["landscape", 400, 210],
  ] as const)("is %s: %d x %d CSS px", (size, width, height) => {
    expect(frame(size)).toHaveClass(`w-[${width}px]`, `h-[${height}px]`);
    expect(width * 3).toBe(SHARE_SIZES[size].width);
    expect(height * 3).toBe(SHARE_SIZES[size].height);
  });

  // R26: the sky's city stands on the bottom of the paper, so how high it is depends on what is under the late night's window, and that is not
  // the same in a story (the foot) and in a post (the foot and one row of windows). The frame says which it is in a class of its own, which the
  // stylesheet sizes the city by (surfaces.test.ts), and it says it on the root, which is the element that the surface paints.
  it.each(["story", "post", "landscape"] as const)("names its size in a class of its own, which no other size has, in a %s", (size) => {
    const root = frame(size, "summary");
    expect(root).toHaveClass("recap-share-frame", `recap-share-${size}`);
    for (const other of (Object.keys(SHARE_SIZES) as ShareSize[]).filter((name) => name !== size)) expect(root).not.toHaveClass(`recap-share-${other}`);
  });

  it.each(["story", "post"] as const)("carries that class on the very element that the sky paints, in a %s", (size) => {
    expect(frame(size, "night")).toHaveClass("recap-surface-sky", `recap-share-${size}`);
  });

  it("draws no link, button or tab stop: an image has nothing to press", () => {
    for (const size of ["story", "post", "landscape"] as const) {
      const node = frame(size, "summary");
      expect(node.querySelectorAll("a, button, input, select, textarea, [tabindex]")).toHaveLength(0);
      cleanup();
    }
  });
});

describe("the surface of a frame", () => {
  it.each(["story", "post"] as const)("is the night for each card that is not redrawn yet, in a %s", (size) => {
    const notRedrawn = cardViews(ctx).filter((view) => !(REDRAWN as readonly string[]).includes(view.id));
    expect(notRedrawn).toHaveLength(8);
    for (const view of notRedrawn) {
      const { container } = render(<ShareFrame ctx={ctx} size={size} view={view}><p>本文</p></ShareFrame>);
      expect(container.firstElementChild, view.id).toHaveClass("recap-surface-night", "recap-night", "overflow-hidden");
      cleanup();
    }
  });

  // Tasks 8, 10 and 11: the cover, the tease, the totals, the longest stream, the late night and the first and last streams are drawn the new way,
  // so their frames are their own paper, with the list as it is.
  it.each(["story", "post"] as const)("is the own surface of the cover, the tease, the totals, the longest stream, the late night and the first and last streams, which are redrawn, in a %s", (size) => {
    for (const id of REDRAWN) {
      const { container } = render(<ShareFrame ctx={ctx} size={size} view={viewOf(id)}><p>本文</p></ShareFrame>);
      const root = container.firstElementChild!;
      expect(root, id).toHaveClass(`recap-surface-${OWN_SURFACE[id]!}`, "overflow-hidden");
      expect(root.classList.contains("recap-night"), id).toBe(false);
      cleanup();
    }
  });

  // Task 9: a month's calendar is the stamp card, which is redrawn, so its frame is the light paper with the list as it is. The calendar of
  // a year has no `variant`, is not redrawn, and stays on the night.
  it.each(["story", "post"] as const)("is the light of the stamp card of a month, and the night of the calendar of a year, in a %s", (size) => {
    const stamps = viewOf("calendar", monthCtx);
    expect(stamps).toMatchObject({ variant: "stamps" });
    const { container } = render(
      <ShareFrame ctx={monthCtx} size={size} view={stamps}>
        <CardBody view={stamps} mode={size} ctx={monthCtx} />
      </ShareFrame>,
    );
    const root = container.firstElementChild!;
    expect(root).toHaveClass("recap-surface-light", "overflow-hidden");
    expect(root.classList.contains("recap-night")).toBe(false);
    // The frame draws the card whole: every stamp is in it, and none waits for the page's motion.
    expect(root.querySelectorAll(".recap-stamp")).toHaveLength(17);
    expect(root.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    cleanup();
    const year = render(<ShareFrame ctx={ctx} size={size} view={viewOf("calendar")}><p>本文</p></ShareFrame>);
    expect(year.container.firstElementChild).toHaveClass("recap-surface-night", "recap-night");
  });

  // Task 10: the frame of the longest stream is the soft paper and the late night's the sky, each with its card drawn whole in it. A frame is a
  // picture, so nothing in it can be pressed, and a picture that the card draws is asked for at once (a late one is never asked for there).
  it.each(["story", "post"] as const)("is the soft paper of the longest stream and the sky of the late night, each card drawn whole and nothing to press, in a %s", (size) => {
    for (const [id, surface] of [["longest", "soft"], ["night", "sky"]] as const) {
      for (const context of [ctx, monthCtx]) {
        const view = viewOf(id, context);
        const { container } = render(<ShareFrame ctx={context} size={size} view={view}><CardBody view={view} mode={size} ctx={context} /></ShareFrame>);
        const root = container.firstElementChild!;
        expect(root, id).toHaveClass(`recap-surface-${surface}`, "overflow-hidden");
        expect(root.classList.contains("recap-night"), id).toBe(false);
        expect(root.querySelector("[data-testid='share-identity']"), id).not.toBeNull();
        expect(root.querySelector("[data-testid='share-footer']"), id).not.toBeNull();
        expect(root.querySelectorAll("a, button, [tabindex]"), id).toHaveLength(0);
        for (const image of root.querySelectorAll("img")) expect(image, id).not.toHaveAttribute("loading");
        expect(root.querySelector("[data-motion]"), id).toBeNull();
        cleanup();
      }
    }
  });

  it("draws the thumbnail of the longest stream in the frame, and the avatar of a Twitch stream, which the identity row has too", () => {
    const year = viewOf("longest");
    const youtube = render(<ShareFrame ctx={ctx} size="story" view={year}><CardBody view={year} mode="story" ctx={ctx} /></ShareFrame>);
    expect(within(youtube.container).getByTestId("longest-picture").querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/minaLong001/hqdefault.jpg");
    cleanup();
    const month = viewOf("longest", monthCtx);
    const twitch = render(<ShareFrame ctx={monthCtx} size="story" view={month}><CardBody view={month} mode="story" ctx={monthCtx} /></ShareFrame>);
    expect(within(twitch.container).getByTestId("longest-picture").querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
  });

  // Task 5's way: take the cards off the list of the ones that are not redrawn, and each lies on its own surface.
  it.each(["story", "post"] as const)("is the card's own surface once it is redrawn, in a %s", (size) => {
    vi.spyOn(LEGACY_CARDS, "has").mockReturnValue(false);
    const views = cardViews(ctx);
    expect(views.map((view) => view.id).sort()).toEqual(Object.keys(OWN_SURFACE).sort());
    for (const view of views) {
      const surface = OWN_SURFACE[view.id]!;
      const { container } = render(<ShareFrame ctx={ctx} size={size} view={view}><p>本文</p></ShareFrame>);
      const root = container.firstElementChild!;
      expect(root, view.id).toHaveClass(`recap-surface-${surface}`, "overflow-hidden");
      expect(root.classList.contains("recap-night"), view.id).toBe(surface === "night");
      // Whichever surface it is, the frame is that paper and not a night of its own: the dots of the surface are its only texture.
      expect(root.querySelector("[data-star]"), view.id).toBeNull();
      cleanup();
    }
  });

  // Task 11: the first and last streams are drawn whole on the light paper, a year's and a month's, with nothing in them to press, and its
  // pictures are asked for at once.
  it.each(["story", "post"] as const)("draws the first and last streams whole on the light paper, with nothing to press, in a %s", (size) => {
    for (const context of [ctx, monthCtx]) {
      const view = viewOf("bookends", context);
      const { container } = render(<ShareFrame ctx={context} size={size} view={view}><CardBody view={view} mode={size} ctx={context} /></ShareFrame>);
      const root = container.firstElementChild!;
      expect(root).toHaveClass("recap-surface-light", "overflow-hidden");
      expect(root.classList.contains("recap-night")).toBe(false);
      expect(within(root as HTMLElement).getAllByTestId("bookends-polaroid")).toHaveLength(2);
      expect(root.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      for (const image of root.querySelectorAll("img")) expect(image).not.toHaveAttribute("loading");
      cleanup();
    }
  });

  it("draws the avatar of a Twitch stream in the frame of the first and last streams, which the identity row has too", () => {
    const view = viewOf("bookends");
    const { container } = render(<ShareFrame ctx={ctx} size="story" view={view}><CardBody view={view} mode="story" ctx={ctx} /></ShareFrame>);
    const [first, last] = within(container).getAllByTestId("bookends-polaroid");
    expect(within(first!).getByTestId("bookends-picture").querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg");
    expect(within(last!).getByTestId("bookends-picture").querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
  });

  // Task 11 adds the highlight, a month's card, on the VTuber's own base. A frame is a picture of the card as it stands, so its medal is drawn whole
  // and not waiting to pop (R12: the page's `[data-motion]` is never over a frame), and nothing in it can be pressed.
  it.each(["story", "post"] as const)("draws the highlight whole on the base paper, its medal not waiting for the page's motion, in a %s", (size) => {
    const view = viewOf("highlight", monthCtx);
    expect(surfaceOf(view)).toBe("base");
    const { container } = render(<ShareFrame ctx={monthCtx} size={size} view={view}><CardBody view={view} mode={size} ctx={monthCtx} /></ShareFrame>);
    const root = container.firstElementChild!;
    expect(root).toHaveClass("recap-surface-base", "overflow-hidden");
    expect(root.classList.contains("recap-night")).toBe(false);
    expect(root.querySelector("[data-testid='share-identity']")).not.toBeNull();
    expect(root.querySelector("[data-testid='share-footer']")).not.toBeNull();
    expect(root.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
    expect(root.querySelector("[data-motion='pending']")).toBeNull();
    expect(root.querySelectorAll(".recap-pop")).toHaveLength(1);
    expect(root.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    for (const image of root.querySelectorAll("img")) expect(image).not.toHaveAttribute("loading");
    expect(within(container).getByTestId("highlight-picture").querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/minaCross01/hqdefault.jpg");
  });
});

describe("the type of a frame", () => {
  // The frame sets its text in the Huninn subset that the share image loads, and hands the text font and the number font to whatever
  // inside it reads them (`.recap-num`), as the page's `.recap-type` does with the next/font families. It is the root that sets them,
  // so that everything the frame draws has them, not only what is inside its content.
  it.each([
    ["story", "rhythm"],
    ["post", "rhythm"],
    ["landscape", "summary"],
  ] as const)("sets the %s frame's text in the share fonts, and gives its numbers theirs", (size, card) => {
    const root = frame(size, card);
    expect(root.style.fontFamily).toBe(SHARE_TEXT_FONT);
    expect(root.style.getPropertyValue("--recap-text-font")).toBe(SHARE_TEXT_FONT);
    expect(root.style.getPropertyValue("--recap-number-font")).toBe(SHARE_NUMBER_FONT);
  });

  it("lays its spacing out in pixels, so that the browser's text size does not change the image", () => {
    expect(frame("post").style.getPropertyValue("--spacing")).toBe("4px");
  });

  // Ruling R5: Huninn has one face, 400, and the fonts rule is never bold, never synthesized. The frame says so itself, so that the image
  // does not depend on the page that it is drawn in.
  it.each(["story", "post", "landscape"] as const)("lets the browser make no bold or italic of its own in a %s frame", (size) => {
    expect(frame(size, "summary").style.getPropertyValue("font-synthesis")).toBe("none");
  });

  it("asks for no weight of its own for who it is and for the foot: that text is the regular one", () => {
    for (const size of ["story", "post"] as const) {
      const node = frame(size, "rhythm");
      for (const testId of ["share-identity", "share-footer"]) {
        const part = within(node).getByTestId(testId);
        for (const element of [part, ...part.querySelectorAll("p")]) {
          expect(element.className, `${testId} ${size}`).not.toMatch(/(^|\s)font-/);
        }
      }
      cleanup();
    }
  });

  // Ruling R5a. The stage that the frames are drawn on stands in `.recap-night-scope`, which the page's rule for the elements that default
  // to bold leaves alone (the share panel's own title asks for 900 with a utility). So the frame carries a rule of its own, for the same
  // elements and with the same exceptions but for that scope: what a redrawn card's `<strong>` computes in an image is what it computes
  // on the page, and the image does not depend on snapdom carrying `font-synthesis` over.
  describe("in globals.css", () => {
    const IN_FRAME = ".recap-share-frame :is(h1, h2, h3, h4, h5, h6, b, strong, th):not(.recap-num, .recap-num-label, .recap-night *)";

    it("sets the elements that default to bold to 400 inside a frame, except the numbers and their labels and the old night", () => {
      expect(allDeclarationsOf(IN_FRAME)).toEqual(["font-weight: 400;"]);
    });

    it("names the elements that the page's rule names, with its exceptions but the scope of the night that the stage stands in", () => {
      const onPage = selectorsContaining(".recap-type :is(h1");
      expect(onPage).toHaveLength(1);
      expect(onPage[0]).toContain(".recap-night-scope *");
      expect(onPage[0]!.replace(".recap-type ", ".recap-share-frame ").replace(", .recap-night-scope *", "")).toBe(IN_FRAME);
    });

    it.each(["story", "post", "landscape"] as const)("is the class that the root of a %s frame carries, whatever its surface", (size) => {
      expect(frame(size, "summary")).toHaveClass("recap-share-frame");
      cleanup();
      vi.spyOn(LEGACY_CARDS, "has").mockReturnValue(false);
      expect(frame(size, "summary")).toHaveClass("recap-share-frame");
    });
  });
});

describe("the header", () => {
  // The night's header, the site's name in a gradient and the title of the recap, is gone: the surface is the card's own, and who it is
  // says what the recap is. A gradient in text is a `background-clip: text`, which snapdom cannot draw.
  it("is gone, and so is the gradient text it was drawn in", () => {
    for (const size of ["story", "post"] as const) {
      for (const view of cardViews(ctx)) {
        const { container } = render(<ShareFrame ctx={ctx} size={size} view={view}><p>本文</p></ShareFrame>);
        expect(within(container).queryByTestId("share-header"), `${view.id} ${size}`).toBeNull();
        expect(container.outerHTML, `${view.id} ${size}`).not.toMatch(/recap-gradient-text|shadow-|backdrop-|mix-blend|bg-clip|background-clip/);
        expect(within(container).queryByText("timeline.oshi.tw")).toBeNull();
        cleanup();
      }
    }
  });
});

describe("who it is", () => {
  it("is the avatar at 32 px, and the name over the recap's title", () => {
    const identity = within(frame("story")).getByTestId("share-identity");
    const avatar = identity.querySelector("img")!;
    expect(avatar).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(avatar.parentElement).toHaveStyle({ width: "32px", height: "32px" });
    const name = within(identity).getByText("汐月ミナ");
    const title = byWholeText("2026 直播回顧");
    expect(name.parentElement).toBe(title.parentElement);
    expect(name.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What the numbers cover is at the foot now, in the note: the identity says who it is and which recap, and no more.
    expect(identity).not.toHaveTextContent("YouTube");
  });

  it("names a month's recap with its month", () => {
    const identity = within(frame("post", "totals", monthCtx)).getByTestId("share-identity");
    expect(identity).toHaveTextContent("汐月ミナ");
    expect(byWholeText("2026 年 11 月直播回顧")).toBeInTheDocument();
  });

  it("holds a number of the title to its unit", () => {
    frame("post", "totals", monthCtx);
    const held = [...byWholeText("2026 年 11 月直播回顧").querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);
    expect(held).toEqual(["2026 年", "11 月"]);
  });

  // Review Focus 1: a name of 22 characters, and one of 30 and more, wraps to two lines at most, between words, balanced.
  it("holds a name to two lines, and breaks it between words, balanced", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    const identity = within(frame("story", "rhythm", recapContext(doc))).getByTestId("share-identity");
    const name = within(identity).getByText(NAME_22);
    expect(name).toHaveClass("line-clamp-2", "text-balance", "break-keep", "wrap-anywhere");
  });

  it("holds a long name of kana and Latin letters in the same two lines, and a number in it to its unit", () => {
    const doc = yearDocument();
    doc.channel.displayName = "汐月ミナ 2 號機 / Shiozuki Mina 2nd Season Official";
    const identity = within(frame("post", "rhythm", recapContext(doc))).getByTestId("share-identity");
    const name = identity.querySelector<HTMLElement>(".line-clamp-2")!;
    // A clamp holds nothing but text (Ruling R39), so the number is held to its unit by a no-break space and not by a span.
    expect(name.childElementCount).toBe(0);
    expect(name.textContent).toBe("汐月ミナ 2\u00a0號機 / Shiozuki Mina 2nd Season Official");
    expect(name).toHaveClass("text-balance", "break-keep");
  });

  it("is in the text colour of the surface it is on", () => {
    expect(within(frame("story")).getByTestId("share-identity")).toHaveClass("text-surface-fg");
  });

  it("loads the avatar at once: the frame is drawn off the screen, where a late picture would never be asked for", () => {
    const avatar = within(frame("story")).getByTestId("share-identity").querySelector("img")!;
    expect(avatar).not.toHaveAttribute("loading");
  });

  it("is the channel's initial when the avatar is not there", () => {
    const doc = yearDocument();
    doc.channel.avatar = null;
    const identity = within(frame("story", "rhythm", recapContext(doc))).getByTestId("share-identity");
    expect(identity.querySelector("img")).toBeNull();
    expect(within(identity).getByText("汐")).toBeInTheDocument();
  });
});

describe("the foot", () => {
  it("is the address of the recap, over the note on the numbers: where they stop and what they cover", () => {
    const footer = within(frame("post")).getByTestId("share-footer");
    const [url, note] = [...footer.children];
    expect(url!.textContent).toBe("timeline.oshi.tw/recap/2026/mina");
    expect(note!.textContent).toBe("非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起");
  });

  it("has the month in the address of a month's recap, and the day the month's numbers stop on", () => {
    const footer = within(frame("post", "totals", monthCtx)).getByTestId("share-footer");
    const [url, note] = [...footer.children];
    expect(url!.textContent).toBe("timeline.oshi.tw/recap/2026/mina?month=11");
    expect(note!.textContent).toBe("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
  });

  it("says the same words as the summary view, which is the share image of the period", () => {
    for (const context of [ctx, monthCtx]) {
      const view = summaryView(context);
      const footer = within(frame("story", "totals", context)).getByTestId("share-footer");
      expect([...footer.children].map((line) => line.textContent)).toEqual([view.url, view.note]);
      cleanup();
    }
  });

  it("is in the text colour of the surface it is on", () => {
    expect(within(frame("story")).getByTestId("share-footer")).toHaveClass("text-surface-fg");
  });

  // The address of a channel with a long name is a run with no break in it, which must not push the frame wider; and the note breaks only
  // between its words, balanced, with the number held to its unit.
  it("breaks the address anywhere it has to, and the note between its words, balanced", () => {
    const [url, note] = [...within(frame("story")).getByTestId("share-footer").children];
    expect(url!.className).toContain("[overflow-wrap:anywhere]");
    expect(note).toHaveClass("text-balance", "break-keep");
    expect([...note!.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["10/1 起"]);
  });

  it("is sized in pixels, the address at 10.5 and the note at 10, the smallest a frame sets", () => {
    const [url, note] = [...within(frame("story")).getByTestId("share-footer").children];
    expect(url).toHaveClass("text-[10.5px]");
    expect(note).toHaveClass("text-[10px]");
  });
});

describe("what the card already says for itself (Ruling R30)", () => {
  it("leaves out the identity row for the cover, whose body is the avatar, the name and the period", () => {
    const node = frame("story", "cover");
    expect(within(node).queryByTestId("share-identity")).toBeNull();
    expect(within(node).getByTestId("share-footer")).toBeInTheDocument();
  });

  it("leaves out the identity row and the foot for the summary, which is an image with its own", () => {
    for (const size of ["story", "post"] as const) {
      const node = frame(size, "summary");
      expect(within(node).queryByTestId("share-identity")).toBeNull();
      expect(within(node).queryByTestId("share-footer")).toBeNull();
      cleanup();
    }
  });

  it("leaves them out for the same cards when they are redrawn, whatever the surface", () => {
    vi.spyOn(LEGACY_CARDS, "has").mockReturnValue(false);
    expect(within(frame("story", "cover")).queryByTestId("share-identity")).toBeNull();
    cleanup();
    const summary = frame("post", "summary");
    expect(within(summary).queryByTestId("share-identity")).toBeNull();
    expect(within(summary).queryByTestId("share-footer")).toBeNull();
  });

  it.each(["tease", "totals", "rhythm", "calendar", "longest", "night", "bookends", "series", "platforms", "milestones", "archetype", "badges"] as const)(
    "has the identity row and the foot for the %s card",
    (card) => {
      const node = frame("post", card);
      expect(within(node).getByTestId("share-identity")).toBeInTheDocument();
      expect(within(node).getByTestId("share-footer")).toBeInTheDocument();
    },
  );

  it("has the identity row and the foot for the highlight card, which the redesign adds and only a month has", () => {
    const { container } = render(<ShareFrame ctx={monthCtx} size="story" view={viewOf("highlight", monthCtx)}><p>本文</p></ShareFrame>);
    expect(within(container).getByTestId("share-identity")).toBeInTheDocument();
    expect(within(container).getByTestId("share-footer")).toBeInTheDocument();
  });
});

describe("the body", () => {
  it("is the card, between who it is and the foot", () => {
    const node = frame("story");
    const body = within(node).getByTestId("share-body");
    expect(body).toHaveTextContent("本文");
    const order = [...node.querySelectorAll("[data-testid^='share-']")].map((element) => element.getAttribute("data-testid"));
    // Who it is is the first thing in the frame, and the foot the last.
    expect(order).toEqual(["share-content", "share-identity", "share-body", "share-footer"]);
  });

  it("sits in the middle of the room that the rest leaves", () => {
    expect(within(frame("post")).getByTestId("share-body")).toHaveClass("flex-1", "justify-center", "min-h-0");
  });
});

describe("the landscape image", () => {
  // The same design as the link preview (OgImages.tsx): the avatar on the left, and on the right the name, the coverage, the hours
  // and the pills, with the address and the note under both. landscapePills is what both draw the pills from. It is the summary's alone,
  // and stays as it was until Task 12 draws it again.
  const landscape = () => within(frame("landscape", "summary")).getByTestId("share-landscape");

  it("is the avatar, the name and period, what the numbers cover, and the hours", () => {
    const node = landscape();
    expect(node.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(byWholeText("汐月ミナ的 2026")).toBeInTheDocument();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(within(node).getByTestId("landscape-hours")).toHaveTextContent("512小時");
  });

  it("is on the summary's own surface", () => {
    expect(within(frame("landscape", "summary")).getByTestId("share-landscape").parentElement).toHaveClass("recap-surface-night", "recap-night");
  });

  it("has the four pills of the summary", () => {
    const pills = within(landscape()).getAllByTestId("landscape-pill").map((pill) => pill.textContent);
    expect(pills).toEqual(["182 場", "168 天", "最長 11.6 小時", "黃金時段 × 穩定"]);
    expect(pills).toEqual(landscapePills(summaryView(ctx)));
  });

  it("leaves out a pill the summary has no value for", () => {
    const doc = yearDocument();
    doc.summary.longest = null;
    doc.archetype = null;
    cleanup();
    const pills = within(frame("landscape", "summary", recapContext(doc))).getAllByTestId("landscape-pill").map((pill) => pill.textContent);
    expect(pills).toEqual(["182 場", "168 天"]);
  });

  it("has two pills for a month, which has no archetype and no box for its longest stream", () => {
    const node = within(frame("landscape", "summary", recapContext(monthDocument()))).getByTestId("share-landscape");
    expect(within(node).getAllByTestId("landscape-pill").map((pill) => pill.textContent)).toEqual(["18 場", "17 天"]);
    expect(node).toHaveTextContent("2026 年 11 月");
  });

  it("ends with the address and the note on the numbers", () => {
    const node = landscape();
    expect(node).toHaveTextContent("timeline.oshi.tw/recap/2026/mina");
    expect(node).toHaveTextContent("非官方統計 · 算到 2026/12/31");
  });

  // The review of the whole branch, Ruling R42: the link preview (OgImages.tsx) is the design, and this image follows it where the two
  // differed at the same scale: the address is in the regular weight and the secondary colour, the frame has 14 px at the bottom as it
  // has at the other three sides, and the hours have no tracking.
  it("sets the address as the link preview does: regular, in the secondary colour", () => {
    const url = within(landscape()).getByText("timeline.oshi.tw/recap/2026/mina");
    expect(url).toHaveClass("text-[#CBD5E1]");
    expect(url.className).not.toMatch(/font-(?:bold|black|semibold|extrabold|medium)/);
  });

  // Satori sets a line of text in the line height of its font when none is given: the link preview gives the lines of its coverage, its
  // pills and its note none, and a line with Chinese or Japanese in it comes out 1.45 of its size (16 px at 11 px: measured on a picture
  // drawn by satori), where a line of Latin letters alone is 1.3 (the address). The image gives those lines the same.
  it("sets the lines that the link preview leaves to the font as the font would: 1.45 with Chinese in them, 1.3 for the address", () => {
    const node = landscape();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toHaveClass("text-[11px]", "leading-[1.45]");
    for (const pill of within(node).getAllByTestId("landscape-pill")) expect(pill).toHaveClass("text-[11px]", "leading-[1.45]");
    expect(within(node).getByText("非官方統計 · 算到 2026/12/31")).toHaveClass("leading-[1.45]");
    expect(within(node).getByText("timeline.oshi.tw/recap/2026/mina")).toHaveClass("leading-[1.3]");
  });

  it("has 14 px of room on every side, as the link preview does", () => {
    expect(landscape()).toHaveClass("px-3.5", "pt-3.5", "pb-3.5");
    expect([...landscape().classList]).not.toContain("pb-3");
  });

  it("sets the hours as the link preview does, with no tracking", () => {
    const hours = within(landscape()).getByTestId("landscape-hours").firstElementChild!;
    expect(hours).toHaveTextContent("512");
    expect(hours).toHaveClass("text-[40px]", "leading-none", "font-black");
    expect(hours.className).not.toMatch(/tracking/);
  });

  it("holds a name to two lines, and holds each pill to one", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    cleanup();
    const node = within(frame("landscape", "summary", recapContext(doc))).getByTestId("share-landscape");
    expect(node.querySelector(".line-clamp-2")).toHaveTextContent(NAME_22);
    for (const pill of within(node).getAllByTestId("landscape-pill")) expect(pill).toHaveClass("whitespace-nowrap");
  });

  // The headline is the link preview's: its size follows how much of the column it takes (landscapeHeadlineSize), and it is the one
  // block that is cut off after two lines, so that the name, the period and the rows under them are never more than the frame holds.
  // A name that wraps used to leave its period on a third line, which pushed the address out of the frame.
  it.each([
    ["汐月ミナ", 22],
    [NAME_22, 18],
    ["天空ノ星詠みの巫女クロエと夜空の物語のはじまりを歌う会", 14],
  ] as const)("sets the headline of %s in %d px", (name, size) => {
    const doc = yearDocument();
    doc.channel.displayName = name;
    cleanup();
    const heading = within(frame("landscape", "summary", recapContext(doc))).getByRole("heading");
    expect(heading).toHaveClass(`text-[${size}px]`, "line-clamp-2");
    expect(heading.className.match(/text-\[(?:22|18|14)px\]/g)).toHaveLength(1);
  });

  // The lines of the headline are balanced when it goes in two lines, and not when it is cut off, as the link preview's are (Ruling R42:
  // satori cannot balance a clamped text, and the image follows the preview).
  it("balances the lines of a headline that goes in two lines, and not those of one that is cut off", () => {
    const heading = (name: string) => {
      const doc = yearDocument();
      doc.channel.displayName = name;
      cleanup();
      return within(frame("landscape", "summary", recapContext(doc))).getByRole("heading");
    };
    for (const name of ["汐月ミナ", NAME_22]) {
      expect(heading(name)).toHaveClass("text-balance", "line-clamp-2");
    }
    expect(heading("あ".repeat(40))).toHaveClass("line-clamp-2");
    expect(heading("あ".repeat(40))).not.toHaveClass("text-balance");
  });

  // The review of Task 15, Ruling R39: snapdom draws the 「…」 of a clamp only on an element with nothing but text in it, and this
  // headline is clamped, so it is one piece of text, with no span for the period or for a number. The period is kept whole by
  // no-break spaces, which hold it to one line as the span did, and a number in the name is held to its unit by one.
  it("is one piece of text, the name and then the period that is kept whole by no-break spaces", () => {
    const heading = within(frame("landscape", "summary")).getByRole("heading");
    expect(heading.childElementCount).toBe(0);
    expect(heading.childNodes).toHaveLength(1);
    expect(heading.textContent).toBe("汐月ミナ的 2026");
    expect(heading).toHaveAttribute("aria-label", "汐月ミナ的 2026");
  });

  it("keeps the whole period of a month together, and writes no plain space in it", () => {
    const heading = within(frame("landscape", "summary", recapContext(monthDocument()))).getByRole("heading");
    expect(heading.childElementCount).toBe(0);
    expect(heading.textContent).toBe("汐月ミナ的 2026 年 11 月");
    expect(heading).toHaveAttribute("aria-label", "汐月ミナ的 2026 年 11 月");
  });

  it("holds a number in a long name to its unit, in the same piece of text", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 2 號機 / Mina Unit 2";
    cleanup();
    const heading = within(frame("landscape", "summary", recapContext(doc))).getByRole("heading");
    expect(heading.className).toContain("line-clamp-2");
    expect(heading.childElementCount).toBe(0);
    expect(heading.textContent).toBe("星見ミナ 2 號機 / Mina Unit 2的 2026");
  });

  // Ruling R43: the 「3 週年」 of a long name is held to its number by a no-break space, and its two characters are held to each other
  // by a word joiner, so that the clamped headline cannot break between 「週」 and 「年」. The label of the heading is the plain words.
  it("holds the two characters of 「週年」 in a name together, and keeps the label plain", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 3 週年紀念 / Mina 3rd Anniversary";
    cleanup();
    const heading = within(frame("landscape", "summary", recapContext(doc))).getByRole("heading");
    expect(heading.childElementCount).toBe(0);
    expect(heading.textContent).toBe("星見ミナ 3\u00a0週\u2060年紀念 / Mina 3rd Anniversary的\u00a02026");
    expect(heading).toHaveAttribute("aria-label", "星見ミナ 3 週年紀念 / Mina 3rd Anniversary的 2026");
  });

  it("is drawn from the summary whatever card it is asked for, and takes no body", () => {
    cleanup();
    render(
      <ShareFrame ctx={ctx} size="landscape" view={viewOf("rhythm")}>
        <p>不會出現</p>
      </ShareFrame>,
    );
    expect(screen.queryByText("不會出現")).toBeNull();
    expect(screen.getByTestId("share-landscape")).toBeInTheDocument();
  });
});

/**
 * Calls `visit` with every card of `context` as the share panel draws it, in each frame it has, and with the card on the page too
 * when `page` is set. `where` names the card and its size, for the message of a failed expectation.
 */
function eachCard(context: RecapContext, visit: (container: HTMLElement, where: string) => void, { page = false } = {}) {
  for (const view of cardViews(context)) {
    if (page) {
      const drawn = render(<CardBody view={view} mode="page" ctx={context} />);
      visit(drawn.container, `${view.id} page`);
      drawn.unmount();
    }
    for (const size of ["story", "post", "landscape"] as const) {
      if (size === "landscape" && view.id !== "summary") continue;
      const drawn = render(
        <ShareFrame ctx={context} size={size} view={view}>
          {size === "landscape" ? null : <CardBody view={view} mode={size} ctx={context} />}
        </ShareFrame>,
      );
      visit(drawn.container, `${view.id} ${size}`);
      drawn.unmount();
    }
  }
}

describe("every clamp", () => {
  // The review of Task 15, Ruling R39: snapdom draws the 「…」 of a clamp only on an element with no element inside it, and in Chromium
  // a title that is cut off with one (a span for a number and its unit, say) ends bare, with nothing to say so. So an element that a
  // card or the frame cuts off after some lines holds nothing but text, in every card, in every size, on the page as in an image.
  it("holds nothing but text, in every card, in every size and period", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 2 號機 / Mina Unit 2";
    doc.milestones![0]!.stream = { ...doc.milestones![0]!.stream!, title: "【3 週年】感謝 3 年來的陪伴" };
    let clamps = 0;
    let glued = 0;
    for (const context of [recapContext(doc), recapContext(monthDocument())]) {
      eachCard(
        context,
        (container, where) => {
          for (const clamp of container.querySelectorAll<HTMLElement>("[class*='line-clamp-']")) {
            expect(clamp.childElementCount, `${where}: ${clamp.textContent}`).toBe(0);
            clamps += 1;
            if (clamp.textContent!.includes("\u00a0")) glued += 1;
          }
        },
        { page: true },
      );
    }
    // Not an empty search: the cards have clamps, and some of their texts hold a number with its unit.
    expect(clamps).toBeGreaterThan(40);
    expect(glued).toBeGreaterThan(10);
  });
});

describe("no box-shadow", () => {
  // The review of Task 15, Ruling R40: WebKit draws a whole image at low resolution when anything in it has a box-shadow: the text of
  // every frame came out at about a third of Chromium's sharpness, and at nine tenths of it with the rings drawn another way. So
  // nothing a frame captures has one. A ring is a wrapper behind the picture, an outline, or nothing.
  it("is anywhere in no card of any frame, in a year or in a month", () => {
    let frames = 0;
    for (const context of [recapContext(), recapContext(monthDocument())]) {
      eachCard(context, (container, where) => {
        frames += 1;
        expect(container.innerHTML, where).not.toMatch(/shadow/i);
        // A ring utility is a box-shadow too (`ring-2`, `inset-ring`): it does not say "shadow" anywhere in the markup.
        const rings = [...container.querySelectorAll("[class]")].flatMap((element) => [...element.classList].filter((token) => /^(?:[\w-]+:)*(?:inset-)?ring(?:-|$)/.test(token)));
        expect(rings, where).toEqual([]);
      });
    }
    expect(frames).toBeGreaterThan(20);
  });

  it("catches a ring utility, which is a box-shadow that does not say so", () => {
    const element = document.createElement("div");
    element.className = "rounded-full focus-visible:ring-2 inset-ring-1 ring-white/10 ringed";
    const rings = [...element.classList].filter((token) => /^(?:[\w-]+:)*(?:inset-)?ring(?:-|$)/.test(token));
    expect(rings).toEqual(["focus-visible:ring-2", "inset-ring-1", "ring-white/10"]);
  });

  // The identity row's avatar had a ring of the night's faint white, as a wrapper behind the picture; on the card's own surface, which is
  // mostly pale, a white ring is no ring, so the avatar is drawn alone. Nothing sits between its box and the row.
  it("draws the avatar of the identity row alone, with no ring or wrapper around it", () => {
    const identity = within(frame("story")).getByTestId("share-identity");
    const avatar = identity.querySelector("img")!.parentElement!;
    expect(avatar).toHaveStyle({ width: "32px", height: "32px" });
    expect(avatar.parentElement).toBe(identity);
    expect(avatar.className).not.toMatch(/shadow|ring|outline/);
  });

  // The link preview (OgImages.tsx) has no ring on its avatar, and the landscape image is the same design (Ruling R2, R14).
  it("draws the avatar of the landscape image with no ring at all", () => {
    const avatar = within(frame("landscape", "summary")).getByTestId("share-landscape").querySelector("img")!.parentElement!;
    expect(avatar).toHaveStyle({ width: "112px", height: "112px" });
    expect(avatar.parentElement).toHaveClass("flex", "flex-1", "items-center", "gap-4");
    expect(avatar.className).not.toMatch(/shadow|ring|outline/);
  });
});

// The review of the whole branch, Ruling R44: a frame is a picture of a fixed size, drawn at 3x. A class of Tailwind's own scales (the type,
// the radius, the containers) is in rem, which is the browser's text size, so a reader whose browser sets the text larger would draw an
// image whose type and corners had grown (the spacing is in pixels already: the frame sets `--spacing`). Every class in a frame is in
// pixels or in a ratio, in the story, the post and the landscape. The page keeps the type and the corners it always had.
describe("the browser's text size", () => {
  /** The classes of Tailwind's scales that are in rem, and any class with an arbitrary value in rem or in the viewport's units. */
  const SIZED_BY_THE_TEXT_SIZE = [
    /^text-(?:xs|sm|base|lg|xl|[2-9]xl)$/,
    /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|4xl))?$/,
    /^(?:min-|max-)?[wh]-(?:3xs|2xs|xs|sm|md|lg|xl|[2-7]xl|prose)$/,
    /\[[^\]]*\d(?:rem|rlh|vw|vh|dvw|dvh|svw|svh|lvw|lvh)\b[^\]]*\]/,
  ];
  const sizedByTheTextSize = (root: HTMLElement) =>
    [...root.querySelectorAll("*")].flatMap((element) => [...element.classList].filter((name) => SIZED_BY_THE_TEXT_SIZE.some((rule) => rule.test(name))));

  const contexts = () => [recapContext(), recapContext(monthDocument())];

  it.each(["story", "post"] as const)("sizes nothing in a %s frame of any card, with its body", (size) => {
    for (const ctx of contexts()) {
      for (const view of cardViews(ctx)) {
        const { container, unmount } = render(
          <ShareFrame ctx={ctx} size={size} view={view}>
            <CardBody view={view} mode={size} ctx={ctx} />
          </ShareFrame>,
        );
        expect(sizedByTheTextSize(container), `${view.id} in ${size}`).toEqual([]);
        unmount();
      }
    }
  });

  it("sizes nothing in the landscape frame", () => {
    for (const ctx of contexts()) {
      const { container, unmount } = render(<ShareFrame ctx={ctx} size="landscape" view={viewOf("summary", ctx)} />);
      expect(sizedByTheTextSize(container), "summary in landscape").toEqual([]);
      unmount();
    }
  });

  it("finds the classes it looks for", () => {
    const { container } = render(<div className="text-base"><p className="rounded-md">a</p><p className="rounded-[0.5rem]">b</p><p className="w-[10rem]">c</p><p className="text-[16px] rounded-[6px]">d</p></div>);
    expect(sizedByTheTextSize(container)).toEqual(["text-base", "rounded-md", "rounded-[0.5rem]", "w-[10rem]"]);
  });

  // The page's own type is the browser's: the name on the cover is set in the text size's scale there (1.125 rem, the theme's `text-lg`), and
  // in pixels in an image, which is what the test above holds the frames to.
  it("leaves the page's own convention alone", () => {
    const cover = cardViews(recapContext()).find((view) => view.id === "cover")!;
    const { container } = render(<CardBody view={cover} mode="page" ctx={recapContext()} />);
    expect(sizedByTheTextSize(container)).toContain("text-lg");
  });
});

describe("no backdrop-filter", () => {
  // UI §11: snapdom draws a hole where one is.
  it("is nowhere in the frame", () => {
    for (const size of ["story", "post", "landscape"] as const) {
      const node = frame(size, "summary");
      expect(node.outerHTML).not.toMatch(/backdrop/);
      cleanup();
    }
  });
});
