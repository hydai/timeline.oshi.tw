import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { SHARE_SIZES, type ShareSize } from "@/lib/recap/config";
import { SHARE_FONT_STACK } from "@/lib/recap/share-image";
import { landscapePills } from "@/lib/recap/share";
import { summaryView } from "@/lib/recap/views/labels";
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

  it("is the night, with its nine stars, in the share font stack", () => {
    const night = frame("story");
    expect(night).toHaveClass("recap-night", "overflow-hidden");
    expect(night.querySelectorAll("[data-star]")).toHaveLength(9);
    const font = night.querySelector<HTMLElement>("[data-testid='share-content']")!;
    expect(font.style.fontFamily).toBe(SHARE_FONT_STACK);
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

  it("is one block of text, the name and then the period that is kept whole", () => {
    const heading = within(frame("landscape", "summary")).getByRole("heading");
    expect(heading.children).toHaveLength(1);
    expect(heading.lastElementChild).toHaveClass("whitespace-nowrap");
    expect(heading.lastElementChild).toHaveTextContent("的 2026");
    expect(heading).toHaveTextContent("汐月ミナ的 2026");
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
