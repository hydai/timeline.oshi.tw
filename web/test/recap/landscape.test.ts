import { describe, expect, it } from "vitest";
import { landscapeHeadline, landscapeHeadlineFits, landscapeHeadlineSize } from "@/lib/recap/landscape";

// The headline of the 400 x 210 summary image, which is the link preview (UI §8) and the landscape share image: the size is chosen by
// how much of the column it takes, so that two lines are the most it ever needs and the rows under it always have their room.
// The column is 244 CSS px wide: 11 full-width characters at 22 px, or 24 at 18 px with a little left over for a word that moves down.

const wide = (count: number): string => "あ".repeat(count);

describe("the size of the landscape headline", () => {
  it("is 22 px while the headline goes on one line", () => {
    expect(landscapeHeadlineSize("汐月ミナ的 2026")).toBe(22);
    expect(landscapeHeadlineSize(wide(11))).toBe(22);
  });

  it("is 18 px when it takes two lines, up to 24 full-width characters", () => {
    expect(landscapeHeadlineSize(wide(12))).toBe(18);
    expect(landscapeHeadlineSize("汐月ミナ的 2026 年 11 月")).toBe(18);
    expect(landscapeHeadlineSize(wide(24))).toBe(18);
  });

  it("is 14 px for the longest, which do not go in two lines at 18", () => {
    expect(landscapeHeadlineSize(wide(25))).toBe(14);
    expect(landscapeHeadlineSize(`${wide(30)}的 2026 年 11 月`)).toBe(14);
  });

  it("counts a letter or a digit as a little more than half a full-width character, and a space as a third", () => {
    // 18 letters are 10.8 ems, 19 are 11.4: the first goes on a line at 22 px, and the second does not.
    expect(landscapeHeadlineSize("a".repeat(18))).toBe(22);
    expect(landscapeHeadlineSize("a".repeat(19))).toBe(18);
    expect(landscapeHeadlineSize("a ".repeat(11))).toBe(22);
  });
});

// hydai, 2026-12-09: a lone character on the last line of a headline is a defect. The headline is written for its lines in one place, for
// the link preview and for the landscape share image alike (Ruling R42): the number in the name is held to its unit, and the period is one piece.
describe("the landscape headline, written for its lines", () => {
  const headline = (name: string, period: string, options?: { joiner?: string }) => landscapeHeadline({ name, headline: `${name}${period}` }, options);

  it("holds the period to one piece with no-break spaces: a year's, and a month's", () => {
    expect(headline("汐月ミナ", "的 2026")).toBe("汐月ミナ的\u00a02026");
    expect(headline("汐月ミナ", "的 2026 年 11 月")).toBe("汐月ミナ的\u00a02026\u00a0年\u00a011\u00a0月");
  });

  it("holds a number in the name to its unit and its slash to the character before it, and leaves the other spaces of the name plain", () => {
    expect(headline("星見ミナ 2 號機 / Mina Unit 2", "的 2026")).toBe("星見ミナ 2\u00a0號機\u00a0/ Mina Unit 2的\u00a02026");
  });

  it("holds the two characters of 「週年」 and 「小時」 to each other with a word joiner, or with the one that a link preview asks for", () => {
    expect(headline("星見ミナ 3 週年紀念", "的 2026")).toBe("星見ミナ 3\u00a0週\u2060年紀念的\u00a02026");
    expect(headline("星見ミナ 3 週年紀念", "的 2026", { joiner: "\ufeff" })).toBe("星見ミナ 3\u00a0週\ufeff年紀念的\u00a02026");
    expect(headline("連續 8 小時", "的 2026", { joiner: "\ufeff" })).toBe("連續 8\u00a0小\ufeff時的\u00a02026");
  });

  // hydai, 2026-12-11 (option A): a Chinese numeral in the name is held to its unit, by the joiner alone, and so are its own characters to each other.
  it("holds a Chinese numeral in the name to its unit with a word joiner, or with the one that a link preview asks for", () => {
    expect(headline("星見ミナ 二號機", "的 2026")).toBe("星見ミナ 二\u2060號機的\u00a02026");
    expect(headline("星見ミナ 二號機", "的 2026", { joiner: "\ufeff" })).toBe("星見ミナ 二\ufeff號機的\u00a02026");
    expect(headline("十二月的星見ミナ", "的 2026", { joiner: "\ufeff" })).toBe("十\ufeff二\ufeff月的星見ミナ的\u00a02026");
  });

  it("writes the whole of a headline that does not start with the name as a name, with no period in it", () => {
    expect(landscapeHeadline({ name: "汐月ミナ", headline: "2026 直播回顧" })).toBe("2026\u00a0直播回顧");
  });
});

// Ruling R42: the link preview is drawn by satori, whose balance and clamp do not work together (it cuts off the end of a headline that
// fits in two lines), so a headline that fits in two lines is balanced and has no clamp, and one that does not is clamped and not balanced.
describe("whether the landscape headline goes in two lines", () => {
  it("is true up to what two lines hold at 14 px, which is 31 full-width characters, and false beyond", () => {
    expect(landscapeHeadlineFits(wide(31))).toBe(true);
    expect(landscapeHeadlineFits(wide(32))).toBe(false);
  });

  it("is true for every headline that is set in 22 or 18 px, which is a headline that goes in one line or two at that size", () => {
    for (const headline of ["汐月ミナ的 2026", wide(11), wide(12), "汐月ミナ的 2026 年 11 月", wide(24)]) {
      expect(landscapeHeadlineFits(headline)).toBe(true);
      expect(landscapeHeadlineSize(headline)).not.toBe(14);
    }
  });

  it("counts as the size does: a letter or a digit is a little more than half a full-width character, and a space a third", () => {
    expect(landscapeHeadlineFits("a".repeat(52))).toBe(true);
    expect(landscapeHeadlineFits("a".repeat(53))).toBe(false);
  });
});
