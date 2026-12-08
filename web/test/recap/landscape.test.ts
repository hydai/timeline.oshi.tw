import { describe, expect, it } from "vitest";
import { landscapeHeadlineSize } from "@/lib/recap/landscape";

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
