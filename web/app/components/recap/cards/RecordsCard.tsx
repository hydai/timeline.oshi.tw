import { Calendar, ExternalLink, Hourglass, Moon, type LucideIcon } from "lucide-react";
import type { RecordRow, RecordsView } from "@/lib/recap/views/time";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

/** What marks each record: the hourglass for the longest stream, the calendar for the longest day and the moon for the latest night. */
const ICONS = { longest: Hourglass, busiestDay: Calendar, latestSignOff: Moon } satisfies Record<RecordRow["kind"], LucideIcon>;

const PINK = "bg-[rgba(244,114,182,0.16)] text-[#F9A8D4]";
const BLUE = "bg-[rgba(147,197,253,0.16)] text-[#93C5FD]";
const TINTS = { longest: PINK, busiestDay: PINK, latestSignOff: BLUE } satisfies Record<RecordRow["kind"], string>;

interface Sizes {
  gap: string;
  headline: string;
  row: string;
  /** The box of the icon, and the icon in it. */
  box: string;
  icon: number;
  label: string;
  value: string;
  detail: string;
}

/**
 * The page is RecapRecords of the design. The story takes a little less of each row, so that three rows fit under the headline
 * (UI §7.4) with a title of up to three lines whole; a longer one is cut there, which bounds the height of the three rows.
 * The post is the compact one: the name of the record and its number share a line, and the title is clamped to one.
 *
 * The cut stays in the story frame (Task 15). Its body is 506 px, 496 under a name of two lines in the identity row, and the worst
 * the view can make, a longest stream and a latest sign-off whose titles take three lines each, is 480: a fourth line is 19.5 px, so
 * a title of any length whole would not fit, and one more line on either row would not either. A title is whole up to about 43
 * full-width characters, since the date and the time before it take 12 of the 56 em that three lines of the row's 242 px hold.
 * (Measured in Chromium 156 and WebKit 27.)
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    gap: "gap-3", headline: "text-[28px]", row: "gap-3 px-4 py-3.5", box: "h-9 w-9 rounded-[12px]", icon: 20,
    label: "text-[12.5px]", value: "text-[24px]", detail: "line-clamp-3 text-[13px]",
  },
  story: {
    gap: "gap-3", headline: "text-[32px]", row: "gap-3 px-3.5 py-3", box: "h-9 w-9 rounded-[12px]", icon: 20,
    label: "text-[12.5px]", value: "text-[24px]", detail: "line-clamp-3 text-[13px]",
  },
  post: {
    gap: "gap-2", headline: "text-[24px] whitespace-nowrap", row: "gap-2.5 px-3 py-2.5", box: "h-7 w-7 rounded-[10px]", icon: 16,
    label: "text-[12px]", value: "text-[20px]", detail: "line-clamp-1 text-[12px]",
  },
};

/** 「看這一場」, or 「前往 Twitch 頻道」 for a Twitch stream: in a new tab, reaching 44 px with the padding that its negative margin takes back. */
function WatchLink({ link }: { link: NonNullable<RecordRow["link"]> }) {
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      className="-my-3 inline-flex flex-none items-center gap-[3px] py-3 pl-3 text-[13px] font-bold whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]"
    >
      {link.label}
      <ExternalLink size={13} strokeWidth={2.2} aria-hidden />
    </a>
  );
}

/** One record: its icon, its name, its number and when it was, and on the page the way to the stream it was. */
function Row({ row, mode }: { row: RecordRow; mode: CardMode }) {
  const sizes = SIZES[mode];
  const post = mode === "post";
  const Icon = ICONS[row.kind];
  const label = <p className={`${sizes.label} font-bold text-balance text-[#CBD5E1]`}>{row.title}</p>;
  const value = (
    <p className={`${sizes.value} leading-[1.25] font-black text-balance text-[#F8FAFC] tabular-nums`}>
      <NoBreakUnits text={row.value} />
    </p>
  );
  return (
    <div data-testid={`record-${row.kind}`} className={`flex items-start rounded-[22px] ${PANEL} ${sizes.row}`}>
      <span aria-hidden="true" className={`grid flex-none place-items-center ${sizes.box} ${TINTS[row.kind]}`}>
        <Icon size={sizes.icon} strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {post ? (
          <div className="flex items-baseline justify-between gap-2">
            {label}
            {value}
          </div>
        ) : (
          <>
            {/* No gap: the link's room to tap on its left (`pl-3`) is the space between them. At 320 px the line is 198 px and
                「前往 Twitch 頻道」 takes 128.8 of it, and an 8 px gap besides left 「最長的一場」 1.3 px short, broken in two. */}
            <div className="flex items-center justify-between">
              {label}
              {mode === "page" && row.link && <WatchLink link={row.link} />}
            </div>
            {value}
          </>
        )}
        {/* The title is the VTuber's own words, so it is not balanced (that would cut it in two); `text-pretty` keeps the last line from being a character or two.
            It is clamped, so it holds nothing but text, with its numbers held to their units by no-break spaces: the share image draws the 「…」 of a clamp only on such an element (glueUnits). */}
        <p title={row.detail} className={`${sizes.detail} leading-[1.5] text-pretty text-[#CBD5E1]`}>
          {glueUnits(row.detail)}
        </p>
      </div>
    </div>
  );
}

/**
 * The records (UI §6.5): the longest stream, the day with the most hours and the latest sign-off, as a row each. Each row stands
 * alone: the view leaves out the one that has no data, and the day that only repeats the longest stream.
 *
 * The page links each stream the record was set in, in a new tab, to its page, or for a Twitch stream, which has none, to the
 * channel, or to nothing when the channel has no Twitch page (Review Focus 3). The story and the post (UI §7.4) are the same rows
 * as plain text, the story with the title on up to three lines and the post with it clamped to one, and never a link.
 */
export function RecordsCard({ view, mode }: { view: RecordsView; mode: CardMode }) {
  const sizes = SIZES[mode];
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      <div className={`flex flex-col ${mode === "post" ? "gap-2" : "gap-3"}`}>
        {view.rows.map((row) => <Row key={row.kind} row={row} mode={mode} />)}
      </div>
    </div>
  );
}
