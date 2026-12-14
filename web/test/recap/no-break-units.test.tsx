import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { widthEm } from "@/app/components/recap/cards/nameWidth";
import { CHINESE_NUMERALS, CHINESE_UNITS, glueUnits, heldRuns, NoBreakUnits, TWO_CHARACTER_UNITS, ZERO_WIDTH_NO_BREAK_SPACE } from "@/app/components/recap/NoBreakUnits";
import { NAME_22 } from "../fixtures/recap";
import { breaksBeforeHeld } from "./text-queries";

// A number stays with its unit (hydai, 2026-12-09: 「9 點」 must never be left as 「9」 / 「點」). jsdom lays nothing out, so
// these tests pin what the component writes into the DOM; the real browser proves the wrapping, in the task's screenshots.

/** The parts of the text that the component glued together, in order. */
const gluedParts = (container: HTMLElement) => [...container.querySelectorAll("span")].map((span) => span.textContent);

/**
 * Words that only look like a numeral and a unit, and a numeral and a unit with a space between them: the copy puts none, so nothing in them is
 * held. 「幾」 is not a numeral here: 「最常幾點」, 「連續開了幾天」 and 「幾個小時」 hold nothing. A unit that would make one of them a
 * pair, 「起」 for the 「一起」, fails the tests that go through them.
 */
const NOT_PAIRS = ["週一到週日", "一起", "統一", "一樣", "一定", "一直", "一路", "兩邊", "一刻", "第一", "兩小朋友", "一 場", "最常幾點", "連續開了幾天", "幾個小時"];

/**
 * The collector's note in each of the seven shapes that `summaryView` writes (the coverage part is `coverageText`), the last two only in a year that
 * stops early, where a platform covered from the first day reads 「1/1 起」: the facts joined by 「 · 」. Each has the phrases that a line may break
 * between, a dot with the phrase before it, and the runs that it has without `phrases`, the dots with the word before them and the numbers with their
 * units. On real data a line broke inside a phrase, 「YouTube」 cut off from its date and 「僅」 alone at the end of a line, and the card, its share
 * images and the link preview all drew it so.
 */
const NOTES: Array<[note: string, phrases: string[], dotsAndNumbers: string[]]> = [
  [
    "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起",
    ["非官方統計 ·", "算到 12/31 ·", "YouTube 全年 ·", "Twitch 10/1 起"],
    ["計 ·", "31 ·", "年 ·", "10/1 起"],
  ],
  [
    "非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月",
    ["非官方統計 ·", "算到 11/30 ·", "YouTube 和 Twitch 全月"],
    ["計 ·", "30 ·"],
  ],
  [
    "非官方統計 · 算到 12/31 · 僅 YouTube · Twitch 未收錄",
    ["非官方統計 ·", "算到 12/31 ·", "僅 YouTube ·", "Twitch 未收錄"],
    ["計 ·", "31 ·", "YouTube ·"],
  ],
  [
    "非官方統計 · 算到 12/31 · 僅 YouTube 5/27 起 · Twitch 未收錄",
    ["非官方統計 ·", "算到 12/31 ·", "僅 YouTube 5/27 起 ·", "Twitch 未收錄"],
    ["計 ·", "31 ·", "5/27 起 ·"],
  ],
  [
    "非官方統計 · 算到 12/31 · YouTube 6/12 起 · Twitch 10/1 起",
    ["非官方統計 ·", "算到 12/31 ·", "YouTube 6/12 起 ·", "Twitch 10/1 起"],
    ["計 ·", "31 ·", "6/12 起 ·", "10/1 起"],
  ],
  [
    "非官方統計 · 算到 11/30 · YouTube 1/1 起 · Twitch 10/1 起",
    ["非官方統計 ·", "算到 11/30 ·", "YouTube 1/1 起 ·", "Twitch 10/1 起"],
    ["計 ·", "30 ·", "1/1 起 ·", "10/1 起"],
  ],
  [
    "非官方統計 · 算到 11/30 · YouTube 和 Twitch 1/1 起",
    ["非官方統計 ·", "算到 11/30 ·", "YouTube 和 Twitch 1/1 起"],
    ["計 ·", "30 ·", "1/1 起"],
  ],
];

describe("NoBreakUnits", () => {
  // WebKit (27.2) lays out a line as if a `white-space: nowrap` span were narrower by the space inside it, so a line that is too long
  // by less than a space is not broken: at 320 px 「最常在早上 10 點開台」 stayed on one line 6 px wider than its 280 px box, and the
  // card scrolled sideways. A `white-space: pre` span does not wrap either, keeps its one space as it is, and WebKit measures it whole.
  it("wraps a digit run, the space after it and the next character in one span that does not wrap, and leaves the rest as text", () => {
    const { container } = render(<p><NoBreakUnits text="最常在晚上 9 點開台" /></p>);
    const paragraph = container.firstElementChild!;
    expect([...paragraph.childNodes].map((node) => node.textContent)).toEqual(["最常在晚上 ", "9 點", "開台"]);
    expect(paragraph.querySelector("span")).toHaveClass("whitespace-pre");
    expect(paragraph.querySelector("span")).not.toHaveClass("whitespace-nowrap");
  });

  it("keeps the plain space of the view string, so the text reads the same", () => {
    const { container } = render(<p><NoBreakUnits text="最常在晚上 9 點開台" /></p>);
    expect(container).toHaveTextContent("最常在晚上 9 點開台");
    expect(container.textContent).toBe("最常在晚上 9 點開台");
    expect(container.textContent).not.toContain("\u00a0");
  });

  it("glues every pair of a string", () => {
    const { container } = render(<p><NoBreakUnits text="等於不吃不睡，連續播了 21 天又 8 小時" /></p>);
    expect(gluedParts(container)).toEqual(["21 天", "8 小時"]);
    expect(container.textContent).toBe("等於不吃不睡，連續播了 21 天又 8 小時");
  });

  it("glues the year of a title to the character after it, and a month to its word", () => {
    const year = render(<p><NoBreakUnits text="2026 直播回顧" /></p>);
    expect(gluedParts(year.container)).toEqual(["2026 直"]);
    year.unmount();
    const month = render(<p><NoBreakUnits text="2026 年 11 月直播回顧" /></p>);
    expect(gluedParts(month.container)).toEqual(["2026 年", "11 月"]);
  });

  it("glues the counts the boxes and badges carry", () => {
    const { container } = render(<p><NoBreakUnits text="182 場直播" /><NoBreakUnits text="開台 150 天" /></p>);
    expect(gluedParts(container)).toEqual(["182 場", "150 天"]);
  });

  // The whole number goes in the span, and not only its last group. A line breaks in the middle of a number where nothing
  // else is left to break at (a headline sets `overflow-wrap: anywhere`), and it split 「5,」 from 「000 小時」 in the name of a badge.
  it("takes the whole of a date, a decimal and a thousands separator, with the unit that follows", () => {
    const date = render(<p><NoBreakUnits text="YouTube 全年 · Twitch 10/1 起" /></p>);
    expect(gluedParts(date.container)).toEqual(["年 ·", "10/1 起"]);
    expect(date.container.textContent).toBe("YouTube 全年 · Twitch 10/1 起");
    date.unmount();
    const decimal = render(<p><NoBreakUnits text="最長的一場 11.6 小時" /></p>);
    expect(gluedParts(decimal.container)).toEqual(["一場", "11.6 小時"]);
    decimal.unmount();
    const thousands = render(<p><NoBreakUnits text="這一年一共播了 1,620 小時" /></p>);
    expect(gluedParts(thousands.container)).toEqual(["一年", "1,620 小時"]);
  });

  it.each([
    ["1,620 小時", ["1,620 小時"]],
    ["平均每週 4.1 場", ["4.1 場"]],
    ["連續 3/15 天", ["3/15 天"]],
    ["Twitch 10/1 起", ["10/1 起"]],
    ["累計 5,000 小時", ["5,000 小時"]],
    ["累計 1,000,000 場", ["1,000,000 場"]],
    ["從 2023/8/20 開始收錄", ["2023/8/20 開"]],
    ["12/28 在 timeline 上累計到 5,000 小時", ["12/28 在", "5,000 小時"]],
    ["10/1 到 12/31 的直播", ["10/1 到", "12/31 的"]],
  ])("glues 「%s」 whole, in one span, and leaves its string as it is", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
    for (const span of container.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
  });

  it("still glues only the first character of a word that begins with a unit, after a whole number as after a small one", () => {
    expect(gluedParts(render(<p><NoBreakUnits text="過了 2 週末" /></p>).container)).toEqual(["2 週"]);
    expect(gluedParts(render(<p><NoBreakUnits text="過了 1,620 週末" /></p>).container)).toEqual(["1,620 週"]);
    expect(gluedParts(render(<p><NoBreakUnits text="來了 4.1 小朋友" /></p>).container)).toEqual(["4.1 小"]);
  });

  it("ends a number where its separator has no digit after it, so that 「3, 5 場」 holds the 5 and not the 3", () => {
    const { container } = render(<p><NoBreakUnits text="第 3, 5 場" /></p>);
    expect(gluedParts(container)).toEqual(["5 場"]);
    expect(container.textContent).toBe("第 3, 5 場");
  });

  it("leaves a number that has a separator and no CJK character after its space alone", () => {
    const { container } = render(<p><NoBreakUnits text="1,620 hours, 3/15 on, 4.1" /></p>);
    expect(container.querySelectorAll("span")).toHaveLength(0);
    // Between dots the same numbers are held to nothing, and the dots are held to the word before them, but for the one that ends the text.
    const dotted = render(<p><NoBreakUnits text="1,620 hours · 3/15 on · 4.1 ·" /></p>);
    expect(gluedParts(dotted.container)).toEqual(["hours ·", "on ·"]);
  });

  // The unit of an hour has two characters, and a line that broke between them left a lone 「時」 (the review of Task 12).
  it("glues the two characters of 「小時」 whole, so that a line cannot break between them", () => {
    const { container } = render(<p><NoBreakUnits text="連續播了 21 天又 8 小時，一共 512 小時" /></p>);
    expect(gluedParts(container)).toEqual(["21 天", "8 小時", "512 小時"]);
    expect(container.textContent).toBe("連續播了 21 天又 8 小時，一共 512 小時");
    expect(container.querySelectorAll("span.whitespace-pre")).toHaveLength(3);
  });

  it("holds only the first character of another word that begins with 「小」", () => {
    const { container } = render(<p><NoBreakUnits text="來了 2 小朋友和 3 小時" /></p>);
    expect(gluedParts(container)).toEqual(["2 小", "3 小時"]);
  });

  // The anniversary of a month's highlight ends in a unit of two characters as well, 「出道 3 週年」 (labels.ts), and a line that
  // broke between them left a lone 「年」 (the review of Task 12).
  it("glues the two characters of 「週年」 whole, so that a line cannot break between them", () => {
    const { container } = render(<p><NoBreakUnits text="出道 3 週年" /></p>);
    expect(gluedParts(container)).toEqual(["3 週年"]);
    expect(container.textContent).toBe("出道 3 週年");
    expect(container.querySelector("span")).toHaveClass("whitespace-pre");
  });

  it("glues 「小時」 and 「週年」 side by side in one string, each whole", () => {
    const { container } = render(<p><NoBreakUnits text="出道 3 週年，那天播了 8 小時" /></p>);
    expect(gluedParts(container)).toEqual(["3 週年", "8 小時"]);
    expect(container.textContent).toBe("出道 3 週年，那天播了 8 小時");
  });

  it("holds only the first character of another word that begins with 「週」", () => {
    const { container } = render(<p><NoBreakUnits text="過了 2 週末，才滿 3 週年" /></p>);
    expect(gluedParts(container)).toEqual(["2 週", "3 週年"]);
  });

  it("glues a number to a kana unit as well", () => {
    const { container } = render(<p><NoBreakUnits text="3 ヶ月" /></p>);
    expect(gluedParts(container)).toEqual(["3 ヶ"]);
  });

  // hydai, 2026-12-11 (option A): a Chinese numeral stays with its unit, by the same rule as an Arabic number. The about page's 「最長的一場播了」
  // broke as 「最長的一」 and 「場播了」 at 360 px. A Chinese numeral is itself a Han character, and it begins common words (「一起」, 「一定」), so
  // its unit is one of a closed list and not any Han character, as an Arabic number's is. Chinese copy puts no space between the two.
  it.each([
    ["最長的一場", ["一場"]],
    ["每一天", ["一天"]],
    ["這一年", ["一年"]],
    ["兩個", ["兩個"]],
    ["四成", ["四成"]],
    ["十二月", ["十二月"]],
    ["第一場", ["一場"]],
    ["往上滑，一張一張看", ["一張", "一張"]],
    ["最長的一場播了 12 小時", ["一場", "12 小時"]],
    ["第 3 場，也是最後一場", ["3 場", "一場"]],
    ["第三次", ["三次"]],
    ["每月一日", ["一日"]],
    ["二號機", ["二號"]],
    ["十二點開台", ["十二點"]],
    ["三種歌", ["三種"]],
    ["分成兩段", ["兩段"]],
    ["唱了十首", ["十首"]],
    ["第五集", ["五集"]],
  ])("holds the Chinese numeral of 「%s」 to its unit, in a span that does not wrap: %j", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
    for (const span of container.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
  });

  // The numerals and the units come from the module (CHINESE_NUMERALS, CHINESE_UNITS, TWO_CHARACTER_UNITS), so that one added to a list is tried by
  // these tests as well, and no copy of a list is kept here.
  it.each([...CHINESE_UNITS])("holds 「一%s」, a unit of the list, in a span", (unit) => {
    const { container } = render(<p><NoBreakUnits text={`那是一${unit}喔`} /></p>);
    expect(gluedParts(container)).toEqual([`一${unit}`]);
    expect(container.textContent).toBe(`那是一${unit}喔`);
  });

  it.each([...CHINESE_NUMERALS])("holds 「%s場」, a numeral of the list, in a span", (numeral) => {
    const { container } = render(<p><NoBreakUnits text={`那是${numeral}場喔`} /></p>);
    expect(gluedParts(container)).toEqual([`${numeral}場`]);
    expect(container.textContent).toBe(`那是${numeral}場喔`);
  });

  it.each(TWO_CHARACTER_UNITS)("holds the unit 「%s」 whole, after a numeral, after a number and a space, and after a number with none", (unit) => {
    const cases: Array<[text: string, held: string]> = [[`那是一${unit}喔`, `一${unit}`], [`那是 3 ${unit}喔`, `3 ${unit}`], [`那是3${unit}喔`, `3${unit}`]];
    for (const [text, held] of cases) {
      const { container, unmount } = render(<p><NoBreakUnits text={text} /></p>);
      expect(gluedParts(container), text).toEqual([held]);
      unmount();
    }
  });

  it("keeps each list to single Han characters, each once, and no character in two of them", () => {
    for (const list of [CHINESE_NUMERALS, CHINESE_UNITS]) {
      expect(list).toMatch(/^\p{Script=Han}+$/u);
      expect(new Set([...list]).size).toBe([...list].length);
    }
    expect([...CHINESE_UNITS].filter((unit) => CHINESE_NUMERALS.includes(unit))).toEqual([]);
    for (const unit of TWO_CHARACTER_UNITS) expect([...unit]).toHaveLength(2);
    expect(new Set(TWO_CHARACTER_UNITS).size).toBe(TWO_CHARACTER_UNITS.length);
  });

  // A run of numerals is held whole with its unit, as the digits of a number are, and the two units of two characters are tried first, as an Arabic
  // number's are: 「兩小時」 is one pair, and 「一週末」 is still the single character 「一週」.
  it.each([
    ["三十分鐘", ["三十分"]],
    ["一百二十場", ["一百二十場"]],
    ["一萬小時", ["一萬小時"]],
    ["兩小時又三十分鐘", ["兩小時", "三十分"]],
    ["三週年紀念", ["三週年"]],
    ["一週末", ["一週"]],
    ["一個半小時", ["一個"]],
  ])("holds the numerals of 「%s」 whole with their unit, and a unit of two characters whole: %j", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
  });

  // The words that begin with a numeral, or end with one, are not a numeral and a unit: 「統一」 and the 「週一」 of 「週一到週日」 have none after it,
  // and 「小」 alone is not a unit of the list, as 「小時」 is held only whole. A space between the two is not held either: the copy puts none.
  it.each(NOT_PAIRS)(
    "leaves 「%s」 as it is: a word that only looks like a numeral and a unit, or a numeral and a unit with a space between them",
    (text) => {
      const { container } = render(<p><NoBreakUnits text={text} /></p>);
      expect(container.querySelectorAll("span")).toHaveLength(0);
      expect(container.firstElementChild!.childNodes).toHaveLength(1);
    },
  );

  it("takes no space after a Chinese numeral's unit, and holds a Chinese numeral and an Arabic number side by side as two runs", () => {
    expect(gluedParts(render(<p><NoBreakUnits text="一場 12 小時" /></p>).container)).toEqual(["一場", "12 小時"]);
    expect(gluedParts(render(<p><NoBreakUnits text="2026 年一月一日" /></p>).container)).toEqual(["2026 年", "一月", "一日"]);
  });

  // An Arabic number's unit is any Han character, a numeral among them, and its expression comes first in NUMBER_AND_UNIT: 「3 一場」 holds 「3 一」, as it did
  // before a Chinese numeral held anything, and not the 「一場」 after the 「3」. The copy has no such text; this pins the rule that wins where the two meet.
  it("holds the 「3 一」 of 「3 一場」: an Arabic number's rule comes first, and its unit may be a numeral", () => {
    const { container } = render(<p><NoBreakUnits text="3 一場" /></p>);
    expect(gluedParts(container)).toEqual(["3 一"]);
    expect(container.textContent).toBe("3 一場");
  });

  // The VTuber's own words write a number right against its unit: 「12月」, 「24小時」. A browser may break a line between a digit and
  // a CJK character, and the release check (Task 20) found stream titles that left 「12」 at the end of a line and 「月」 at the start of
  // the next. The pair is the same with no space as with one.
  it.each([
    ["12月的最後一天", ["12月", "一天"]],
    ["24小時耐久", ["24小時"]],
    ["4週年記念", ["4週年"]],
    ["2026.12.31生日", ["2026.12.31生"]],
    ["連續3ヶ月", ["3ヶ"]],
    ["12月 和 12 月", ["12月", "12 月"]],
  ])("glues 「%s」, whose unit comes right after its number, with no space", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
  });

  // The release check (Task 20) found a show's name, 〈pokemonfirered〉, that `overflow-wrap: anywhere` (then the bar list's, now a headline's) broke right before
  // its closing bracket, which a 360 px screen left alone on the last line. That break takes no notice of a word joiner (Chromium 156,
  // WebKit 27.2); a span that does not wrap is never broken by it. Held to one character, the bracket made a last line of 「d〉」, and no
  // last line may be one or two characters, punctuation included, so it is held to two.
  it("holds a closing bracket to the two characters before it, in a span that does not wrap", () => {
    const { container } = render(<p><NoBreakUnits text="〈pokemonfirered〉" /></p>);
    expect([...container.firstElementChild!.childNodes].map((node) => node.textContent)).toEqual(["〈pokemonfirer", "ed〉"]);
    expect(container.querySelector("span")).toHaveClass("whitespace-pre");
    expect(container.textContent).toBe("〈pokemonfirered〉");
  });

  const BRACKETS: Array<[string, string[]]> = [
    ["最常開的是〈深夜雜談〉", ["雜談〉"]],
    ["〈深夜雜談〉和〈耐久〉", ["雜談〉", "耐久〉"]],
    ["〈歌枠 3 週年〉", ["3 週年〉"]],
    ["〈12月〉", ["12月〉"]],
    ["〈第一場直播〉", ["一場", "直播〉"]],
    ["最常開的是〈一場夢〉", ["一場夢〉"]],
    ["〈十二月〉", ["十二月〉"]],
    ["〈歌枠❤️〉", ["枠❤️〉"]],
    ["〈Twitch 🇯🇵〉", ["h 🇯🇵〉"]],
    ["〈作業中👩\u200d💻〉", ["中👩\u200d💻〉"]],
    ["〈讚👍🏽〉", ["讚👍🏽〉"]],
    ["〈第1️⃣回〉", ["1️⃣回〉"]],
    ["〈深夜雜談 〉", ["雜談 〉"]],
    ["〈歌〉", ["〈歌〉"]],
  ];

  it.each(BRACKETS)("holds the closing bracket of 「%s」 to the two characters before it: an emoji is one, a space is none, and a number keeps its unit", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
  });

  // Next.js builds for Firefox from 111, and Firefox has Intl.Segmenter only from 125. A page that needed it to load would not load
  // there. Copilot's review of the fix PR: cut into code points instead, 〈歌枠❤️〉 was held by 「❤️〉」 alone, two characters to the eye,
  // which no last line may be. The cut of a browser without it keeps an emoji whole too.
  it.each(BRACKETS)("loads and holds the closing bracket of 「%s」 the same where the browser has no Intl.Segmenter", async (text, glued) => {
    const segmenter = Object.getOwnPropertyDescriptor(Intl, "Segmenter")!;
    Object.defineProperty(Intl, "Segmenter", { ...segmenter, value: undefined });
    try {
      vi.resetModules();
      const fresh = await import("@/app/components/recap/NoBreakUnits");
      const { container } = render(<p><fresh.NoBreakUnits text={text} /></p>);
      expect(gluedParts(container)).toEqual(glued);
      expect(container.textContent).toBe(text);
    } finally {
      Object.defineProperty(Intl, "Segmenter", segmenter);
    }
  });

  // A name of two spellings has a slash between them, 「汐月ルナル / Shiotsu Runaru」, and a line broke at the space before
  // the slash and started with it. The character before that space is held to the slash, as the two before a closing bracket are held to it,
  // so that a line breaks after the slash instead, and the slash ends the line of the spelling before it. A number keeps its unit.
  const SLASHES: Array<[string, string[]]> = [
    ["汐月ルナル / Shiotsu Runaru", ["ル /"]],
    ["汐月ミナ / 夜更部", ["ナ /"]],
    ["汐月ミナ 2 號機 / Mina", ["2 號", "機 /"]],
    ["汐月ミナ 2 號 / Mina", ["2 號 /"]],
    ["汐月ミナ 二號機 / Mina", ["二號", "機 /"]],
    ["汐月ミナ 二號 / Mina", ["二號 /"]],
    ["A / B / C", ["A /", "B /"]],
    ["夜更部🌙 / Yofukebu", ["🌙 /"]],
  ];

  it.each(SLASHES)("holds a slash with a space before it to the character before that space, in 「%s」, so that no line starts with it", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
  });

  // A middle dot with spaces on both sides stands between two phrases, and Chinese typesetting does not start a line with such a separating dot: it goes
  // with the phrase before it, and a line breaks after it, at the space, and never before it. The character before its spaces is held to it, as a number's
  // unit is, with the letters and digits before that character (a word is not split between two elements): 「YouTube ·」, 「3D2Y ·」, and of a CJK phrase
  // its last character alone, 「計 ·」, the rest left to break where it would. A number's pair before the dot is one run with it, 「512 小時 ·」.
  const DOTS: Array<[string, string[]]> = [
    ["非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起", ["計 ·", "31 ·", "年 ·", "10/1 起"]],
    ["非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月", ["計 ·", "30 ·"]],
    ["僅 YouTube · Twitch 未收錄", ["YouTube ·"]],
    ["512 小時 · 182 場", ["512 小時 ·", "182 場"]],
    ["182 場 · 512 小時", ["182 場 ·", "512 小時"]],
    ["Twitch 上的分類 · 10/1 起", ["類 ·", "10/1 起"]],
    ["高頻  · 每週 4.1 場", ["頻  ·", "4.1 場"]],
    ["高頻 ·  每週 4.1 場", ["頻 ·", "4.1 場"]],
    ["唱到天亮🎤 · 【歌回】", ["🎤 ·"]],
    ["Mina🎤 · 3D LIVE", ["Mina🎤 ·"]],
    ["No3🎤 · 3D LIVE", ["No3🎤 ·"]],
    ["Twitch和3D2Y · 3D LIVE", ["3D2Y ·"]],
    ["非官方統計 · ", ["計 ·"]],
  ];

  it.each(DOTS)("holds the middle dot of 「%s」 to the character before it, in a span that does not wrap: %j", (text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
    for (const span of container.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
    // The span ends at the dot: the space after it is plain text, where a line breaks.
    for (const span of [...container.querySelectorAll("span")].filter((held) => held.textContent!.endsWith("·"))) {
      expect(span.nextSibling!.nodeType, text).toBe(Node.TEXT_NODE);
      expect(span.nextSibling!.textContent, text).toMatch(/^ /);
    }
  });

  // An emoji of several code points is one character: the pattern of the dot reads the last of them (a joiner's second emoji, a flag's second letter, a keycap's
  // enclosing mark, a skin tone), and a run that began at the pattern's group cut the emoji in two, one half in the span and the other outside it, and stopped
  // short of the letters and digits before the emoji, which the run holds before a single code point, 「Mina🎤 ·」. The run begins at the start of the emoji and takes
  // the letters and digits right before it, as before a single code point; of a CJK phrase it holds the emoji alone, as it does of 「唱到天亮🎤」. A keycap with no
  // variation selector is a digit and its enclosing mark, and the pattern reads that digit and the letters before it on its own.
  const EMOJI_BEFORE_DOT: Array<[name: string, text: string, glued: string[]]> = [
    ["an emoji that a joiner joins", "月見ミナ👩\u200d💻 · Mina", ["👩\u200d💻 ·"]],
    ["a flag", "月見ミナ🇯🇵 · Mina", ["🇯🇵 ·"]],
    ["a keycap", "月見ミナ1\ufe0f\u20e3 · Mina", ["1\ufe0f\u20e3 ·"]],
    ["an emoji with a skin tone", "月見ミナ👍🏽 · Mina", ["👍🏽 ·"]],
    ["an emoji that a joiner joins, after letters", "Mina👩\u200d💻 · 3D LIVE", ["Mina👩\u200d💻 ·"]],
    ["an emoji that a joiner joins, after letters and a digit", "No3👩\u200d💻 · 3D LIVE", ["No3👩\u200d💻 ·"]],
    ["a flag, after letters", "Mina🇯🇵 · 3D LIVE", ["Mina🇯🇵 ·"]],
    ["a keycap, after letters", "Mina1\ufe0f\u20e3 · 3D LIVE", ["Mina1\ufe0f\u20e3 ·"]],
    ["a keycap with no variation selector, after letters, whose digit the pattern reads", "Mina1\u20e3 · 3D LIVE", ["Mina1\u20e3 ·"]],
    ["an emoji with a skin tone, after letters", "Mina👍🏽 · 3D LIVE", ["Mina👍🏽 ·"]],
  ];

  it.each(EMOJI_BEFORE_DOT)("holds the middle dot to the whole emoji before it: %s", (_name, text, glued) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(glued);
    expect(container.textContent).toBe(text);
    for (const span of container.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
    // The span ends at the dot, and the space after it is plain text, where a line breaks.
    expect(container.querySelector("span")!.nextSibling!.textContent).toMatch(/^ /);
  });

  // The same where the browser has no Intl.Segmenter (Firefox before 125): the cut of the module then is GRAPHEME's, which keeps an emoji whole too.
  it.each(EMOJI_BEFORE_DOT)("loads and holds the middle dot to the whole emoji before it the same where the browser has no Intl.Segmenter: %s", async (_name, text, glued) => {
    const segmenter = Object.getOwnPropertyDescriptor(Intl, "Segmenter")!;
    Object.defineProperty(Intl, "Segmenter", { ...segmenter, value: undefined });
    try {
      vi.resetModules();
      const fresh = await import("@/app/components/recap/NoBreakUnits");
      const { container } = render(<p><fresh.NoBreakUnits text={text} /></p>);
      expect(gluedParts(container)).toEqual(glued);
      expect(container.textContent).toBe(text);
    } finally {
      Object.defineProperty(Intl, "Segmenter", segmenter);
    }
  });

  // The dots alone did not keep a phrase whole: 「非官方統計 · 算到 12/31 · YouTube」 over 「6/12 起 · Twitch 10/1 起」, and 「僅」 at the end of a line with
  // 「YouTube」 on the next. With `phrases` each phrase is one span that does not wrap, its dot at the end of it, and the plain space after each dot is
  // all that lies between two spans: the only place where a line breaks.
  it.each(NOTES)("holds each phrase of 「%s」 in a span that does not wrap with `phrases`, and nothing but a plain space between two of them: %j", (note, phrases) => {
    const { container } = render(<p><NoBreakUnits text={note} phrases /></p>);
    const paragraph = container.firstElementChild!;
    expect(gluedParts(container)).toEqual(phrases);
    for (const span of paragraph.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
    expect([...paragraph.childNodes].map((node) => node.textContent)).toEqual(phrases.flatMap((phrase, at) => (at === 0 ? [phrase] : [" ", phrase])));
    expect(container.textContent).toBe(note);
    expect(container.textContent).not.toContain("\u00a0");
  });

  it("holds a text with no dot between phrases as one phrase with `phrases`, whole, and writes nothing for an empty one", () => {
    const one = render(<p><NoBreakUnits text="YouTube 和 Twitch 全月" phrases /></p>);
    expect(gluedParts(one.container)).toEqual(["YouTube 和 Twitch 全月"]);
    expect(one.container.textContent).toBe("YouTube 和 Twitch 全月");
    one.unmount();
    const empty = render(<p><NoBreakUnits text="" phrases /></p>);
    expect(empty.container.querySelectorAll("span")).toHaveLength(0);
    expect(empty.container.firstElementChild!.childNodes).toHaveLength(0);
  });

  // A lead holds the VTuber's name whole (NameLead), in a span that does not wrap, as the other runs are held. A name of two spellings is two names:
  // each is held whole, and the plain space after the slash is the one place where the name breaks.
  it("holds the text that `whole` names in a span that does not wrap, a name of two spellings a spelling at a time, with a plain space between", () => {
    const text = `2026 年，${NAME_22}最常在`;
    const { container } = render(<p><NoBreakUnits text={text} whole={NAME_22} /></p>);
    expect(gluedParts(container)).toEqual(["2026 年", "愛海ヒソラ /", "Manaumi Hisora"]);
    for (const span of container.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
    const [, first, second] = container.querySelectorAll("span");
    expect(first!.nextSibling).toBe(second!.previousSibling);
    expect(first!.nextSibling!.nodeType).toBe(Node.TEXT_NODE);
    expect(first!.nextSibling!.textContent).toBe(" ");
    expect(container.textContent).toBe(text);
  });

  // A name that ends with a digit has the character after it for the unit of a pair, 「2的」. A span that held the pair would be a character wider than the name that heldName
  // measured, which admits a name only if each spelling fits the narrowest lead line, and it could run out of the card. The pair is not held, so the span is exactly the name,
  // with the place to break right before it, after the 「，」.
  it("holds a name that ends with a digit in a span as wide as the name, and not with the character after it", () => {
    const text = "2026 年，測試名2的直播型態是";
    const { container } = render(<p><NoBreakUnits text={text} whole="測試名2" /></p>);
    expect(gluedParts(container)).toEqual(["2026 年", "測試名2"]);
    expect(breaksBeforeHeld(container)).toEqual([["，", "測試名2"]]);
    expect(container.textContent).toBe(text);
  });

  // Under `keep-all` WebKit does not break between a 「，」 and the held name after it: it kept the name on the line of the 「，」 and broke the words after it,
  // 「2026 年，<name>的直播型態」 over 「是」, where Chromium breaks after the 「，」. A place to break (`<wbr>`) right before the name has WebKit break there too.
  it("writes a place to break right before each place where the name stands, after the 「，」, and leaves the text as it is", () => {
    const text = "2026 年，星野 · ルナ最常在";
    const { container } = render(<p><NoBreakUnits text={text} whole="星野 · ルナ" /></p>);
    expect(breaksBeforeHeld(container)).toEqual([["，", "星野 · ルナ"]]);
    expect([...container.firstElementChild!.childNodes].map((node) => node.nodeName)).toEqual(["SPAN", "#text", "WBR", "SPAN", "#text"]);
    expect(container.textContent).toBe(text);
    // After a 「、」 as well, and before every place where the name stands after such a mark.
    const twice = render(<p><NoBreakUnits text="星野 · ルナ，星野 · ルナ、星野 · ルナ" whole="星野 · ルナ" /></p>);
    expect(breaksBeforeHeld(twice.container)).toEqual([["，", "星野 · ルナ"], ["、", "星野 · ルナ"]]);
  });

  // Measured on a line of 110 px under `keep-all` with 「中文中文」, a mark and a held run, 「24 小時」 or 「Mina 歌回」, and no `<wbr>`: Chromium 156, Chrome 159 and Firefox 153
  // break before the run after each of these marks, and WebKit 27.2 after none of them, though it breaks after every one with a `<wbr>` there. 「〉」 is left out: the
  // closing bracket of the VTuber's own words is held to the characters before it, and has a test of its own.
  const FULL_WIDTH_MARKS = ["，", "、", "。", "：", "；", "！", "？", "）", "」", "』", "》", "】", "〕", "〗", "〙", "〛", "］", "｝", "｠", "｣"];

  // The other closing marks of the blocks of the full-width forms (U+3000 to U+303F, U+FE30 to U+FE6F and U+FF00 to U+FFEF), which no engine was measured on: 「〞」,
  // 「︶」 and 「﹚」.
  const OTHER_FULL_WIDTH_MARKS = ["\u{301e}", "\u{fe36}", "\u{fe5a}"];

  // The marks that no place to break goes after, as measured above: the right parenthesis, the right square bracket, the right curly bracket, the double and the
  // single right quotation mark, and the guillemets 「»」 and 「›」. Chromium 156, Chrome 159 and Firefox 153 do not break before the run after 「)」, 「]」, 「’」, 「»」 or
  // 「›」, Firefox 153 alone breaks after 「}」 and Chrome 159 alone after 「”」, so a place to break there would give the others a break that they do not make.
  const NOT_FULL_WIDTH_MARKS = [")", "]", "}", "\u{201d}", "\u{2019}", "\u{bb}", "\u{203a}"];

  // A place to break goes after a full-width mark that a line may end with, and after nothing else: the marks of a sentence, 「，」 and 「、」 among them, and a closing
  // bracket of the full-width forms.
  it.each([...FULL_WIDTH_MARKS, ...OTHER_FULL_WIDTH_MARKS])("writes a place to break right before the name after the mark %s", (mark) => {
    const text = `2026 年${mark}星野 · ルナ最常在`;
    const { container } = render(<p><NoBreakUnits text={text} whole="星野 · ルナ" /></p>);
    expect(breaksBeforeHeld(container)).toEqual([[mark, "星野 · ルナ"]]);
    expect(container.textContent).toBe(text);
  });

  // The closing bracket of the VTuber's own words, 「〉」, is held to the number before it, so the text right before the place to break is the span that holds both.
  it("writes a place to break right before the name after the closing bracket of the VTuber's own words", () => {
    const text = "2026 年〉星野 · ルナ最常在";
    const { container } = render(<p><NoBreakUnits text={text} whole="星野 · ルナ" /></p>);
    expect(breaksBeforeHeld(container)).toEqual([["2026 年〉", "星野 · ルナ"]]);
    expect(container.textContent).toBe(text);
  });

  it("writes a place to break right before a held run after the closing bracket of the VTuber's own words", () => {
    const text = "3 場〉六成都在晚上";
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(breaksBeforeHeld(container)).toEqual([["3 場〉", "六成"]]);
    expect(container.textContent).toBe(text);
  });

  it.each(NOT_FULL_WIDTH_MARKS)("writes no place to break before a held run or the name after the mark %s", (mark) => {
    const numeral = `3 場${mark}六成都在晚上`;
    const run = render(<p><NoBreakUnits text={numeral} /></p>);
    expect(gluedParts(run.container)).toEqual(["3 場", "六成"]);
    expect(run.container.querySelectorAll("wbr")).toHaveLength(0);
    expect(run.container.textContent).toBe(numeral);
    run.unmount();
    const named = `2026 年${mark}星野 · ルナ最常在`;
    const name = render(<p><NoBreakUnits text={named} whole="星野 · ルナ" /></p>);
    expect(name.container.querySelectorAll("wbr")).toHaveLength(0);
    expect(name.container.textContent).toBe(named);
  });

  // A line breaks at the start of the text, and after white space, already; it may not end with an opening bracket or quote; and after a letter or a digit there is
  // no mark for a line to end with. The highlight's two crossed lines put the name right after a 「是」 or a 「讓」, which a place to break could leave alone on its line.
  const NO_PLACE_TO_BREAK: Array<[where: string, text: string, name?: string]> = [
    ["at the start of the text", "星野 · ルナ最常在"],
    ["after white space", "2026 年 星野 · ルナ最常在"],
    ["after an opening bracket", "2026 年（星野 · ルナ）"],
    ["after an opening corner bracket", "2026 年「星野 · ルナ」"],
    ["after an opening quote", "2026 年“星野 · ルナ”"],
    ["after the bracket of the VTuber's own words", "2026 年〈星野 · ルナ〉"],
    ["after the 「是」 of a crossed line", "11/24 這場直播，是星野 · ルナ在 timeline 上的"],
    ["after the 「讓」 of a crossed line", "8/3 這場直播，讓星野 · ルナ在 timeline 上累計到"],
    ["after a letter of Chinese", "最常看到星野 · ルナ"],
    ["after a Latin letter", "Mina星野 · ルナ"],
    // A number takes the character after it, a Han one among them, for its unit, so a name that begins with a letter is the name that stands after a digit.
    ["after a digit", "No.7Mina", "Mina"],
  ];

  it.each(NO_PLACE_TO_BREAK)("writes no place to break before the name %s", (_where, text, name = "星野 · ルナ") => {
    const { container } = render(<p><NoBreakUnits text={text} whole={name} /></p>);
    expect(container.querySelectorAll("wbr")).toHaveLength(0);
    expect(container.textContent).toBe(text);
  });

  it("writes one place to break at the second place where the name stands when the first starts the text", () => {
    const text = "星野 · ルナ的 2026 年，星野 · ルナ最常在";
    const { container } = render(<p><NoBreakUnits text={text} whole="星野 · ルナ" /></p>);
    expect(breaksBeforeHeld(container)).toEqual([["，", "星野 · ルナ"]]);
    expect(container.textContent).toBe(text);
  });

  // A name of two spellings breaks after its slash at a plain space, and needs no place to break before its second spelling.
  it("writes the place to break before the first spelling of a name of two spellings, and none before the second", () => {
    const text = `2026 年，${NAME_22}最常在`;
    const { container } = render(<p><NoBreakUnits text={text} whole={NAME_22} /></p>);
    expect(breaksBeforeHeld(container)).toEqual([["，", "愛海ヒソラ /"]]);
    expect(container.textContent).toBe(text);
  });

  // Under `keep-all` WebKit does not break between a 「，」 and any held run after it, a number's or a numeral's as well as a name: a year's reason that starts on 10/15, at 320 px, is
  // 「10/15 起，六成的時間在黃金時段播，」 over 「平均每週 4.1 場」 in WebKit 27.2, its first line 8.5 px past its 232 px box, where Chromium 156 breaks after the first 「，」, 「10/15 起，」
  // over 「六成的時間在黃金時段播，」 over 「平均每週 4.1 場」. A place to break (`<wbr>`) right before the held 「六成」 has WebKit break there too, with `whole` or without it.
  it("writes a place to break right before a held run after a 「，」, whether or not `whole` names the run", () => {
    const text = "10/15 起，六成的時間在黃金時段播，平均每週 4.1 場";
    for (const whole of [undefined, "六成", "汐月ミナ"]) {
      const { container, unmount } = render(<p><NoBreakUnits text={text} whole={whole} /></p>);
      expect(gluedParts(container), String(whole)).toEqual(["10/15 起", "六成", "4.1 場"]);
      expect(breaksBeforeHeld(container), String(whole)).toEqual([["，", "六成"]]);
      expect([...container.firstElementChild!.childNodes].map((node) => node.nodeName), String(whole)).toEqual(["SPAN", "#text", "WBR", "SPAN", "#text", "SPAN"]);
      expect(container.textContent).toBe(text);
      unmount();
    }
  });

  it("writes a place to break right before each held run that a mark stands right before, and none inside a run or before the run that follows white space", () => {
    const text = "一共 3 場，六成的時間在晚上、七成在週末，4.1 場";
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(["3 場", "六成", "七成", "4.1 場"]);
    expect(breaksBeforeHeld(container)).toEqual([["，", "六成"], ["的時間在晚上、", "七成"], ["在週末，", "4.1 場"]]);
    expect(container.textContent).toBe(text);
  });

  // A place to break goes before a held run after each of the full-width marks, as it does before the name.
  it.each([...FULL_WIDTH_MARKS, ...OTHER_FULL_WIDTH_MARKS])("writes a place to break right before a held run after the mark %s", (mark) => {
    const text = `3 場${mark}六成都在晚上`;
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(breaksBeforeHeld(container)).toEqual([[mark, "六成"]]);
    expect(container.textContent).toBe(text);
  });

  // A line breaks at the start of the text, and after white space, already; it may not end with an opening bracket or quote; and after a letter or a digit there is no mark
  // for a line to end with: a held run after any of these has no place to break before it, as the name has none (NO_PLACE_TO_BREAK).
  const NO_PLACE_TO_BREAK_BEFORE_RUN: Array<[where: string, text: string, held: string[]]> = [
    ["at the start of the text", "六成的時間在晚上，每週 4 場", ["六成", "4 場"]],
    ["after white space", "平均每週 4.1 場", ["4.1 場"]],
    ["after an opening bracket", "晚上（六成的時間）", ["六成"]],
    ["after an opening corner bracket", "晚上「六成的時間」", ["六成"]],
    ["after an opening quote", "晚上“六成的時間”", ["六成"]],
    ["after a letter of Chinese", "最常看到六成的時間", ["六成"]],
    ["after a Latin letter", "Mina六成的時間", ["六成"]],
  ];

  it.each(NO_PLACE_TO_BREAK_BEFORE_RUN)("writes no place to break before a held run %s", (_where, text, held) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toEqual(held);
    expect(container.querySelectorAll("wbr")).toHaveLength(0);
    expect(container.textContent).toBe(text);
  });

  // A line does not begin with a closing bracket or a mark, and a place to break lets one begin wherever it stands. The closing bracket of the VTuber's own words is held to the two
  // characters before it, so a run can begin with a mark that another mark stands before: `，」〉` after the first 「，」 of `歌回，，」〉`, and `」）〉` after the 「，」 of `歌，」）〉`.
  it.each(["歌回，，」〉", "歌，」）〉"])("writes no place to break before a held run that begins with a mark, though a mark stands before it: %s", (text) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toHaveLength(1);
    expect(gluedParts(container)[0]).toMatch(/〉$/u);
    expect(container.querySelectorAll("wbr")).toHaveLength(0);
    expect(container.textContent).toBe(text);
  });

  // The guard does not depend on the width of the mark that begins the run: a line does not begin with 「)」 or 「”」 either. Here the run of the closing bracket begins
  // with one, after a 「，」, which is a mark that a place to break goes after.
  it.each(["歌回，)」〉", "歌回，\u{201d}」〉"])("writes no place to break before a held run that begins with a mark of any width after a full-width mark: %s", (text) => {
    const { container } = render(<p><NoBreakUnits text={text} /></p>);
    expect(gluedParts(container)).toHaveLength(1);
    expect(gluedParts(container)[0]).toMatch(/〉$/u);
    expect(container.querySelectorAll("wbr")).toHaveLength(0);
    expect(container.textContent).toBe(text);
  });

  it("writes no place to break after a mark that no held run follows, with or without `whole`, or before a name that does not stand", () => {
    for (const whole of [undefined, "", "汐月ミナ"]) {
      const { container, unmount } = render(<p><NoBreakUnits text="2026 年，星野 · ルナ最常在" whole={whole} /></p>);
      expect(container.querySelectorAll("wbr"), String(whole)).toHaveLength(0);
      unmount();
    }
  });

  // A dot that touches a word on either side is no separator, 「3·4」 or 「計 ·算」, and neither is one with nothing but spaces before it, or with no space after
  // it, as at the end of the text. The katakana middle dot of a name, 「ミナ・シヅキ」, and the other dots are other characters.
  it("leaves a dot as it is where it touches a word, nothing but spaces come before it, no space comes after it, or it is not the middle dot", () => {
    for (const text of ["3·4", "A·B", "計· 算", "計 ·算", "ミナ・シヅキ", "非官方統計 ·", " · 非官方統計", "   · 非官方統計", "· 開頭", "a . b", "a • b", "a ‧ b"]) {
      const { container, unmount } = render(<p><NoBreakUnits text={text} /></p>);
      expect(container.querySelectorAll("span"), text).toHaveLength(0);
      unmount();
    }
  });

  it("leaves a slash as it is where no space comes before it, or nothing comes before the space: a line does not break before it", () => {
    for (const text of ["timeline.oshi.tw/recap/mina", "AC/DC", "N 場紀念／N 小時紀念", " / 開頭"]) {
      const { container, unmount } = render(<p><NoBreakUnits text={text} /></p>);
      expect(container.querySelectorAll("span"), text).toHaveLength(0);
      unmount();
    }
  });

  it("leaves a closing bracket with nothing before it as it is", () => {
    const { container } = render(<p><NoBreakUnits text=" 〉" /></p>);
    expect(container.querySelectorAll("span")).toHaveLength(0);
  });

  it("leaves a number alone when a letter, a bracket or a symbol comes right after it", () => {
    const { container } = render(<p><NoBreakUnits text="3D LIVE 2026【歌枠】第1☁" /></p>);
    expect(container.querySelectorAll("span")).toHaveLength(0);
    // With its dots between spaces the same words have the dots' spans, and no number is held to a unit: 「2026」 and 「1」 have none.
    const dotted = render(<p><NoBreakUnits text="3D LIVE · 2026【歌枠】 · 第1☁" /></p>);
    expect(gluedParts(dotted.container)).toEqual(["LIVE ·", "】 ·"]);
  });

  it("writes a string with no such pair as one piece of text, with no span", () => {
    const { container } = render(<p><NoBreakUnits text="往上滑，一起看" /></p>);
    expect(container.querySelectorAll("span")).toHaveLength(0);
    expect(container.firstElementChild!.childNodes).toHaveLength(1);
    expect(container.textContent).toBe("往上滑，一起看");
  });

  it("leaves digits that have no CJK character after their space alone", () => {
    const { container } = render(<p><NoBreakUnits text="算到 2026/12/31，512 hours" /></p>);
    expect(container.querySelectorAll("span")).toHaveLength(0);
    // The note's dots are held to the word before them, the last group of digits of 「2026/12/31」 for the second, and no number is held to a unit.
    const dotted = render(<p><NoBreakUnits text="非官方統計 · 算到 2026/12/31 · 512 hours" /></p>);
    expect(gluedParts(dotted.container)).toEqual(["計 ·", "31 ·"]);
  });

  it("writes nothing for an empty string", () => {
    const { container } = render(<p><NoBreakUnits text="" /></p>);
    expect(container.firstElementChild!.childNodes).toHaveLength(0);
  });

  it("keeps the name of a heading whole for a role query, though getByText now sees the pair as an element of its own", () => {
    render(<h2><NoBreakUnits text="最常在晚上 9 點開台" /></h2>);
    expect(screen.getByRole("heading", { name: "最常在晚上 9 點開台" })).toBeInTheDocument();
    // getByText reads the text nodes of one element, and the pair has its own. A test of a split string asks for its whole text.
    expect(screen.queryByText("最常在晚上 9 點開台")).toBeNull();
    expect(screen.getByText("9 點")).toHaveClass("whitespace-pre");
  });
});

describe("heldRuns", () => {
  /** The text of each run, read back as `text.slice(start, end)`. */
  const heldIn = (text: string, options?: { phrases?: boolean; whole?: string }) => heldRuns(text, options).map(([start, end]) => text.slice(start, end));

  // A line breaks at the space after a dot. Each phrase ends with its dot, and the next begins where the spaces after that dot end: those spaces are in
  // no run, and a line may break at each of them. The last phrase is the text after the last dot.
  it.each(NOTES)("holds each phrase of 「%s」 as one run with `phrases`, and the space after each dot in none: %j", (note, phrases) => {
    expect(heldIn(note, { phrases: true })).toEqual(phrases);
    const runs = heldRuns(note, { phrases: true });
    expect(runs.slice(1).map(([start], at) => note.slice(runs[at]![1], start))).toEqual(Array(phrases.length - 1).fill(" "));
  });

  /** Each note with the runs that it has without `phrases`, which the title of the test below prints. */
  const NOTES_WITHOUT_PHRASES = NOTES.map(([note, , dotsAndNumbers]): [note: string, runs: string[]] => [note, dotsAndNumbers]);

  // Without its phrases a note holds its dots, each with the word before it, and its numbers with their units, and nothing more: a text that does not ask
  // for its phrases, the line of the streams and the longest one or the about page's examples, breaks between any two words but those.
  it.each(NOTES_WITHOUT_PHRASES)("holds only the dots and the numbers of 「%s」 without `phrases`, or with it off: %j", (note, dotsAndNumbers) => {
    expect(heldIn(note)).toEqual(dotsAndNumbers);
    expect(heldIn(note, {})).toEqual(dotsAndNumbers);
    expect(heldIn(note, { phrases: false })).toEqual(dotsAndNumbers);
  });

  // A phrase does not wrap inside itself, so one wider than its line would run past it. The narrowest line that holds a note is the page's at 320 px: the
  // body of the collector's card (SummaryCard) is 232 px across there and its foot is set in 11 px type, which is about 21 em. The widest phrase of the
  // notes is about 12 em (widthEm), 「YouTube 和 Twitch 1/1 起」 of a year that stops early.
  it.each([...new Set(NOTES.flatMap(([, phrases]) => phrases))])("keeps the phrase 「%s」 inside the narrowest line that holds a note", (phrase) => {
    expect(widthEm(phrase)).toBeLessThan(232 / 11);
  });

  const OTHER_TEXTS: Array<[name: string, text: string, phrases: string[]]> = [
    ["a text with no dot between phrases is one phrase, its spaces inside it", "YouTube 和 Twitch 全月", ["YouTube 和 Twitch 全月"]],
    ["a number with its unit and no dot is one phrase too", "182 場直播", ["182 場直播"]],
    ["a dot that touches its word is no separator", "3·4 和 5·6", ["3·4 和 5·6"]],
    ["a katakana middle dot with a space on each side is no separator", "ミナ ・ シヅキ", ["ミナ ・ シヅキ"]],
    ["a dot with nothing but spaces before it is no separator", " · 非官方統計", [" · 非官方統計"]],
    ["every space before a dot is in its phrase", "非官方統計   · 算到 12/31", ["非官方統計   ·", "算到 12/31"]],
    ["every space after a dot is left out of the runs", "非官方統計 ·   算到 12/31", ["非官方統計 ·", "算到 12/31"]],
    ["nothing is held after a dot that nothing but spaces follow", "非官方統計 · ", ["非官方統計 ·"]],
    ["an empty text has no run", "", []],
  ];

  it.each(OTHER_TEXTS)("holds a text by its phrases: %s", (_name, text, phrases) => {
    expect(heldIn(text, { phrases: true })).toEqual(phrases);
  });

  // `whole` names a text to hold whole wherever it stands, the VTuber's name in a lead (NameLead), as one run with the runs inside it. A name of two
  // spellings, a slash with white space on each side of it between them, is held a spelling at a time, the slash with the first, so that it breaks
  // after its slash as it does without `whole`.
  const WHOLE: Array<[name: string, text: string, whole: string, runs: string[]]> = [
    ["a name with a separator dot is one run, its dot's run inside it", "2026 年，星野 · ルナ最常在", "星野 · ルナ", ["2026 年", "星野 · ルナ"]],
    ["a name with a space is one run", "2026 年，Shiozuki Mina最常在", "Shiozuki Mina", ["2026 年", "Shiozuki Mina"]],
    ["a name with a number's pair in it is one run with the pair", "2026 年，汐月ミナ 2 號機最常在", "汐月ミナ 2 號機", ["2026 年", "汐月ミナ 2 號機"]],
    ["a name of two spellings is held a spelling at a time", `2026 年，${NAME_22}最常在`, NAME_22, ["2026 年", "愛海ヒソラ /", "Manaumi Hisora"]],
    ["a slash with no space before it is no place between two spellings", "2026 年，汐月ミナ/Mina最常在", "汐月ミナ/Mina", ["2026 年", "汐月ミナ/Mina"]],
    ["every place the name stands is held", "星野 · ルナ的 2026 年，星野 · ルナ最常在", "星野 · ルナ", ["星野 · ルナ", "2026 年", "星野 · ルナ"]],
    ["a text without the name holds nothing more", "2026 年，最常在", "星野 · ルナ", ["2026 年"]],
    ["an empty name holds nothing more", "2026 年，汐月ミナ最常在", "", ["2026 年"]],
  ];

  it.each(WHOLE)("holds the text that `whole` names: %s", (_name, text, whole, runs) => {
    expect(heldIn(text, { whole })).toEqual(runs);
  });

  // A number's or a numeral's pair that crosses the edge of a place where a spelling of `whole` stands is not held, so that no pair makes the name wider than heldName measured it: a span
  // that does not wrap runs out of a line that is narrower than it. A digit that ends the name takes the character after it for its unit, the 「2的」 of 「測試名2的」, and so does a numeral
  // that ends it, the 「七場」 of 「測試名七場」; a digit before the name takes its first character, the 「3 測」 of 「3 測試名」. Such a pair is dropped, and not cut to the part outside
  // the name, which holds nothing alone. A pair that lies inside a spelling is held with it.
  const CROSSING: Array<[name: string, text: string, whole: string, runs: string[]]> = [
    ["a digit that ends the name makes no pair with the 「的」 after it", "2026 年，測試名2的直播型態是", "測試名2", ["2026 年", "測試名2"]],
    ["a digit that ends the name makes no pair with the 「最」 after it", "2026 年，測試名2最常在", "測試名2", ["2026 年", "測試名2"]],
    ["a digit that ends the name makes no pair with the 「有」 after it", "2026 年，測試名2有", "測試名2", ["2026 年", "測試名2"]],
    ["a digit that ends the name makes no pair with the 「在」 after it, in the highlight's crossed line", "11/24 這場直播，是測試名2在 timeline 上的", "測試名2", ["11/24 這", "測試名2"]],
    ["a digit that ends the second spelling of a name of two spellings makes no pair with the 「的」 after it", "2026 年，測試名 / Test 2的直播型態是", "測試名 / Test 2", ["2026 年", "測試名 /", "Test 2"]],
    ["a numeral that ends the name makes no pair with the 「場」 after it", "那天，測試名七場都在", "測試名七", ["測試名七"]],
    ["a digit before the name makes no pair with the name's first character", "看了 3 測試名的", "測試名", ["測試名"]],
    ["a pair that lies inside the name is held with it", "2026 年，測試三月名的直播型態是", "測試三月名", ["2026 年", "測試三月名"]],
  ];

  it.each(CROSSING)("holds no number's or numeral's pair that crosses the edge of the name: %s", (_name, text, whole, runs) => {
    expect(heldIn(text, { whole })).toEqual(runs);
  });

  // Only a pair is dropped. The run of a mark that crosses the edge of a spelling is one run with the name, since a line does not start with the mark: a separator dot with the word
  // before it, the closing bracket of the VTuber's own words with the two characters before it, and a slash with a space before it with the character before that space. A pair that
  // lies beside the name, touching its edge or apart from it, is a run of its own.
  const BESIDE_THE_NAME: Array<[name: string, text: string, whole: string, runs: string[]]> = [
    ["the run of a separator dot right after the name is one run with it", "測試名 · 次", "測試名", ["測試名 ·"]],
    ["the run of the closing bracket right after the name is one run with it", "〈測試名〉", "測試名", ["測試名〉"]],
    ["the run of a slash with a space before it, right after the name, is one run with it", "測試名 / 2026 年", "測試名", ["測試名 /", "2026 年"]],
    ["a pair that touches the name's edge is a run of its own", "3 場測試名的", "測試名", ["3 場", "測試名"]],
    ["a pair with a word between it and the name is a run of its own", "測試名的 3 場", "測試名", ["測試名", "3 場"]],
  ];

  it.each(BESIDE_THE_NAME)("holds what stands beside the name by its own rule: %s", (_name, text, whole, runs) => {
    expect(heldIn(text, { whole })).toEqual(runs);
  });

  // Where no `whole` names a place, no pair crosses an edge: the pair of a digit and the character after it is held as it is.
  it("holds the pair of a digit and the character after it where no `whole` names the name", () => {
    expect(heldIn("2026 年，測試名2的直播型態是")).toEqual(["2026 年", "2的"]);
  });
});

// A paragraph that is cut off after some lines (`line-clamp`) takes the glue in its text. The share image is drawn by snapdom, which
// puts the 「…」 of a clamp only on an element with no element inside it, and a span for a pair is an element: in Chromium a title
// that was cut would end bare, with nothing to say so (the review of Task 15). The pairs are the component's, and the
// space of each is a no-break space, which a browser lays out as a space that a line does not break at.
//
// The two characters of a unit that has two, 「小時」 and 「週年」, are held to each other by a word joiner (U+2060) between them, which the
// component's span holds by `nowrap`: without it a line may break between 「小」 and 「時」 and leave a lone 「時」 (the review
// of the whole branch). The attributes that hold the whole text stay plain.
describe("glueUnits", () => {
  const NBSP = "\u00a0";
  const WJ = "\u2060";

  it("writes the plain space of a pair as a no-break space, and changes nothing else", () => {
    expect(glueUnits("最常在晚上 9 點開台")).toBe(`最常在晚上 9${NBSP}點開台`);
    expect(glueUnits("8/15（六）19:00 開台〈【耐久】唱到天亮〉")).toBe(`8/15（六）19:00${NBSP}開台〈【耐久】唱到天亮〉`);
  });

  it.each([
    ["1,620 小時", `1,620${NBSP}小${WJ}時`],
    ["平均每週 4.1 場", `平均每週 4.1${NBSP}場`],
    ["連續 3/15 天", `連續 3/15${NBSP}天`],
    ["Twitch 10/1 起", `Twitch 10/1${NBSP}起`],
    ["從 2023/8/20 開始收錄", `從 2023/8/20${NBSP}開始收錄`],
    ["出道 3 週年，那天播了 8 小時", `出道 3${NBSP}週${WJ}年，那天播了 8${NBSP}小${WJ}時`],
    ["3 ヶ月", `3${NBSP}ヶ月`],
    ["第 3, 5 場", `第 3, 5${NBSP}場`],
  ])("glues 「%s」 as %j", (text, glued) => {
    expect(glueUnits(text)).toBe(glued);
  });

  // A no-break space holds the number to its unit, and does nothing between the two characters of the unit.
  it.each([
    ["8 小時", `8${NBSP}小${WJ}時`],
    ["3 週年", `3${NBSP}週${WJ}年`],
    ["【3 週年】3D 新衣裝初公開 × 3 週年紀念", `【3${NBSP}週${WJ}年】3D 新衣裝初公開 × 3${NBSP}週${WJ}年紀念`],
  ])("puts a word joiner between the two characters of the unit of 「%s」", (text, glued) => {
    expect(glueUnits(text)).toBe(glued);
    expect(glued.split(WJ)).toHaveLength(text.match(new RegExp(TWO_CHARACTER_UNITS.join("|"), "g"))!.length + 1);
  });

  it.each(TWO_CHARACTER_UNITS)("joins the two characters of 「%s」 after a numeral and after a number, with its space or with none", (unit) => {
    const [first, second] = [...unit];
    expect(glueUnits(`一${unit}`)).toBe(`一${WJ}${first}${WJ}${second}`);
    expect(glueUnits(`3 ${unit}`)).toBe(`3${NBSP}${first}${WJ}${second}`);
    expect(glueUnits(`3${unit}`)).toBe(`3${WJ}${first}${WJ}${second}`);
  });

  // The link preview is drawn by satori, which breaks a line by the Unicode line breaking rules, as a browser does, and so keeps a unit
  // whole when a word joiner is in it. But it draws that character as a gap as wide as a space. Its twin of the
  // same line breaking class, U+FEFF ZERO WIDTH NO-BREAK SPACE, it draws as nothing, so the link preview takes that one.
  it("takes the joiner it is given: the zero width no-break space for the link preview, or none", () => {
    const text = "出道 3 週年，那天播了 8 小時，累計 1,620 小時";
    expect(ZERO_WIDTH_NO_BREAK_SPACE).toBe("\ufeff");
    expect(glueUnits(text, { joiner: ZERO_WIDTH_NO_BREAK_SPACE })).toBe(
      `出道 3${NBSP}週\ufeff年，那天播了 8${NBSP}小\ufeff時，累計 1,620${NBSP}小\ufeff時`,
    );
    expect(glueUnits(text, { joiner: "" })).toBe(`出道 3${NBSP}週年，那天播了 8${NBSP}小時，累計 1,620${NBSP}小時`);
    expect(glueUnits(text, { joiner: WJ })).toBe(glueUnits(text));
    expect(glueUnits(text, {})).toBe(glueUnits(text));
  });

  // A unit written right after its number has no space to make a no-break space of, so the joiner holds the number to it as well.
  it.each([
    ["【雜談】12月的最後一天", `【雜談】12${WJ}月的最後一${WJ}天`],
    ["24小時耐久", `24${WJ}小${WJ}時耐久`],
    ["4週年記念", `4${WJ}週${WJ}年記念`],
    ["12月 和 12 月", `12${WJ}月 和 12${NBSP}月`],
    ["3D LIVE · 2026【歌枠】 · 第1☁", `3D LIVE${NBSP}· 2026【歌枠】${NBSP}· 第1☁`],
  ])("holds a number to a unit written right after it: 「%s」 as %j", (text, glued) => {
    expect(glueUnits(text)).toBe(glued);
  });

  it("holds a number to a unit written right after it with the joiner it is given", () => {
    expect(glueUnits("24小時", { joiner: ZERO_WIDTH_NO_BREAK_SPACE })).toBe("24\ufeff小\ufeff時");
  });

  // hydai, 2026-12-11 (option A): a Chinese numeral is held to its unit as an Arabic number with no space is, by the joiner. A numeral is an
  // ideograph, and a line may break between any two of them, which it may not between digits: every character of the pair is held to the next,
  // 「十二月」 whole and the 「三十分」 of 「三十分鐘」 whole, and the two characters of 「小時」 and 「週年」 as they are held today.
  it.each([
    ["最長的一場播了", `最長的一${WJ}場播了`],
    ["每一天", `每一${WJ}天`],
    ["這一年", `這一${WJ}年`],
    ["兩個", `兩${WJ}個`],
    ["四成以上", `四${WJ}成以上`],
    ["十二月", `十${WJ}二${WJ}月`],
    ["第一場", `第一${WJ}場`],
    ["三十分鐘", `三${WJ}十${WJ}分鐘`],
    ["一個半小時", `一${WJ}個半小時`],
    ["兩小時", `兩${WJ}小${WJ}時`],
    ["三週年", `三${WJ}週${WJ}年`],
    ["一週末", `一${WJ}週末`],
    ["往上滑，一張一張看", `往上滑，一${WJ}張一${WJ}張看`],
  ])("holds the Chinese numeral of 「%s」 to its unit by a word joiner: %j", (text, glued) => {
    expect(glueUnits(text)).toBe(glued);
  });

  it("writes no no-break space for a Chinese numeral, which has no space after it, and leaves an Arabic number beside it as it is", () => {
    expect(glueUnits("最長的一場播了 12 小時")).toBe(`最長的一${WJ}場播了 12${NBSP}小${WJ}時`);
    expect(glueUnits("第 3 場，也是最後一場")).toBe(`第 3${NBSP}場，也是最後一${WJ}場`);
    expect(glueUnits("一場 12 小時")).toBe(`一${WJ}場 12${NBSP}小${WJ}時`);
  });

  // An Arabic number's pair comes first here as well: the unit of 「3 一場」 is the 「一」, so the pair has its no-break space and no joiner, and the 「場」
  // after it is left as it is.
  it("takes an Arabic number's pair first where a numeral follows it: 「3 一場」 is the pair 「3 一」, and 「場」 stays as it is", () => {
    expect(glueUnits("3 一場")).toBe(`3${NBSP}一場`);
  });

  it("leaves a word that only looks like a numeral and a unit as it is, and a numeral and a unit with a space between them", () => {
    for (const text of NOT_PAIRS) expect(glueUnits(text)).toBe(text);
  });

  it("takes the joiner it is given for a Chinese numeral as well: the zero width no-break space for the link preview, or none", () => {
    const text = "最長的一場，十二月播了 8 小時，三十分鐘，兩小時";
    const ZWNBSP = ZERO_WIDTH_NO_BREAK_SPACE;
    expect(glueUnits(text, { joiner: ZWNBSP })).toBe(
      `最長的一${ZWNBSP}場，十${ZWNBSP}二${ZWNBSP}月播了 8${NBSP}小${ZWNBSP}時，三${ZWNBSP}十${ZWNBSP}分鐘，兩${ZWNBSP}小${ZWNBSP}時`,
    );
    expect(glueUnits(text, { joiner: "" })).toBe(`最長的一場，十二月播了 8${NBSP}小時，三十分鐘，兩小時`);
    expect(glueUnits(text, { joiner: WJ })).toBe(glueUnits(text));
  });

  it("puts no word joiner in a unit of one character, or in another word that begins with the same character", () => {
    expect(glueUnits("來了 2 小朋友和 3 小時")).toBe(`來了 2${NBSP}小朋友和 3${NBSP}小${WJ}時`);
    expect(glueUnits("過了 2 週末，才滿 3 週年")).toBe(`過了 2${NBSP}週末，才滿 3${NBSP}週${WJ}年`);
    expect(glueUnits("最常在晚上 9 點開台")).not.toContain(WJ);
    expect(glueUnits("3 ヶ月")).not.toContain(WJ);
  });

  it("puts no word joiner where no number comes before the unit", () => {
    for (const text of ["每個小時播了多久", "週年台", "出道週年", "小時 8 小", "8 小", ""]) {
      expect(glueUnits(text)).not.toContain(WJ);
    }
  });

  it("leaves a string with no such pair as it is", () => {
    for (const text of ["", "往上滑，一起看", "1,620 hours, 3/15 on, 4.1", "非官方統計，算到 2026/12/31，512 hours"]) {
      expect(glueUnits(text)).toBe(text);
    }
  });

  // The space before a name's slash is a no-break space, where the component holds the character before it to the slash: a line breaks
  // after the slash, and never starts with it.
  it("writes a no-break space before a slash that has a space and a character before it, and leaves every other slash as it is", () => {
    expect(glueUnits("汐月ルナル / Shiotsu Runaru")).toBe(`汐月ルナル${NBSP}/ Shiotsu Runaru`);
    expect(glueUnits("A / B / C")).toBe(`A${NBSP}/ B${NBSP}/ C`);
    expect(glueUnits("汐月ミナ 2 號機 / Mina")).toBe(`汐月ミナ 2${NBSP}號機${NBSP}/ Mina`);
    for (const text of ["timeline.oshi.tw/recap/mina", "AC/DC", "N 場紀念／N 小時紀念", " / 開頭"]) expect(glueUnits(text)).toBe(text);
  });

  // The spaces before a middle dot that stands between two phrases are no-break spaces, where the component holds the character before them to the dot,
  // and the space after it stays plain: a line breaks after the dot, and never before it, since a line does not start with a separating dot. The link
  // preview is drawn by satori, which takes a no-break space as it takes a browser's.
  it("writes a no-break space before a middle dot that has a character before its spaces and a space after it, the space after it plain, and every other dot as it is", () => {
    expect(glueUnits("非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起")).toBe(
      `非官方統計${NBSP}· 算到 12/31${NBSP}· YouTube 全年${NBSP}· Twitch 10/1${NBSP}起`,
    );
    expect(glueUnits("1,620 hours · 3/15 on · 4.1 ·")).toBe(`1,620 hours${NBSP}· 3/15 on${NBSP}· 4.1 ·`);
    expect(glueUnits("高頻  · 每週 4.1 場")).toBe(`高頻${NBSP}${NBSP}· 每週 4.1${NBSP}場`);
    expect(glueUnits("高頻 ·  每週 4.1 場")).toBe(`高頻${NBSP}·  每週 4.1${NBSP}場`);
    expect(glueUnits("非官方統計 · ")).toBe(`非官方統計${NBSP}· `);
    for (const text of ["3·4", "A·B", "計· 算", "計 ·算", "ミナ・シヅキ", "非官方統計 ·", " · 非官方統計", "· 開頭", "a . b", "a • b"]) {
      expect(glueUnits(text)).toBe(text);
    }
  });

  it("writes the same no-break space before the dot whatever joiner it is given, since that space is the pair's own kind", () => {
    const text = "非官方統計 · 算到 12/31 · 出道 3 週年";
    const expected = (joiner: string) => `非官方統計${NBSP}· 算到 12/31${NBSP}· 出道 3${NBSP}週${joiner}年`;
    expect(glueUnits(text)).toBe(expected(WJ));
    expect(glueUnits(text, { joiner: ZERO_WIDTH_NO_BREAK_SPACE })).toBe(expected(ZERO_WIDTH_NO_BREAK_SPACE));
    expect(glueUnits(text, { joiner: "" })).toBe(expected(""));
  });

  // The link preview is drawn by satori, which has no span to hold a phrase in. A phrase is held by the spaces inside it, which are no-break spaces, and the plain
  // space after each dot is the one place where a line breaks. The characters of a CJK word are held to each other by what holds words where the text is drawn,
  // and not here: `break-keep` in a share frame, and in the link preview the joiner that `keepWords` writes (OgImages.tsx) before this runs.
  const GLUED_NOTES: Array<[note: string, glued: string]> = [
    [
      "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起",
      `非官方統計${NBSP}· 算到${NBSP}12/31${NBSP}· YouTube${NBSP}全年${NBSP}· Twitch${NBSP}10/1${NBSP}起`,
    ],
    [
      "非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月",
      `非官方統計${NBSP}· 算到${NBSP}11/30${NBSP}· YouTube${NBSP}和${NBSP}Twitch${NBSP}全月`,
    ],
    [
      "非官方統計 · 算到 12/31 · 僅 YouTube · Twitch 未收錄",
      `非官方統計${NBSP}· 算到${NBSP}12/31${NBSP}· 僅${NBSP}YouTube${NBSP}· Twitch${NBSP}未收錄`,
    ],
    [
      "非官方統計 · 算到 12/31 · 僅 YouTube 5/27 起 · Twitch 未收錄",
      `非官方統計${NBSP}· 算到${NBSP}12/31${NBSP}· 僅${NBSP}YouTube${NBSP}5/27${NBSP}起${NBSP}· Twitch${NBSP}未收錄`,
    ],
    [
      "非官方統計 · 算到 12/31 · YouTube 6/12 起 · Twitch 10/1 起",
      `非官方統計${NBSP}· 算到${NBSP}12/31${NBSP}· YouTube${NBSP}6/12${NBSP}起${NBSP}· Twitch${NBSP}10/1${NBSP}起`,
    ],
  ];

  it.each(GLUED_NOTES)("writes every space inside a phrase of 「%s」 as a no-break space with `phrases`, and leaves the one after each dot plain", (note, glued) => {
    expect(glueUnits(note, { joiner: "", phrases: true })).toBe(glued);
  });

  // A pair is written first, and the spaces of the phrase after it: 「11.6 小時」 is a pair only while its space is a plain one, and made a no-break space
  // first it would lose the joiner between 「小」 and 「時」, which holds the two characters of the hour together.
  it("still puts the joiner between the two characters of 「小時」 in a phrase, with the joiner it is given", () => {
    const text = "182 場直播 · 最長 11.6 小時 · 累計 1,620 小時";
    expect(glueUnits(text, { phrases: true })).toBe(`182${NBSP}場直播${NBSP}· 最長${NBSP}11.6${NBSP}小${WJ}時${NBSP}· 累計${NBSP}1,620${NBSP}小${WJ}時`);
    expect(glueUnits(text, { joiner: ZERO_WIDTH_NO_BREAK_SPACE, phrases: true })).toBe(
      `182${NBSP}場直播${NBSP}· 最長${NBSP}11.6${NBSP}小\ufeff時${NBSP}· 累計${NBSP}1,620${NBSP}小\ufeff時`,
    );
    expect(glueUnits(text, { joiner: "", phrases: true })).toBe(`182${NBSP}場直播${NBSP}· 最長${NBSP}11.6${NBSP}小時${NBSP}· 累計${NBSP}1,620${NBSP}小時`);
  });

  it("holds a text with no dot between phrases as one phrase, leaves every space after a dot plain, and writes an empty text as it is, with `phrases`", () => {
    expect(glueUnits("YouTube 和 Twitch 全月", { joiner: "", phrases: true })).toBe(`YouTube${NBSP}和${NBSP}Twitch${NBSP}全月`);
    expect(glueUnits("非官方統計 ·  算到 12/31", { joiner: "", phrases: true })).toBe(`非官方統計${NBSP}·  算到${NBSP}12/31`);
    expect(glueUnits("", { phrases: true })).toBe("");
  });

  it("writes the note's dots and numbers alone without `phrases`, and with it off", () => {
    const text = "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起";
    const dotsAndNumbers = `非官方統計${NBSP}· 算到 12/31${NBSP}· YouTube 全年${NBSP}· Twitch 10/1${NBSP}起`;
    expect(glueUnits(text, { joiner: "" })).toBe(dotsAndNumbers);
    expect(glueUnits(text, { joiner: "", phrases: false })).toBe(dotsAndNumbers);
  });

  // The component and the text are one rule. The spaces of a phrase that the component holds in a span are no-break spaces here, and the plain spaces that stay
  // are the ones between the spans: where a line breaks. A text that the two read differently would break in one place on the card and in another in the preview.
  it("holds the same phrases as the component does with `phrases`: the spaces inside a span are no-break spaces, and the ones between spans stay", () => {
    const viaSpans = (text: string) => {
      const { container, unmount } = render(<p><NoBreakUnits text={text} phrases /></p>);
      const written = [...container.firstElementChild!.childNodes]
        .map((node) => (node instanceof HTMLElement ? node.textContent!.replaceAll(" ", NBSP) : node.textContent))
        .join("");
      unmount();
      return written;
    };
    for (const text of [
      ...NOTES.map(([note]) => note),
      "182 場直播 · 最長 11.6 小時", "YouTube 和 Twitch 全月", "非官方統計   · 算到 12/31", "非官方統計 ·   算到 12/31", "非官方統計 · ", "3·4 和 5·6", " · 算到 12/31",
      "A / B · 汐月ミナ 2 號 / Mina", "",
    ]) {
      expect(glueUnits(text, { phrases: true }).replaceAll(WJ, ""), text).toBe(viaSpans(text));
    }
  });

  it("holds the same pairs as the component does, which holds the unit by a span that does not wrap and writes no word joiner", () => {
    const viaSpans = (text: string) => {
      const { container, unmount } = render(<p><NoBreakUnits text={text} /></p>);
      expect(container.textContent).not.toContain(WJ);
      const written = [...container.firstElementChild!.childNodes]
        // Every space in a held run is one that a line does not break at: a number's, the one before a slash (「2 號 /」 has both) and those before a dot.
        .map((node) => (node instanceof HTMLElement ? node.textContent!.replaceAll(" ", NBSP) : node.textContent))
        .join("");
      unmount();
      return written;
    };
    for (const text of [
      "最常在晚上 9 點開台", "等於不吃不睡，連續播了 21 天又 8 小時", "2026 年 11 月直播回顧", "YouTube 全年 · Twitch 10/1 起", "累計 1,000,000 場",
      "12/28 在 timeline 上累計到 5,000 小時", "10/1 到 12/31 的直播", "來了 4.1 小朋友", "出道 3 週年，那天播了 8 小時", "過了 2 週末，才滿 3 週年",
      "8/15（六）19:00 開台〈【3 週年】3D 新衣裝初公開 × 3 週年紀念〉", "第 3, 5 場", "往上滑，一張一張看", "",
      "【雜談】12月的最後一天，24小時耐久", "12月 和 12 月", "汐月ルナル / Shiotsu Runaru", "汐月ミナ 2 號 / Mina", "A / B / C",
      "最長的一場 11.6 小時", "這一年的第一場，也是最後一場，一共播了 1,620 小時", "三十分鐘又兩小時，三週年", "汐月ミナ 二號機 / Mina",
      "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起", "高頻 ·  每週 4.1 場", "高頻  · 每週 4.1 場", "非官方統計 ·", "非官方統計 · ", " · 非官方統計", "3·4",
      "182 場 · 512 小時", "512 小時 · 182 場", "僅 YouTube · Twitch 未收錄",
    ]) {
      // The joiner is the one difference: it is invisible, and the pairs are the same.
      expect(glueUnits(text).replaceAll(WJ, "")).toBe(viaSpans(text));
    }
  });

  // A Chinese numeral has no space to make a no-break space of, so what holds its pair in the text is the joiners alone, and the pair is the one that
  // the component puts in a span: the text that glueUnits writes is the component's own, with the characters of each span joined by the word joiner.
  it("holds the same Chinese numerals and units as the component does: the characters that joiners join are the characters of a span", () => {
    const pairs: Array<[string, string[]]> = [
      ["最長的一場播了", ["一場"]],
      ["每一天，這一年", ["一天", "一年"]],
      ["第一場，也是最後一場", ["一場", "一場"]],
      ["十二月，三十分鐘，兩小時，三週年", ["十二月", "三十分", "兩小時", "三週年"]],
      ["一個半小時，一週末", ["一個", "一週"]],
      ["往上滑，一張一張看", ["一張", "一張"]],
      ["週一到週日，一起，統一，一樣，兩邊，一刻", []],
    ];
    for (const [text, spans] of pairs) {
      const { container, unmount } = render(<p><NoBreakUnits text={text} /></p>);
      const held = [...container.querySelectorAll("span")].map((span) => span.textContent);
      const viaSpans = [...container.firstElementChild!.childNodes]
        .map((node) => (node instanceof HTMLElement ? [...node.textContent!].join(WJ) : node.textContent))
        .join("");
      unmount();
      expect(held, text).toEqual(spans);
      expect(glueUnits(text), text).toBe(viaSpans);
    }
  });

  it("writes no element: a paragraph that holds it has one text node and nothing inside it", () => {
    const { container } = render(<p>{glueUnits("8/15（六）19:00 開台〈【3 週年】一起唱歌〉")}</p>);
    const paragraph = container.firstElementChild!;
    expect(paragraph.childElementCount).toBe(0);
    expect(paragraph.childNodes).toHaveLength(1);
  });

  it("is found by the words the view wrote, which a query and a reader take for spaces", () => {
    render(<p>{glueUnits("最常在晚上 9 點開台")}</p>);
    expect(screen.getByText("最常在晚上 9 點開台")).toBeInTheDocument();
    expect(screen.getByText("最常在晚上 9 點開台").textContent).not.toBe("最常在晚上 9 點開台");
  });

  // A word joiner is not whitespace to a query, which collapses the spaces and the no-break spaces and then compares: the words with a
  // unit of two characters are found by a query that takes the joiner out first (`byWholeText` does). A reader gets the words, not the joiner.
  it("is found by the words the view wrote when it holds a unit of two characters, once the joiner is taken out", () => {
    render(<p>{glueUnits("出道 3 週年，那天播了 8 小時")}</p>);
    expect(screen.queryByText("出道 3 週年，那天播了 8 小時")).toBeNull();
    expect(screen.getByText((text) => text.replaceAll(WJ, "") === "出道 3 週年，那天播了 8 小時")).toBeInTheDocument();
  });
});
