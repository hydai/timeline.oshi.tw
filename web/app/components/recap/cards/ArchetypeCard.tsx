import type { ReactNode } from "react";
import type { ArchetypeView, CadencePanel, TimePanel } from "@/lib/recap/views/labels";
import { NoBreakUnits } from "../NoBreakUnits";
import { AboutLine } from "./AboutLine";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL, PANEL_PILL } from "./panel";

interface Sizes {
  gap: string;
  headline: string;
  window: string;
  /** The padding and the gap of each of the two panels. */
  panel: string;
  /** The height of a bar, and the size of the marker on the cadence track. */
  bar: string;
  marker: string;
}

/**
 * The page is RecapArchetype of the design (the headline 40 px, which is 36 on the page here, so that the widest name,
 * 「黃金時段 × 高頻」, which is 256 px, has room in the narrowest page, 288 px). The story's headline is the 40 px of the design,
 * 284 px of 312. The post's is 28 px on one line, and its two panels are the smaller ones UI §7.4 asks for: a thinner bar and marker,
 * less room around and between them, and the weekly average on the line of its panel's name, which saves a line. At a body of 312 px
 * the typical post is 284 px high, as high as the posts of the rhythm and the records (283), and the story 376. The capsule 歌回系
 * adds 28 px to the post and 34 to the story.
 *
 * In the post frame, whose body is 320 px wide and 316 high (306 under a name of two lines in the identity row), a VTuber who streams
 * all day, with the note of both platforms under the headline, is 316 px, and one with the capsule 312. The post leaves out the
 * second part of that note (`firstClause`, UI §7.3), which takes them to 296 and 291, and the typical post, 284, to 263. (Measured
 * in Chromium 156 and WebKit 27.)
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3.5", headline: "text-[36px]", window: "text-[15px]", panel: "gap-1.5 px-4 py-3.5", bar: "h-[10px]", marker: "h-4 w-4" },
  story: { gap: "gap-3", headline: "text-[40px]", window: "text-[14px]", panel: "gap-1 px-3.5 py-3", bar: "h-[10px]", marker: "h-4 w-4" },
  post: { gap: "gap-1.5", headline: "text-[28px] whitespace-nowrap", window: "text-[13px]", panel: "gap-1 px-3 py-1.5", bar: "h-2", marker: "h-3.5 w-3.5" },
};

/** The four parts of a day, one pink a part, from the lightest in the morning to the darkest at night. */
const DAY_FILLS = ["bg-[#F9A8D4]", "bg-[#F472B6]", "bg-[#EC4899]", "bg-[#DB2777]"] as const;

/** A share of a track as a CSS percentage that is exact to the hundredth. */
const percent = (fraction: number): string => `${Math.round(fraction * 10000) / 100}%`;

/**
 * The note under the headline, for a post (UI §7.3: a post leaves out the second part of the note). The sentence of the stretch says
 * which days were judged, and for a VTuber whose Twitch data starts in the year it goes on after a comma to say that both platforms
 * had data in it. A post keeps the first part, which is what was judged, and that is the line of 20 px the post does not have to spare.
 */
const firstClause = (sentence: string): string => {
  const comma = sentence.indexOf("，");
  return comma < 0 ? sentence : `${sentence.slice(0, comma)}。`;
};

/** A panel of the night, which is what a time and a rhythm are each drawn on. */
function Panel({ testid, label, aside, sizes, children }: { testid: string; label: string; aside?: string; sizes: Sizes; children: ReactNode }) {
  return (
    <div data-testid={testid} className={`flex flex-col rounded-[22px] ${PANEL} ${sizes.panel}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[12.5px] font-bold text-balance text-[#CBD5E1]">{label}</p>
        {aside && (
          <p className="text-[13px] font-black text-balance text-[#F9A8D4]">
            <NoBreakUnits text={aside} />
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * Where the note of the threshold sits under the bar: centered under the tick, but about 130 px wide, so near either end of the bar
 * it is held to that end instead, or it would stick out of the panel.
 */
function notePlacement(threshold: number): { className: string; left: string | undefined } {
  if (threshold <= 28) return { className: "left-0", left: undefined };
  if (threshold >= 72) return { className: "right-0", left: undefined };
  return { className: "-translate-x-1/2", left: `${threshold}%` };
}

/** The band that decided the type: a bar of its share, a white tick where the share is enough, and the share beside the bar. */
function BandPanel({ panel, sizes }: { panel: Extract<TimePanel, { kind: "band" }>; sizes: Sizes }) {
  const placement = notePlacement(panel.threshold);
  return (
    <Panel testid="time-panel" label="時段" aside={panel.name} sizes={sizes}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <div aria-hidden="true" className={`relative ${sizes.bar} rounded-[5px] bg-[rgba(255,255,255,0.08)]`}>
          <span
            data-testid="band-fill"
            style={{ width: `${panel.percent}%` }}
            className="absolute inset-y-0 left-0 rounded-[5px] bg-[#F472B6]"
          />
          <span
            data-testid="threshold-tick"
            style={{ left: `${panel.threshold}%` }}
            className="absolute -top-1 -bottom-1 w-[2px] -translate-x-1/2 rounded-[1px] bg-[#F8FAFC]"
          />
        </div>
        <p className="text-[18px] leading-none font-black whitespace-nowrap text-[#F8FAFC] tabular-nums">{panel.percent}%</p>
        <div className="relative h-4">
          <span
            data-testid="threshold-note"
            style={placement.left ? { left: placement.left } : undefined}
            className={`absolute top-0 ${placement.className} text-[11.5px] leading-[1.4] whitespace-nowrap text-[#CBD5E1]`}
          >
            {panel.note}
          </span>
        </div>
      </div>
    </Panel>
  );
}

/** A VTuber who streams around the clock has no band to point at: the four parts of the day are one bar, each named with its share. */
function AlldayPanel({ panel, sizes }: { panel: Extract<TimePanel, { kind: "allday" }>; sizes: Sizes }) {
  return (
    <Panel testid="time-panel" label="時段" sizes={sizes}>
      <div aria-hidden="true" className={`flex gap-0.5 ${sizes.bar}`}>
        {panel.shares.map((share, index) =>
          share.percent > 0 ? (
            <span
              key={share.name}
              data-testid="allday-segment"
              data-band={share.name}
              style={{ flexGrow: share.percent }}
              className={`min-w-0 basis-0 ${DAY_FILLS[index] ?? DAY_FILLS[0]} ${index === 0 ? "rounded-l-[5px]" : ""} ${index === panel.shares.length - 1 ? "rounded-r-[5px]" : ""}`}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
        {panel.shares.map((share, index) => (
          <li key={share.name} className="flex items-center gap-1.5 text-[12px] leading-[1.4] font-semibold text-[#E2E8F0] tabular-nums">
            <span aria-hidden="true" className={`h-2 w-2 flex-none rounded-[2px] ${DAY_FILLS[index] ?? DAY_FILLS[0]}`} />
            {share.name} {share.percent}%
          </li>
        ))}
      </ul>
      <p className="text-[11.5px] leading-[1.4] text-balance text-[#CBD5E1]">{panel.note}</p>
    </Panel>
  );
}

/**
 * The weekly average on a track, cut into the three zones, with a marker where she is (UI §6.12). Every place on the track is the
 * view's, from 0 at the left end to 1 at the right: the zones are drawn from their `start` to their `end`, the marker at its
 * `position`, and the thresholds are numbers on an axis under the start of each zone, ending with the label of the track's end,
 * which is how the page says that 3 is where 穩定 begins without a sentence for each. No zone is lit: the sentence of the view says
 * where she is, and the marker shows it.
 */
function CadenceTrack({ panel, sizes }: { panel: CadencePanel; sizes: Sizes }) {
  return (
    <>
      <div data-testid="cadence-track" aria-hidden="true" className={`relative mt-1 flex gap-0.5 ${sizes.bar}`}>
        {panel.zones.map((zone, index) => (
          <span
            key={zone.name}
            data-testid="cadence-segment"
            style={{ flexGrow: zone.end - zone.start }}
            className={`min-w-0 basis-0 bg-[rgba(255,255,255,0.10)] ${
              index === 0 ? "rounded-l-[5px] rounded-r-[2px]" : index === panel.zones.length - 1 ? "rounded-r-[5px] rounded-l-[2px]" : "rounded-[2px]"
            }`}
          />
        ))}
        {/* A white dot in a ring of the panel's own color. The ring is the wrapper around the dot and not a box-shadow, which makes WebKit draw the whole share image at low resolution (the review of Task 15, Ruling R40). */}
        <span
          data-testid="cadence-marker"
          style={{ left: percent(panel.position) }}
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#24223F] p-[3px]"
        >
          <span className={`block ${sizes.marker} rounded-full bg-[#F8FAFC]`} />
        </span>
      </div>
      <div aria-hidden="true" className="flex gap-0.5 text-[11.5px] leading-[1.4]">
        {panel.zones.map((zone) => (
          <span
            key={zone.name}
            data-testid="cadence-zone"
            style={{ flexGrow: zone.end - zone.start }}
            className="min-w-0 basis-0 text-center whitespace-nowrap text-[#CBD5E1]"
          >
            {zone.name}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="relative h-[14px] text-[11px] leading-[14px] whitespace-nowrap text-[#CBD5E1]">
        {panel.zones.map((zone, index) => (
          <span
            key={zone.name}
            data-testid="cadence-tick"
            style={index === 0 ? undefined : { left: percent(zone.start) }}
            className={`absolute top-0 ${index === 0 ? "left-0" : "-translate-x-1/2"}`}
          >
            {zone.from}
          </span>
        ))}
        <span data-testid="cadence-tick" className="absolute top-0 right-0">
          <NoBreakUnits text={panel.endLabel} />
        </span>
      </div>
    </>
  );
}

/**
 * The type (UI §6.12): the two axes by name as the headline, the 歌回系 capsule for a VTuber who sings in most of her streams, the
 * stretch of the year that was judged, and two panels, the part of the day with its share and the threshold, and the weekly rhythm.
 * The thresholds are the rules of the document's own period, which the view carries, and nothing here is a number of the front end's.
 *
 * The page ends with the line that links 統計方式. The story (UI §7.4) is the headline, the stretch and the two panels, and the post
 * is the same with a headline of one line and the smaller panels: a thinner bar and marker, and less room around them.
 */
export function ArchetypeCard({ view, mode }: { view: ArchetypeView; mode: CardMode }) {
  const sizes = SIZES[mode];
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      {view.flavor !== null && (
        <span className={`self-start px-3 py-1 text-[12.5px] leading-none font-bold text-[#F9A8D4] ${PANEL_PILL}`}>{view.flavor}</span>
      )}
      <p className={`${sizes.window} leading-[1.6] text-balance text-[#CBD5E1]`}>
        <NoBreakUnits text={mode === "post" ? firstClause(view.window) : view.window} />
      </p>
      {view.time.kind === "band" ? <BandPanel panel={view.time} sizes={sizes} /> : <AlldayPanel panel={view.time} sizes={sizes} />}
      <Panel testid="cadence-panel" label="節奏" aside={mode === "post" ? view.cadence.label : undefined} sizes={sizes}>
        {mode !== "post" && (
          <p className="text-[15px] leading-[1.4] font-bold text-balance text-[#F8FAFC]">
            <NoBreakUnits text={view.cadence.label} />
          </p>
        )}
        <CadenceTrack panel={view.cadence} sizes={sizes} />
      </Panel>
      {mode === "page" && <AboutLine footer={view.footer} href={view.aboutHref} />}
    </div>
  );
}
