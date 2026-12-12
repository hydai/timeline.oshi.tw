import type { PlatformLegend, PlatformSegment, PlatformsView } from "@/lib/recap/views/content";
import { NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { NameLead, type NameLeadSizes } from "./NameLead";

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  /** The big words, Twitch's share in tenths. */
  big: string;
  /** The room over the panel, which the star stands in, and the star: its size, and its place over the panel's right end. */
  panelAt: string;
  star: { size: number; at: string };
  /** The panel's padding, and the room over the bar, the key and the legend in it. */
  panel: string;
  barAt: string;
  keyAt: string;
  legendAt: string;
  /** The legend's hours: a number of up to HOURS_SHORT characters, and a longer one, in both columns. */
  hours: readonly [string, string];
  /** The notes that go under the panel (spec §11). */
  notes: { coverage: boolean; year: boolean };
}

/** The most characters an hours number of the legend has at the full size: 「999」 and 「0.8」 are 72 and 59 px at 40 px, and 「1,100」 is 107. */
const HOURS_SHORT = 3;

/**
 * The page is the mockup (year/10-platforms): a lead at 18 px, the share at 34 px, a white star of 22 px in the 48 px over the panel, 14 px in from its
 * right end, and the panel: the time compared at 14 px, the bar 10 px under it, 28 px tall, and the legend 16 px under the bar, its names at 15 px, its
 * hours at 40 px with 「小時」 at 15, and its sessions at 14. The notes are 32 px under the panel. The story is the page's card as it is, but for the
 * note on what was counted and the page's step for a narrow screen (below). A post (spec §11) has the big words and the panel, and no notes: its
 * share is 30 px, the least of §12's 30 to 40 px for big words, its star 16 px in 28 px over the panel, its panel padded 14 px at the sides and 12 at
 * the top and bottom, and its hours 32 px.
 *
 * An hours number of more than three characters, 「1,100」 or any other of the thousands (Nunito's digits are all 0.6 em), is 107 px at 40 px, which
 * with the gap and 「小時」 is 141, past the 136 px of a column of a story's legend: both columns set their hours at 32 px then, and at 30 px on a page
 * under 360 px, whose columns are 116 px, where they leave 1.8 px. A segment's label holds at 320 px as well: a 12% segment of that page's bar of three
 * segments is 28.8 px, which holds the 28 px of 「12%」, its padding coming to 0.4 px.
 *
 * The least room the card leaves is a post's for a name beyond the longest that is published, whose frame takes 17.5 px more for it, over a share of
 * four characters on two lines, the key and hours of five characters: 11.6 px of the body's 328.7. A story leaves 71.0 px at the least, and the page at
 * 390 px is 471.5 px tall at the most. (Measured in Chromium 151.)
 */
const PAGE: Sizes = {
  lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
  big: "text-[34px]",
  panelAt: "mt-12",
  star: { size: 22, at: "-top-[36px] right-[14px]" },
  panel: "px-4 pt-3.5 pb-4",
  barAt: "mt-2.5",
  keyAt: "mt-2",
  legendAt: "mt-4",
  hours: ["text-[40px]", "text-[32px] max-[359px]:text-[30px]"],
  notes: { coverage: true, year: true },
};

const SIZES: Record<CardMode, Sizes> = {
  page: PAGE,
  story: { ...PAGE, hours: ["text-[40px]", "text-[32px]"], notes: { coverage: false, year: true } },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" },
    big: "text-[30px]",
    panelAt: "mt-7",
    star: { size: 16, at: "-top-[24px] right-[14px]" },
    panel: "px-3.5 pt-3 pb-3",
    barAt: "mt-2",
    keyAt: "mt-1.5",
    legendAt: "mt-3",
    hours: ["text-[32px]", "text-[32px]"],
    notes: { coverage: false, year: false },
  },
};

/** A segment's fill and the colour of the percent in it: the base under onBase, and the line and the accent under the ink (palette.ts's checks). */
const SEGMENT: Record<PlatformSegment["kind"], string> = {
  youtube: "bg-recap-base text-recap-on-base",
  both: "bg-recap-line text-recap-ink",
  twitch: "bg-recap-accent text-recap-ink",
};

/** A platform's swatch in the legend: the fill of its segment. */
const SWATCH: Record<PlatformLegend["kind"], string> = { youtube: "bg-recap-base", twitch: "bg-recap-accent" };

/**
 * The two platforms side by side (spec §8.5): a lead that says where the window starts and who, Twitch's share in tenths set large, and a white panel
 * with the time compared, one bar and a legend. The bar splits the time between YouTube alone, both at once and Twitch alone, each segment as long as
 * its whole percent, a segment of 0% not drawn; a segment prints its percent inside it from 12% (the view's label), 8 px in from its start, or
 * nearer its middle where it is too narrow for that: a 12% segment of a 320 px page is 28.8 px, for a label of 28. The bar is one image for a screen
 * reader, whose name says every percent (§14). Under it, a key names the time on both when the bar has it, and the legend gives each platform's hours,
 * set large, and its sessions, each told by its name as well as its swatch. Under the panel, the notes: what was compared, and YouTube's whole year,
 * which a story keeps alone and a post drops (§11). The page has a table for a screen reader as well, in a block that `sr-only` holds to 1 px,
 * which a table cannot be.
 *
 * The lead carries the VTuber's name (NameLead): it is whole for every name that is published, up to the longest, and a name beyond that cuts
 * it. The lead and the big words break as a headline does (HEADLINE), and the heading is named by the headline, the sentence that a share says. The
 * colours are the palette's roles, through the surface's own tokens, and the star's white. Nothing on the card moves.
 */
export function PlatformsCard({ view, mode }: { view: PlatformsView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const hours = sizes.hours[view.legend.some((platform) => platform.hours.length > HOURS_SHORT) ? 1 : 0];
  const notes = [sizes.notes.coverage ? view.notes.coverage : null, sizes.notes.year ? view.notes.year : null].filter((note) => note !== null);
  return (
    <div data-testid="platforms" className="relative flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="platforms-lead" />
      <h2 aria-label={view.headline} className={`${sizes.big} leading-[1.25] ${HEADLINE}`}><NoBreakUnits text={view.big} /></h2>
      <div className={`relative ${sizes.panelAt}`}>
        <Sparkle size={sizes.star.size} color="white" className={`absolute ${sizes.star.at}`} />
        <div data-testid="platforms-panel" className={`rounded-[18px] border-2 border-recap-line bg-white ${sizes.panel} text-recap-ink`}>
          <p className="text-[14px] leading-[1.4] text-balance break-keep text-recap-strong">
            <NoBreakUnits text={view.total} />
          </p>
          <div data-testid="platform-bar" role="img" aria-label={view.ariaLabel} className={`${sizes.barAt} flex h-7 gap-0.5`}>
            {view.segments.filter((segment) => segment.percent > 0).map((segment) => (
              <div
                key={segment.kind}
                data-testid="platform-segment"
                data-kind={segment.kind}
                style={{ flexGrow: segment.percent }}
                className={`flex basis-0 items-center rounded-[4px] ${SEGMENT[segment.kind]}`}
              >
                {segment.label !== null && (
                  <span className="recap-num-label pl-[clamp(0px,calc(50%_-_14px),8px)] text-[13px] leading-none whitespace-nowrap">{segment.label}</span>
                )}
              </div>
            ))}
          </div>
          {view.both !== null && (
            <p data-testid="both-key" className={`${sizes.keyAt} flex items-center gap-1.5 text-[13px] leading-[1.4] text-balance break-keep`}>
              <span aria-hidden="true" className="h-3 w-3 flex-none rounded-[3px] bg-recap-line" />
              <NoBreakUnits text={view.both} />
            </p>
          )}
          <ul data-testid="platform-legend" className={`${sizes.legendAt} flex gap-3`}>
            {view.legend.map((platform) => (
              <li key={platform.kind} data-kind={platform.kind} className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[15px] leading-[1.2]">
                  <span aria-hidden="true" className={`h-3 w-3 flex-none rounded-[3px] ${SWATCH[platform.kind]}`} />
                  {platform.name}
                </p>
                <p className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                  <span data-testid="legend-hours" className={`recap-num ${hours} leading-[1.1] text-recap-strong`}>{platform.hours}</span>
                  <span className="text-[15px] leading-[1.2]">小時</span>
                </p>
                <p data-testid="legend-sessions" className="recap-num-label text-[14px] leading-[1.4] text-balance break-keep text-recap-strong">
                  <NoBreakUnits text={platform.sessions} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {notes.length > 0 && (
        <div data-testid="platforms-notes" className="mt-8">
          {notes.map((note) => (
            <p key={note} className="text-[14px] leading-[1.7] text-balance break-keep text-recap-strong">
              <NoBreakUnits text={note} />
            </p>
          ))}
        </div>
      )}
      {mode === "page" && (
        <div className="sr-only">
          <table>
            <caption>兩個平台各播了多少</caption>
            <thead>
              <tr>
                <th scope="col">平台</th>
                <th scope="col">場數</th>
                <th scope="col">播了多久</th>
                <th scope="col">佔比</th>
              </tr>
            </thead>
            <tbody>
              {view.table.map((row) => (
                <tr key={row.platform}>
                  <th scope="row">{row.platform}</th>
                  <td>{row.sessions}</td>
                  <td>{row.hours}</td>
                  <td>{row.share}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
