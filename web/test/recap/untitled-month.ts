// The months of the title tests, which both title.test.ts and the tests of the collector's card build on. It is no test file: it has no `.test.` in its
// name, and the runner does not collect it. (A test file that is imported runs its tests in the importer as well, so what two files share is here.)
import type { Calendar, RecapDocument, Records } from "@/lib/recap/types";
import { monthDocument, twitch, youtube } from "../fixtures/recap";

/** A month whose calendar and records are there, which is what every case of title.test.ts changes. */
export type Plain = RecapDocument & { calendar: Calendar; records: Records };

/**
 * The fixture month changed so that it wins nothing before 隨性派: no highlight; a streak of 3 days; no stream on 11/23 to 11/29;
 * 2 karaoke sessions; all 18 sessions on YouTube; a longest stream of 5 hours; and a latest sign-off at 01:00, 13 hours after noon.
 */
export function plain(): Plain {
  const doc = monthDocument();
  const { calendar, records } = doc;
  if (!calendar || !records) throw new Error("the month fixture has a calendar and records");
  doc.summary.highlight = null;
  calendar.streak = { days: 3, from: "2026-11-14", to: "2026-11-16" };
  calendar.dayMinutes[23] = calendar.dayMinutes[25] = calendar.dayMinutes[27] = 0;
  doc.totals.karaokeSessions = 2;
  doc.totals.byPlatform = { youtube: { sessions: 18, minutes: 3600 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 };
  const longest = youtube("t1", "長", "2026-11-10T11:00:00Z", "2026-11-10T16:00:00Z");
  doc.summary.longest = longest;
  records.longest = longest;
  records.latestSignOff = twitch("t2", "晚", "2026-11-21T13:00:00Z", "2026-11-21T17:00:00Z");
  return { ...doc, calendar, records };
}

/**
 * A month that earns no title (spec §9.1), for the tests of the collector's card, which then leaves its title block out: `plain()`, given the
 * late coverage of a channel that joined timeline on 11/9, which the last of the 18 titles (隨性派) does not take.
 */
export function untitledMonthDocument(): RecapDocument {
  const doc = plain();
  doc.coverage.youtube = { from: "2026-11-09" };
  return doc;
}
