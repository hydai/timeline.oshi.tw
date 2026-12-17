"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { preload } from "react-dom";
import { ChevronRight } from "lucide-react";
import {
  archiveIndexUrl, archiveMonthUrl, fetchArchiveIndex, fetchArchiveMonth, fetchSnapshot, SNAPSHOT_URL,
} from "@/lib/snapshot";
import { buildArchiveTimeline, buildTimeline, mergeTimelines } from "@/lib/timeline";
import {
  archiveMonthCount, archiveTotal, filterArchiveIndex, formatArchiveMonth, itemArchiveMonth, latestArchiveMonth,
  pastMilestoneIndex, stepArchiveMonth, withPendingMilestones,
} from "@/lib/archive-nav";
import { debutMonths, debutYears } from "@/lib/milestones";
import { NO_LOOKS, showNames, type ChannelNames, type TimelineLooks } from "@/lib/channel-looks";
import {
  buildTimelineFilterStats,
  filterTimeline,
} from "@/lib/filter";
import { fetchRecapIndex, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { bannerChannelIds, channelRecapLink, homeBanner } from "@/lib/recap/entries";
import type { RecapIndex } from "@/lib/recap/types";
import type { ArchiveIndex, ArchiveMonth, Snapshot, SnapshotChannel, TimelineItem } from "@/lib/types";
import { forwardSections, homeWindow, liveFaces } from "@/lib/sections";
import { statusSticker } from "@/lib/live-time";
import { activeDaysInMonth, careerLength, type CareerLength } from "@/lib/vtuber-stats";
import { taipeiDayKey } from "@/lib/time";
import { buildChannelStatuses } from "@/lib/channel-status";
import Header from "./Header";
import TimelineLoading from "./TimelineLoading";
import CommandBar from "./CommandBar";
import VTuberPicker from "./VTuberPicker";
import TimelineTypeFilter from "./TimelineTypeFilter";
import Timeline, { CountSticker, RailSection } from "./Timeline";
import BigStreamCard from "./BigStreamCard";
import NumberText from "./NumberText";
import MilestoneList, { type MilestoneItem } from "./MilestoneList";
import EmptyState from "./EmptyState";
import ArchiveNavigator from "./ArchiveNavigator";
import ShareButton from "./ShareButton";
import NameCard from "./NameCard";
import VTuberStats from "./VTuberStats";
import RecapBanner, { type BannerFace } from "./RecapBanner";
import RecapChannelLink from "./RecapChannelLink";
import { LooksContext } from "./LooksContext";
import { lookVars, NEUTRAL_PALETTE, paletteOf } from "./look";
import NightBackground from "./recap/NightBackground";
import { paletteVars } from "./recap/surfaces";
import { timelineFontFace } from "./timelineFont";
import { useShareLink } from "./useShareLink";
import { useTimelineUrl } from "./useTimelineUrl";
import { channelProfiles } from "@/lib/channel-aliases";
import { EMPTY_SELECTION, isArchiveMonth, timelineHref, type TimelineSelection } from "@/lib/timeline-url";

const ARCHIVE_INDEX_URL = archiveIndexUrl(SNAPSHOT_URL);
const RECAP_INDEX_URL = recapIndexUrl(RECAP_BASE_URL);

/** The milestone view lists these on their own, ahead of history: today's and later. */
function isUpcomingMilestone(item: TimelineItem, today: string): boolean {
  return item.kind === "milestone" && item.milestone.date >= today;
}

/** What the page lists above history: what is on air or still to come, and the milestones of today and after. Today's is not history yet. */
function isCurrentActivity(item: TimelineItem, today: string): boolean {
  return item.kind === "live" || item.kind === "upcoming" || isUpcomingMilestone(item, today);
}

const NO_ITEMS: TimelineItem[] = [];
const NO_FACES: BannerFace[] = [];

/** How many of those who are live the button of the picker shows a face of. */
const PICKER_FACES = 3;

/**
 * A note of the page (site redesign §7.9): a message in a panel with the block of a card behind it, in the quiet colour, which is legible on the card in every look. The panel's
 * rules are in no layer, so what is put beside these classes is room and layout, and its words are the ones that the old boxes had.
 */
const NOTE = "tl-panel tl-block text-center text-[14px] text-balance text-[var(--tl-muted)]";
/** A button in a note, under history or after a section: the page's pill, with the room that its words need. */
const PILL = "tl-pill-button px-5";

/**
 * `recapIndex` is the published recaps as the build knew them, which a page is given thinned to what its entry point reads (lib/recap/entries.ts).
 * The data host may know more by the time the page is open: a recap published since the build, or one that a VTuber has had taken down. So after
 * mount it is asked, and what it answers replaces what the build knew. When it cannot be asked the build's index stands, and nothing is said of
 * it: the entry points are a way into the recaps, and nothing of the timeline depends on them.
 *
 * `looks` is what the build knows of how each VTuber is shown. Each is named by their recap where it gives them a name, the platform's name staying
 * in `channelTitle`; that is done where the snapshot and the archive months come in, so every card, list and label has the name without knowing
 * of it, and a search finds a VTuber by either name. Its `font` is the Huninn subset that the build cut for the page's own words: the page
 * preloads and declares it, and `.tl-type` on the root sets the words in it. Its `palettes` are the colours of the VTubers that the build has one
 * for, which the page gives to all that it draws through `LooksContext`; they are handed on as they came, since the month of the archive is asked for
 * again when the names change, and a copy made at each render would ask for it at each render.
 *
 * `channelId` is the VTuber of a `/v/<slug>` page, whose colours the exported HTML has. A page with one VTuber selected is in that VTuber's look when
 * the build has a palette for them, and in the house look otherwise, as the home page, a group and a search are: the root says which (`data-look`) and
 * carries the palette's roles, which globals.css turns into the tokens of the page. A link with `?channel=` is read in the browser, so the content
 * reports the VTuber that it has read, and the page takes their colours from then on. The top bar follows the same selection, in whatever look: with one
 * VTuber selected it has the way back to all of them where the home page has its wordmark.
 */
export default function TimelinePage({ name, channelId, recapIndex: builtRecapIndex, looks = NO_LOOKS }: {
  name?: string;
  channelId?: string;
  recapIndex?: RecapIndex;
  looks?: TimelineLooks;
}) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [archiveIndex, setArchiveIndex] = useState<ArchiveIndex | null>(null);
  const [archiveError, setArchiveError] = useState(false);
  const [error, setError] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // The data host's index, once it has answered. Kept apart from the prop, so that a page given another index starts from that one.
  const [liveRecapIndex, setLiveRecapIndex] = useState<RecapIndex | null>(null);
  // The VTuber that the page has selected: its own to start with, then whoever the content reports once it has read the link and as the reader picks.
  const [selectedId, setSelectedId] = useState<string | null>(channelId ?? null);
  const mounted = useRef(true);

  const load = useCallback((force = false) => {
    setError(false);
    const receiveSnapshot = (data: Snapshot) => { if (mounted.current) setSnap(data); };
    const receiveIndex = (data: ArchiveIndex) => {
      if (!mounted.current) return;
      setArchiveIndex(data);
      setArchiveError(false);
    };
    fetchSnapshot(SNAPSHOT_URL, { force, onCached: receiveSnapshot })
      .then(receiveSnapshot)
      .catch(() => { if (mounted.current) setError(true); });
    fetchArchiveIndex(ARCHIVE_INDEX_URL, { force, onCached: receiveIndex })
      .then(receiveIndex)
      .catch(() => { if (mounted.current) setArchiveError(true); });
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    const dataTimer = setInterval(load, 60_000);
    const clockTimer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => {
      mounted.current = false;
      clearInterval(dataTimer);
      clearInterval(clockTimer);
    };
  }, [load]);

  useEffect(() => {
    let current = true;
    fetchRecapIndex(RECAP_INDEX_URL).then(
      (index) => { if (current) setLiveRecapIndex(index); },
      () => {},
    );
    return () => { current = false; };
  }, []);
  const recapIndex = liveRecapIndex ?? builtRecapIndex ?? null;
  const shownSnap = useMemo(() => (snap ? { ...snap, channels: showNames(snap.channels, looks.names) } : null), [snap, looks.names]);

  // The subset is asked for here, and its face declared below, outside the Suspense boundary: what waits for the link is the content, and the words
  // of the shell must find the font in the exported HTML. A crossorigin preload, since a font is always fetched with CORS, even from the same origin.
  if (looks.font) preload(looks.font, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  // The look is the VTuber's when one is selected and the build has a palette for them. A VTuber with none, one that came after the build or that a link
  // brought in, is in the house look, with the house's roles on the root, which is also how the home page and a group are painted.
  const palette = selectedId !== null && Object.hasOwn(looks.palettes, selectedId) ? paletteOf(looks.palettes, selectedId) : null;
  const look = palette ? "vtuber" : "house";

  return (
    <LooksContext.Provider value={looks}>
      <div className="tl-page tl-type" data-look={look} style={palette ? lookVars(palette) : (paletteVars(NEUTRAL_PALETTE) as CSSProperties)}>
        {look === "house" && <NightBackground className="pointer-events-none fixed inset-0 -z-10 hidden dark:block" />}
        {looks.font && <style href="timeline-huninn" precedence="default">{timelineFontFace(looks.font)}</style>}
        <div className="mx-auto max-w-[760px] px-4 pb-6">
          <Header updatedAt={snap?.generated_at ?? ""} nowMs={nowMs} page={selectedId ? "vtuber" : "home"} />
          {snap && error && (
            <div role="status" className={`${NOTE} mb-3 px-4 py-3`}>
              <p>資料更新失敗，暫時顯示上次載入的資料。</p>
              <button type="button" onClick={() => load(true)} className={`${PILL} mt-2`}>重試更新</button>
            </div>
          )}
          {/* Only URL-dependent content waits for search params; the shell and home
              link remain in the exported HTML, before any JavaScript has run. */}
          <Suspense fallback={<TimelineLoading name={name} />}>
            <TimelineContent snap={shownSnap} archiveIndex={archiveIndex} error={error}
              archiveError={archiveError} nowMs={nowMs} load={load} recapIndex={recapIndex} names={looks.names}
              onSelectedChange={setSelectedId} />
          </Suspense>
        </div>
      </div>
    </LooksContext.Provider>
  );
}

/**
 * A section's list under the big card of a VTuber's page, when the section has one (site redesign §9.4): the card first, then the rest of the list, set apart from it.
 * `rest` is how many are left on the list. When the card was all that the section listed there is no list to draw, and the section is the card alone: a list with nothing
 * in it is the empty state, which says that nothing matched. A section with no big card is its list as it is.
 */
function UnderBigCard({ big, nowMs, rest, children }: { big: TimelineItem | undefined; nowMs: number; rest: number; children: ReactNode }) {
  if (!big) return children;
  return (
    <>
      <BigStreamCard item={big} nowMs={nowMs} />
      {rest > 0 && <div className="mt-5">{children}</div>}
    </>
  );
}

function TimelineContent({ snap, archiveIndex, error, archiveError, nowMs, load, recapIndex, names, onSelectedChange }: {
  /** The snapshot with its channels already named as the page shows them (`showNames`). */
  snap: Snapshot | null;
  archiveIndex: ArchiveIndex | null;
  error: boolean;
  archiveError: boolean;
  nowMs: number;
  load: (force?: boolean) => void;
  recapIndex: RecapIndex | null;
  names: ChannelNames;
  /** Told the VTuber that the address selects, once it has been read and again whenever it changes: the page takes its look from it. */
  onSelectedChange: (channelId: string | null) => void;
}) {
  const { selection, update } = useTimelineUrl();
  const { query, selectedGroup, selectedChannelId, selectedKind, month: linkedMonth } = selection;
  // A search of nothing but spaces is no search: the filters trim it, so it narrows nothing. `query` stays as it was written, for the share link and the picker's box to follow, and
  // the page decides by this wherever it asks whether a search is on.
  const searching = query.trim() !== "";
  useEffect(() => { onSelectedChange(selectedChannelId); }, [onSelectedChange, selectedChannelId]);
  // The cards name the platform on a VTuber's page and the VTuber on the others.
  const cardPage = selectedChannelId ? "vtuber" : "home";
  const [archiveCache, setArchiveCache] = useState<Record<string, ArchiveMonth>>({});
  const [monthRetry, setMonthRetry] = useState(0);
  const previousRetry = useRef(0);
  const [archiveLoading, setArchiveLoading] = useState(false);
  // The month whose file could not be read. The failure is that month's alone (`monthError`, below), so the render that takes the page to another month already waits for its file.
  const [failedMonth, setFailedMonth] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // Where 「看更早的 …」 has asked to land: the address of the month that it went to, until the box of the history is landed on with that month drawn in it.
  const landingRef = useRef<string | null>(null);
  const filtersTopRef = useRef<HTMLDivElement>(null);

  // A filter changed far down the rail would otherwise leave the reader in the middle of
  // the new results. Typing a search is left alone, so the page never jumps mid-word.
  const refilter = (patch: Partial<TimelineSelection>) => {
    update(patch);
    const top = filtersTopRef.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start" });
  };

  const snapshotTimeline = useMemo(() => snap ? buildTimeline(snap, nowMs) : [], [snap, nowMs]);
  const channelStatuses = useMemo(() => buildChannelStatuses(snapshotTimeline, nowMs), [nowMs, snapshotTimeline]);
  const today = taipeiDayKey(new Date(nowMs).toISOString());
  // Milestone links from before 即將到來 existed can name a month still ahead. Its
  // milestones are listed as upcoming now and its history is empty, so ignore it.
  const pickedMonth = selectedKind === "milestone" && linkedMonth && isArchiveMonth(linkedMonth) &&
    linkedMonth > today.slice(0, 7) ? null : linkedMonth;
  // All always includes both current activity and monthly history. The month only
  // scopes history; changing it must never hide a live stream or an upcoming event.
  const historyKind = selectedKind === null ? "all"
    : selectedKind === "recent" || selectedKind === "milestone" ? selectedKind : null;
  const currentItems = useMemo(() => selectedKind === null
    ? filterTimeline(snapshotTimeline, query, selectedChannelId, null, selectedGroup)
      .filter((item) => isCurrentActivity(item, today))
    : [], [query, selectedChannelId, selectedGroup, selectedKind, snapshotTimeline, today]);

  // What the navigator counts: the archive plus the milestones still ahead of it, which
  // reach the rail on the snapshot. Fetching still goes by archiveIndex — a month that
  // exists only because of a pending milestone has no file to ask for.
  const navIndex = useMemo(() => (archiveIndex && snap
    ? withPendingMilestones(archiveIndex, snap.milestones, archiveIndex.generated_at.slice(0, 10))
    : archiveIndex), [archiveIndex, snap]);
  // The milestones of today and after are already visible in All's current sections. Including them
  // in its month picker could open a future anniversary month and hide recent history.
  // The milestone view lists today's among them too, so its history is only the past.
  const historyIndex = useMemo(() => {
    if (!archiveIndex || !snap) return navIndex;
    if (selectedKind === "milestone") return pastMilestoneIndex(archiveIndex, snap.milestones, today);
    if (selectedKind !== null) return navIndex;
    return withPendingMilestones(
      archiveIndex,
      snap.milestones.filter((milestone) => milestone.date < today),
      archiveIndex.generated_at.slice(0, 10),
    );
  }, [archiveIndex, navIndex, selectedKind, snap, today]);
  const channelDebutYears = useMemo(() => debutYears(navIndex), [navIndex]);
  const channelDebutMonths = useMemo(() => debutMonths(navIndex), [navIndex]);
  const upcomingMilestones = useMemo(() => selectedKind === "milestone"
    ? filterTimeline(snapshotTimeline, query, selectedChannelId, "milestone", selectedGroup)
      .filter((item): item is MilestoneItem => isUpcomingMilestone(item, today))
      .sort((left, right) => left.milestone.date.localeCompare(right.milestone.date))
    : [], [query, selectedChannelId, selectedGroup, selectedKind, snapshotTimeline, today]);

  const channelDirectory = useMemo(() => {
    const archived = Object.values(archiveCache).reduce<Record<string, Snapshot["channels"][string]>>(
      (channels, month) => Object.assign(channels, month.channels),
      {},
    );
    return { ...archived, ...(snap?.channels ?? {}) };
  }, [archiveCache, snap]);
  const scopedNavIndex = useMemo(() => (historyIndex
    ? filterArchiveIndex(historyIndex, channelDirectory, query, selectedChannelId, selectedGroup)
    : null), [channelDirectory, historyIndex, query, selectedChannelId, selectedGroup]);

  const archiveMonth = useMemo(() => {
    if (!historyKind || !scopedNavIndex) return null;
    if (pickedMonth) return isArchiveMonth(pickedMonth) ? pickedMonth : null;
    return latestArchiveMonth(scopedNavIndex, historyKind);
  }, [historyKind, pickedMonth, scopedNavIndex]);
  const monthError = failedMonth !== null && failedMonth === archiveMonth;

  const monthUnavailable = Boolean(historyKind && pickedMonth && (
    !isArchiveMonth(pickedMonth) || (scopedNavIndex && !scopedNavIndex.months.some((month) =>
      month.month === pickedMonth && archiveMonthCount(month, historyKind) > 0))
  ));

  // A month of the archive as the page keeps it, its channels named as the page shows them. What history reads and what the numbers of a VTuber's page read both come in here.
  const storeMonth = useCallback((data: ArchiveMonth) => {
    setArchiveCache((cache) => ({ ...cache, [data.month]: { ...data, channels: showNames(data.channels, names) } }));
  }, [names]);

  // Persisted months appear before revalidation. Index polling also checks the open
  // month's TTL, so backfills and removals eventually reach an already-open page.
  useEffect(() => {
    const force = previousRetry.current !== monthRetry;
    previousRetry.current = monthRetry;
    const archived = archiveIndex?.months.some((month) => month.month === archiveMonth);
    if (!archiveMonth || !archived || monthUnavailable) {
      setArchiveLoading(false);
      setFailedMonth(null);
      return;
    }
    let cancelled = false;
    setArchiveLoading(true);
    setFailedMonth(null);
    const receiveMonth = (data: ArchiveMonth) => {
      if (cancelled) return;
      storeMonth(data);
      setArchiveLoading(false);
    };
    fetchArchiveMonth(archiveMonthUrl(ARCHIVE_INDEX_URL, archiveMonth), { force, onCached: receiveMonth })
      .then(receiveMonth)
      .catch(() => { if (!cancelled) setFailedMonth(archiveMonth); })
      .finally(() => { if (!cancelled) setArchiveLoading(false); });
    return () => { cancelled = true; };
  }, [archiveIndex, archiveMonth, monthRetry, monthUnavailable, storeMonth]);

  // The numbers of a VTuber's page count the days of this month on which they streamed, and the snapshot holds only the latest of them: the archive's file for the
  // month holds the rest. History reads one month at a time, and it may be another, so while a VTuber is selected this reads the file of this month for itself, once the
  // index says that it has streams of theirs: it lists the month and, where it counts by channel (`facets`), counts a stream of the VTuber in it. A VTuber that the index
  // counts no stream of in this month has no day in the file, and the page does not ask for it. An index without complete counts says nothing of a
  // VTuber, so the file is read whenever the index lists the month. Where history is on this month too, the two ask for the same file and it is fetched once. The index is a
  // dependency so that polling it revalidates the file on the same terms as history's. Only a failed read, or a file that does not parse, is ignored here:
  // the tile that waits for the file keeps its place.
  const thisMonth = today.slice(0, 7);
  const thisMonthCounts = archiveIndex?.months.find((month) => month.month === thisMonth);
  const thisMonthByChannel = thisMonthCounts?.by_channel ?? {};
  const thisMonthHasVTuber = thisMonthCounts !== undefined && (archiveIndex?.facets !== "channel" || (
    selectedChannelId !== null && Object.hasOwn(thisMonthByChannel, selectedChannelId) && (thisMonthByChannel[selectedChannelId]?.streams ?? 0) > 0
  ));
  const vtuberSelected = selectedChannelId !== null;
  useEffect(() => {
    if (!vtuberSelected || !thisMonthHasVTuber) return;
    let cancelled = false;
    const receive = (data: ArchiveMonth) => { if (!cancelled) storeMonth(data); };
    fetchArchiveMonth(archiveMonthUrl(ARCHIVE_INDEX_URL, thisMonth), { onCached: receive }).then(receive, () => {});
    return () => { cancelled = true; };
  }, [archiveIndex, storeMonth, thisMonth, thisMonthHasVTuber, vtuberSelected]);

  const archiveData = archiveMonth ? archiveCache[archiveMonth] ?? null : null;
  const timeline = useMemo(() => mergeTimelines(
    snapshotTimeline, archiveData ? buildArchiveTimeline([archiveData]) : [],
  ), [archiveData, snapshotTimeline]);
  const waitingForHistory = Boolean(historyKind && (
    (!scopedNavIndex && !archiveError) ||
    (archiveMonth && archiveIndex?.months.some((month) => month.month === archiveMonth) && !archiveData && !monthError)
  ));

  const filterStats = useMemo(() => buildTimelineFilterStats(
    // Complete archive facets already count loaded months. Opening a different month
    // must not change the global totals by adding its rows to the snapshot again.
    navIndex?.facets === "channel" ? snapshotTimeline : timeline,
    navIndex,
    channelDirectory,
    snap?.groups ?? [],
    { query, selectedChannelId, selectedKind, selectedGroup },
  ), [channelDirectory, navIndex, query, selectedChannelId, selectedGroup, selectedKind, snap?.groups, snapshotTimeline, timeline]);
  const kindCounts = useMemo(() => {
    if (!scopedNavIndex) return filterStats.kindCounts;
    return {
      ...filterStats.kindCounts,
      recent: Math.max(filterStats.kindCounts.recent, archiveTotal(scopedNavIndex, "recent")),
      milestone: Math.max(filterStats.kindCounts.milestone, archiveTotal(scopedNavIndex, "milestone")),
    };
  }, [filterStats.kindCounts, scopedNavIndex]);
  const items = useMemo(() => {
    if (historyKind && pickedMonth && !archiveMonth) return [];
    // What the page lists above history stays out of it.
    const filtered = filterTimeline(timeline, query, selectedChannelId, selectedKind, selectedGroup)
      .filter((item) => selectedKind === null ? !isCurrentActivity(item, today)
        : selectedKind !== "milestone" || !isUpcomingMilestone(item, today));
    // History reads one archive month at a time; without this the current snapshot's own
    // finished streams would ride along under whatever month is on screen.
    if (!historyKind || !archiveMonth) return filtered;
    return filtered.filter((item) => itemArchiveMonth(item) === archiveMonth);
  }, [archiveMonth, historyKind, pickedMonth, query, selectedChannelId, selectedGroup, selectedKind, timeline, today]);
  // Newest first, like the rest of history: both milestone lists start next to today.
  const pastMilestones = useMemo(() => selectedKind === "milestone"
    ? items
      .filter((item): item is MilestoneItem => item.kind === "milestone")
      .sort((left, right) => right.milestone.date.localeCompare(left.milestone.date))
    : [], [items, selectedKind]);

  // What is live and what is ahead (site redesign §8.2 and §8.3), which the page lists above history. All takes them from the snapshot whichever month of
  // history is open, and 直播中 and 預定 are the filtered list itself. The home page, which is no VTuber's, lists only today and tomorrow of what is ahead
  // and none of the streams with no believable time; a VTuber's page and 預定 list everything.
  const forwardItems = selectedKind === "live" || selectedKind === "upcoming" ? items : currentItems;
  const forward = useMemo(() => forwardSections(forwardItems, nowMs), [forwardItems, nowMs]);
  const home = cardPage === "home";
  const windowed = useMemo(() => homeWindow(forward.ahead, nowMs), [forward.ahead, nowMs]);
  // Who is live, for the faces on the picker's button (site redesign §7.3): the latest start first, from the snapshot as the page has it. Whichever type is
  // chosen, since the type says what the rail lists and not who is on air.
  const faces = useMemo(
    () => liveFaces(forwardSections(filterTimeline(snapshotTimeline, query, null, "live", selectedGroup), nowMs).live, PICKER_FACES),
    [nowMs, query, selectedGroup, snapshotTimeline],
  );
  const inWindow = selectedKind === null && home;
  const aheadItems = inWindow ? windowed.shown : forward.ahead;
  const aheadUndated = inWindow ? NO_ITEMS : forward.undated;
  const historyTotal = scopedNavIndex && historyKind ? archiveTotal(scopedNavIndex, historyKind) : 0;
  const olderMonth = scopedNavIndex && historyKind && archiveMonth
    ? stepArchiveMonth(scopedNavIndex, historyKind, archiveMonth, -1)
    : null;

  const goToMonth = (month: string) => {
    landingRef.current = timelineHref({ ...selection, month });
    update({ month });
  };
  // The box is landed on once the month is drawn in it, and not when the button is pressed: while the month is read the box holds one line, and a smooth scroll that set off then
  // would stop at the foot of a page that is short for the moment. Chromium still lands it when the month comes in; WebKit and Firefox do not. A month that cannot be read is drawn
  // as its failure note, and that is landed on too; the retry is in the box's footer under 全部, and in the navigator over the box under 已完成 and 里程碑. A reader who has gone elsewhere
  // before the month came (another month, another filter) has moved on, and nothing is landed on.
  const selectionHref = timelineHref(selection);
  useEffect(() => {
    const landing = landingRef.current;
    if (landing === null) return;
    if (landing !== selectionHref) {
      landingRef.current = null;
      return;
    }
    if (waitingForHistory) return;
    landingRef.current = null;
    railRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectionHref, waitingForHistory]);

  // A VTuber that only the registry knows, which neither the snapshot nor an archive month has yet, is named as the others are: by their recap name, with the
  // registry's name as the channel's title. The registry has their picture and nothing else of them, so they have no group.
  const registered = selectedChannelId ? channelProfiles[selectedChannelId] : undefined;
  const selectedChannel: SnapshotChannel | null | undefined = selectedChannelId
    ? (Object.hasOwn(channelDirectory, selectedChannelId) ? channelDirectory[selectedChannelId] : undefined)
      ?? (registered && {
        name: names[selectedChannelId] ?? registered.name, channelTitle: registered.name, handle: null, avatar: registered.avatar,
        group: null, nationality: null, youtube_subs: null, twvtuber_id: null,
      })
    : null;
  // The page's one h1 is the name card's, and the card is drawn with the data. Until it is, while the data is awaited, when it could not be had, and where the VTuber is not known,
  // an h1 that is read and not seen is in its place, and it goes when the card comes. It is the VTuber's name where the page has it, which is the recap's and then the registry's,
  // as the exported page says it, and the site's name where it does not. The top bar of a VTuber's page has no heading, and the home page's is its wordmark.
  const standInHeading = selectedChannelId && !(snap && selectedChannel)
    ? (Object.hasOwn(names, selectedChannelId) && names[selectedChannelId]) || registered?.name || "timeline.oshi.tw"
    : null;
  const channelInArchive = selectedChannelId && archiveIndex?.months.some((month) =>
    Object.hasOwn(month.by_channel ?? {}, selectedChannelId));
  const unknownChannel = Boolean(selectedChannelId && snap && archiveIndex && !selectedChannel && !channelInArchive);
  // 正在直播 is for 全部 and 直播中. On the home page it stays when nobody is live, to say so; on a VTuber's page it is there only while they are. 接下來 is
  // for 全部 and 預定. A VTuber that is not known has neither.
  const showLive = !unknownChannel && (selectedKind === "live" || (selectedKind === null && (home || forward.live.length > 0)));
  const showAhead = !unknownChannel && (selectedKind === "upcoming" || selectedKind === null);
  // A search or a group that finds nothing in any section that the view shows (site redesign §8.6). The two sentences of 正在直播 and 接下來, 「現在沒有人在播」 and 「還沒有排定的直播」, say
  // that nobody is live and that nothing is scheduled, and a filter does not make the world so: the page says that nothing matches once, with the empty state and its ways out, and shows no
  // section over them. A match in any of them, an undated stream that the home page leaves out as well, keeps the sections as they are written. Where history is not there to be had yet, or
  // cannot be, or the box of the link has its own say, the page does not claim that nothing matches. Without a search and a group the sections are as they were.
  const historyFailed = Boolean(historyKind && ((monthError && !archiveData) || (!archiveIndex && archiveError)));
  const sectionsHaveItems = (showLive && forward.live.length > 0)
    || (showAhead && (forward.ahead.length > 0 || forward.undated.length > 0));
  const nothingMatches = Boolean(searching || selectedGroup) && !sectionsHaveItems
    && !unknownChannel && !monthUnavailable && !waitingForHistory && !historyFailed
    && items.length === 0 && upcomingMilestones.length === 0;
  // The big card (site redesign §9.4) is the first stream that a VTuber's page lists: the newest live stream where 正在直播 is shown and has one, and otherwise the first
  // scheduled stream of 接下來. A milestone is no stream, and a stream with no believable time is not scheduled, so neither is ever the big card; a page with none of these
  // has no big card, and neither has the home page, 已完成 or 里程碑, which list neither section. The card is drawn at the head of its section and is off the rail below it.
  const bigLive = !home && showLive ? forward.live[0] : undefined;
  const bigAhead = !home && showAhead && !bigLive ? forward.ahead.find((item) => item.kind === "upcoming") : undefined;
  const liveRail = useMemo(() => (bigLive ? forward.live.slice(1) : forward.live), [bigLive, forward.live]);
  const aheadRail = useMemo(() => (bigAhead ? aheadItems.filter((item) => item !== bigAhead) : aheadItems), [aheadItems, bigAhead]);
  // The ways into the recaps (UI §9.1, §9.2): the banner while no VTuber is picked, and the link under the numbers of one that has a slug on the site.
  // Both are drawn with the content below, so they come in the render that brings it and never push it down.
  const banner = !selectedChannelId && recapIndex ? homeBanner(recapIndex, nowMs) : null;
  // The VTubers that the banner draws its faces from: those that the year's recap lists and the snapshot knows, since the snapshot has their pictures and their names (as
  // the page shows them). One that the snapshot does not know is left out, and so is one that the index does not list; the banner draws no more than it is given.
  const bannerYear = banner?.year;
  const bannerChoices = useMemo<BannerFace[]>(() => {
    if (!snap || !recapIndex || bannerYear === undefined) return NO_FACES;
    return bannerChannelIds(recapIndex, bannerYear).flatMap((id) => (
      Object.hasOwn(snap.channels, id) ? [{ channelId: id, name: snap.channels[id]!.name, avatar: snap.channels[id]!.avatar }] : []
    ));
  }, [bannerYear, recapIndex, snap]);
  const recapSlug = registered?.slug;
  const recapLink = selectedChannelId && recapSlug && recapIndex
    ? channelRecapLink(recapIndex, selectedChannelId, recapSlug, nowMs) : null;

  // What the name card and the numbers of the selected VTuber say (site redesign §9). The streams to come and the status are the VTuber's own, whichever type and
  // search the rail is on. Their days this month come from the snapshot, which has the latest streams, and the archive's file for this month, which has the rest;
  // they are not known until what holds them has come. That is the index, and the file as well when the index says that it has streams of theirs (`thisMonthHasVTuber`): a
  // file that cannot be read leaves the days unknown for good, since a count from the snapshot alone would be too low, and a number that is wrong is worse than a place held.
  // The file is counted only while the index says so: a file held from before an index that counts none of their streams any more would count one the archive took out.
  const channelForward = useMemo(() => selectedChannelId
    ? forwardSections(filterTimeline(snapshotTimeline, "", selectedChannelId), nowMs)
    : null, [nowMs, selectedChannelId, snapshotTimeline]);
  const thisMonthData = archiveCache[thisMonth];
  const activeDays = useMemo(() => {
    if (!selectedChannelId || !archiveIndex || (thisMonthHasVTuber && !thisMonthData)) return null;
    return activeDaysInMonth(
      mergeTimelines(snapshotTimeline, thisMonthHasVTuber && thisMonthData ? buildArchiveTimeline([thisMonthData]) : []),
      selectedChannelId,
      thisMonth,
    );
  }, [archiveIndex, selectedChannelId, snapshotTimeline, thisMonth, thisMonthData, thisMonthHasVTuber]);
  const newestLive = channelForward?.live[0];
  const sticker = selectedChannelId
    ? statusSticker(channelStatuses.get(selectedChannelId), newestLive?.kind === "live" ? newestLive.stream.actualStart : undefined, nowMs)
    : null;
  const debutMonth = selectedChannelId ? channelDebutMonths.get(selectedChannelId) : undefined;
  // The debut month is in the archive's index, which is read beside the snapshot and may come after it. Until it has answered, nothing says whether there is a
  // debut, so the third tile is held, as the days' is, and so is the place of the line under the picture on the name card, and both are held for good if the index
  // cannot be read. The row has two tiles, and the card no line and no place for one, only once the index has answered and has no debut month of the VTuber.
  const career: CareerLength | "pending" | null = !selectedChannelId ? null : !archiveIndex ? "pending"
    : careerLength(debutMonth, today, (snap?.milestones ?? []).filter((milestone) => milestone.channelId === selectedChannelId));
  const shareHref = timelineHref({ ...selection, month: historyKind ? pickedMonth ?? archiveMonth : null });
  const channelHref = selectedChannelId && !unknownChannel
    ? timelineHref({ ...EMPTY_SELECTION, selectedChannelId }) : null;
  const share = useShareLink(`${shareHref} ${channelHref ?? ""}`);

  const clearWho = () => refilter({ query: "", selectedGroup: null, selectedChannelId: null });
  const whoFiltered = Boolean(searching || selectedGroup || selectedChannelId);
  // A dead end names its own way out: loosen whichever filter is doing the narrowing.
  const emptyActions = selectedKind || whoFiltered ? (
    <>
      {selectedKind && (
        <button type="button" className={PILL} onClick={() => refilter({ selectedKind: null })}>改看全部類型</button>
      )}
      {whoFiltered && <button type="button" className={PILL} onClick={clearWho}>改看所有 VTuber</button>}
    </>
  ) : undefined;

  return (
    <>
        {standInHeading && <h1 className="sr-only">{standInHeading}</h1>}
        {!snap && error ? (
          <div role="status" aria-live="polite" className={`${NOTE} mx-auto max-w-2xl p-6`}>
            <p>載入失敗，請稍後再試。</p>
            <button type="button" onClick={() => load(true)} className={`${PILL} mt-3`}>重試</button>
          </div>
        ) : !snap ? (
          <div role="status" aria-live="polite" className={`${NOTE} mx-auto max-w-2xl p-6`}>載入中…</div>
        ) : (
          <div className="min-w-0">
            {banner && <RecapBanner key={banner.year} year={banner.year} choices={bannerChoices} />}
            {/* Keyed by the VTuber, so that a picture that failed to load for one does not stay failed for the next. */}
            {selectedChannel && selectedChannelId && channelForward && (
              <div key={selectedChannelId} className="mb-4">
                <NameCard
                  name={selectedChannel.name}
                  channelTitle={selectedChannel.channelTitle}
                  avatar={selectedChannel.avatar}
                  group={selectedChannel.group}
                  debutMonth={debutMonth}
                  debutPending={!archiveIndex}
                  sticker={sticker}
                />
                <VTuberStats month={Number(today.slice(5, 7))} activeDays={activeDays} scheduled={channelForward.scheduledCount} career={career} />
                {recapLink && <RecapChannelLink {...recapLink} avatar={selectedChannel.avatar} />}
              </div>
            )}
            {/* Where the sticky bar rests; scrolled to after a filter change. */}
            <div ref={filtersTopRef} className="scroll-mt-2" aria-hidden />
            <CommandBar
              picker={(
                <VTuberPicker
                  query={query}
                  onQueryChange={(value) => update({ query: value }, "replace")}
                  groups={filterStats.groups}
                  memberTotalCount={filterStats.memberTotalCount}
                  selectedGroup={selectedGroup}
                  onGroupSelect={(group) => refilter({ selectedGroup: group })}
                  vtubers={filterStats.vtubers}
                  selectedChannelId={selectedChannelId}
                  // The search was only the way to find this VTuber; keeping it would narrow nothing.
                  onChannelSelect={(channelId) => refilter({ selectedChannelId: channelId, query: "" })}
                  onClear={clearWho}
                  statuses={channelStatuses}
                  nowMs={nowMs}
                  liveFaces={faces}
                />
              )}
              typeFilter={(
                <TimelineTypeFilter counts={kindCounts} selected={selectedKind} onSelect={(kind) => refilter({ selectedKind: kind })} />
              )}
              actions={(
                // Keyed by the page as navigated: a menu left open on one page, or one view of it,
                // must not greet you on the next. Not by shareHref, whose default month fills in
                // once the archive loads — that would shut a menu for no move of the reader's.
                <ShareButton
                  key={timelineHref(selection)}
                  viewHref={shareHref}
                  channelHref={channelHref}
                  onShare={(href) => void share.copy(href)}
                />
              )}
            />
            {share.feedback}
            {selectedKind === "milestone" && upcomingMilestones.length > 0 && (
              <RailSection
                id="upcoming-milestones-heading"
                title="即將到來"
                aside={<NumberText text={`${upcomingMilestones.length} 筆`} className="text-[13px] text-[var(--tl-muted)]" />}
              >
                <MilestoneList items={upcomingMilestones} nowMs={nowMs} debutYears={channelDebutYears} upcoming />
              </RailSection>
            )}
            {(selectedKind === "recent" || selectedKind === "milestone") && scopedNavIndex && (
              <ArchiveNavigator
                index={scopedNavIndex}
                kind={selectedKind}
                month={archiveMonth}
                onSelect={(month) => update({ month })}
                onRetry={() => setMonthRetry((attempt) => attempt + 1)}
                loading={archiveLoading}
                error={monthError}
              />
            )}
            {showLive && !nothingMatches && (
              <RailSection
                id="live-heading"
                title="正在直播"
                aside={forward.live.length > 0 ? <CountSticker count={forward.live.length} page={cardPage} /> : undefined}
              >
                {forward.live.length > 0 || selectedKind === "live" ? (
                  <UnderBigCard big={bigLive} nowMs={nowMs} rest={liveRail.length}>
                    <Timeline
                      items={liveRail}
                      nowMs={nowMs}
                      mode="live"
                      page={cardPage}
                      debutYears={channelDebutYears}
                      emptyActions={emptyActions}
                    />
                  </UnderBigCard>
                ) : (
                  <p className="text-[14px] text-balance text-[var(--tl-muted)]">現在沒有人在播</p>
                )}
              </RailSection>
            )}
            {showAhead && !nothingMatches && (
              <RailSection
                id="ahead-heading"
                title="接下來"
                // The home page counts nothing here. A VTuber's page counts their scheduled streams, and says nothing while there are none.
                aside={!home && forward.scheduledCount > 0 ? <CountSticker count={forward.scheduledCount} page={cardPage} /> : undefined}
              >
                {selectedKind === null && aheadItems.length === 0 && aheadUndated.length === 0 ? (
                  <p className="text-[14px] text-balance text-[var(--tl-muted)]">還沒有排定的直播</p>
                ) : (
                  <UnderBigCard big={bigAhead} nowMs={nowMs} rest={aheadRail.length + aheadUndated.length}>
                    <Timeline
                      items={aheadRail}
                      undated={aheadUndated}
                      nowMs={nowMs}
                      mode="ahead"
                      page={cardPage}
                      debutYears={channelDebutYears}
                      emptyActions={emptyActions}
                    />
                  </UnderBigCard>
                )}
                {inWindow && windowed.moreCount > 0 && (
                  <div className="mt-[18px] flex justify-center">
                    <button
                      type="button"
                      onClick={() => refilter({ selectedKind: "upcoming" })}
                      className={PILL}
                    >
                      <NumberText text={`看之後的 ${windowed.moreCount} 場`} />
                      <ChevronRight size={16} strokeWidth={2.2} aria-hidden />
                    </button>
                  </div>
                )}
              </RailSection>
            )}
            {/* What the filter leaves of history, with the way to the months before it. 直播中 and 預定 have none, so the box that holds it has no space of its own there.
                It is landed on once the month that 「看更早的 …」 goes to is drawn in it, under the sticky bar: the room of the bar (`--tl-bar-room`, in globals.css) is its scroll margin, so
                it lands 8 px under the bar's bottom edge. */}
            <div
              ref={railRef}
              className={[
                "scroll-mt-[var(--tl-bar-room)]",
                historyKind || unknownChannel || nothingMatches ? (selectedKind === null ? "mt-7" : "mt-5") : "",
              ].filter(Boolean).join(" ")}
            >
              {unknownChannel ? (
                <div role="status" className={`${NOTE} p-6`}>
                  <p>找不到這個 VTuber，連結中的頻道可能尚未收錄。</p>
                  <button type="button" className={`${PILL} mt-3`} onClick={() => update({ selectedChannelId: null })}>查看全部 VTuber</button>
                </div>
              ) : monthUnavailable ? (
                <div role="status" className={`${NOTE} p-6`}>
                  <p>{pickedMonth && isArchiveMonth(pickedMonth)
                    ? <NumberText text={`${formatArchiveMonth(pickedMonth)} 沒有符合篩選的封存。`} />
                    : "連結中的月份格式無效，請重新選擇月份。"}</p>
                  <button type="button" className={`${PILL} mt-3`} onClick={() => update({ month: null })}>查看最新月份</button>
                </div>
              ) : waitingForHistory ? (
                <div role="status" className={`${NOTE} p-6`}>
                  正在讀取歷史紀錄…
                </div>
              ) : historyFailed ? (
                <div role="status" className={`${NOTE} p-6`}>
                  歷史紀錄暫時無法載入，請稍後重試。
                </div>
              ) : nothingMatches ? (
                <EmptyState actions={emptyActions} />
              ) : historyKind && !(items.length === 0 && (currentItems.length > 0 || upcomingMilestones.length > 0)) && (
                selectedKind === "milestone" ? (
                  pastMilestones.length > 0 ? (
                    <MilestoneList items={pastMilestones} nowMs={nowMs} debutYears={channelDebutYears} upcoming={false} />
                  ) : <EmptyState actions={emptyActions} />
                ) : selectedKind === null && items.length > 0 ? (
                  // The section brings its own space above it, and the box that holds it has none: it is the place that the months scroll to.
                  <RailSection
                    id="history-heading"
                    title="歷史紀錄"
                    className=""
                    aside={archiveMonth ? <NumberText text={formatArchiveMonth(archiveMonth)} className="text-[13px] text-[var(--tl-muted)]" /> : undefined}
                  >
                    <Timeline items={items} nowMs={nowMs} mode="history" page={cardPage} debutYears={channelDebutYears} emptyActions={emptyActions} />
                  </RailSection>
                ) : (
                  <Timeline items={items} nowMs={nowMs} mode="history" page={cardPage} debutYears={channelDebutYears} emptyActions={emptyActions} />
                )
              )}
              {historyKind && !monthUnavailable && !unknownChannel && (
                <div className="mt-5 flex flex-col items-center gap-2 text-center text-xs text-[var(--tl-muted)]" aria-live="polite">
                  {!scopedNavIndex && !archiveError && <span>正在讀取永久封存…</span>}
                  {selectedKind === null && monthError && (
                    <button
                      type="button"
                      onClick={() => setMonthRetry((attempt) => attempt + 1)}
                      className={PILL}
                    >
                      重新載入這個月
                    </button>
                  )}
                  {archiveError && (
                    <button
                      type="button"
                      onClick={() => load(true)}
                      className={PILL}
                    >
                      重試讀取封存
                    </button>
                  )}
                  {/* A search or a group that finds nothing has the empty state above, which says so once: the archive of the search is empty because the search found nobody, and not because the archive is. */}
                  {scopedNavIndex && historyTotal === 0 && !nothingMatches && (
                    <span>
                      {historyKind === "recent" ? "目前還沒有已完成直播封存。"
                        : historyKind === "milestone" ? "目前還沒有已發生的里程碑封存。" : "目前還沒有歷史封存。"}
                    </span>
                  )}
                  {olderMonth && (
                    <button
                      type="button"
                      onClick={() => goToMonth(olderMonth)}
                      disabled={archiveLoading}
                      className={`${PILL} disabled:cursor-wait`}
                    >
                      <NumberText text={`看更早的 ${formatArchiveMonth(olderMonth)}`} />
                    </button>
                  )}
                  {scopedNavIndex && historyTotal > 0 && !olderMonth && (
                    <span>這是封存裡最早的月份。</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
    </>
  );
}
