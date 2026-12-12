import type { ArchetypeView, BandCell, CadencePanel } from "@/lib/recap/views/labels";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { NameLead, type NameLeadSizes } from "./NameLead";
import { nameTier } from "./nameWidth";
import { PaletteAvatar } from "./PaletteAvatar";

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  /** The headline, the archetype by its two axes. */
  headline: string;
  /** Whether the card has the four bands of the day, and the note under them of a channel that no band decided: a post has neither (spec §11). */
  bands: boolean;
}

/**
 * Spec §8.7 and §12 set the sizes, the mockup (year/12-archetype) the rest: a lead at 18 px, the headline at 34, and the member card, white, with a
 * title bar of 34 px (the 集點冊's), the avatar of 78 by 92 px, two fields with their names at 12 px over their values at 20, the bands two by two at
 * 13 px, and the track of 10 px with a dot of 20 px and the zones' names at 12. The story is the page's card without what is under it. A post sets
 * the lead at 15 px, 14 for a name wider than 7 full-width characters, as every redrawn card's post does, and the headline at 30, the least of §12's
 * 30 to 40 px, and drops the bands (§11): the card keeps its title bar, its two fields and its track.
 *
 * The share frames have the room for all of it: their bodies are 536.2 px high in a story and 346.2 in a post, 17.5 px less each under a name beyond
 * the longest, whose identity row takes two lines. The tallest story, a channel that no band decided under such a name, is 440.6 px with a note of one
 * line, for 78.2 to spare, and the tallest post is 305.9 px under NAME_22, whose lead takes two lines, for 40.3; under a name beyond the longest, whose
 * lead is cut to one line and whose title takes two, it is 294.3 px, for 34.4 (measured in Chromium). The note of a channel that has streams in three
 * bands takes two lines, which is 19.5 px more (13 px at 1.5): 460.1 px in a story, for 58.7 to spare (worked out from the measurement, not measured).
 * No mode needs room taken from it for such a name.
 *
 * On a page of 320 px the fields are 158 px wide, and the cadence, 158.1 px at 20 px, takes two lines. It is held by its phrases (NoBreakUnits'
 * `phrases`), 「穩定 ·」 and 「每週 4.1 場」, so the only place where it can break is after its dot: 「穩定 ·」 over 「每週 4.1 場」. Held by its dot
 * and its number alone, every cadence that took two lines broke before its number in Chromium and WebKit alike (measured at 320 x 568), for
 * example 「穩定 · 每週」 over 「4.1 場」, which left the count without its 「每週」. From 321 px up it is one line.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" }, headline: "text-[34px]", bands: true },
  story: { lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" }, headline: "text-[34px]", bands: true },
  post: { lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" }, headline: "text-[30px]", bands: false },
};

/**
 * Spec §13: the zones of the cadence's track are one hue in three steps, from light to dark, 隨性 to 高頻: the light, the line and the bar. In every
 * palette that `paletteOf` makes, each is darker than the one before, by 1.55:1 at the least from the light to the line and 1.69 from the line to the
 * bar (measured over 233,280 palettes: every hue by 0.25°, every chroma from 0 to 0.2 by 0.0025, on the pastel route and off it). The base is not
 * darker than the soft on every route: on the pastel route it is as light as the soft (1.00 to 1.02:1), and on the bright one it is the lighter of the
 * two in 26,066 of its 68,769 palettes.
 */
const ZONE_FILLS = ["bg-recap-light", "bg-recap-line", "bg-recap-bar"] as const;

/** A share of the track as a CSS percentage that is exact to the hundredth. */
const percent = (fraction: number): string => `${Math.round(fraction * 10000) / 100}%`;

/**
 * The stretch that was looked at, broken after its comma as the mockup breaks it (spec §8.7): which days, then why those, where the sentence says
 * why. A sentence with no comma is one line. The break is the mockup's own, so it is a `<br>` and not a balance; each line is balanced on its own.
 */
function WindowLines({ sentence }: { sentence: string }) {
  const comma = sentence.indexOf("，");
  if (comma < 0) return <NoBreakUnits text={sentence} />;
  return (
    <>
      <NoBreakUnits text={sentence.slice(0, comma + 1)} />
      <br />
      <NoBreakUnits text={sentence.slice(comma + 1)} />
    </>
  );
}

/** One of the four bands: the archetype's own in the palette's base with the colour on it, the others on its light in the ink. */
function Band({ band }: { band: BandCell }) {
  const look = band.own ? "bg-recap-base text-recap-on-base" : "bg-recap-light text-recap-ink";
  return (
    <li
      data-testid="band-cell"
      data-own={band.own}
      className={`flex items-baseline justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-[13px] leading-[1.5] whitespace-nowrap ${look}`}
    >
      <span>{band.name}</span>
      <span className="recap-num-label">{band.percent}</span>
    </li>
  );
}

/**
 * The cadence's track (spec §8.7, §13): its three zones in one hue, from light to dark (ZONE_FILLS), each as long as the view says, a dot of the strong
 * colour in a white ring where the weekly average is, and each zone's name under its start. The dot stands out on every zone of every palette: its
 * fill by 7:1 at the least on the light and 4.28 on the line (measured as ZONE_FILLS' steps are), and its ring by 3:1 on the bar, which the palette holds
 * to 3:1 on white. The ring is the dot's border, inside its 20 px: a share image is drawn at low resolution in WebKit when anything in it has a shadow.
 * The track says nothing to a screen reader, which has the field over it.
 */
function CadenceTrack({ track }: { track: CadencePanel }) {
  return (
    <div data-testid="cadence-track" aria-hidden="true" className="p-3.5">
      <div className="relative h-[10px]">
        <div className="flex h-full overflow-hidden rounded-[5px]">
          {track.zones.map((zone, index) => (
            <span
              key={zone.name}
              data-testid="cadence-zone"
              className={`h-full ${ZONE_FILLS[index] ?? ZONE_FILLS[2]}`}
              style={{ flexGrow: zone.end - zone.start, flexBasis: 0 }}
            />
          ))}
        </div>
        <span
          data-testid="cadence-marker"
          className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-recap-strong"
          style={{ left: percent(track.position) }}
        />
      </div>
      <div className="mt-1.5 flex text-[12px] leading-[1.5] text-recap-strong">
        {track.zones.map((zone) => (
          <span
            key={zone.name}
            data-testid="cadence-label"
            className="min-w-0 text-left whitespace-nowrap"
            style={{ flexGrow: zone.end - zone.start, flexBasis: 0 }}
          >
            {zone.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The archetype (spec §8.7) as a member card on the light surface: the lead into it, the headline, and the card, which is white with a line of the
 * palette round it and has the VTuber's name and the year in a title bar of the palette's base (the 集點冊's), the avatar, the band of the day and the
 * cadence each under its name, the four bands two by two with the archetype's own in the base, and the cadence's track. A karaoke channel's card
 * has the 歌回系 sticker on its top-right corner, in the ink on the sticker yellow and tilted as the 收藏卡's is; it is read right after the headline.
 * The mockup's gold star stands on the card's top edge, near its right end, or left of the sticker where there is one.
 *
 * The name is the VTuber's, so the lead carries it (NameLead) and so does the title bar, which sets it as the 集點冊's does: a step smaller for a name
 * wider than 7 full-width characters, whole up to the longest that is published and broken between its words (Review Focus 3), and cut to two
 * lines only beyond that, with the whole title in `title` and the cut text holding nothing but text.
 *
 * The sticker stands inside the card's width, against the card's box and not in the card, which clips what it holds to its round corners: the page's
 * card area clips what runs more than 4 px past it, and nothing of the card is cut at 320 px.
 *
 * Under the card the page says which stretch was looked at, broken after its comma, and links to how the archetype is told; an image carries facts and
 * not what was counted, so a story has neither, and a post drops the bands as well (§11).
 */
export function ArchetypeCard({ view, mode }: { view: ArchetypeView; mode: CardMode }) {
  const page = mode === "page";
  const sizes = SIZES[mode];
  const tier = nameTier(view.name);
  return (
    <div data-testid="archetype" className="flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="archetype-lead" />
      <h2 className={`${sizes.headline} leading-[1.25] ${HEADLINE}`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      <div className="relative mt-6">
        {view.flavor !== null && (
          <p
            data-testid="archetype-sticker"
            className="absolute -top-[18px] right-2 rotate-[6deg] rounded-full bg-[#FDE68A] px-2.5 py-1 text-[13px] leading-[1.3] whitespace-nowrap text-recap-ink"
          >
            {view.flavor}
          </p>
        )}
        <Sparkle size={22} color="gold" className={`absolute -top-[22px] ${view.flavor === null ? "right-[14px]" : "right-[78px]"}`} />
        <div data-testid="member-card" className="overflow-hidden rounded-[18px] border-2 border-recap-line bg-white text-recap-ink">
          <div data-testid="member-bar" className="flex min-h-[34px] items-center justify-between gap-3 bg-recap-base px-3.5 py-1.5 text-recap-on-base">
            <span
              title={view.title}
              className={`min-w-0 ${tier === "full" ? "text-[14px]" : "text-[12px]"} leading-[1.25] ${HEADLINE}${tier === "beyond" ? " line-clamp-2" : ""}`}
            >
              {glueUnits(view.title)}
            </span>
            <span className="recap-num-label flex-none text-[12px] leading-none tracking-[0.08em] whitespace-nowrap">{view.stamp}</span>
          </div>
          <div className="flex gap-3 px-3.5 pt-3">
            <PaletteAvatar src={view.avatar} name={view.name} lazy={page} className="h-[92px] w-[78px] flex-none rounded-[10px]" initialSize="text-[36px]" />
            <dl data-testid="member-fields" className="flex min-w-0 flex-1 flex-col gap-1.5">
              <dt className="text-[12px] leading-[1.3] whitespace-nowrap text-recap-strong">時段</dt>
              <dd className="-mt-1 text-[20px] leading-[1.3] text-balance break-keep">
                <NoBreakUnits text={view.time} />
              </dd>
              <dt className="text-[12px] leading-[1.3] whitespace-nowrap text-recap-strong">頻率</dt>
              <dd className="-mt-1 text-[20px] leading-[1.3] text-balance break-keep">
                <NoBreakUnits text={view.cadence} phrases />
              </dd>
            </dl>
          </div>
          {sizes.bands && (
            <>
              <ul data-testid="band-grid" className="grid grid-cols-2 gap-1.5 px-3.5 pt-3">
                {view.bands.map((band) => (
                  <Band key={band.name} band={band} />
                ))}
              </ul>
              {view.alldayNote !== null && (
                <p data-testid="allday-note" className="mt-2 px-3.5 text-[13px] leading-[1.5] text-balance break-keep text-recap-strong">
                  {view.alldayNote}
                </p>
              )}
            </>
          )}
          <CadenceTrack track={view.track} />
        </div>
      </div>
      {page && (
        <div className="mt-8 text-[13px] leading-[1.55] text-recap-strong">
          <p data-testid="archetype-window" className="text-balance break-keep">
            <WindowLines sentence={view.window} />
          </p>
          <p className="text-balance break-keep">
            <a href={view.aboutHref} className="-my-4 py-4 underline hover:text-recap-ink">
              {view.footer}
            </a>
          </p>
        </div>
      )}
    </div>
  );
}
