// A month that earns no title (spec §9.1), for the tests of the collector's card, which then leaves its title block out. It is no test file: it has
// no `.test.` in its name, and the runner does not collect it.
import type { RecapDocument } from "@/lib/recap/types";
import { monthDocument, twitch, youtube } from "../fixtures/recap";

/**
 * The fixture month changed the way title.test.ts changes it, so that it wins nothing before the last of the 18 titles (no highlight, a streak of
 * 3 days, no stream in the week of 11/23, 2 karaoke sessions, every session on YouTube, a longest stream of 5 hours and a latest sign-off at 01:00),
 * and then given the late coverage of a channel that joined timeline on 11/9, which that last title (隨性派) does not take: the month has no title.
 */
export function untitledMonthDocument(): RecapDocument {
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
  doc.coverage.youtube = { from: "2026-11-09" };
  return doc;
}
