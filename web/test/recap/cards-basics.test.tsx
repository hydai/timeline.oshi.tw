import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { BookendsCard } from "@/app/components/recap/cards/BookendsCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { CoverCard } from "@/app/components/recap/cards/CoverCard";
import { StreamThumb } from "@/app/components/recap/cards/StreamThumb";
import { SummaryCard } from "@/app/components/recap/cards/SummaryCard";
import { TotalsCard } from "@/app/components/recap/cards/TotalsCard";
import type { RecapContext, StreamItem } from "@/lib/recap/views/context";
import { bookendsView, coverView, totalsView } from "@/lib/recap/views/basics";
import { cardViews, summaryView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, recapIndex, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText, textsOf } from "./text-queries";

// The cover, total hours, first and last streams and summary cards (UI §6.1, §6.2, §6.6, §6.14), each in the three modes
// of UI §7.4: the page, and the story and post images, which show plain text where the page has links. Every expected string
// is written out by hand from the spec and the fixture, 汐月ミナ's 2026 and her 2026-11. jsdom lays nothing out, so what a
// browser does with these classes (the balanced lines, the glued numbers) is shown in the task's screenshots, not here.

const NAME_22 = "音魂ヒビク / Otodama Hibiku";
const MODES: CardMode[] = ["page", "story", "post"];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop, a state update outside act().
  expect(errors).toEqual([]);
});

/** The index of the fixture with no month of 汐月ミナ's published: only her year. */
function yearOnlyIndex() {
  const index = recapIndex();
  index.periods = index.periods.filter((period) => period.kind === "year");
  return index;
}

/** The four cards of this task, each drawn from a context in a mode. */
const CARDS: Record<string, (ctx: RecapContext, mode: CardMode) => ReactElement> = {
  cover: (ctx, mode) => <CoverCard view={coverView(ctx)} mode={mode} />,
  totals: (ctx, mode) => <TotalsCard view={totalsView(ctx)} mode={mode} />,
  bookends: (ctx, mode) => <BookendsCard view={bookendsView(ctx)} mode={mode} />,
  summary: (ctx, mode) => <SummaryCard view={summaryView(ctx)} mode={mode} />,
};

describe("the cover card", () => {
  it("shows the title, the coverage, the other recaps of the channel and the hint on the page", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.getByText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "11 月" })).toHaveAttribute("href", "/recap/2026/mina?month=11");
    expect(screen.getByText("往上滑，一張一張看")).toBeInTheDocument();
  });

  it("names the VTuber with the group under it, and says what the numbers are", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.getByText("汐月ミナ")).toBeInTheDocument();
    expect(screen.getByText("星見企劃")).toBeInTheDocument();
    expect(screen.getByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toBeInTheDocument();
  });

  it("calls a VTuber with no group 「個人勢」", () => {
    const doc = yearDocument();
    doc.channel.group = null;
    render(<CoverCard view={coverView(recapContext(doc))} mode="page" />);
    expect(screen.getByText("個人勢")).toBeInTheDocument();
  });

  it("lists the months, earliest first, under the heading of the view, as links that reach 44 px", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const nav = screen.getByRole("navigation", { name: "月回顧" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["10 月", "11 月", "12 月"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/recap/2026/mina?month=10", "/recap/2026/mina?month=11", "/recap/2026/mina?month=12"]);
    for (const link of links) expect(link).toHaveClass("py-3", "-my-3");
  });

  it("leaves the way into the months out when the channel has none published", () => {
    render(<CoverCard view={coverView(recapContext(yearDocument(), yearOnlyIndex()))} mode="page" />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws a month with the year and the other months beside it", () => {
    render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByRole("heading", { name: "2026 年 11 月直播回顧" })).toBeInTheDocument();
    expect(screen.getByText("YouTube 和 Twitch 全月")).toBeInTheDocument();
    const links = within(screen.getByRole("navigation", { name: "其他回顧" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["2026 年度", "10 月", "12 月"]);
    expect(links[0]).toHaveAttribute("href", "/recap/2026/mina");
  });

  it("balances the title, and keeps the year with the character after it", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const title = screen.getByRole("heading", { name: "2026 直播回顧" });
    expect(title).toHaveClass("text-balance");
    expect(title.querySelector("span.whitespace-pre")).toHaveTextContent("2026 直");
  });

  it("balances the note, and keeps the coverage on one line", () => {
    render(<CoverCard view={coverView(recapContext())} mode="page" />);
    expect(screen.getByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toHaveClass("text-balance");
    expect(screen.getByText("YouTube 全年 · Twitch 10/1 起")).toHaveClass("whitespace-nowrap");
  });

  // Review Focus 1: a 22-character display name must wrap to two lines at most.
  it("wraps a long name to two lines at most, with the whole name in its title", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    render(<CoverCard view={coverView(recapContext(doc))} mode="page" />);
    const name = screen.getByText(NAME_22);
    expect(name).toHaveClass("line-clamp-2", "text-balance");
    expect(name).toHaveAttribute("title", NAME_22);
  });

  it("draws the avatar 112 px wide, the picture of the channel", () => {
    const { container } = render(<CoverCard view={coverView(recapContext())} mode="page" />);
    const picture = container.querySelector("img")!;
    expect(picture).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    expect(picture.parentElement).toHaveStyle({ width: "112px", height: "112px" });
  });

  it.each(["story", "post"] as const)("draws the %s image with the avatar, the name, the title and the coverage, and nothing to press", (mode) => {
    render(<CoverCard view={coverView(recapContext())} mode={mode} />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.getByText("汐月ミナ")).toBeInTheDocument();
    expect(screen.getByText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText("往上滑，一張一張看")).toBeNull();
    expect(screen.queryByText("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播")).toBeNull();
  });

  it("makes the avatar smaller in a post, and wraps a long name in the images too", () => {
    const post = render(<CoverCard view={coverView(recapContext())} mode="post" />);
    expect(post.container.querySelector("img")!.parentElement).toHaveStyle({ width: "80px", height: "80px" });
    post.unmount();
    const story = render(<CoverCard view={coverView(recapContext())} mode="story" />);
    expect(story.container.querySelector("img")!.parentElement).toHaveStyle({ width: "112px", height: "112px" });
    story.unmount();
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    render(<CoverCard view={coverView(recapContext(doc))} mode="post" />);
    expect(screen.getByText(NAME_22)).toHaveClass("line-clamp-2");
  });

  // The review of Task 15, Ruling R40: WebKit draws a whole image at low resolution when anything in it has a box-shadow, so the ring of
  // the avatar is a wider circle of the same faint white behind the picture, and its negative margin takes back the room that it takes.
  it.each([["page", 112, 4], ["story", 112, 4], ["post", 80, 3]] as const)(
    "rings the avatar of the %s cover (%d px) with a wrapper of %d px, and draws no shadow",
    (mode, size, ring) => {
      const { container } = render(<CoverCard view={coverView(recapContext())} mode={mode} />);
      const avatar = container.querySelector("img")!.parentElement!;
      expect(avatar).toHaveStyle({ width: `${size}px`, height: `${size}px` });
      const wrapper = avatar.parentElement!;
      expect(wrapper).toHaveClass("rounded-full", "bg-[rgba(255,255,255,0.10)]");
      expect(wrapper).toHaveStyle({ padding: `${ring}px`, margin: `-${ring}px` });
      expect(container.innerHTML).not.toMatch(/shadow/i);
    },
  );

  it("keeps the title of a post on one line", () => {
    render(<CoverCard view={coverView(recapContext(monthDocument()))} mode="post" />);
    expect(screen.getByRole("heading", { name: "2026 年 11 月直播回顧" })).toHaveClass("whitespace-nowrap");
  });
});

describe("the total hours card", () => {
  it("shows the sentence, the hours, the conversion, the grid of days and the two boxes on the page", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    expect(screen.getByText("直播時數")).toBeInTheDocument();
    expect(screen.getByText("這一年，汐月ミナ一共播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "512 小時" })).toBeInTheDocument();
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "等於連續播了 21 天又 8 小時，一格是一整天" }).children).toHaveLength(22);
    expect(screen.getByText("一格是一整天")).toBeInTheDocument();
    expect(screen.getByText("182")).toBeInTheDocument();
    expect(screen.getByText("場直播")).toBeInTheDocument();
    expect(screen.getByText("168")).toBeInTheDocument();
    expect(screen.getByText("天有開台")).toBeInTheDocument();
  });

  it("sets the hours 96 px, black, with digits of one width", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    expect(screen.getByText("512")).toHaveClass("text-[96px]", "font-black", "tabular-nums");
  });

  it("fills a cell for each full day and the last one by the share of the day the hours cover", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    const cells = [...screen.getByRole("img", { name: "等於連續播了 21 天又 8 小時，一格是一整天" }).children];
    expect(cells.slice(0, 21).every((cell) => cell.childElementCount === 0 && cell.classList.contains("bg-[#F472B6]"))).toBe(true);
    expect(cells[21]!.childElementCount).toBe(1);
    expect(cells[21]!.firstElementChild).toHaveStyle({ width: "33.3%" });
    expect(cells[21]!.firstElementChild).toHaveClass("bg-[#F472B6]");
  });

  it("fills the last cell whole when the hours come out even", () => {
    const doc = yearDocument();
    doc.totals.minutes = 48 * 60;
    render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
    const cells = [...screen.getByRole("img", { name: "等於連續播了 2 天，一格是一整天" }).children];
    expect(cells).toHaveLength(2);
    expect(cells.every((cell) => cell.childElementCount === 0 && cell.classList.contains("bg-[#F472B6]"))).toBe(true);
  });

  it("counts weeks, a cell each, past 56 days, and sets a long number smaller", () => {
    const doc = yearDocument();
    doc.totals.minutes = 2000 * 60;
    render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
    const cells = [...screen.getByRole("img", { name: "等於連續播了 83 天又 8 小時，一格是一週" }).children];
    expect(cells).toHaveLength(12);
    expect(cells[11]!.firstElementChild).toHaveStyle({ width: "90.5%" });
    expect(screen.getByText("一格是一週")).toBeInTheDocument();
    expect(screen.getByText("2,000")).toHaveClass("text-[76px]", "tabular-nums");
  });

  it("leaves the conversion and the grid out under a day", () => {
    const doc = yearDocument();
    doc.totals.minutes = 23 * 60;
    render(<TotalsCard view={totalsView(recapContext(doc))} mode="page" />);
    expect(screen.getByRole("heading", { name: "23 小時" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/等於/)).toBeNull();
    expect(screen.getByText("場直播")).toBeInTheDocument();
  });

  it("draws a month", () => {
    render(<TotalsCard view={totalsView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByText("這個月，汐月ミナ一共播了")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "60 小時" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "等於連續播了 2 天又 12 小時，一格是一整天" }).children).toHaveLength(3);
  });

  it("balances the sentences, and keeps every number with its unit", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="page" />);
    const conversion = byWholeText("等於不吃不睡，連續播了 21 天又 8 小時");
    expect(conversion).toHaveClass("text-balance");
    expect([...conversion.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["21 天", "8 小時"]);
    expect(screen.getByText("這一年，汐月ミナ一共播了")).toHaveClass("text-balance");
    // The short lines that are not paragraphs are balanced as well.
    expect(screen.getByText("場直播")).toHaveClass("text-balance");
    expect(screen.getByText("一格是一整天")).toHaveClass("text-balance");
  });

  it("draws the story image with the grid", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="story" />);
    expect(screen.getByRole("img", { name: "等於連續播了 21 天又 8 小時，一格是一整天" }).children).toHaveLength(22);
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    expect(screen.getByText("182")).toBeInTheDocument();
  });

  it("draws the post image without the grid, with the conversion and the boxes", () => {
    render(<TotalsCard view={totalsView(recapContext())} mode="post" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("一格是一整天")).toBeNull();
    expect(byWholeText("等於不吃不睡，連續播了 21 天又 8 小時")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    expect(screen.getByText("182")).toBeInTheDocument();
    expect(screen.getByText("168")).toBeInTheDocument();
  });
});

describe("the first and last streams card", () => {
  it("shows the headline, both streams with their time, title and length, and what is between them", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    expect(screen.getByText("第一場和最後一場")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "從 1/1 一路播到 12/31" })).toBeInTheDocument();
    expect(screen.getByText("第一場 · 1/1（四）20:58")).toBeInTheDocument();
    expect(screen.getByText("【新年】2026 第一場直播！")).toBeInTheDocument();
    expect(screen.getByText("2.2 小時")).toBeInTheDocument();
    expect(screen.getByText("最後一場 · 12/31（四）21:00")).toBeInTheDocument();
    expect(screen.getByText("跨年倒數")).toBeInTheDocument();
    expect(screen.getByText("4.5 小時")).toBeInTheDocument();
    expect(byWholeText("中間還有 180 場")).toBeInTheDocument();
  });

  it("links a YouTube stream to its page and a Twitch stream to the channel, each in a new tab", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    const watch = screen.getByRole("link", { name: "看這一場" });
    expect(watch).toHaveAttribute("href", "https://www.youtube.com/watch?v=minaFirst01");
    const twitch = screen.getByRole("link", { name: "前往 Twitch 頻道" });
    expect(twitch).toHaveAttribute("href", "https://www.twitch.tv/mina_fictional");
    for (const link of [watch, twitch]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
      expect(link).toHaveClass("py-3", "-my-3");
    }
  });

  // The release check (Task 20): at 320 px the title column beside the picture is 118 px, and 「前往 Twitch 頻道」 with its icon (117 px)
  // and the 12 px of room to tap after it (`pr-3`) came to 129, so the card scrolled sideways by 7 px. A link is never wider than its
  // column: where the column has no room for that padding, the link gives it up, and its words and icon still fit. The icon never gives
  // way (`shrink-0`): held to its column, the link squeezed it to 2 px.
  it("keeps each link no wider than the column beside the picture, with its icon whole", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["看這一場", "前往 Twitch 頻道"]);
    for (const link of links) {
      expect(link).toHaveClass("max-w-full", "pr-3");
      expect(link.querySelector("svg")).toHaveClass("shrink-0");
    }
  });

  it("shows the picture of a YouTube stream, which the host may not see the page that asks for it", () => {
    const { container } = render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    const pictures = container.querySelectorAll("img");
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toHaveAttribute("src", "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg");
    expect(pictures[0]).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(pictures[0]).toHaveAttribute("alt", "");
  });

  // Review Focus 3: a Twitch stream has no picture, and the card must not show a broken one.
  it("draws a dark box with the platform for a stream with no picture", () => {
    const { container } = render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    const placeholders = container.querySelectorAll("[data-thumb-placeholder]");
    expect(placeholders).toHaveLength(1);
    expect(screen.getByText("Twitch", { selector: "[data-thumb-placeholder] *" })).toBeInTheDocument();
    expect(placeholders[0]!.querySelector("svg")).toBeInTheDocument();
  });

  it("leaves the link out of a Twitch stream when the channel has no Twitch page", () => {
    const doc = yearDocument();
    doc.channel.twitchUrl = null;
    render(<BookendsCard view={bookendsView(recapContext(doc))} mode="page" />);
    expect(screen.queryByRole("link", { name: "前往 Twitch 頻道" })).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["看這一場"]);
    expect(screen.getByText("跨年倒數")).toBeInTheDocument();
    expect(screen.getByText("Twitch", { selector: "[data-thumb-placeholder] *" })).toBeInTheDocument();
  });

  it("falls back to the box when a picture does not load", () => {
    const { container } = render(<BookendsCard view={bookendsView(recapContext(monthDocument()))} mode="page" />);
    expect(container.querySelectorAll("[data-thumb-placeholder]")).toHaveLength(0);
    const [first] = container.querySelectorAll("img");
    fireEvent.error(first!);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText("YouTube", { selector: "[data-thumb-placeholder] *" })).toBeInTheDocument();
  });

  it("clamps a title to two lines, and keeps its whole text in the title of the element", () => {
    const doc = yearDocument();
    const title = "【超長標題】".repeat(12);
    doc.first = { ...doc.first!, title };
    render(<BookendsCard view={bookendsView(recapContext(doc))} mode="page" />);
    expect(screen.getByText(title)).toHaveClass("line-clamp-2");
    expect(screen.getByText(title)).toHaveAttribute("title", title);
  });

  // The release check (Task 20) found titles that a line broke between a number and its unit, 「12」 at the end of one line and 「月」
  // at the start of the next. A title is clamped, so it holds nothing but text (Ruling R39), and glueUnits holds its numbers.
  it.each(MODES)("holds each number of a title to the character after it in the %s, and keeps the title as the VTuber wrote it", (mode) => {
    const doc = yearDocument();
    const words = "【雜談】12月的最後一天，24小時耐久";
    doc.first = { ...doc.first!, title: words };
    render(<BookendsCard view={bookendsView(recapContext(doc))} mode={mode} />);
    const title = byWholeText(words);
    expect(title.textContent).toBe("【雜談】12⁠月的最後一天，24⁠小⁠時耐久");
    expect(title.childElementCount).toBe(0);
    expect(title).toHaveAttribute("title", words);
  });

  // A title is the VTuber's own words, so it is not balanced (that would cut 「2026 第一場」 in two), but a browser that can
  // keeps its last line from being a character or two, as 「播！」 was at 375 px.
  it("sets a title so that a browser does not leave a last line of a character or two", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    expect(screen.getByText("【新年】2026 第一場直播！")).toHaveClass("text-pretty");
  });

  it("shows one stream when the first is the last, with nothing between", () => {
    const doc = yearDocument();
    doc.last = { ...doc.first! };
    render(<BookendsCard view={bookendsView(recapContext(doc))} mode="page" />);
    expect(screen.getByRole("heading", { name: "這一年的第一場，也是最後一場" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText(/中間還有/)).toBeNull();
    // Nothing is first or last of one: the stream is named by its time alone.
    expect(screen.getByText("1/1（四）20:58")).toBeInTheDocument();
  });

  it("draws a month", () => {
    render(<BookendsCard view={bookendsView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByRole("heading", { name: "從 11/1 一路播到 11/30" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "https://www.youtube.com/watch?v=minaNov0001", "https://www.youtube.com/watch?v=minaNov0030",
    ]);
    expect(byWholeText("中間還有 16 場")).toBeInTheDocument();
  });

  // The fix PR of the release check: the date was held to the character after it (「6/12 一」), so at 320 px a line broke inside
  // 「一路」 and the first seemed to end on a dash: 「從 6/12 一 / 路播到 12/8」. The headline is its two phrases, each whole in a
  // span that does not wrap, and the space between them is the one place a line breaks.
  it("balances the headline, and breaks it only between where it starts and where it runs to", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="page" />);
    const headline = screen.getByRole("heading", { name: "從 1/1 一路播到 12/31" });
    expect(headline).toHaveClass("text-balance");
    expect([...headline.childNodes].map((node) => [node.nodeName, node.textContent])).toEqual([
      ["SPAN", "從 1/1"], ["#text", " "], ["SPAN", "一路播到 12/31"],
    ]);
    for (const phrase of headline.children) expect(phrase).toHaveClass("whitespace-pre");
    expect(byWholeText("中間還有 180 場")).toHaveClass("text-balance");
  });

  it("keeps one stream's headline as text, which breaks after its comma", () => {
    const doc = yearDocument();
    doc.last = { ...doc.first! };
    render(<BookendsCard view={bookendsView(recapContext(doc))} mode="page" />);
    const headline = screen.getByRole("heading", { name: "這一年的第一場，也是最後一場" });
    expect(headline.children).toHaveLength(0);
  });

  it("draws the story image with the titles as text and no link", () => {
    const { container } = render(<BookendsCard view={bookendsView(recapContext())} mode="story" />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("看這一場")).toBeNull();
    expect(screen.queryByText("前往 Twitch 頻道")).toBeNull();
    expect(screen.getByText("【新年】2026 第一場直播！")).toHaveClass("line-clamp-2");
    expect(screen.getByText("跨年倒數")).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText("Twitch", { selector: "[data-thumb-placeholder] *" })).toBeInTheDocument();
  });

  it("draws the post image with the titles on one line", () => {
    render(<BookendsCard view={bookendsView(recapContext())} mode="post" />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("【新年】2026 第一場直播！")).toHaveClass("line-clamp-1");
    expect(screen.getByText("跨年倒數")).toHaveClass("line-clamp-1");
    expect(screen.getByText("第一場 · 1/1（四）20:58")).toBeInTheDocument();
    expect(screen.getByText("最後一場 · 12/31（四）21:00")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "從 1/1 一路播到 12/31" })).toHaveClass("whitespace-nowrap");
    expect(byWholeText("中間還有 180 場")).toBeInTheDocument();
  });
});

describe("a stream's picture", () => {
  const YOUTUBE: StreamItem = {
    title: "【歌回】晚安", when: "5/2（六）21:00", length: "3.0 小時", thumbnail: "https://i.ytimg.com/vi/fictional/hqdefault.jpg",
    platform: "youtube", link: null,
  };

  it("is 16:9, 150 px wide, with the length at the bottom right", () => {
    const { container } = render(<StreamThumb item={YOUTUBE} />);
    const frame = container.firstElementChild!;
    expect(frame).toHaveClass("aspect-video", "w-[150px]");
    const length = screen.getByText("3.0 小時");
    expect(length).toHaveClass("right-1.5", "bottom-1.5", "absolute");
    expect(frame).toContainElement(length);
  });

  it("names the platform in the box of a stream with no picture, whichever it is", () => {
    render(<StreamThumb item={{ ...YOUTUBE, thumbnail: null }} />);
    expect(screen.getByText("YouTube", { selector: "[data-thumb-placeholder] *" })).toBeInTheDocument();
    expect(screen.getByText("3.0 小時")).toBeInTheDocument();
  });

  it("takes an empty address for none", () => {
    const { container } = render(<StreamThumb item={{ ...YOUTUBE, thumbnail: "" }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-thumb-placeholder]")).toBeInTheDocument();
  });
});

describe("the summary card", () => {
  it("shows the identity, the hours, the boxes, the archetype, the badges, the address and the note, with its two links on the page", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026" })).toBeInTheDocument();
    expect(byWholeText("YouTube 全年 · Twitch 10/1 起")).toBeInTheDocument();
    expect(screen.getByText("這一年一共播了")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    for (const [value, label] of [["182", "場直播"], ["168", "天有開台"], ["11.6", "小時的最長一場"]]) {
      expect(screen.getByText(value!)).toBeInTheDocument();
      expect(screen.getByText(label!)).toBeInTheDocument();
    }
    expect(screen.getByText("黃金時段 × 穩定")).toBeInTheDocument();
    for (const badge of ["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]) {
      expect(screen.getByText(badge)).toHaveClass("whitespace-nowrap");
    }
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina")).toBeInTheDocument();
    expect(screen.getByText("非官方統計 · 算到 2026/12/31")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "數字不對？" })).toHaveAttribute("href", "/recap/about#report");
    expect(screen.getByRole("link", { name: "統計方式" })).toHaveAttribute("href", "/recap/about");
  });

  it("sets the hours 72 px, black, with digits of one width", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByText("512")).toHaveClass("text-[72px]", "font-black", "tabular-nums");
  });

  it("gives the two links the size of a thumb", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    for (const name of ["數字不對？", "統計方式"]) expect(screen.getByRole("link", { name })).toHaveClass("py-3", "-my-3");
  });

  it.each(["story", "post"] as const)("draws the %s image with the same words and no link, the note among them", (mode) => {
    render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText("統計方式")).toBeNull();
    expect(screen.queryByText("數字不對？")).toBeNull();
    expect(screen.getByText("非官方統計 · 算到 2026/12/31")).toBeInTheDocument();
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina")).toBeInTheDocument();
    expect(screen.getByText("512")).toBeInTheDocument();
    expect(screen.getByText("黃金時段 × 穩定")).toBeInTheDocument();
  });

  it("moves the hours to the top right in a post", () => {
    const page = render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(within(screen.getByTestId("summary-head")).queryByText("512")).toBeNull();
    page.unmount();
    const story = render(<SummaryCard view={summaryView(recapContext())} mode="story" />);
    expect(within(screen.getByTestId("summary-head")).queryByText("512")).toBeNull();
    story.unmount();
    render(<SummaryCard view={summaryView(recapContext())} mode="post" />);
    expect(within(screen.getByTestId("summary-head")).getByText("512")).toBeInTheDocument();
    expect(screen.getByTestId("summary-hours")).toHaveClass("ml-auto");
  });

  // The review of Task 12: beside the hours the name had room for about six characters at 20 px, so a name of that length lost
  // 「的 2026」 to the clamp. The head of a post is sized so that a name of five characters and the year are on one line: the avatar and
  // the headline of the post card of the design, 36 px and 16 px, and an hours block of 105 px for a total such as 512 (the font has no
  // tabular figures, so a total of wider digits takes more). jsdom lays nothing out, so these are the sizes and the structure that give
  // it, and the browser harness of the report measures the lines.
  it("sizes the head of a post for a name of five characters and the year on one line", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ひとみ";
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const head = screen.getByTestId("summary-head");
    expect(head.querySelector("img")!.parentElement).toHaveStyle({ width: "36px", height: "36px" });
    expect(head).toHaveClass("gap-2.5");
    const headline = screen.getByRole("heading", { name: "星見ひとみ的 2026" });
    expect(headline).toHaveClass("text-[16px]", "flex", "flex-wrap");
    // The name and the year are two parts of one wrapping row: side by side while they fit, the year under the name when they do not.
    expect([...headline.children].map((part) => part.textContent)).toEqual(["星見ひとみ", "的 2026"]);
    expect(screen.getByText("512")).toHaveClass("text-[46px]");
    expect(screen.getByTestId("summary-hours")).toHaveClass("flex-none", "ml-auto");
  });

  it("sets the hours of four digits smaller in a post, so that the name keeps its room", () => {
    const doc = yearDocument();
    doc.totals.minutes = 1620 * 60;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    expect(screen.getByText("1,620")).toHaveClass("text-[30px]");
  });

  // Ruling R40: the ring of the avatar is a wrapper in the same faint white, and no shadow (see the cover's).
  it.each([["page", 52], ["story", 52], ["post", 36]] as const)("rings the avatar of the %s summary (%d px) with a wrapper of 3 px, and draws no shadow", (mode, size) => {
    const { container } = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
    const avatar = container.querySelector("img")!.parentElement!;
    expect(avatar).toHaveStyle({ width: `${size}px`, height: `${size}px` });
    const wrapper = avatar.parentElement!;
    expect(wrapper).toHaveClass("rounded-full", "bg-[rgba(255,255,255,0.10)]");
    expect(wrapper).toHaveStyle({ padding: "3px", margin: "-3px" });
    expect(container.innerHTML).not.toMatch(/shadow/i);
  });

  it("gives the page and the story a roomier head, with the year after the name in the same row", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
      const head = screen.getByTestId("summary-head");
      expect(head.querySelector("img")!.parentElement).toHaveStyle({ width: "52px", height: "52px" });
      expect(head).toHaveClass("gap-3");
      expect(screen.getByRole("heading", { name: "汐月ミナ的 2026" })).toHaveClass("text-[22px]", "flex-wrap");
      unmount();
    }
  });

  // Found in the browser, which jsdom is not: in a post the hours block shrank beside a long identity and 「小時」 broke into two lines.
  it("never lets the hours of a post shrink, or the unit 「小時」 of any card break", () => {
    for (const mode of MODES) {
      const summary = render(<SummaryCard view={summaryView(recapContext())} mode={mode} />);
      expect(within(screen.getByTestId("summary-hours")).getByText("小時")).toHaveClass("whitespace-nowrap");
      if (mode === "post") expect(screen.getByTestId("summary-hours")).toHaveClass("flex-none");
      summary.unmount();
      const totals = render(<TotalsCard view={totalsView(recapContext())} mode={mode} />);
      expect(screen.getByText("小時")).toHaveClass("whitespace-nowrap");
      totals.unmount();
    }
  });

  // Review Focus 1: a 22-character display name must wrap to two lines at most. The review of Task 12 found the year clamped away
  // with it, so the clamp is the name's own and 「的 2026」 is the headline's other part, outside it.
  it("wraps a long name to two lines at most, in every mode, and never clamps the year away", () => {
    const doc = yearDocument();
    doc.channel.displayName = NAME_22;
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
      const headline = screen.getByRole("heading", { name: `${NAME_22}的 2026` });
      expect(headline).toHaveClass("text-balance");
      expect(headline).toHaveAttribute("title", `${NAME_22}的 2026`);
      // In two blocks the headline is read with a space between them (found in the browser's accessibility tree): the label says it whole.
      expect(headline).toHaveAttribute("aria-label", `${NAME_22}的 2026`);
      const name = screen.getByText(NAME_22);
      expect(name).toHaveClass("line-clamp-2");
      expect(name.parentElement).toBe(headline);
      const period = byWholeText("的 2026");
      expect(period.parentElement).toBe(headline);
      expect(period.closest(".line-clamp-2")).toBeNull();
      unmount();
    }
  });

  // The review of Task 15, Ruling R39: snapdom puts the 「…」 of a clamp only on an element with nothing but text in it, so a name that
  // holds a number and its unit is held by a no-break space and not by a span, and the clamped name has no element inside it.
  // Ruling R43: the 「3 週年」 of a name is held to its number by a no-break space, and its two characters are held to each other by a
  // word joiner (U+2060), so that a clamped line cannot break between them. The title and the label of the heading are the plain words.
  it("holds the two characters of 「週年」 in the clamped name together, and keeps the title and the label plain", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 3 週年紀念 / Mina 3rd Anniversary";
    const view = summaryView(recapContext(doc));
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={view} mode={mode} />);
      const heading = screen.getByRole("heading");
      const name = heading.querySelector<HTMLElement>(".line-clamp-2")!;
      expect(name.textContent).toBe("星見ミナ 3\u00a0週\u2060年紀念 / Mina 3rd Anniversary");
      expect(name.childElementCount).toBe(0);
      expect(heading).toHaveAttribute("title", view.headline);
      expect(heading).toHaveAttribute("aria-label", view.headline);
      expect(view.headline).toContain("3 週年紀念");
      expect(view.headline).not.toMatch(/[\u2060\u00a0]/);
      unmount();
    }
  });

  it("clamps the name as plain text, with a number in it held to its unit by a no-break space", () => {
    const doc = yearDocument();
    doc.channel.displayName = "星見ミナ 2 號機 / Mina Unit 2";
    for (const mode of MODES) {
      const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
      const name = screen.getByText("星見ミナ 2 號機 / Mina Unit 2");
      expect(name).toHaveClass("line-clamp-2");
      expect(name.childElementCount).toBe(0);
      expect(name.textContent).toBe("星見ミナ 2 號機 / Mina Unit 2");
      unmount();
    }
  });

  it("keeps the period of a month outside the clamp as well, with its numbers held to their units", () => {
    const doc = monthDocument();
    doc.channel.displayName = NAME_22;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const period = byWholeText("的 2026 年 11 月");
    expect(period.closest(".line-clamp-2")).toBeNull();
    expect([...period.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
  });

  // The review of Task 12, ruling R32: a month's headline may take two lines in a post, but it breaks only between the name and the
  // period, never inside 「的 2026 年 11 月」 (115 px at 16 px, which the name column holds: about 128 px at the narrowest). The period is one
  // nowrap piece, as jsdom shows it; the browser harness of the report measures that it sits on one line inside its column.
  it("holds the period of the headline whole in every mode, so that a line breaks only between the name and the period", () => {
    for (const [doc, period] of [[yearDocument(), "的 2026"], [monthDocument(), "的 2026 年 11 月"]] as const) {
      for (const mode of MODES) {
        const { unmount } = render(<SummaryCard view={summaryView(recapContext(doc))} mode={mode} />);
        const part = byWholeText(period);
        expect(part).toHaveClass("whitespace-nowrap");
        expect(part.parentElement).toBe(screen.getByRole("heading", { name: `汐月ミナ${period}` }));
        unmount();
      }
    }
  });

  it("holds the period whole under a long name as well, and leaves the name to wrap and clamp", () => {
    const doc = monthDocument();
    doc.channel.displayName = NAME_22;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    expect(byWholeText("的 2026 年 11 月")).toHaveClass("whitespace-nowrap");
    const name = screen.getByText(NAME_22);
    expect(name).toHaveClass("line-clamp-2");
    expect(name).not.toHaveClass("whitespace-nowrap");
  });

  // 「3 週年」 ends the anniversary a month's highlight tells, and 「11/18 出」 is held as well: a number, a space and a CJK character,
  // and a date is one number (Ruling R35).
  it("keeps the 「3 週年」 of an anniversary highlight whole", () => {
    const doc = monthDocument();
    doc.summary.highlight = { type: "anniversary", date: "2026-11-18", years: 3, stream: null };
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="post" />);
    const sentence = byWholeText("11/18 出道 3 週年");
    expect(sentence).toHaveClass("text-balance");
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11/18 出", "3 週年"]);
  });

  it("draws two boxes when the year has no longest stream", () => {
    const doc = yearDocument();
    doc.summary.longest = null;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="page" />);
    expect(screen.getByText("場直播")).toBeInTheDocument();
    expect(screen.getByText("天有開台")).toBeInTheDocument();
    expect(screen.queryByText("小時的最長一場")).toBeNull();
  });

  it("leaves out the archetype and the badges a document does not have", () => {
    const doc = yearDocument();
    doc.archetype = null;
    doc.badges = null;
    render(<SummaryCard view={summaryView(recapContext(doc))} mode="page" />);
    expect(screen.queryByText("型態")).toBeNull();
    expect(screen.queryByText("成就")).toBeNull();
    expect(screen.getByText("512")).toBeInTheDocument();
  });

  // The review of Task 12, R31: the label is the one word 「型態」, over the archetype it names, 「黃金時段 × 穩定」.
  it("names the archetype and the badges, small, over what they hold", () => {
    render(<SummaryCard view={summaryView(recapContext())} mode="page" />);
    expect(screen.getByText("型態")).toBeInTheDocument();
    expect(screen.queryByText("直播型態")).toBeNull();
    expect(screen.getByText("成就")).toBeInTheDocument();
  });

  it("draws a month, with the two highlights as sentences in place of the third box", () => {
    render(<SummaryCard view={summaryView(recapContext(monthDocument()))} mode="page" />);
    expect(screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" })).toBeInTheDocument();
    expect(screen.getByText("這個月一共播了")).toBeInTheDocument();
    expect(screen.getByText("60")).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
    expect(byWholeText("最長的一場 8.0 小時")).toBeInTheDocument();
    expect(byWholeText("11/24 是 timeline 上的第 500 場")).toBeInTheDocument();
    expect(screen.queryByText("型態")).toBeNull();
    expect(screen.queryByText("成就")).toBeNull();
    expect(screen.getByText("timeline.oshi.tw/recap/2026/mina?month=11")).toBeInTheDocument();
    expect(screen.getByText("非官方統計 · 算到 2026/11/30")).toBeInTheDocument();
  });

  it("balances the lines of text, and keeps every number with its unit", () => {
    render(<SummaryCard view={summaryView(recapContext(monthDocument()))} mode="page" />);
    const sentence = byWholeText("11/24 是 timeline 上的第 500 場");
    expect(sentence).toHaveClass("text-balance");
    // 「11/24 是」 is held as well: a number, a space and a CJK character, whatever the character is, and a date is one number (Ruling R35).
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["11/24 是", "500 場"]);
    // The headline holds its period whole (R32), and the numbers inside it keep their own pairs.
    const headline = screen.getByRole("heading", { name: "汐月ミナ的 2026 年 11 月" });
    expect([...headline.querySelectorAll("span.whitespace-nowrap")].map((span) => span.textContent)).toEqual(["的 2026 年 11 月"]);
    expect([...headline.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "11 月"]);
  });
});

describe("the four cards together", () => {
  const contexts = (): [string, RecapContext][] => [["the year", recapContext()], ["a month", recapContext(monthDocument())]];

  // UI §7.4: the story image shows what the page does, as plain text, and the post image never shows more than the story.
  it.each(Object.keys(CARDS))("shows the %s image no more than the page, and the post no more than the story", (id) => {
    for (const [, ctx] of contexts()) {
      const [page, story, post] = MODES.map((mode) => {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const texts = textsOf(container);
        unmount();
        return texts;
      });
      expect(story!.filter((text) => !page!.includes(text))).toEqual([]);
      expect(post!.filter((text) => !story!.includes(text))).toEqual([]);
    }
  });

  it.each(Object.keys(CARDS))("never draws a link in the story or post image of %s", (id) => {
    for (const mode of ["story", "post"] as const) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      expect(container.querySelectorAll("a, button")).toHaveLength(0);
      unmount();
    }
  });

  // UI §12: a card speaks in the third person, never leans on the current year, and says nothing unfair to the VTuber.
  it.each(Object.keys(CARDS))("keeps the %s card clear of the words no card may carry", (id) => {
    for (const [, ctx] of contexts()) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const text = textsOf(container).join(" ");
        for (const word of BANNED_WORDS) expect(text).not.toContain(word);
        unmount();
      }
    }
  });

  // The rule for line breaks: every headline and short line is balanced, so that none ends on a character or two. A line that cannot
  // wrap is one line already, the title of a stream is clamped and is the VTuber's own words, and the address breaks where it must.
  // What a browser then makes of the lines is measured in the task's report, which jsdom cannot do.
  it.each(Object.keys(CARDS))("balances every headline and short line of the %s card", (id) => {
    const isPlainText = (element: Element) =>
      Boolean(element.textContent?.trim()) && [...element.children].every((child) => child.matches("span.whitespace-pre") && child.children.length === 0);
    for (const [, ctx] of contexts()) {
      for (const mode of MODES) {
        const { container, unmount } = render(CARDS[id]!(ctx, mode));
        const loose = [...container.querySelectorAll("h1, h2, p, figcaption")].filter(
          (element) => isPlainText(element) && !element.matches(".text-balance, .whitespace-nowrap, .break-words, p[title].leading-\\[1\\.45\\]"),
        );
        expect(loose.map((element) => element.textContent)).toEqual([]);
        unmount();
      }
    }
  });

  // An image of a card is captured from a stage that sits off the screen (UI §7.2), and a picture that waits to come near the screen
  // is never asked for there: its capture would find an empty box. So the page loads its pictures late, and an image at once. The
  // review of Task 12 found the avatars of the cover and the summary lazy in an image: every picture of every card is checked.
  const PICTURES: Record<string, number> = { cover: 1, totals: 0, bookends: 1, summary: 1 };
  it.each(Object.keys(CARDS))("loads the pictures of the %s card late on the page, and at once in an image", (id) => {
    for (const mode of MODES) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      const pictures = [...container.querySelectorAll("img")];
      expect(pictures).toHaveLength(PICTURES[id]!);
      for (const picture of pictures) {
        if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
        else expect(picture).not.toHaveAttribute("loading", "lazy");
      }
      unmount();
    }
  });

  // DM Sans is loaded at 400, 500, 600, 700 and 900 (UI §11.4). The avatar is left out of the check: it is the site's own, shared
  // with every page that shows one, and it is hidden from a screen reader.
  it.each(Object.keys(CARDS))("sets no 800 weight in the %s card, which the site does not load", (id) => {
    for (const mode of MODES) {
      const { container, unmount } = render(CARDS[id]!(recapContext(), mode));
      const heavy = [...container.querySelectorAll("[class]")].filter(
        (element) => /font-extrabold|font-\[800\]/.test(element.getAttribute("class") ?? "") && !element.closest("[aria-hidden='true']"),
      );
      expect(heavy).toEqual([]);
      unmount();
    }
  });
});

describe("the card body", () => {
  it("draws the cover, the total hours, the first and last streams and the summary", () => {
    const ctx = recapContext();
    const cover = render(<CardBody view={coverView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("heading", { name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "12 月" })).toBeInTheDocument();
    cover.unmount();
    const totals = render(<CardBody view={totalsView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("img", { name: "等於連續播了 21 天又 8 小時，一格是一整天" })).toBeInTheDocument();
    totals.unmount();
    const bookends = render(<CardBody view={bookendsView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toBeInTheDocument();
    bookends.unmount();
    render(<CardBody view={summaryView(ctx)} mode="page" ctx={ctx} />);
    expect(screen.getByRole("link", { name: "統計方式" })).toBeInTheDocument();
  });

  it("passes the mode on to the card", () => {
    const ctx = recapContext();
    render(<CardBody view={coverView(ctx)} mode="story" ctx={ctx} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws every card of a year and of a month with a heading", () => {
    for (const ctx of [recapContext(), recapContext(monthDocument())]) {
      for (const view of cardViews(ctx)) {
        const { unmount } = render(<CardBody view={view} mode="page" ctx={ctx} />);
        expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
        unmount();
      }
    }
  });
});
