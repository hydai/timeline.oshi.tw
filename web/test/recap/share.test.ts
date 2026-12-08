import { describe, expect, it } from "vitest";
import { landscapePills } from "@/lib/recap/share";
import { summaryView } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, yearDocument } from "../fixtures/recap";

// The pills of the summary's landscape image (plan decision 11), which the link preview and the share panel both draw. Every
// expected string is written out by hand from the plan's wording: 「182 場」 「168 天」 「最長 11.6 小時」 and the archetype's name.
// In the fixtures the year has all four, and the month has neither a longest-stream box nor an archetype.

const viewOf = (doc = yearDocument()) => summaryView(recapContext(doc));

describe("landscapePills", () => {
  it("are the sessions, the days, the longest stream and the archetype of a year, in that order", () => {
    expect(landscapePills(viewOf())).toEqual(["182 場", "168 天", "最長 11.6 小時", "黃金時段 × 穩定"]);
  });

  it("leave out the longest stream when the document has none", () => {
    const doc = yearDocument();
    doc.summary.longest = null;
    expect(landscapePills(viewOf(doc))).toEqual(["182 場", "168 天", "黃金時段 × 穩定"]);
  });

  it("leave out the archetype when the document has none", () => {
    const doc = yearDocument();
    doc.archetype = null;
    expect(landscapePills(viewOf(doc))).toEqual(["182 場", "168 天", "最長 11.6 小時"]);
  });

  it("are the sessions and the days when nothing else is there", () => {
    const doc = yearDocument();
    doc.summary.longest = null;
    doc.archetype = null;
    expect(landscapePills(viewOf(doc))).toEqual(["182 場", "168 天"]);
  });

  it("are no more than three for a month, which has no archetype and gives its longest stream a sentence, not a box", () => {
    const pills = landscapePills(viewOf(monthDocument()));
    expect(pills).toEqual(["18 場", "17 天"]);
    expect(pills.length).toBeLessThanOrEqual(3);
  });

  it("carry the view's own numbers: thousands separated, and a stream's hours with one decimal", () => {
    const doc = yearDocument();
    doc.totals.sessions = 1234;
    doc.summary.longest = { ...doc.summary.longest!, minutes: 1500 };
    expect(landscapePills(viewOf(doc))).toEqual(["1,234 場", "168 天", "最長 25.0 小時", "黃金時段 × 穩定"]);
  });
});
