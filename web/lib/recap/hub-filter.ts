// The /recap hub's address and the choices of its picker. The hub keeps three things in its address: `period`, the company (`group`) and the search (`q`).
// Plain functions of the address and of the period's channels (lib/recap/entries.ts), so that the hub only draws them: it reads the address with
// `parseHubFilter`, writes it with `hubHref`, and gives its picker what `hubChoices` builds, in the shape that the home page's picker is given (lib/filter.ts).
import { UNGROUPED_FILTER_VALUE, type GroupChoice, type GroupFilterValue, type VTuberChoice } from "../filter";
import { hubSections, matchesHubQuery, UNGROUPED, UNLISTED, type HubChannel } from "./entries";

/**
 * The company and the search that the hub is showing. `group` is the picker's value: `UNGROUPED_FILTER_VALUE` for 個人勢, 「其他」 for the VTubers that the
 * snapshot does not list, or a company's name; null is every company. `query` is what was typed.
 */
export interface HubFilter { group: GroupFilterValue; query: string }

/** How an address says 個人勢, as the home page's does (`group=ungrouped`): the picker's own value for it is internal and is never written into a link. */
const UNGROUPED_PARAM = "ungrouped";

/**
 * The company and the search that an address asks for (`?group=…&q=…`), as the home page reads its own (`parseTimelineUrl`): `group=ungrouped` is 個人勢, another
 * value is a company's name, or 「其他」, and none, an empty one or one of spaces alone is no company. The search is kept as it was typed, not trimmed, so that the
 * field shows what the address holds.
 */
export function parseHubFilter(params: URLSearchParams): HubFilter {
  const group = params.get("group")?.trim() || null;
  return { group: group === UNGROUPED_PARAM ? UNGROUPED_FILTER_VALUE : group, query: params.get("q") ?? "" };
}

/**
 * Where the hub is, as an address: `/recap` with the period, the company and the search, in that order, and without whatever is empty, so that the hub with
 * nothing picked is the bare `/recap`. A null `period` is left out, and the hub is then on its default period (`defaultHubPeriod`). The query is written the way
 * the browser writes a form (`a b` is `a+b`), which `parseHubFilter` reads back as it was.
 */
export function hubHref(period: string | null, filter: HubFilter): string {
  const params = new URLSearchParams();
  if (period) params.set("period", period);
  if (filter.group) params.set("group", filter.group === UNGROUPED_FILTER_VALUE ? UNGROUPED_PARAM : filter.group);
  if (filter.query) params.set("q", filter.query);
  // Decided by what is written, and not by `params.size`: Safari before 17 has no `size`, and its `undefined` would make every address the bare `/recap`.
  const written = params.toString();
  return written ? `/recap?${written}` : "/recap";
}

/** The picker's value for the company that a shelf is headed by: 個人勢 has the picker's own, and a company's name, 「其他」 too, is its own value. */
const groupValue = (heading: string): string => (heading === UNGROUPED ? UNGROUPED_FILTER_VALUE : heading);

/**
 * A VTuber's company as the picker names it, and as the address does: the company's name, `UNGROUPED_FILTER_VALUE` for 個人勢, 「其他」 for a VTuber that the
 * snapshot does not list, and null with no snapshot, where nobody's company is known (`hubChannels` leaves every group empty then).
 */
export function hubGroupOf(channel: HubChannel, hasSnapshot: boolean): GroupFilterValue {
  return hasSnapshot ? groupValue(channel.group || UNLISTED) : null;
}

/**
 * Whether the search and the company both find a VTuber: the search as the hub already runs it (`matchesHubQuery`), and the company as `hubGroupOf` names it, or
 * any company when none is picked. With no snapshot no company is known, so a company finds nobody, and the search alone finds as it does with none.
 */
export function matchesHubFilter(channel: HubChannel, hasSnapshot: boolean, filter: HubFilter): boolean {
  return matchesHubQuery(channel, filter.query) && (!filter.group || filter.group === hubGroupOf(channel, hasSnapshot));
}

/**
 * What the hub gives its picker: the companies, how many VTubers the search finds, and the VTubers that are choices. The home page's `TimelineFilterStats` has
 * the same, with the counts of its types besides.
 */
export interface HubChoices {
  groups: GroupChoice[];
  memberTotalCount: number;
  vtubers: VTuberChoice[];
}

/**
 * The picker's choices for a period's VTubers, which `channels` lists in the order of `hubChannels`, built as the home page's are (`buildTimelineFilterStats`):
 * - `groups` are the companies of the period in the order of its shelves (`hubSections`), with 個人勢 and 「其他」 where the shelves have them. `size` is how many VTubers
 *   a company has in the period and `memberCount` how many of them the search finds, so that a company that the search leaves out keeps its place with none. The company
 *   that is picked changes neither: only what is typed does.
 * - `memberTotalCount` is how many VTubers the search finds, of any company.
 * - `vtubers` are those that the search and the company both find, as the recap names them. Each has `itemCount` 1, since the hub has no types and nobody is dimmed, and
 *   `matches` true, since the hub has no chosen VTuber that the search could leave out, which is what false is for. Their `group` is the company's name, null for 個人勢,
 *   whom the picker files under its own, and 「其他」 for those that the snapshot does not list.
 *
 * With no snapshot nobody's company is known: there are no `groups`, and no VTuber has a `group`.
 */
export function hubChoices(channels: readonly HubChannel[], hasSnapshot: boolean, filter: HubFilter): HubChoices {
  const searched = (channel: HubChannel) => matchesHubQuery(channel, filter.query);

  const groups: GroupChoice[] = [];
  for (const { heading, channels: members } of hubSections(channels, hasSnapshot)) {
    // The one section of a hub with no snapshot has no heading: it is nobody's company, so it is not one to offer.
    if (heading === null) continue;
    groups.push({ value: groupValue(heading), name: heading, memberCount: members.filter(searched).length, size: members.length });
  }

  const vtubers = channels
    .filter((channel) => matchesHubFilter(channel, hasSnapshot, filter))
    .map((channel): VTuberChoice => {
      const group = hubGroupOf(channel, hasSnapshot);
      return {
        channelId: channel.channelId,
        name: channel.displayName,
        avatar: channel.avatar,
        group: group === UNGROUPED_FILTER_VALUE ? null : group,
        itemCount: 1,
        matches: true,
      };
    });

  return { groups, memberTotalCount: channels.filter(searched).length, vtubers };
}
