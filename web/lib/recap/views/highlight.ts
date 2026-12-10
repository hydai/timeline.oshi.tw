// How a highlight is said in a sentence. The badges, the summary card and a month's title all say the day a threshold was crossed, or
// a debut or an anniversary, so they say it from here and cannot word it differently.
import { formatCount, monthDay } from "../format";
import type { Crossed, Highlight } from "../types";

/** 「11/24 是 timeline 上的第 500 場」, 「8/3 在 timeline 上累計到 2,000 小時」: the day a threshold was crossed (decision 11). */
export const crossedOn = (kind: Crossed["kind"], value: number, date: string): string =>
  kind === "sessions"
    ? `${monthDay(date)} 是 timeline 上的第 ${formatCount(value)} 場`
    : `${monthDay(date)} 在 timeline 上累計到 ${formatCount(value)} 小時`;

/** A month's highlight in a sentence: its debut or anniversary, or the threshold it crossed (decision 11). */
export function highlightText(highlight: Highlight): string {
  switch (highlight.type) {
    case "anniversary": return `${monthDay(highlight.date)} 出道 ${highlight.years} 週年`;
    case "debut": return `${monthDay(highlight.date)} 出道`;
    case "crossed": return crossedOn(highlight.kind, highlight.value, highlight.date);
  }
}
