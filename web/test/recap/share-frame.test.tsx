import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody } from "@/app/components/recap/cards/CardBody";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { surfaceOf } from "@/app/components/recap/surfaces";
import { SHARE_SIZES, type ShareSize } from "@/lib/recap/config";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import type { DeckCardId, RecapContext } from "@/lib/recap/views/context";
import { cardViews, summaryView, type CardView } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, monthDocument, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import {
  RING_UTILITY,
  expectImageSafe,
  expectNoTextUnder,
  expectOnlyRolesAndFixedColours,
  expectSparkles,
  namingWhatAnImageCannotHave,
  sizesIn,
  styleSizesIn,
} from "./card-helpers";
import { allDeclarationsOf, selectorsContaining } from "./css";
import { byWholeText, textBeforeBreaks, textsOf } from "./text-queries";
import { untitledMonthDocument } from "./untitled-month";

// The frame every share image shares (spec §11): the card itself on its own surface, with who it is on top and the address and the note
// on the numbers at the foot. jsdom lays out nothing, so these tests read what the frame holds and the classes that size it; the lines it
// breaks and the room its body has are measured in a real browser (Task 15's report).

afterEach(() => {
  cleanup();
});

const ctx = recapContext();
const monthCtx = recapContext(monthDocument());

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

/**
 * The surface that each card of a year and of a month lies on (spec §7.1, §8.1), written out by hand: the highlight is a month's card alone, and the
 * rhythm, the series, the platforms, the milestones, the archetype and the badges a year's.
 */
const OWN_SURFACE: Record<"year" | "month", Record<string, string>> = {
  year: {
    cover: "light", tease: "soft", totals: "base", rhythm: "soft", calendar: "light", longest: "soft", night: "sky", bookends: "light",
    series: "base", platforms: "soft", milestones: "deep", archetype: "light", badges: "base", summary: "light",
  },
  month: {
    cover: "light", tease: "soft", totals: "base", calendar: "light", longest: "soft", night: "sky", bookends: "light", highlight: "base", summary: "light",
  },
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

  // The sky's city stands on the bottom of the paper, so how high it is depends on what is under the late night's window, and that is not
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
  // Spec §7.1 and §8.1: a frame is the card's own paper, a year's and a month's alike, and the dots that the surface paints are all the texture it has.
  // No card is framed in the night: the paper of a frame is never `.recap-night`, and it has no stars of its own.
  it.each(["story", "post"] as const)("is the own surface of every card of a year and of a month, in a %s", (size) => {
    for (const [kind, context] of [["year", ctx], ["month", monthCtx]] as const) {
      const views = cardViews(context);
      expect(views.map((view) => view.id).sort(), kind).toEqual(Object.keys(OWN_SURFACE[kind]).sort());
      for (const view of views) {
        const where = `${kind} ${view.id}`;
        const { container } = render(<ShareFrame ctx={context} size={size} view={view}><p>本文</p></ShareFrame>);
        const root = container.firstElementChild!;
        expect(root, where).toHaveClass(`recap-surface-${OWN_SURFACE[kind][view.id]!}`, "overflow-hidden");
        expect(root.classList.contains("recap-night"), where).toBe(false);
        expect(root.querySelector("[data-star]"), where).toBeNull();
        cleanup();
      }
    }
  });

  // Task 9: a month's calendar is the stamp card, so its frame is the light paper; and so is a year's, the stamp book of release 2's Task 5. Each
  // frame draws its card whole, with every stamp or dot, and nothing waits for the page's motion.
  it.each(["story", "post"] as const)("is the light of the stamp card of a month and of the stamp book of a year, in a %s", (size) => {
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
    const book = viewOf("calendar");
    expect(book).toMatchObject({ variant: "book" });
    const year = render(
      <ShareFrame ctx={ctx} size={size} view={book}>
        <CardBody view={book} mode={size} ctx={ctx} />
      </ShareFrame>,
    );
    const yearRoot = year.container.firstElementChild!;
    expect(yearRoot).toHaveClass("recap-surface-light", "overflow-hidden");
    expect(yearRoot.classList.contains("recap-night")).toBe(false);
    expect(yearRoot.querySelectorAll(".recap-stamp")).toHaveLength(365);
    expect(yearRoot.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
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
  // and not waiting to pop (the page's `[data-motion]` is never over a frame), and nothing in it can be pressed.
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

  // Huninn has one face, 400, and the fonts rule is never bold, never synthesized. The frame says so itself, so that the image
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

  // The stage that the frames are drawn on stands in `.recap-night-scope`, which the page's rule for the elements that default
  // to bold leaves alone (the share panel's own title asks for 900 with a utility). So the frame carries a rule of its own, for the same
  // elements and with the same exceptions but for the night and its scope: no card lies on the night any more, so no frame has `.recap-night`
  // for its root, and what a card's `<strong>` computes in an image is what it computes on the page, whatever snapdom carries over of
  // `font-synthesis`.
  describe("in globals.css", () => {
    const IN_FRAME = ".recap-share-frame :is(h1, h2, h3, h4, h5, h6, b, strong, th):not(.recap-num, .recap-num-label)";

    it("sets the elements that default to bold to 400 inside a frame, except the numbers and their labels", () => {
      expect(allDeclarationsOf(IN_FRAME)).toEqual(["font-weight: 400;"]);
    });

    it("names the elements that the page's rule names, with its exceptions but the night and the scope of it that the stage stands in", () => {
      const onPage = selectorsContaining(".recap-type :is(h1");
      expect(onPage).toHaveLength(1);
      expect(onPage[0]).toContain(".recap-night *");
      expect(onPage[0]).toContain(".recap-night-scope *");
      expect(onPage[0]!.replace(".recap-type ", ".recap-share-frame ").replace(", .recap-night *", "").replace(", .recap-night-scope *", "")).toBe(IN_FRAME);
    });

    it.each(["story", "post", "landscape"] as const)("is the class that the root of a %s frame carries, whatever its surface", (size) => {
      for (const view of cardViews(ctx)) {
        expect(frame(size, view.id), view.id).toHaveClass("recap-share-frame");
        cleanup();
      }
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
        expectImageSafe(container, `${view.id} ${size}`);
        expect(within(container).queryByText("timeline.oshi.tw")).toBeNull();
        cleanup();
      }
    }
  });

  // The landscape image had a gradient in its hours (the night's brand gradient, a `background-clip: text`), and the collector's card has none: the
  // hours are the strong colour of the palette, in the font of the numbers.
  it("is gone from the landscape image too, which draws its hours in the palette's strong colour", () => {
    for (const context of [ctx, monthCtx]) {
      const { container } = render(<ShareFrame ctx={context} size="landscape" view={viewOf("summary", context)} />);
      expect(within(container).queryByTestId("share-header")).toBeNull();
      expectImageSafe(container);
      expect(within(container).getByTestId("landscape-hours").firstElementChild).toHaveClass("recap-num", "text-recap-strong");
      cleanup();
    }
  });
});

describe("who it is", () => {
  it("is the avatar at 32 px, and the name over the recap's title", () => {
    const identity = within(frame("story")).getByTestId("share-identity");
    const avatar = identity.querySelector("img")!;
    expect(avatar).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(avatar.parentElement).toHaveAttribute("data-testid", "palette-avatar");
    expect(avatar.parentElement).toHaveClass("h-[32px]", "w-[32px]", "rounded-full");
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
    // A clamp holds nothing but text, so the number is held to its unit by a no-break space and not by a span, and so is the
    // slash to the character before it.
    expect(name.childElementCount).toBe(0);
    expect(name.textContent).toBe("汐月ミナ 2\u00a0號機\u00a0/ Shiozuki Mina 2nd Season Official");
    expect(name).toHaveClass("text-balance", "break-keep");
  });

  it("is in the text colour of the surface it is on", () => {
    expect(within(frame("story")).getByTestId("share-identity")).toHaveClass("text-surface-fg");
  });

  it("loads the avatar at once: the frame is drawn off the screen, where a late picture would never be asked for", () => {
    const avatar = within(frame("story")).getByTestId("share-identity").querySelector("img")!;
    expect(avatar).not.toHaveAttribute("loading");
  });

  // The initial is the palette's, `strong` on `soft`, as it is in the card under the row (PaletteAvatar), and not the site's brand gradient
  // with a white initial, which put two looks of the same avatar in one image when the share panel could not fetch the picture.
  it("is the channel's initial in the palette's colours when the avatar is not there", () => {
    const doc = yearDocument();
    doc.channel.avatar = null;
    const identity = within(frame("story", "rhythm", recapContext(doc))).getByTestId("share-identity");
    expect(identity.querySelector("img")).toBeNull();
    const initial = within(identity).getByText("汐");
    expect(initial).toHaveClass("text-recap-strong");
    expect(initial.parentElement).toHaveAttribute("data-testid", "palette-avatar");
    expect(initial.parentElement).toHaveClass("bg-recap-soft", "h-[32px]", "w-[32px]", "rounded-full");
    expect(identity.innerHTML).not.toMatch(/accent-pink|accent-blue|text-white/);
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

  // The slug of the address of a channel with a long name is a run with no break in it, which must not push the frame wider; and the note
  // breaks only between its phrases, balanced, with the number held to its unit.
  it("falls back to breaking the address anywhere only when it has to, and breaks the note between its phrases, balanced", () => {
    const [url, note] = [...within(frame("story")).getByTestId("share-footer").children];
    expect(url!.className).toContain("[overflow-wrap:anywhere]");
    expect(note).toHaveClass("text-balance", "break-keep");
    // Each phrase of the note is held whole, with its dot at the end of it, so that a line breaks after a dot, and never inside a phrase or before a dot.
    expect([...note!.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual([
      "非官方統計 ·", "算到 12/31 ·", "YouTube 全年 ·", "Twitch 10/1 起",
    ]);
  });

  // The address breaks after each slash and holds a month's query to its slug, as BreakAfterSlashes says; jsdom lays nothing out, so this pins what the foot writes.
  it.each(["story", "post"] as const)("breaks the address after each slash and holds its query to its slug, with its text as it was, in a %s", (size) => {
    for (const [context, address, held] of [
      [ctx, "timeline.oshi.tw/recap/2026/mina", []],
      [monthCtx, "timeline.oshi.tw/recap/2026/mina?month=11", ["?month=11"]],
    ] as const) {
      const [url] = [...within(frame(size, "totals", context)).getByTestId("share-footer").children];
      expect(url!.textContent, address).toBe(address);
      expect(url!.textContent, address).toBe(summaryView(context).url);
      expect(textBeforeBreaks(url!), address).toEqual(["timeline.oshi.tw/", "recap/", "2026/"]);
      // The slug of this address has no hyphen, so a month's query is the one run of it that does not wrap, and a year's address has none.
      expect([...url!.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent), address).toEqual(held);
      expect(url, address).toHaveClass("[overflow-wrap:anywhere]");
      cleanup();
    }
  });

  it("is sized in pixels, the address at 10.5 and the note at 10, the smallest a frame sets", () => {
    const [url, note] = [...within(frame("story")).getByTestId("share-footer").children];
    expect(url).toHaveClass("text-[10.5px]");
    expect(note).toHaveClass("text-[10px]");
  });
});

describe("what the card already says for itself", () => {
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
  // Spec §11: the collector's card as a picture of 400 x 210, on its light paper. On the left the avatar, the name and the title (a month with no title
  // has no line for it); on the right the hours, the other two numbers on one line, the address and the note. It is drawn from the stats of the summary
  // view, in the surface's colours and the palette's roles, and a year's link preview (OgImages.tsx) draws it again.
  const landscape = (context: RecapContext = monthCtx) => within(frame("landscape", "summary", context)).getByTestId("share-landscape");
  const named = (name: string) => {
    const doc = monthDocument();
    doc.channel.displayName = name;
    return recapContext(doc);
  };
  const testIds = (element: Element) => [...element.children].map((part) => part.getAttribute("data-testid"));

  it("puts the avatar, the name and the title on the left, and the period, the hours, two numbers, the address and the note on the right", () => {
    const node = landscape();
    const left = within(node).getByTestId("landscape-identity");
    const right = within(node).getByTestId("landscape-numbers");
    expect([...node.children]).toEqual([left, right]);
    expect(left.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(testIds(left)).toEqual(["palette-avatar", "landscape-name", "landscape-title"]);
    expect(within(left).getByTestId("landscape-name")).toHaveTextContent("汐月ミナ");
    expect(within(left).getByTestId("landscape-title")).toHaveTextContent("500 場紀念");
    expect(testIds(right)).toEqual(["landscape-period", "landscape-hours", "landscape-more", "landscape-url", "landscape-note"]);
    expect(within(right).getByTestId("landscape-period")).toHaveTextContent("2026 年 11 月");
    expect(within(right).getByTestId("landscape-hours")).toHaveTextContent("60小時");
    expect(within(right).getByTestId("landscape-more")).toHaveTextContent("18 場直播 · 最長 8.0 小時");
    expect(within(right).getByTestId("landscape-url")).toHaveTextContent("timeline.oshi.tw/recap/2026/mina?month=11");
    expect(within(right).getByTestId("landscape-note")).toHaveTextContent("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
  });

  it("says the words of the summary view, which are the collector's card's", () => {
    for (const context of [ctx, monthCtx]) {
      const view = summaryView(context);
      const node = landscape(context);
      expect(within(node).getByTestId("landscape-period").textContent).toBe(view.period);
      expect(within(node).getByTestId("landscape-url").textContent).toBe(view.url);
      expect(within(node).getByTestId("landscape-note").textContent).toBe(view.note);
      expect(within(node).getByTestId("landscape-hours")).toHaveTextContent(`${view.stats[0]!.value}${view.stats[0]!.label}`);
      expect(within(node).getByTestId("landscape-name").textContent).toBe(view.name);
      cleanup();
    }
  });

  it("is on the light paper that the collector's card lies on, and not on the night", () => {
    const root = frame("landscape", "summary", monthCtx);
    expect(root).toHaveClass("recap-surface-light", "overflow-hidden");
    expect(root.classList.contains("recap-night")).toBe(false);
    expect(within(root).getByTestId("share-landscape")).toHaveClass("text-surface-fg");
  });

  // Spec §9.2: a year is counted as a month is, and titled by its archetype. The 歌回系 sticker of a channel that sings follows the title, as on
  // the card, and sits over the avatar's bottom-right: out of the flow, against the column, whose first child is the avatar of 96 px, from the lower
  // half of the avatar down, and at the column's right, which is 14 px past the avatar's. jsdom lays nothing out, so these are the classes that put it there.
  it("titles a year's landscape with its archetype and its sticker", () => {
    const node = landscape(ctx);
    expect(within(node).getByTestId("landscape-hours")).toHaveTextContent("512小時");
    expect(within(node).getByTestId("landscape-more")).toHaveTextContent("182 場直播 · 最長 11.6 小時");
    expect(within(node).getByTestId("landscape-url")).toHaveTextContent("timeline.oshi.tw/recap/2026/mina");
    expect(within(node).getByTestId("landscape-title").textContent).toBe("黃金時段 × 穩定");
    expect(testIds(within(node).getByTestId("landscape-identity"))).toEqual(["palette-avatar", "landscape-name", "landscape-title"]);
    cleanup();
    const left = within(landscape(recapContext(yearEdgeDocument()))).getByTestId("landscape-identity");
    expect(testIds(left)).toEqual(["palette-avatar", "landscape-name", "landscape-title", "landscape-sticker"]);
    expect(within(left).getByTestId("landscape-title").textContent).toBe("全天候 × 高頻");
    const sticker = within(left).getByTestId("landscape-sticker");
    expect(sticker.textContent).toBe("歌回系");
    expect(sticker).toHaveClass("rounded-full", "bg-[#FDE68A]", "text-recap-ink", "rotate-[6deg]", "whitespace-nowrap", "text-[11px]", "absolute");
    expect(left).toHaveClass("relative");
    expect(left.firstElementChild).toHaveClass("h-[96px]", "w-[96px]");
    const top = Number(/(?:^|\s)top-\[(\d+)px\](?:\s|$)/.exec(sticker.className)?.[1]);
    expect(top).toBeGreaterThanOrEqual(48);
    expect(top).toBeLessThanOrEqual(78);
    expect(sticker.className).toMatch(/(^|\s)right-(\d|\[)/);
  });

  // Review Focus 4: a month that earns no title has no line for it, and no placeholder in its place.
  it("leaves the title out of a month that has none, and keeps the avatar and the name", () => {
    const node = landscape(recapContext(untitledMonthDocument()));
    expect(within(node).queryByTestId("landscape-title")).toBeNull();
    expect(node).not.toHaveTextContent(/稱號/);
    expect(testIds(within(node).getByTestId("landscape-identity"))).toEqual(["palette-avatar", "landscape-name"]);
    expect(within(node).getByTestId("landscape-more")).toHaveTextContent("18 場直播 · 最長 5.0 小時");
  });

  // The longest stream is a number of the card only where there is one.
  it("leaves 「最長」 and the dot out where the month has no longest stream", () => {
    const doc = monthDocument();
    doc.summary.longest = null;
    const more = within(landscape(recapContext(doc))).getByTestId("landscape-more");
    expect(more.textContent).toBe("18 場直播");
    expect(more).not.toHaveTextContent(/最長|·/);
  });

  // The hours are the collector's card's, which are the totals card's: a month of one stream of 354 minutes is 5.9, beside its longest stream of
  // 5.9 on the line under it, where whole hours would print 5.
  it("writes the hours of a month of one stream with one decimal, not less than the longest stream on the line under them", () => {
    const doc = monthDocument();
    doc.totals.minutes = 354;
    doc.totals.sessions = 1;
    doc.totals.activeDays = 1;
    doc.summary.longest = { ...doc.summary.longest!, minutes: 354 };
    const node = landscape(recapContext(doc));
    expect(within(node).getByTestId("landscape-hours").textContent).toBe("5.9小時");
    expect(within(node).getByTestId("landscape-more").textContent).toBe("1 場直播 · 最長 5.9 小時");
  });

  // hydai (2026-12-11): the picture names its month. It is the cover's period line scaled down (13 px for the cover's 16): one line, with the
  // numbers held to their units, at the top of the right column and over the hours, which it reads as a heading for.
  it("names the period at the top of the right column, over the hours, on one line, in the cover's period style scaled down", () => {
    const right = within(landscape()).getByTestId("landscape-numbers");
    const period = within(right).getByTestId("landscape-period");
    expect(period.tagName).toBe("P");
    expect(right.firstElementChild).toBe(period);
    expect(period.nextElementSibling).toBe(within(right).getByTestId("landscape-hours"));
    expect(period).toHaveClass("recap-num-label", "text-[13px]", "leading-[1.3]", "tracking-[0.04em]", "whitespace-nowrap", "text-recap-strong");
    expect([...period.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
    expect(period.textContent).toBe("2026 年 11 月");
  });

  it("names a year by its year, and the month of a titled and of an untitled month alike", () => {
    expect(within(landscape(ctx)).getByTestId("landscape-period").textContent).toBe("2026 年");
    cleanup();
    expect(within(landscape(recapContext(untitledMonthDocument()))).getByTestId("landscape-period").textContent).toBe("2026 年 11 月");
  });

  it("sets the hours at 44 px in the font of the numbers and the strong colour, with 「小時」 after it", () => {
    const hours = within(landscape()).getByTestId("landscape-hours");
    const [number, unit] = [...hours.children];
    expect(number).toHaveTextContent("60");
    expect(number).toHaveClass("recap-num", "text-[44px]", "leading-none", "text-recap-strong");
    expect(unit).toHaveTextContent("小時");
    expect(unit).toHaveClass("whitespace-nowrap");
    expect(unit!.className).not.toMatch(/font-|recap-num/);
    expect(hours.className).not.toMatch(/tracking/);
  });

  it("holds the numbers of the line under the hours to their units", () => {
    const more = within(landscape()).getByTestId("landscape-more");
    // 「播 ·」 is the line's dot, held to the character before it: a line breaks after it and never before it.
    expect([...more.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["18 場", "播 ·", "8.0 小時"]);
    expect(more).toHaveClass("text-balance");
  });

  // The picture is drawn in the tokens of its surface and the roles of its palette, as the card is, and not in the night's fixed colours.
  it("is painted in the surface's tokens and the palette's roles, with none of the night's colours, no gradient text and no bold", () => {
    for (const context of [ctx, monthCtx, recapContext(yearEdgeDocument()), recapContext(untitledMonthDocument()), named(NAME_BEYOND)]) {
      const node = landscape(context);
      expectOnlyRolesAndFixedColours(node);
      expect(node.outerHTML).not.toMatch(/#(?:F8FAFC|CBD5E1|A5B4CB|E2E8F0)|recap-gradient-text|font-(?:bold|black)|landscape-pill/i);
      for (const id of ["landscape-more", "landscape-url", "landscape-note", "landscape-name"]) expect(within(node).getByTestId(id), id).not.toHaveClass("text-recap-strong");
      cleanup();
    }
  });

  it("paints the title in the palette's base, with the colour that reads on it", () => {
    const title = within(landscape()).getByTestId("landscape-title");
    expect(title).toHaveClass("rounded-full", "bg-recap-base", "text-recap-on-base", "whitespace-nowrap");
    expect(title.childElementCount).toBe(0);
  });

  // A picture scales down but keeps to 10 px, which is 30 px of the image.
  it("sets nothing under 10 px", () => {
    for (const context of [ctx, monthCtx, recapContext(yearEdgeDocument()), recapContext(untitledMonthDocument()), named(NAME_22)]) {
      const sizes = sizesIn(landscape(context));
      expect(sizes.length).toBeGreaterThan(5);
      for (const size of sizes) expect(size).toBeGreaterThanOrEqual(10);
      cleanup();
    }
  });

  it("ends with the address, which falls back to breaking anywhere only when it has to, and the note, which breaks between its phrases, balanced", () => {
    const node = landscape(ctx);
    const url = within(node).getByTestId("landscape-url");
    const note = within(node).getByTestId("landscape-note");
    expect(url.className).toContain("[overflow-wrap:anywhere]");
    expect(note).toHaveClass("text-balance", "break-keep");
    // The foot's note breaks the same way: each phrase held whole, its dot at the end of it.
    expect([...note.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual([
      "非官方統計 ·", "算到 12/31 ·", "YouTube 全年 ·", "Twitch 10/1 起",
    ]);
    expect(testIds(within(node).getByTestId("landscape-numbers")).slice(-2)).toEqual(["landscape-url", "landscape-note"]);
  });

  // The address of the picture is written as the foot's is (BreakAfterSlashes).
  it("breaks the address after each slash and holds its query to its slug, with its text as it was", () => {
    for (const [context, address, held] of [
      [ctx, "timeline.oshi.tw/recap/2026/mina", []],
      [monthCtx, "timeline.oshi.tw/recap/2026/mina?month=11", ["?month=11"]],
    ] as const) {
      const url = within(landscape(context)).getByTestId("landscape-url");
      expect(url.textContent, address).toBe(address);
      expect(url.textContent, address).toBe(summaryView(context).url);
      expect(textBeforeBreaks(url), address).toEqual(["timeline.oshi.tw/", "recap/", "2026/"]);
      // The slug of this address has no hyphen, so a month's query is the one run of it that does not wrap, and a year's address has none.
      expect([...url.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent), address).toEqual(held);
      expect(url, address).toHaveClass("[overflow-wrap:anywhere]");
      cleanup();
    }
  });

  it("has 14 px of room on every side", () => {
    expect(landscape()).toHaveClass("px-3.5", "py-3.5");
  });

  // The name of the longest that is published is whole, in two lines at most, and breaks as a headline does; a name beyond it is cut to
  // two lines, with the 「…」 on an element that holds nothing but text.
  it("sets a published name whole, and cuts only a name beyond the longest that is published, to two balanced lines", () => {
    const whole = within(landscape(named(NAME_22))).getByTestId("landscape-name");
    expect(whole).toHaveClass("text-balance", "break-keep", "wrap-anywhere");
    expect(whole).not.toHaveClass("line-clamp-2");
    // The space before the slash is a no-break space, so that no line starts with the slash.
    expect(whole.textContent).toBe(NAME_22.replace(" /", "\u00a0/"));
    cleanup();
    const beyond = within(landscape(named(NAME_BEYOND))).getByTestId("landscape-name");
    expect(beyond).toHaveClass("line-clamp-2", "text-balance", "break-keep", "wrap-anywhere");
    expect(beyond.childElementCount).toBe(0);
    expect(beyond.textContent).toBe(NAME_BEYOND.replace(" /", "\u00a0/"));
    expect(beyond).toHaveAttribute("title", NAME_BEYOND);
  });

  // The number is held to its unit by a no-break space (U+00A0), and the two characters of 「週年」 to each other by a word joiner (U+2060).
  it("holds a number in a long name to its unit, and 「週年」 whole, in the same piece of text", () => {
    const name = within(landscape(named("星見ミナ 2 號機 3 週年 / Mina Unit 2"))).getByTestId("landscape-name");
    expect(name.childElementCount).toBe(0);
    expect(name.textContent).toBe("星見ミナ 2\u00a0號機 3\u00a0週\u2060年\u00a0/ Mina Unit 2");
  });

  it("draws the channel's initial where the avatar is not there", () => {
    const doc = monthDocument();
    doc.channel.avatar = null;
    const left = within(landscape(recapContext(doc))).getByTestId("landscape-identity");
    expect(left.querySelector("img")).toBeNull();
    expect(within(left).getByText("汐")).toBeInTheDocument();
  });

  it("loads the avatar at once: the frame is drawn off the screen, where a late picture would never be asked for", () => {
    expect(landscape().querySelector("img")).not.toHaveAttribute("loading");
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

  // Nothing in a picture can be pressed, and nothing in it moves.
  it("holds nothing to press and nothing that moves", () => {
    const node = landscape();
    expect(node.querySelectorAll("a, button, input, select, textarea, [tabindex]")).toHaveLength(0);
    expect(node.querySelector("[data-motion]")).toBeNull();
  });
});

/**
 * Calls `visit` with every card of `context` as the share panel draws it, in each frame it has, and with the card on the page too
 * when `page` is set. `where` names the card and its size, for the message of a failed expectation, and `mode` is the size, or the page.
 */
function eachCard(
  context: RecapContext,
  visit: (container: HTMLElement, where: string, mode: "page" | ShareSize) => void,
  { page = false } = {},
) {
  for (const view of cardViews(context)) {
    if (page) {
      const drawn = render(<CardBody view={view} mode="page" ctx={context} />);
      visit(drawn.container, `${view.id} page`, "page");
      drawn.unmount();
    }
    for (const size of ["story", "post", "landscape"] as const) {
      if (size === "landscape" && view.id !== "summary") continue;
      const drawn = render(
        <ShareFrame ctx={context} size={size} view={view}>
          {size === "landscape" ? null : <CardBody view={view} mode={size} ctx={context} />}
        </ShareFrame>,
      );
      visit(drawn.container, `${view.id} ${size}`, size);
      drawn.unmount();
    }
  }
}

describe("every clamp", () => {
  // The review of Task 15: snapdom draws the 「…」 of a clamp only on an element with no element inside it, and in Chromium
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
  // The review of Task 15: WebKit draws a whole image at low resolution when anything in it has a box-shadow: the text of
  // every frame came out at about a third of Chromium's sharpness, and at nine tenths of it with the rings drawn another way. So
  // nothing a frame captures has one. A ring is a wrapper behind the picture, an outline, or nothing.
  it("is anywhere in no card of any frame, in a year or in a month", () => {
    let frames = 0;
    for (const context of [recapContext(), recapContext(monthDocument())]) {
      eachCard(context, (container, where) => {
        frames += 1;
        expect(container.innerHTML, where).not.toMatch(/shadow/i);
        // A ring utility is a box-shadow too (`ring-2`, `inset-ring`): it does not say "shadow" anywhere in the markup.
        const rings = [...container.querySelectorAll("[class]")].flatMap((element) => [...element.classList].filter((token) => RING_UTILITY.test(token)));
        expect(rings, where).toEqual([]);
      });
    }
    expect(frames).toBeGreaterThan(20);
  });

  it("catches a ring utility, which is a box-shadow that does not say so", () => {
    const element = document.createElement("div");
    element.className = "rounded-full focus-visible:ring-2 inset-ring-1 ring-white/10 ringed";
    const rings = [...element.classList].filter((token) => RING_UTILITY.test(token));
    expect(rings).toEqual(["focus-visible:ring-2", "inset-ring-1", "ring-white/10"]);
  });

  // The identity row's avatar had a ring of the night's faint white, as a wrapper behind the picture; on the card's own surface, which is
  // mostly pale, a white ring is no ring, so the avatar is drawn alone. Nothing sits between its box and the row.
  it("draws the avatar of the identity row alone, with no ring or wrapper around it", () => {
    const identity = within(frame("story")).getByTestId("share-identity");
    const avatar = identity.querySelector("img")!.parentElement!;
    expect(avatar).toHaveClass("h-[32px]", "w-[32px]");
    expect(avatar.parentElement).toBe(identity);
    expect(avatar.className).not.toMatch(/shadow|ring|outline/);
  });

  // The landscape image draws its avatar as a circle of 96 px in the palette's colours, with no ring.
  it("draws the avatar of the landscape image, 96 px across, with no ring at all", () => {
    const node = within(frame("landscape", "summary")).getByTestId("share-landscape");
    const avatar = node.querySelector("img")!.parentElement!;
    expect(avatar).toHaveAttribute("data-testid", "palette-avatar");
    expect(avatar).toHaveClass("h-[96px]", "w-[96px]", "rounded-full");
    expect(avatar.parentElement).toBe(within(node).getByTestId("landscape-identity"));
    expect(avatar.className).not.toMatch(/shadow|ring|outline/);
  });
});

// The review of the whole branch: a frame is a picture of a fixed size, drawn at 3x. A class of Tailwind's own scales (the type,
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

describe("what an image cannot have, in the frame itself", () => {
  // UI §11: snapdom draws a hole where a backdrop is. The frame, which every card's image has round it, is held to the whole of what an image cannot have,
  // a backdrop among it, in each size, as the cards in it are by the guards below.
  it("is named in no class and no inline style of the frame, in any size", () => {
    for (const size of ["story", "post", "landscape"] as const) {
      expectImageSafe(frame(size, "summary"));
      cleanup();
    }
  });
});

// Task 14's guards on the share images of a month. A frame is a picture that snapdom draws and the reader keeps (spec §11, §12), so what the
// cards put in it is held to what snapdom can draw and to the smallest type that an image has, for every card of a month and each frame it
// has, whatever a later task redraws. Each frame is drawn on its own, as the share panel's stage draws it, and never inside a page card's
// `[data-motion]`: a frame draws the final state, which a page card that is still counting does not. The guards themselves are in card-helpers.ts.
describe("the share images of a month", () => {
  it("is the nine cards that a month has, so that nothing below is an empty search", () => {
    expect(cardViews(monthCtx).map((view) => view.id)).toEqual(["cover", "tease", "totals", "calendar", "longest", "night", "bookends", "highlight", "summary"]);
  });

  it("names no shadow, ring, backdrop, blend or clipped gradient in a class or an inline style, in any frame of any card", () => {
    let frames = 0;
    let elements = 0;
    eachCard(monthCtx, (container, where) => {
      frames += 1;
      elements += container.querySelectorAll("*").length;
      expectImageSafe(container, where);
      // A frame is a picture of a fixed size, whatever the screen it is drawn on, and holds no step of the screen's width.
      expect(container.innerHTML, where).not.toMatch(/max-\[|min-\[|max-(?:sm|md|lg):|(?:^|[\s"])(?:sm|md|lg):/);
    });
    // Not an empty search: a story and a post for every card of a month, and the summary's landscape image, with elements in them.
    expect(frames).toBe(19);
    expect(elements).toBeGreaterThan(500);
  });

  // Spec §12: the smallest type of a frame is 10 px, which is 30 px of the image.
  it("sets no text under 10 px in any frame of any card", () => {
    let texts = 0;
    eachCard(monthCtx, (container, where) => {
      texts += textsOf(container).length;
      expectNoTextUnder(container, 10, where);
    });
    // Not an empty search: the frames hold pieces of text, and each frame names the sizes that it sets them in.
    expect(texts).toBeGreaterThan(200);
  });

  // Spec §6: a card has one to three four-point stars, which are counted on the page.
  it("draws one to three sparkles on the page, on every card of a month", () => {
    for (const view of cardViews(monthCtx)) {
      const { container, unmount } = render(<CardBody view={view} mode="page" ctx={monthCtx} />);
      expectSparkles(container, 1, 3, view.id);
      unmount();
    }
  });

  // What a guard looks for it must be able to find, so each is held to markup that has what it is looking for.
  it("finds what it looks for: a shadow, a ring, a backdrop, a blend and a clipped gradient, in a class or in an inline style", () => {
    const { container } = render(
      <div>
        <p className="shadow-md">a</p>
        <p className="mt-2 backdrop-blur-sm">b</p>
        <p className="mix-blend-multiply">c</p>
        <p className="bg-clip-text">d</p>
        <p className="recap-gradient-text">e</p>
        <p style={{ boxShadow: "0 0 4px red" }}>f</p>
        <p style={{ backdropFilter: "blur(4px)" }}>g</p>
        <p style={{ mixBlendMode: "multiply" }}>h</p>
        <p style={{ backgroundClip: "text" }}>i</p>
        <p className="inset-ring-1">j</p>
        <p className="rounded-full max-[359px]:ring-2">k</p>
        <p className="text-[12px] rounded-full bg-recap-base ringed spring-4" style={{ fontSize: 12 }}>fine</p>
      </div>,
    );
    expect(namingWhatAnImageCannotHave(container)).toEqual([
      "<p> names shadow",
      "<p> names backdrop",
      "<p> names mix-blend",
      "<p> names bg-clip",
      "<p> names recap-gradient-text",
      "<p> names shadow",
      "<p> names backdrop",
      "<p> names mix-blend",
      "<p> names background-clip",
      "<p> names inset-ring",
      "<p> names ring",
    ]);
    expect(() => expectImageSafe(container)).toThrow();
  });

  it("finds what it looks for: a size under 10 px, named by a class or by an inline style, on a text or on what only gives its size to one", () => {
    const { container } = render(
      <div>
        <p className="text-[9.5px]">named</p>
        <p style={{ fontSize: 9 }}>styled</p>
        <div className="text-[9px]">
          <p>
            <span>inherited</span>
          </p>
        </div>
        <div className="text-[14px]">
          <p>
            <span className="text-[11px]">sized</span>
          </p>
        </div>
        <p>
          <span>unsized</span>
        </p>
      </div>,
    );
    expect([...sizesIn(container), ...styleSizesIn(container)].filter((size) => size < 10)).toEqual([9.5, 9, 9]);
    expect(() => expectNoTextUnder(container, 10)).toThrow();
    expect(() => expectNoTextUnder(container, 9)).not.toThrow();
    // A frame that names no size is one that the guard has not read, and it fails.
    expect(() => expectNoTextUnder(render(<p>no size named</p>).container, 10)).toThrow();
  });

  // What the colour guard looks for it must be able to find too: a colour that is no role and none of the four fixed colours, in each way that a colour is
  // written. jsdom turns a hex or an hsl() of an inline style into an rgb() and keeps an oklch() as it is, so the hsl() is tried in a class.
  it.each([
    ["a hex in a class", <p className="bg-[#123456]">a</p>, "#123456"],
    ["an rgb() in a style", <p style={{ color: "rgb(1, 2, 3)" }}>b</p>, "rgb(1,2,3)"],
    ["an oklch() in a class", <p className="bg-[oklch(0.7_0.1_200)]">c</p>, "oklch("],
    ["an oklch() in a style", <p style={{ color: "oklch(70% 0.1 200)" }}>d</p>, "oklch("],
    ["an hsl() in a class", <p className="text-[hsl(200,50%,50%)]">e</p>, "hsl("],
    ["an hsla() in a class", <p className="border-[hsla(200,50%,50%,0.5)]">f</p>, "hsla("],
  ] as Array<[string, ReactElement, string]>)("finds what it looks for: %s that is no role and no fixed colour", (_written, markup, named) => {
    // It is the colour that the guard names, and not something else of the markup that it fails for.
    expect(() => expectOnlyRolesAndFixedColours(render(markup).container)).toThrow(named);
  });

  it("lets through what a card may write: the palette's roles, the four fixed colours, and a shading that it names", () => {
    const { container } = render(
      <div>
        <p className="bg-recap-base text-recap-on-base border-recap-line" style={{ color: "var(--recap-ink)" }}>roles</p>
        <p className="bg-[#FDE68A] text-[#fff] border-[#F59E0B]" style={{ fill: "rgb(251, 191, 36)" }}>fixed</p>
        <p className="bg-white">white</p>
      </div>,
    );
    expect(() => expectOnlyRolesAndFixedColours(container)).not.toThrow();
    // A shading is named to be let through, whichever way it is written.
    const shaded = render(<p className="bg-[hsla(0,0%,0%,0.1)] text-[oklch(0_0_0/0.1)]">shading</p>).container;
    expect(() => expectOnlyRolesAndFixedColours(shaded)).toThrow("hsla(0,0%,0%,0.1)");
    expect(() => expectOnlyRolesAndFixedColours(shaded, { shading: ["hsla(0,0%,0%,0.1)", "oklch(0_0_0/0.1)"] })).not.toThrow();
  });

  // What it holds a card to besides the colours it writes: no colour of Tailwind's own palette, no bold, and nothing that no image can have. Each is
  // named in the failure by what the markup wrote, which the patterns of the guard do not spell out.
  it.each([
    ["a colour of Tailwind's palette", <p className="bg-red-500">g</p>, "bg-red-500"],
    ["bold", <p className="font-bold">h</p>, "font-bold"],
    ["a shadow, which no image can have", <p className="shadow-md">i</p>, "shadow-md"],
  ] as Array<[string, ReactElement, string]>)("finds %s", (_written, markup, named) => {
    expect(() => expectOnlyRolesAndFixedColours(render(markup).container)).toThrow(named);
  });

  // A guard that runs over several periods or sizes of a card says which of them failed, for the shading it was not told of as for the rest.
  it("says where it failed, when it is told", () => {
    expect(() => expectOnlyRolesAndFixedColours(render(<p className="bg-red-500">g</p>).container, { where: "the page, 2026" })).toThrow("the page, 2026");
    const shaded = render(<p className="bg-[hsla(0,0%,0%,0.1)]">shading</p>).container;
    expect(() => expectOnlyRolesAndFixedColours(shaded, { where: "the post, 2026-11" })).toThrow("the post, 2026-11");
  });
});

// Review Focus 4: the share images of a year, held to what a month's are, for every card of every year that the fixtures have: the year of the mockups, a
// year at its edges (no records card, a channel that began late, a title with a sticker) and a debut year (no platforms and no archetype). Each card is drawn in
// a story and in a post as the share panel's stage draws it, with its body, and the summary in its landscape too; each image is held to what snapdom can draw
// and to the smallest type that an image has, and each page to one to three stars.
describe("the share images of a year", () => {
  it("guards every share image of a year: no banned effect, nothing under 10 px, one to three sparkles", () => {
    const seen = { pages: 0, images: 0 };
    for (const [name, doc] of [["a year", yearDocument()], ["a year at its edges", yearEdgeDocument()], ["a debut year", yearDebutDocument()]] as const) {
      eachCard(
        recapContext(doc),
        (container, where, mode) => {
          const at = `${name}: ${where}`;
          if (mode === "page") {
            expectSparkles(container, 1, 3, at);
            seen.pages += 1;
          } else {
            expectImageSafe(container, at);
            expectNoTextUnder(container, 10, at);
            // A frame is a picture of a fixed size, whatever the screen it is drawn on, and holds no step of the screen's width.
            expect(container.innerHTML, at).not.toMatch(/max-\[|min-\[|max-(?:sm|md|lg):|(?:^|[\s"])(?:sm|md|lg):/);
            seen.images += 1;
          }
        },
        { page: true },
      );
    }
    // Not an empty search: 14, 12 and 12 cards, a story and a post of each, and a landscape of each summary.
    expect(seen).toEqual({ pages: 38, images: 38 * 2 + 3 });
  });
});
