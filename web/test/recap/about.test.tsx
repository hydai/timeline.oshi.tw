import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, waitForElementToBeRemoved, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CHINESE_NUMERALS, CHINESE_UNITS, TWO_CHARACTER_UNITS } from "@/app/components/recap/NoBreakUnits";
import RecapAboutPage, { generateMetadata } from "@/app/recap/about/page";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { EMPTY_RECAP_INDEX, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import type { RecapIndex, RecapRulesSnapshot } from "@/lib/recap/types";
import { partialYearIndex, recapIndex } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";

// /recap/about (UI §9.4): how the numbers are counted. Its copy is Appendix A of the frontend plan, which the strings below repeat, so
// that a change of one word is a change of a test. The thresholds are not copy: they are read in the browser from the rules the newest
// published period was computed under, so what the page says is what the cards were judged by. Fetch answers by URL, as hub.test.tsx does.
// The page starts from what the build knew of those rules, which is in its HTML, and the data host's answer refreshes them.
// 稱號 and the sentence about the colours are the redesign's (spec §9.3 and §5.4): the list is the card's own, MONTH_TITLES, whose numbers are
// TITLE_RULES, and it too is copy that needs no data.

// What the build read, for the page's metadata and its first render: the real thing reads web/.recap-data, which is whatever the last build left
// there. So every test sets what the build knows (`built`), and by default that is nothing published.
const build = vi.hoisted(() => ({ data: null as RecapBuildData | null }));
vi.mock("@/lib/recap/build-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recap/build-data")>();
  return { ...actual, readRecapBuildData: () => build.data ?? actual.readRecapBuildData() };
});

const INDEX_URL = recapIndexUrl(RECAP_BASE_URL);
const DISCORD = "https://oshi.tw/discord";
const NOT_READABLE = "門檻暫時讀不到";
const NOT_YET = "回顧公開之後，這裡會列出門檻。";

const SECTIONS = [
  ["what", "這是什麼"],
  ["coverage", "算了哪些直播"],
  ["numbers", "每個數字怎麼算"],
  ["archetype", "型態"],
  ["badges", "成就"],
  ["titles", "稱號"],
  ["sources", "資料從哪裡來"],
  ["report", "數字不對怎麼辦"],
  ["opt-out", "不想出現在回顧裡"],
] as const;

// The copy of the sections that hold no threshold (Appendix A).
const WHAT = "你推這一年播了多久、最常幾點開台、最長連續開了幾天，都是從 timeline.oshi.tw 收錄到的直播算出來的。數字是 timeline.oshi.tw 自己算的，不是 YouTube 或 Twitch 官方的統計。";
const COVERAGE_LEAD = "每份回顧的封面都會寫出算了哪些直播：";
const COVERAGE_PILLS = [
  "「YouTube 全年 · Twitch 10/1 起」：Twitch 從同意收錄的那天開始算，之前的 Twitch 直播不在裡面。",
  "「僅 YouTube · Twitch 未收錄」：有 Twitch 帳號，但還沒有同意收錄，只算 YouTube。",
  "「YouTube 全年」：只在 YouTube 開台。",
];
const COVERAGE_TAIL = "年中才開始收錄的，會寫出從哪一天開始算，例如「3/2 起」。";
// What the page says of a year that is published early, counted to 11/30: the rest comes when the whole year replaces it in January.
const EARLY_YEAR = "2026 年度回顧先算到 11/30，12 月的直播會在 2027 年 1 月換成整年版時一起算進去。";
const NUMBERS = [
  "場：同一位 VTuber 時間重疊的直播算一場，例如 YouTube 和 Twitch 同時開。前後接著開、但沒有重疊的，算兩場。",
  "時數：每場從開始到結束的時間加起來，寫到整數小時；不到 1 小時，或整數會比最長一場還少的時候，才寫到小數一位。Twitch 的結束時間是估計的。",
  "開台的日子：照開台時的台北日期算。一場直播的時數全部算在開台那天，所以一天可能超過 24 小時。",
  "連續開台：只算這段期間裡連著開台的日子，不接上期間前後的日子。",
  "最常幾點開台：把每場的開始時間對到最接近的整點或半點，看哪個時間最多。",
  "最晚收播：只看中午 12 點到隔天清晨 5 點之間開的直播，早上才開的不算熬夜。",
  "不算進來的：30 分鐘以內的作品首播（cover、MV 這類）、10 分鐘以內的紀錄、長度超過 24 小時的異常紀錄，還有已經下架的影片。",
];
const SOURCES = "直播紀錄是 timeline.oshi.tw 從 YouTube 和 Twitch 的公開資料收錄的，Twitch 只收同意收錄的頻道。出道日和回顧裡用的名字來自 TaiwanVtuberData（透過 twvtuber）。";
const REPORT = `到 Discord 群組 ${DISCORD} 告訴我們是哪位 VTuber、哪張卡、哪裡不對，我們查過之後會重算。`;
const COLOURS = "卡片的顏色是從頭像取的。想換一個顏色，一樣到 Discord 群組跟我們說。";
const OPT_OUT = `請本人私訊 Discord 群組 ${DISCORD} 的管理員，不要貼在公開頻道。我們向你的官方帳號確認之後，就會拿掉你的回顧。`;

// 稱號 (spec §9.3): what a month's title is, the 18 titles in the order a month is held against them with what each takes, and when a
// collector's card has none. The list is written out here by hand, as title.test.ts writes MONTH_TITLES.
const TITLES_LEAD = "回顧的最後一張收藏卡上會放一個稱號。只看這位 VTuber 自己這個月的資料，門檻都是固定的數字，不跟別人比。由上往下對，第一個符合的就是稱號：";
const TITLES = [
  "初登場：這個月出道",
  "週年壽星：這個月是出道週年",
  "N 場紀念／N 小時紀念：這個月在 timeline 上的累計場數或時數跨過一個門檻，例如第 500 場",
  "天天見：連續 14 天以上天天開台",
  "同步雙開：YouTube 和 Twitch 同時開的時間加起來 1 小時以上",
  "耐久鐵人：最長的一場播了 12 小時以上",
  "週末限定：六成以上的時間在週六、週日播",
  "歌回擔當：四成以上的場次是歌回",
  "播到天亮：最晚收台過了早上 6 點",
  "勤勞小蜜蜂：20 天以上有開台",
  "長台派：平均一場播 4 小時以上",
  "耐久選手：最長的一場播了 8 小時以上",
  "夜行性：最晚收台過了半夜 2 點",
  "雙棲：YouTube 和 Twitch 各播了 3 場以上",
  "準時下班：每場都在半夜 12 點前收台",
  "愛唱歌：開了 3 場以上歌回",
  "週週見：每個完整的一週（週一到週日）都有開台",
  "隨性派：上面都不符合，而且整個月都有收錄",
];
// The titles of the sign-off need the records block, which a month of fewer than 5 sessions does not have (the Worker's
// RECAP_RULES.cards.month.records), so the list says so right after it.
const SIGN_OFF = "準時下班、播到天亮和夜行性要看收台時間，只有開台 5 場以上的月份才拿得到。";
const YEAR_TITLE = "年回顧的稱號就是直播型態，例如「黃金時段 × 穩定」。沒有型態、但是當年出道的話，稱號是「初登場」。";
const NO_TITLE = "月回顧在月中才開始收錄、又不符合其他稱號時，不放稱號。年回顧沒有型態、也不是當年出道時，也不放稱號。";

// The sections that carry the thresholds, as the fixture index's rules fill them (the Worker's own: 8 weeks of 7 days, a share of 0.4, ...).
const ARCHETYPE = [
  "時段：晨間是 5 點到 12 點，午後是 12 點到 18 點，黃金時段是 18 點到 23 點，深夜是 23 點到清晨 5 點。"
    + "每場播出的時數會分到它跨過的每個時段，再依序看晨間 15% 以上、深夜 35% 以上、午後 35% 以上、黃金時段 50% 以上，先符合的就是那個時段，都不符合的是全天候。",
  "節奏：每週平均 5 場以上是高頻，3 場以上是穩定，其餘是隨性。",
  "歌回系：歌回佔四成以上。",
  "只看兩個平台都有資料的那段期間，而且至少 8 週、20 場才判定。",
];
const BADGES_LEAD = "每種成就只列最高的一級：";
const BADGES = [
  "時數：500 小時、1,000 小時",
  "開台天數：開台 150 天、200 天",
  "連續開台：連續 7 天、14 天、21 天",
  "耐久：一場播滿 12 小時",
  "歌回：歌回 50 場、100 場",
  "雙平台：YouTube 和 Twitch 都播了 20 場以上",
  "週年台：出道週年那天有開台",
  "跨年直播：跨年那一刻正在播",
  "出道的一年：這一年出道",
  "累計：在 timeline 上累計 100 場、200 場、300 場、500 場、1,000 場，或 500 小時、1,000 小時、2,000 小時、3,000 小時、5,000 小時",
];

type Answer = Response | Promise<Response>;
type Answers = Record<string, () => Answer>;

/** `fetch` answering by URL; whatever is not listed is a 404, as it is on the data host. */
function stubFetch(answers: Answers) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const answer = answers[String(input)];
    return answer ? answer() : new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const json = (body: unknown) => () => new Response(JSON.stringify(body));
const status = (code: number) => () => new Response("no", { status: code });
const requestsFor = (fetchMock: ReturnType<typeof stubFetch>, url: string) =>
  fetchMock.mock.calls.filter(([input]) => String(input) === url).length;

const published = (index: RecapIndex = recapIndex()): Answers => ({ [INDEX_URL]: json(index) });

/** The rules of the first period of the fixture index, a copy of which a test may change: each period has its own. */
const freshRules = (): RecapRulesSnapshot => recapIndex().periods[0]!.rules;

/** Rules that differ from the fixture's in the share that makes a morning: 20% against 15%. */
function lateRules(): RecapRulesSnapshot {
  const rules = freshRules();
  rules.archetype.time.morning = 0.2;
  return rules;
}

/** What the build read: the index, with nothing published unless a test says so, and no documents. */
const built = (index: RecapIndex = EMPTY_RECAP_INDEX): RecapBuildData =>
  ({ index, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null });

const region = (name: string) => screen.getByRole("region", { name });
const items = (name: string) => within(region(name)).getAllByRole("listitem").map((item) => item.textContent);
const paragraphs = (name: string) => [...region(name).querySelectorAll("p")].map((paragraph) => paragraph.textContent);
/** The first line of 型態, which is the one the shares of the bands are in. */
const morning = () => within(region("型態")).getAllByRole("listitem")[0]!.textContent;

/** The page, once the thresholds have loaded. */
async function openAbout(answers: Answers = published()) {
  const fetchMock = stubFetch(answers);
  const view = render(<RecapAboutPage />);
  await waitForElementToBeRemoved(() => screen.queryByText("載入中"));
  return { ...view, fetchMock };
}

/**
 * The page of a build that knew `index`, with the data host answering the same. The thresholds are in the first render then, and there is no 「載入中」
 * to wait out, so the page is open once the answer has been taken up.
 */
async function openBuilt(index: RecapIndex) {
  build.data = built(index);
  stubFetch(published(index));
  const view = render(<RecapAboutPage />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return view;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-10T12:00:00+08:00") });
  vi.spyOn(console, "error");
  build.data = built();
});

afterEach(() => {
  try {
    // No act() warning, no React error, no console noise from any of these tests.
    expect(console.error).not.toHaveBeenCalled();
  } finally {
    // Whatever that found, a test that failed does not hand its spy, its stubs and its clock to the next one.
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    build.data = null;
  }
});

describe("the page", () => {
  it("has nine sections, the titles after the badges, each reached by its anchor", async () => {
    await openAbout();
    expect(screen.getByRole("heading", { level: 1, name: "直播回顧的統計方式" })).toBeInTheDocument();
    expect([...screen.getByRole("main").querySelectorAll("section")].map((section) => section.id)).toEqual(SECTIONS.map(([id]) => id));
    for (const [id, title] of SECTIONS) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
      expect(region(title)).toBe(document.getElementById(id));
    }
  });

  it("says in its own words what the numbers are, which is not YouTube's or Twitch's", async () => {
    await openAbout();
    expect(paragraphs("這是什麼")).toEqual([WHAT]);
  });

  it("names the three coverages a cover can carry, and what starts later", async () => {
    await openAbout();
    expect(paragraphs("算了哪些直播")).toEqual([COVERAGE_LEAD, COVERAGE_TAIL]);
    expect(items("算了哪些直播")).toEqual(COVERAGE_PILLS);
  });

  // The 2026 year is published on 12/14, counted to 11/30, and the whole year replaces it once it has frozen in January. The page is built from the index
  // the build read, so the sentence is in the exported HTML, and the next build leaves it out when the year is whole.
  it("says that an early year counts to 11/30 and becomes whole in January", async () => {
    const early = await openBuilt(partialYearIndex());
    // The last of the section's paragraphs, after the one about a start in the middle of the year.
    expect(paragraphs("算了哪些直播")).toEqual([COVERAGE_LEAD, COVERAGE_TAIL, EARLY_YEAR]);
    expect(items("算了哪些直播")).toEqual(COVERAGE_PILLS);
    early.unmount();

    build.data = built(partialYearIndex());
    expect(renderToString(<RecapAboutPage />).replace(/<[^>]*>/g, "")).toContain(EARLY_YEAR);

    // A whole year, which is the 2026 year once the whole of it is there, has no such sentence.
    localStorage.clear();
    await openBuilt(recapIndex());
    expect(paragraphs("算了哪些直播")).toEqual([COVERAGE_LEAD, COVERAGE_TAIL]);
    expect(document.body.textContent).not.toContain("先算到");
    expect(renderToString(<RecapAboutPage />)).not.toContain("先算到");
  });

  // The months that are left run from the one after the cutoff's to December: December alone when the cutoff is in November, as it is for 2026.
  it.each<[string, string, string]>([
    ["11/30", "2026-11-30", "2026 年度回顧先算到 11/30，12 月的直播會在 2027 年 1 月換成整年版時一起算進去。"],
    ["10/31", "2026-10-31", "2026 年度回顧先算到 10/31，11 到 12 月的直播會在 2027 年 1 月換成整年版時一起算進去。"],
    ["2/28", "2026-02-28", "2026 年度回顧先算到 2/28，3 到 12 月的直播會在 2027 年 1 月換成整年版時一起算進去。"],
  ])("names the months that are left after a cutoff of %s", async (_cutoff, to, sentence) => {
    const index = partialYearIndex();
    index.periods.find((period) => period.id === "2026")!.to = to;
    await openBuilt(index);
    expect(paragraphs("算了哪些直播")).toEqual([COVERAGE_LEAD, COVERAGE_TAIL, sentence]);
  });

  it("says it of every year that stops early, in the order of the index", async () => {
    const index = partialYearIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-05-31" });
    await openBuilt(index);
    expect(paragraphs("算了哪些直播")).toEqual([
      COVERAGE_LEAD, COVERAGE_TAIL,
      "2027 年度回顧先算到 5/31，6 到 12 月的直播會在 2028 年 1 月換成整年版時一起算進去。",
      EARLY_YEAR,
    ]);
  });

  // The sentence is a paragraph of the page like the ones beside it: balanced, with each number held to its unit. The 「11/30」 has no unit to be held to.
  it("balances the sentence about an early year and holds its numbers to their units", async () => {
    await openBuilt(partialYearIndex());
    const sentence = [...region("算了哪些直播").querySelectorAll("p")].find((paragraph) => paragraph.textContent === EARLY_YEAR)!;
    expect(sentence).toHaveClass("text-balance");
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 年", "12 月", "2027 年", "1 月"]);
    // Every paragraph of the page is balanced, this one with them.
    expect([...screen.getByRole("main").querySelectorAll("p, ul, ol")].filter((element) => !element.classList.contains("text-balance"))).toEqual([]);
  });

  it("uses no word the recap may not in the sentence about an early year, and none that leans on the current year", async () => {
    await openBuilt(partialYearIndex());
    const text = document.body.textContent ?? "";
    expect(text).toContain(EARLY_YEAR);
    for (const word of BANNED_WORDS.filter((banned) => banned !== "你")) expect(text).not.toContain(word);
    expect(text.replaceAll("你推", "").replaceAll("你的", "")).not.toContain("你");
  });

  it("explains each number the pages show", async () => {
    await openAbout();
    expect(items("每個數字怎麼算")).toEqual(NUMBERS);
  });

  // A total is written in whole hours, and in tenths where whole hours would print 0 or fewer than the
  // longest stream beside them (totalHours), a month of one stream of 354 minutes being 「5.9」. The page says so in the numbers' own words, and
  // holds the 「1 小時」 of it to its unit.
  it("says when the hours are written with a decimal, and holds the 「1 小時」 of that to its unit", async () => {
    await openAbout();
    const hours = within(region("每個數字怎麼算")).getAllByRole("listitem")[1]!;
    expect(hours.textContent).toBe(
      "時數：每場從開始到結束的時間加起來，寫到整數小時；不到 1 小時，或整數會比最長一場還少的時候，才寫到小數一位。Twitch 的結束時間是估計的。",
    );
    // The 「最長一場」 and the 「小數一位」 of it are held to their units as well (hydai, 2026-12-11: a Chinese numeral stays with its unit).
    expect([...hours.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["1 小時", "一場", "一位"]);
    expect(hours.textContent).not.toContain("只寫到整數小時");
  });

  it("says where the data comes from, and names TaiwanVtuberData but not prism, which feeds a card that is not there yet", async () => {
    await openAbout();
    expect(paragraphs("資料從哪裡來")).toEqual([SOURCES]);
    expect(document.body.textContent).not.toContain("prism");
  });

  it("lists the 18 month titles in order, with their conditions", async () => {
    await openAbout();
    expect(paragraphs("稱號")[0]).toBe(TITLES_LEAD);
    // A month is held against them from the top down, so the order is the rule: one ordered list, and nothing else of the section is a list.
    expect(within(region("稱號")).getByRole("list").tagName).toBe("OL");
    expect(items("稱號")).toEqual(TITLES);
  });

  it("says a year's title is its archetype, and when there is no title", async () => {
    await openAbout();
    expect([...region("稱號").children].map((child) => child.tagName)).toEqual(["H2", "P", "OL", "P", "P", "P"]);
    expect(paragraphs("稱號")).toEqual([TITLES_LEAD, SIGN_OFF, YEAR_TITLE, NO_TITLE]);
  });

  // A number of the list is held to its unit, as every number the redesign writes is: no line of a title's condition ends on 「12」 with
  // 「點」 at the start of the next. The words of the list are as they were. A Chinese numeral is held to its unit as well (hydai, 2026-12-11).
  it("holds every number of the titles' conditions to its unit", async () => {
    await openAbout();
    const list = within(region("稱號")).getByRole("list");
    expect([...list.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual([
      "一個", "500 場", "14 天", "1 小時", "一場", "12 小時", "六成", "四成", "6 點", "20 天", "一場", "4 小時", "一場", "8 小時", "2 點",
      "3 場", "12 點", "3 場", "一週",
    ]);
    expect(items("稱號")).toEqual(TITLES);
  });

  it("says right after the list that the titles of the sign-off need a month of 5 sessions or more, with the number held to its unit", async () => {
    await openAbout();
    const list = within(region("稱號")).getByRole("list");
    const sentence = list.nextElementSibling!;
    expect(sentence.tagName).toBe("P");
    expect(sentence.textContent).toBe(SIGN_OFF);
    expect([...sentence.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["5 場"]);
  });

  it("asks to be told of a wrong number in the Discord group, with the VTuber, the card and what is wrong", async () => {
    await openAbout();
    expect(paragraphs("數字不對怎麼辦")[0]).toBe(REPORT);
  });

  it("says the colours come from the avatar and where to ask for another", async () => {
    await openAbout();
    expect(paragraphs("數字不對怎麼辦")).toEqual([REPORT, COLOURS]);
    // Plain text: the group is linked in the first paragraph, and the sentence about the colours adds no link to the page's two.
    const [report, colours] = region("數字不對怎麼辦").querySelectorAll("p");
    // `undefined` is not `null`: a first paragraph that is not there would pass for one that has a link, so both are asked to be there first.
    expect(report).toBeDefined();
    expect(colours).toBeDefined();
    expect(report!.querySelector("a")).not.toBeNull();
    expect(colours!.querySelector("a")).toBeNull();
  });

  // The text of the page that is older than the redesign breaks its lines as the redesign's does. Every paragraph
  // and every list of the page is balanced, 型態 and 成就, which RecapRules draws, with the rest: a list hands `text-wrap` down to its items.
  // Chromium balances a block of six lines or fewer and leaves a longer one as it is. The first line of 型態 runs to 8 lines at 360 px (7 at
  // 390), the one block of the page that runs past six, and it is `text-pretty` instead: the item takes its own `text-wrap` over the list's.
  // jsdom lays out no lines, so what is pinned is where `text-balance` and `text-pretty` are, and not where a line ends.
  it("sets text-balance on every paragraph and list of the page, and text-pretty on the first line of 型態 alone, never both on one element", async () => {
    await openAbout();
    const main = screen.getByRole("main");
    const balanced = [...main.querySelectorAll(".text-balance")];
    expect(balanced.map((element) => element.tagName)).toEqual(["P", "P", "UL", "P", "UL", "UL", "P", "UL", "P", "OL", "P", "P", "P", "P", "P", "P", "P"]);
    expect(balanced.map((element) => element.textContent)).toEqual([
      WHAT, COVERAGE_LEAD, COVERAGE_PILLS.join(""), COVERAGE_TAIL, NUMBERS.join(""), ARCHETYPE.join(""), BADGES_LEAD, BADGES.join(""),
      TITLES_LEAD, TITLES.join(""), SIGN_OFF, YEAR_TITLE, NO_TITLE, SOURCES, REPORT, COLOURS, OPT_OUT,
    ]);
    // And nothing that is a paragraph or a list is left out of them.
    expect([...main.querySelectorAll("p, ul, ol")].filter((element) => !element.classList.contains("text-balance"))).toEqual([]);
    // The pretty one is the first line of 型態, an item of a list that balances; the other three lines of it balance, as the list does.
    const pretty = [...main.querySelectorAll(".text-pretty")];
    expect(pretty.map((element) => element.tagName)).toEqual(["LI"]);
    expect(pretty.map((element) => element.textContent)).toEqual([ARCHETYPE[0]]);
    expect(pretty[0]!.parentElement).toBe(within(region("型態")).getByRole("list"));
    expect(pretty[0]!.parentElement).toHaveClass("text-balance");
    expect(within(region("型態")).getAllByRole("listitem").map((item) => item.classList.contains("text-pretty"))).toEqual([true, false, false, false]);
    // No element is both: the one that came last in the stylesheet would win, whatever the page meant.
    expect(main.querySelectorAll(".text-balance.text-pretty")).toHaveLength(0);
  });

  // A number of the older text is held to its unit, as every number the redesign writes is: no line ends on 「24」 with 「小時」 at the start
  // of the next. 「30 分鐘」 is held as 「30 分」, since a unit of one character is all that a pair has (NoBreakUnits).
  it("holds every number of the older text to its unit", async () => {
    await openAbout();
    const glued = (name: string) => [...region(name).querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);
    // 「年 ·」 and 「YouTube ·」 are the dots of the quoted pills, 「YouTube 全年 · Twitch 10/1 起」 and then 「僅 YouTube · Twitch 未收錄」, each held to the
    // word before it.
    expect(glued("算了哪些直播")).toEqual(["年 ·", "10/1 起", "YouTube ·", "一天", "3/2 起"]);
    expect(glued("每個數字怎麼算")).toEqual([
      "一位", "一場", "兩場", "1 小時", "一場", "一位", "一場", "一天", "24 小時", "12 點", "5 點", "30 分", "10 分", "24 小時",
    ]);
    expect(glued("型態")).toEqual(["5 點", "12 點", "12 點", "18 點", "18 點", "23 點", "23 點", "5 點", "5 場", "3 場", "四成", "兩個", "8 週", "20 場"]);
    expect(glued("成就")).toEqual([
      "一級", "500 小時", "1,000 小時", "150 天", "200 天", "7 天", "14 天", "21 天", "一場", "12 小時", "50 場", "100 場", "20 場", "一年", "一年",
      "100 場", "200 場", "300 場", "500 場", "1,000 場", "500 小時", "1,000 小時", "2,000 小時", "3,000 小時", "5,000 小時",
    ]);
    // The words are as they were.
    expect(items("算了哪些直播")).toEqual(COVERAGE_PILLS);
    expect(items("每個數字怎麼算")).toEqual(NUMBERS);
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(items("成就")).toEqual(BADGES);
  });

  // hydai, 2026-12-11 (option A): a Chinese numeral is held to its unit as an Arabic number is, and its 「最長的一場」 broke after the 「一」 at 360 px.
  // So every paragraph and every item of the page that has one goes through NoBreakUnits, the ones that were plain text until now as well, each
  // with the wrap class it had: a paragraph its own, an item the list's.
  it("holds the Chinese numeral before a unit to it in the texts that were plain text, each keeping its wrap class", async () => {
    await openAbout();
    const heldIn = (element: Element) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);
    const paragraph = (name: string, text: string) => [...region(name).querySelectorAll("p")].find((element) => element.textContent === text)!;
    const item = (name: string, text: string) => within(region(name)).getAllByRole("listitem").find((element) => element.textContent === text)!;
    const texts = [
      [paragraph("這是什麼", WHAT), ["一年"]],
      [item("每個數字怎麼算", NUMBERS[0]!), ["一位", "一場", "兩場"]],
      [paragraph("稱號", TITLES_LEAD), ["一張", "一個", "一個"]],
      [paragraph("數字不對怎麼辦", COLOURS), ["一個"]],
      [paragraph("成就", BADGES_LEAD), ["一級"]],
    ] as const;
    for (const [element, held] of texts) expect(heldIn(element), element.textContent!).toEqual(held);
    // The words are as they were, and each text is still balanced: its own class, or the list's that it takes it from.
    for (const [element] of texts) expect(element.tagName === "LI" ? element.parentElement : element).toHaveClass("text-balance");
    expect(item("每個數字怎麼算", NUMBERS[0]!).parentElement).toHaveClass("list-disc");
    // And no paragraph or item of the page is left with a Chinese numeral before a unit that no span holds: a text added as plain text shows here.
    const pair = new RegExp(`[${CHINESE_NUMERALS}]+(?:${TWO_CHARACTER_UNITS.join("|")}|[${CHINESE_UNITS}])`, "gu");
    const everyText = [...screen.getByRole("main").querySelectorAll("p, li")];
    expect(everyText.length).toBeGreaterThan(40);
    for (const element of everyText) {
      for (const [numeral] of element.textContent!.matchAll(pair)) {
        expect(heldIn(element).some((held) => held.includes(numeral)), `「${numeral}」 in 「${element.textContent}」`).toBe(true);
      }
    }
  });

  it("asks the VTuber to write to a moderator, not in a public channel, to be left out", async () => {
    await openAbout();
    expect(paragraphs("不想出現在回顧裡")).toEqual([OPT_OUT]);
  });

  it("links the Discord group twice, in the report and in the opt-out, as links of 44 px with the address as their words", async () => {
    await openAbout();
    const links = screen.getAllByRole("link", { name: DISCORD });
    expect(links).toHaveLength(2);
    expect(within(region("數字不對怎麼辦")).getByRole("link", { name: DISCORD })).toBe(links[0]);
    expect(within(region("不想出現在回顧裡")).getByRole("link", { name: DISCORD })).toBe(links[1]);
    for (const link of links) {
      expect(link).toHaveAttribute("href", DISCORD);
      expect(link).toHaveClass("py-3", "-my-3");
    }
  });

  it("is the site's own look in a centered glass column, and not the night", async () => {
    const { container } = await openAbout();
    expect(screen.getByRole("main")).toHaveClass("glass", "mx-auto", "max-w-xl");
    expect(container.querySelector(".recap-night")).toBeNull();
    expect(container.querySelector("[data-star]")).toBeNull();
  });

  it("uses no word the recap may not, and speaks of 「你推」 and 「你的」 and nothing else of 「你」", async () => {
    await openAbout();
    const text = document.body.textContent ?? "";
    for (const word of BANNED_WORDS.filter((banned) => banned !== "你")) expect(text).not.toContain(word);
    expect(text.replaceAll("你推", "").replaceAll("你的", "")).not.toContain("你");
  });
});

describe("the thresholds", () => {
  it("asks for the index and for nothing else", async () => {
    const { fetchMock } = await openAbout();
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([INDEX_URL]);
  });

  it("fills the archetype from the rules: the bands in the order they are judged, the cadence, the share of a karaoke recap, and the least that is judged", async () => {
    await openAbout();
    expect(items("型態")).toEqual(ARCHETYPE);
    // The order the brief names: 晨間, 深夜, 午後, then 黃金時段.
    const [time = ""] = items("型態");
    const at = ["晨間 15% 以上", "深夜 35% 以上", "午後 35% 以上", "黃金時段 50% 以上"].map((part) => time.indexOf(part));
    expect(at.every((position) => position !== -1)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(region("型態")).toHaveTextContent("每週平均 5 場以上是高頻");
    expect(region("型態")).toHaveTextContent("歌回佔四成以上");
    expect(region("型態")).toHaveTextContent("至少 8 週、20 場");
    // Each section is a section apart from the one before it.
    expect(region("型態")).toHaveClass("mt-8");
    expect(region("成就")).toHaveClass("mt-8");
  });

  it("fills the badges from the rules, each list with its unit on every number and the label said once", async () => {
    await openAbout();
    expect(paragraphs("成就")).toEqual([BADGES_LEAD]);
    expect(items("成就")).toEqual(BADGES);
    expect(region("成就")).toHaveTextContent("500 小時、1,000 小時");
    expect(region("成就")).toHaveTextContent("連續 7 天、14 天、21 天");
  });

  it("follows the rules, not the numbers it was written with", async () => {
    const rules = freshRules();
    rules.archetype = {
      time: { morning: 0.2, night: 0.4, afternoon: 0.3, prime: 0.6 }, cadence: { steady: 2, high: 4 },
      minDays: 84, minSessions: 30, karaokeShare: 0.3,
    };
    rules.badges = { hours: [100, 250, 600], activeDays: [60, 120], streak: [3, 5], marathonHours: 8, karaoke: [10, 30], dualPlatformSessions: 5 };
    rules.lifetime = { sessions: [50, 150], hours: [200, 1200] };
    const index = recapIndex();
    index.periods[0]!.rules = rules;
    await openAbout(published(index));
    expect(items("型態")).toEqual([
      expect.stringContaining("再依序看晨間 20% 以上、深夜 40% 以上、午後 30% 以上、黃金時段 60% 以上，"),
      "節奏：每週平均 4 場以上是高頻，2 場以上是穩定，其餘是隨性。",
      "歌回系：歌回佔三成以上。",
      "只看兩個平台都有資料的那段期間，而且至少 12 週、30 場才判定。",
    ]);
    expect(items("成就")).toEqual([
      "時數：100 小時、250 小時、600 小時",
      "開台天數：開台 60 天、120 天",
      "連續開台：連續 3 天、5 天",
      "耐久：一場播滿 8 小時",
      "歌回：歌回 10 場、30 場",
      "雙平台：YouTube 和 Twitch 都播了 5 場以上",
      "週年台：出道週年那天有開台",
      "跨年直播：跨年那一刻正在播",
      "出道的一年：這一年出道",
      "累計：在 timeline 上累計 50 場、150 場，或 200 小時、1,200 小時",
    ]);
  });

  it("writes a threshold that a float cannot hold as the whole percent it is", async () => {
    const rules = freshRules();
    rules.archetype.time = { morning: 0.07, night: 0.29, afternoon: 0.58, prime: 0.57 };
    const index = recapIndex();
    index.periods[0]!.rules = rules;
    await openAbout(published(index));
    expect(region("型態")).toHaveTextContent("晨間 7% 以上、深夜 29% 以上、午後 58% 以上、黃金時段 57% 以上");
  });

  it("writes the least that is judged in days when it is not a whole number of weeks", async () => {
    const rules = freshRules();
    rules.archetype.minDays = 60;
    const index = recapIndex();
    index.periods[0]!.rules = rules;
    await openAbout(published(index));
    expect(region("型態")).toHaveTextContent("而且至少 60 天、20 場才判定。");
  });

  describe("of the period it reads", () => {
    it("is the newest year's, though a month that is newer than that year is listed before it", async () => {
      const index = recapIndex();
      index.periods.unshift({ ...index.periods[1]!, id: "2027-01", from: "2027-01-01", to: "2027-01-31", rules: lateRules() });
      await openAbout(published(index));
      expect(morning()).toContain("晨間 15% 以上");
      expect(morning()).not.toContain("晨間 20% 以上");
    });

    it("is the newest of two years", async () => {
      const index = recapIndex();
      index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31", rules: lateRules() });
      await openAbout(published(index));
      expect(morning()).toContain("晨間 20% 以上");
    });

    it("is the newest month's while there is no year", async () => {
      const index = recapIndex();
      index.periods = index.periods.filter((period) => period.kind === "month");
      index.periods[0]!.rules = lateRules();
      await openAbout(published(index));
      expect(index.periods.map((period) => period.id)).toEqual(["2026-12", "2026-11", "2026-10"]);
      expect(morning()).toContain("晨間 20% 以上");
    });
  });
});

describe("the thresholds that the build knows", () => {
  /** Time for an answer that has been given to be taken up by the page, whether or not it shows anything of it. */
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

  // A request for the index that is still open is shared by whatever asks for it next, in this file's next test as well, so an answer that a
  // test holds back is given when that test is over, whether it passed or not.
  let held: ((response: Response) => void) | null = null;
  afterEach(async () => {
    held?.(new Response(JSON.stringify(recapIndex())));
    held = null;
    await settle();
  });

  /** The page rendered, with the data host's answer held back until `release` is called. */
  function openHeld() {
    const fetchMock = stubFetch({ [INDEX_URL]: () => new Promise<Response>((resolve) => { held = resolve; }) });
    const view = render(<RecapAboutPage />);
    return { ...view, fetchMock, release: (response: Response) => held?.(response) };
  }

  it("has them on the first render, before the data host has answered, with no bars and no 「載入中」", () => {
    build.data = built(recapIndex());
    const { container } = openHeld();
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(paragraphs("成就")).toEqual([BADGES_LEAD]);
    expect(items("成就")).toEqual(BADGES);
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.querySelector("[aria-hidden='true'].rounded-full")).toBeNull();
  });

  it("has them in the page's own HTML, so that a link to #badges lands on the list and not on bars", () => {
    build.data = built(recapIndex());
    const html = renderToString(<RecapAboutPage />);
    // The words without the tags: a number of the lines is held to its unit by a span of its own.
    const words = html.replace(/<[^>]*>/g, "");
    for (const line of [BADGES_LEAD, ...ARCHETYPE, ...BADGES]) expect(words).toContain(line);
    expect(html).toContain('<span class="whitespace-pre">1,000 小時</span>');
    expect(html).toContain('<span class="whitespace-pre">12 點</span>');
    // The Chinese numerals of these lines and of the lead (hydai, 2026-12-11): 「最高的一級」, 「歌回佔四成以上」, 「只看兩個平台」.
    for (const held of ["一級", "四成", "兩個", "一場", "一年"]) expect(html).toContain(`<span class="whitespace-pre">${held}</span>`);
    // The first line of 型態 runs past six lines, which Chromium does not balance: the exported HTML says it is pretty, and it says so of that line alone.
    expect(html.match(/<li class="text-pretty">/g)).toHaveLength(1);
    expect(html).toContain('<li class="text-pretty">時段：');
    expect(html).not.toContain("載入中");
  });

  it("hydrates its own HTML as it is, with no mismatch, since the first render is the same in the build and in the browser", async () => {
    build.data = built(recapIndex());
    stubFetch({ [INDEX_URL]: () => new Promise<Response>((resolve) => { held = resolve; }) });
    const container = document.createElement("div");
    container.innerHTML = renderToString(<RecapAboutPage />);
    document.body.append(container);
    const before = container.innerHTML;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => { root = hydrateRoot(container, <RecapAboutPage />); });
      // React reports a mismatch with console.error, which the afterEach of this file turns into a failure; and a page that it had to render again
      // is not the page that was in the HTML.
      expect(container.innerHTML).toBe(before);
      expect(items("型態")).toEqual(ARCHETYPE);
    } finally {
      // Whatever happened, the root is not left in the document for the tests that follow.
      await act(async () => { root?.unmount(); });
      container.remove();
    }
  });

  it("takes them from the newest year of the build, though a month that is newer than that year is listed before it", () => {
    const index = recapIndex();
    index.periods.unshift({ ...index.periods[1]!, id: "2027-01", from: "2027-01-01", to: "2027-01-31", rules: lateRules() });
    build.data = built(index);
    openHeld();
    expect(morning()).toContain("晨間 15% 以上");
    expect(morning()).not.toContain("晨間 20% 以上");
  });

  it("refreshes them once the data host has answered: the period it lists replaces the build's", async () => {
    build.data = built(recapIndex());
    const live = recapIndex();
    live.periods[0]!.rules = lateRules();
    const { release } = openHeld();
    expect(morning()).toContain("晨間 15% 以上");
    release(new Response(JSON.stringify(live)));
    await waitFor(() => expect(morning()).toContain("晨間 20% 以上"));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps them when the data host cannot be asked, and says nothing of it: the notice is for when there is nothing to show", async () => {
    build.data = built(recapIndex());
    const failed = stubFetch({ [INDEX_URL]: status(500) });
    render(<RecapAboutPage />);
    await settle();
    expect(requestsFor(failed, INDEX_URL)).toBe(1);
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(items("成就")).toEqual(BADGES);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(NOT_READABLE)).toBeNull();
  });

  it("keeps them when the data host lists no period, which is not that nothing is published", async () => {
    build.data = built(recapIndex());
    const empty = stubFetch({ [INDEX_URL]: status(404) });
    render(<RecapAboutPage />);
    await settle();
    expect(requestsFor(empty, INDEX_URL)).toBe(1);
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(items("成就")).toEqual(BADGES);
    expect(screen.queryByText(NOT_YET)).toBeNull();
  });
});

describe("while the thresholds load, and in the exported page", () => {
  it("keeps both sections and their headings, with bars where the thresholds will be and 「載入中」 for those who cannot see them", async () => {
    let release!: (response: Response) => void;
    stubFetch({ [INDEX_URL]: () => new Promise<Response>((resolve) => { release = resolve; }) });
    const { container } = render(<RecapAboutPage />);
    expect(screen.getByRole("status")).toHaveTextContent("載入中");
    expect(screen.getByText("載入中")).toHaveClass("sr-only");
    // Nothing spins or pulses.
    expect(container.querySelector("[class*='animate-']")).toBeNull();
    for (const title of ["型態", "成就"]) {
      expect(region(title).querySelectorAll("[aria-hidden='true'].rounded-full").length).toBeGreaterThan(0);
      expect(within(region(title)).queryByRole("list")).toBeNull();
    }
    // Everything that is not a threshold is there from the first paint.
    expect(items("每個數字怎麼算")).toEqual(NUMBERS);
    release(new Response(JSON.stringify(recapIndex())));
    await waitForElementToBeRemoved(() => screen.queryByText("載入中"));
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(container.querySelector("[aria-hidden='true'].rounded-full")).toBeNull();
  });

  it("has all of the copy and every anchor in the page's own HTML, before any script runs, and no threshold", () => {
    const html = renderToString(<RecapAboutPage />);
    // The words without the tags: a number of the titles' list, and of the sentence after it, is held to its unit by a span of its own.
    const words = html.replace(/<[^>]*>/g, "");
    expect(html).toContain("直播回顧的統計方式");
    for (const [id, title] of SECTIONS) {
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain(title);
    }
    const copies = [WHAT, COVERAGE_LEAD, ...COVERAGE_PILLS, COVERAGE_TAIL, ...NUMBERS, TITLES_LEAD, ...TITLES, SIGN_OFF, YEAR_TITLE, NO_TITLE, SOURCES, COLOURS];
    for (const copy of copies) {
      expect(words).toContain(copy);
    }
    expect(html).toContain("載入中");
    // The thresholds are the one thing the page does not know until the index is read.
    expect(html).not.toContain("15%");
    expect(html).not.toContain("500 小時");
    // The older text is balanced and its numbers are held to their units in the HTML that is exported, as the redesign's are.
    for (const held of ["1 小時", "24 小時", "12 點", "5 點", "30 分", "10 分", "10/1 起", "3/2 起"]) expect(html).toContain(`<span class="whitespace-pre">${held}</span>`);
    // And the Chinese numerals (hydai, 2026-12-11): in the texts that were plain text as well as in the ones that held numbers already.
    for (const held of ["一年", "一位", "一場", "兩場", "一天", "一張", "一個", "一週", "六成", "四成"]) expect(html).toContain(`<span class="whitespace-pre">${held}</span>`);
    const texts = [...html.matchAll(/<(p|ul|ol) class="([^"]*)"/g)].filter(([, , classes]) => !classes!.includes("sr-only"));
    expect(texts).toHaveLength(14);
    expect(texts.filter(([, , classes]) => !classes!.includes("text-balance"))).toEqual([]);
  });
});

describe("when there are no thresholds to list", () => {
  /** The anchors the cards link to, and everything else of the page, are there whatever the thresholds are. */
  function expectTheRestOfThePage() {
    for (const [id] of SECTIONS) expect(document.getElementById(id)).not.toBeNull();
    expect(items("每個數字怎麼算")).toEqual(NUMBERS);
    expect(screen.getAllByRole("link", { name: DISCORD })).toHaveLength(2);
    expect(screen.queryByText("載入中")).toBeNull();
    for (const title of ["型態", "成就"]) expect(within(region(title)).queryByRole("list")).toBeNull();
    // The two headings stand together over the one thing that is said of both, instead of 型態 standing bare a section above it.
    expect(region("型態")).toHaveClass("mt-8");
    expect(region("成就")).toHaveClass("mt-3");
  }

  it.each<[string, Answers]>([
    ["nothing is published yet, which the data host says with a 404", { [INDEX_URL]: status(404) }],
    ["the index lists no period", published({ ...recapIndex(), periods: [] })],
  ])("says 「回顧公開之後，這裡會列出門檻。」 and no more when %s", async (_why, answers) => {
    await openAbout(answers);
    expect(screen.getByText(NOT_YET)).toBeInTheDocument();
    expectTheRestOfThePage();
    expect(screen.queryByText(NOT_READABLE)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says that they cannot be read when the index answers with an error, and asks again on 「重試」", async () => {
    const user = userEvent.setup();
    const failed = stubFetch({ [INDEX_URL]: status(500) });
    render(<RecapAboutPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
    expectTheRestOfThePage();
    expect(screen.queryByText(NOT_YET)).toBeNull();
    expect(requestsFor(failed, INDEX_URL)).toBe(1);

    // The answer is held back, so that the page can be seen asking again.
    let release!: (response: Response) => void;
    const again = stubFetch({ [INDEX_URL]: () => new Promise<Response>((resolve) => { release = resolve; }) });
    await user.click(screen.getByRole("button", { name: "重試" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("載入中");
    release(new Response(JSON.stringify(recapIndex())));
    await waitForElementToBeRemoved(() => screen.queryByText("載入中"));
    expect(items("型態")).toEqual(ARCHETYPE);
    expect(items("成就")).toEqual(BADGES);
    expect(screen.queryByRole("button")).toBeNull();
    expect(requestsFor(again, INDEX_URL)).toBe(1);
  });

  it("says it cannot be read when it fails again, and not that nothing is published", async () => {
    const user = userEvent.setup();
    stubFetch({ [INDEX_URL]: status(503) });
    render(<RecapAboutPage />);
    await user.click(await screen.findByRole("button", { name: "重試" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
    expect(screen.queryByText(NOT_YET)).toBeNull();
  });

  it("says it cannot be read for an index that is not one, and when the data host cannot be reached", async () => {
    stubFetch({ [INDEX_URL]: json({ version: "2.0.0", periods: [] }) });
    const first = render(<RecapAboutPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
    first.unmount();
    localStorage.clear();
    stubFetch({ [INDEX_URL]: () => { throw new TypeError("Failed to fetch"); } });
    render(<RecapAboutPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
  });

  it("has a retry button that is at least 44 px high", async () => {
    stubFetch({ [INDEX_URL]: status(500) });
    render(<RecapAboutPage />);
    const retry = await screen.findByRole("button", { name: "重試" });
    expect(retry).toHaveAttribute("type", "button");
    expect(retry).toHaveClass("min-h-12");
  });
});

describe("the metadata", () => {
  it("has the title and the generic link preview of the newest published year, for the page's address", () => {
    build.data = built(recapIndex());
    expect(generateMetadata()).toMatchObject({
      title: "直播回顧的統計方式｜timeline.oshi.tw",
      alternates: { canonical: "https://timeline.oshi.tw/recap/about" },
      openGraph: {
        title: "直播回顧的統計方式｜timeline.oshi.tw", url: "https://timeline.oshi.tw/recap/about",
        images: [{ url: "/recap/og/2026/generic.png", width: 1200, height: 630, alt: "2026 直播回顧" }],
      },
      twitter: { card: "summary_large_image" },
    });
  });

  it("has the generic preview of the year of the build while nothing is published", () => {
    build.data = built();
    expect(generateMetadata().openGraph?.images).toEqual([expect.objectContaining({ url: "/recap/og/2027/generic.png" })]);
  });
});
