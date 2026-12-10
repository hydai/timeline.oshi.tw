import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody } from "@/app/components/recap/cards/CardBody";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { SHARE_SIZES, type ShareSize } from "@/lib/recap/config";
import { SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";
import { landscapePills } from "@/lib/recap/share";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews, summaryView } from "@/lib/recap/views/labels";
import type { CardId } from "@/lib/recap/types";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";
import { byWholeText } from "./text-queries";

// The frame every share image shares (UI §7.3): the night with its stars, a header, who it is, the card, and the address with the
// note on the numbers. jsdom lays out nothing, so these tests read what the frame holds and the classes that size it; the lines it
// breaks and the room its body has are measured in a real browser (Task 15's report).

afterEach(cleanup);

const ctx = recapContext();
const NAME_22 = "音魂ヒビク / Otodama Hibiku";

/** The frame of a card, with a body that is only a word, so that the chrome is what is read. */
function frame(size: ShareSize, card: CardId = "rhythm", context = ctx) {
  const { container } = render(
    <ShareFrame ctx={context} size={size} card={card}>
      <p>本文</p>
    </ShareFrame>,
  );
  return container.firstElementChild as HTMLElement;
}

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

  it("is the night, with its nine stars", () => {
    const night = frame("story");
    expect(night).toHaveClass("recap-night", "overflow-hidden");
    expect(night.querySelectorAll("[data-star]")).toHaveLength(9);
  });

  // The frame sets its text in the Huninn subset that the share image loads, and hands the text font and the number font to whatever
  // inside it reads them (`.recap-num`), as the page's `.recap-type` does with the next/font families.
  it.each([
    ["story", "share-content"],
    ["post", "share-content"],
    ["landscape", "share-landscape"],
  ] as const)("sets the %s frame's text in the share fonts, and gives its numbers theirs", (size, testId) => {
    const content = within(frame(size)).getByTestId(testId);
    expect(content.style.fontFamily).toBe(SHARE_TEXT_FONT);
    expect(content.style.getPropertyValue("--recap-text-font")).toBe(SHARE_TEXT_FONT);
    expect(content.style.getPropertyValue("--recap-number-font")).toBe(SHARE_NUMBER_FONT);
  });

  it("lays its spacing out in pixels, so that the browser's text size does not change the image", () => {
    const content = frame("post").querySelector<HTMLElement>("[data-testid='share-content']")!;
    expect(content.style.getPropertyValue("--spacing")).toBe("4px");
  });

  it("draws no link, button or tab stop: an image has nothing to press", () => {
    for (const size of ["story", "post", "landscape"] as const) {
      const node = frame(size, "summary");
      expect(node.querySelectorAll("a, button, input, select, textarea, [tabindex]")).toHaveLength(0);
      cleanup();
    }
  });
});

describe("the header", () => {
  it("is the site's name in the gradient on the left and the recap's title on the right", () => {
    const header = within(frame("story")).getByTestId("share-header");
    const [wordmark, title] = [...header.children];
    expect(wordmark).toHaveTextContent("timeline.oshi.tw");
    expect(wordmark).toHaveClass("recap-gradient-text");
    expect(title).toHaveTextContent("2026 直播回顧");
  });

  it("names a month's recap with its month", () => {
    const header = within(frame("post", "rhythm", recapContext(monthDocument()))).getByTestId("share-header");
    expect(header).toHaveTextContent("2026 年 11 月直播回顧");
  });

  it("holds the title to one line", () => {
    const title = within(frame("story")).getByTestId("share-header").children[1]!;
    expect(title).toHaveClass("whitespace-nowrap");
  });
});

describe("who it is", () => {
  it("is the avatar at 40 px, the name and what the numbers cover", () => {
    const identity = within(frame("story")).getByTestId("share-identity");
    const avatar = identity.querySelector("img")!;
    expect(avatar).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(avatar.parentElement).toHaveStyle({ width: "40px", height: "40px" });
    expect(within(identity).getByText("汐月ミナ")).toBeInTheDocument();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
  });

  // Review Focus 1: a name of 22 characters wraps to two lines at most.
  it("holds a name to two lines", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    const identity = within(frame("story", "rhythm", recapContext(doc))).getByTestId("share-identity");
    const name = within(identity).getByText(NAME_22);
    expect(name).toHaveClass("line-clamp-2");
  });

  it("loads the avatar at once: the frame is drawn off the screen, where a late picture would never be asked for", () => {
    const avatar = within(frame("story")).getByTestId("share-identity").querySelector("img")!;
    expect(avatar).not.toHaveAttribute("loading");
  });
});

describe("the foot", () => {
  it("is the address of the recap and the note on the numbers", () => {
    const footer = within(frame("post")).getByTestId("share-footer");
    expect(footer).toHaveTextContent("timeline.oshi.tw/recap/2026/mina");
    expect(footer).toHaveTextContent("非官方統計 · 算到 2026/12/31");
  });

  it("has the month in the address of a month's recap", () => {
    const footer = within(frame("post", "rhythm", recapContext(monthDocument()))).getByTestId("share-footer");
    expect(footer).toHaveTextContent("timeline.oshi.tw/recap/2026/mina?month=11");
    expect(footer).toHaveTextContent("非官方統計 · 算到 2026/11/30");
  });

  it("says the same words as the summary card, which is the share image of the period", () => {
    const view = summaryView(ctx);
    const footer = within(frame("story")).getByTestId("share-footer");
    expect(footer).toHaveTextContent(view.url);
    expect(footer).toHaveTextContent(view.footnote);
  });
});

describe("what the card already says for itself (Ruling R30)", () => {
  it("leaves out the identity row for the cover, whose body is the avatar, the name and the coverage", () => {
    const node = frame("story", "cover");
    expect(within(node).queryByTestId("share-identity")).toBeNull();
    expect(within(node).getByTestId("share-header")).toBeInTheDocument();
    expect(within(node).getByTestId("share-footer")).toBeInTheDocument();
  });

  it("leaves out the identity row and the foot for the summary, which is an image with its own", () => {
    for (const size of ["story", "post"] as const) {
      const node = frame(size, "summary");
      expect(within(node).queryByTestId("share-identity")).toBeNull();
      expect(within(node).queryByTestId("share-footer")).toBeNull();
      expect(within(node).getByTestId("share-header")).toBeInTheDocument();
      cleanup();
    }
  });

  it.each(["totals", "rhythm", "calendar", "records", "bookends", "series", "platforms", "milestones", "archetype", "badges"] as const)(
    "has the identity row and the foot for the %s card",
    (card) => {
      const node = frame("post", card);
      expect(within(node).getByTestId("share-identity")).toBeInTheDocument();
      expect(within(node).getByTestId("share-footer")).toBeInTheDocument();
    },
  );
});

describe("the body", () => {
  it("is the card, between who it is and the foot", () => {
    const node = frame("story");
    const body = within(node).getByTestId("share-body");
    expect(body).toHaveTextContent("本文");
    const order = [...node.querySelectorAll("[data-testid^='share-']")].map((element) => element.getAttribute("data-testid"));
    expect(order.indexOf("share-header")).toBeLessThan(order.indexOf("share-identity"));
    expect(order.indexOf("share-identity")).toBeLessThan(order.indexOf("share-body"));
    expect(order.indexOf("share-body")).toBeLessThan(order.indexOf("share-footer"));
  });
});

describe("the landscape image", () => {
  // The same design as the link preview (OgImages.tsx): the avatar on the left, and on the right the name, the coverage, the hours
  // and the pills, with the address and the note under both. landscapePills is what both draw the pills from.
  const landscape = () => within(frame("landscape", "summary")).getByTestId("share-landscape");

  it("is the avatar, the name and period, what the numbers cover, and the hours", () => {
    const node = landscape();
    expect(node.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(byWholeText("汐月ミナ的 2026")).toBeInTheDocument();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(within(node).getByTestId("landscape-hours")).toHaveTextContent("512小時");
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
      <ShareFrame ctx={ctx} size="landscape" card="rhythm">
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
        <ShareFrame ctx={context} size={size} card={view.id}>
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
            if (clamp.textContent!.includes("\u00A0")) glued += 1;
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

  it("rings the avatar of the identity row with a wrapper of 2 px", () => {
    const avatar = within(frame("story")).getByTestId("share-identity").querySelector("img")!.parentElement!;
    expect(avatar).toHaveStyle({ width: "40px", height: "40px" });
    const wrapper = avatar.parentElement!;
    expect(wrapper).toHaveClass("rounded-full", "bg-[rgba(255,255,255,0.10)]");
    expect(wrapper).toHaveStyle({ padding: "2px", margin: "-2px" });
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
          <ShareFrame ctx={ctx} size={size} card={view.id}>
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
      const { container, unmount } = render(<ShareFrame ctx={ctx} size="landscape" card="summary" />);
      expect(sizedByTheTextSize(container), "summary in landscape").toEqual([]);
      unmount();
    }
  });

  it("finds the classes it looks for", () => {
    const { container } = render(<div className="text-base"><p className="rounded-md">a</p><p className="rounded-[0.5rem]">b</p><p className="w-[10rem]">c</p><p className="text-[16px] rounded-[6px]">d</p></div>);
    expect(sizedByTheTextSize(container)).toEqual(["text-base", "rounded-md", "rounded-[0.5rem]", "w-[10rem]"]);
  });

  // The page's own type is the browser's: the name on the cover is 1 rem and the cells of the hours' grid have a named radius there.
  it("leaves the page's own convention alone", () => {
    const cover = cardViews(recapContext()).find((view) => view.id === "cover")!;
    const { container } = render(<CardBody view={cover} mode="page" ctx={recapContext()} />);
    expect(sizedByTheTextSize(container)).toContain("text-base");
    cleanup();
    const totals = cardViews(recapContext()).find((view) => view.id === "totals")!;
    const page = render(<CardBody view={totals} mode="page" ctx={recapContext()} />);
    expect(sizedByTheTextSize(page.container)).toContain("rounded-md");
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
