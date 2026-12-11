"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type { LongestView } from "@/lib/recap/views/time";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PaletteAvatar } from "./PaletteAvatar";

interface Sizes {
  lead: string;
  /** The hours when they have three characters (「8.0」), four (「11.6」), and five or more, so that the number and its pill fit the 320 px that a frame has. */
  hours: readonly [string, string, string];
  unit: string;
  /**
   * The space between the parts of the card; how far the lead is drawn down to the number, which has room over its digits of its own, and how
   * far the number is held off the ticket, which the mockup does as well; and how far the pill is lifted from the bottom of the number to the
   * digits' own baseline.
   */
  gap: string;
  leadPull: string;
  numberGap: string;
  lift: string;
  /** The ticket: the room round the picture, the picture's height, the avatar that stands in for a thumbnail and the size of its initial. */
  inset: string;
  picture: string;
  avatar: string;
  initial: string;
  title: string;
  /** The title's clamp: two lines, and one in a post. */
  clamp: string;
  time: string;
  /** The tear's own height, where the punches and the dashes stand in it, and the stub's room, its words and its number. */
  tear: string;
  punch: string;
  dash: string;
  stub: string;
  stubText: string;
  no: string;
  star: number;
}

/**
 * Spec §12 sets the sizes, the mockup (month/05-longest) the rest: a lead at 18 px, the number at 132 px, which is the top of the range
 * (76 to 132), with 「小時」 at 24 px on its pill, and the ticket's own words at 12 to 16 px. A number of four characters (「11.6」, a
 * year's) and one of five (which a stream of 100 hours and more would make, and none does: the Worker leaves out those over 24) are smaller,
 * so that they and the pill still fit the 320 px of a frame. A screen under 360 px leaves the page's card less, 280 px at 320, where four
 * characters at 112 px and the pill ran 24 px past it and scrolled the card sideways: there the page sets four characters at 92 px. The
 * story is the page's card as it is, but for that: a frame is 360 px wide on any screen. A post has 450 px for the frame's own parts as well
 * as the card, so the same parts are smaller: the picture is 88 px, and the title has one line (spec §11).
 */
const SIZES: Record<CardMode, Sizes> = {
  page: {
    lead: "text-[18px]", hours: ["text-[132px]", "text-[112px] max-[359px]:text-[92px]", "text-[92px]"], unit: "text-[24px] px-4 py-1.5", gap: "gap-3", leadPull: "-mb-3", numberGap: "mb-3", lift: "mb-3.5",
    inset: "p-3 pb-0", picture: "h-[128px]", avatar: "-right-2 -bottom-6 h-[150px] w-[150px]", initial: "text-[64px]",
    title: "mt-2.5 text-[16px]", clamp: "line-clamp-2", time: "mt-1 text-[13px] leading-[18px]",
    tear: "h-6", punch: "top-0.5", dash: "top-[11px]", stub: "px-3.5 pb-3", stubText: "text-[14px]", no: "text-[12px]", star: 28,
  },
  story: {
    lead: "text-[18px]", hours: ["text-[132px]", "text-[112px]", "text-[92px]"], unit: "text-[24px] px-4 py-1.5", gap: "gap-3", leadPull: "-mb-3", numberGap: "mb-3", lift: "mb-3.5",
    inset: "p-3 pb-0", picture: "h-[128px]", avatar: "-right-2 -bottom-6 h-[150px] w-[150px]", initial: "text-[64px]",
    title: "mt-2.5 text-[16px]", clamp: "line-clamp-2", time: "mt-1 text-[13px] leading-[18px]",
    tear: "h-6", punch: "top-0.5", dash: "top-[11px]", stub: "px-3.5 pb-3", stubText: "text-[14px]", no: "text-[12px]", star: 28,
  },
  post: {
    lead: "text-[15px]", hours: ["text-[84px]", "text-[72px]", "text-[60px]"], unit: "text-[18px] px-3 py-1", gap: "gap-2", leadPull: "", numberGap: "", lift: "mb-2.5",
    inset: "p-2 pb-0", picture: "h-[88px]", avatar: "-right-1.5 -bottom-4 h-[104px] w-[104px]", initial: "text-[44px]",
    title: "mt-2 text-[14px]", clamp: "line-clamp-1", time: "mt-0.5 text-[12px] leading-[16px]",
    tear: "h-5", punch: "top-0", dash: "top-[9px]", stub: "px-3 pb-2.5", stubText: "text-[12px]", no: "text-[11px]", star: 22,
  },
};

/**
 * The ticket's picture, on a box of the palette's base: the stream's thumbnail, which a YouTube stream has, and for one with none, Twitch's
 * among them, the channel's avatar, a circle that the box cuts off at its corner as the mockup's does. A thumbnail that does not load gives
 * way to the avatar, and an avatar that does not either to the channel's initial, so the box never shows a broken image. The host of a
 * thumbnail may refuse a page that sends a referrer, so none is sent. A page loads it late; an image of the card is drawn from a stage off the
 * screen, where a late picture is never asked for, so it is asked for at once there.
 *
 * The avatar is the view's own (`view.avatar`), and not `ticket.picture.src`, which says only which of the two the ticket wants: the share panel
 * fetches the avatar itself and puts what it got in the view's `avatar`, as it does for the cover, since a picture of another host is not one that
 * an image of the card can be sure to draw.
 */
function Picture({ view, sizes, lazy }: { view: LongestView; sizes: Sizes; lazy: boolean }) {
  const { picture } = view.ticket;
  // The address that failed, not a flag: a card that is given another picture tries it.
  const [failed, setFailed] = useState<string | null>(null);
  const thumbnail = picture.kind === "thumbnail" && picture.src && picture.src !== failed ? picture.src : null;
  return (
    <div data-testid="longest-picture" aria-hidden="true" className={`relative overflow-hidden rounded-[10px] bg-recap-base ${sizes.picture}`}>
      {thumbnail ? (
        <img
          src={thumbnail}
          alt=""
          referrerPolicy="no-referrer"
          loading={lazy ? "lazy" : undefined}
          className="h-full w-full object-cover"
          onError={() => setFailed(thumbnail)}
        />
      ) : (
        <PaletteAvatar src={view.avatar} name={view.name} lazy={lazy} className={`absolute rounded-full ${sizes.avatar}`} initialSize={sizes.initial} />
      )}
    </div>
  );
}

/**
 * The longest stream (spec §7.6): the lead, the hours in the number font with 「小時」 on a tilted pill, and the stream as a ticket, white, with
 * its picture, its title in two lines at most, when it began and until when, a tear with a punch cut out of each side, and a stub numbered by
 * the day it began. On the page, and not in an image, there is the way to the stream under the ticket. A star of the palette's accent stands
 * where the mockup's does. What is only for the eye and out of the flow (the star, the tear's dash and its punches) lets a click through
 * (`pointer-events-none`), as a layer of the night's card does: it is positioned, so it paints over what is not, and the link is one of those.
 *
 * The title is the VTuber's own words: it breaks between any two characters like any text, balanced by `text-pretty`, and a run that cannot fit
 * its line breaks where it has to (`wrap-anywhere`), which is how a title that is one run with no space in it is held in the ticket (R25). It
 * is clamped, so it holds nothing but text, its numbers held to their units by no-break spaces: the share image draws the 「…」 of a clamp only on
 * such an element (glueUnits, Ruling R39), and the whole title is in `title`. The punches go past the ticket's sides, which the ticket cuts off.
 *
 * The colours are the palette's roles, through the surface's own tokens, so that a bright or a pastel palette reads as well as a vivid one;
 * a punch is the colour of the surface itself, and so it is a hole, whichever surface the frame lies on. Nothing on the card moves.
 */
export function LongestCard({ view, mode }: { view: LongestView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const { ticket } = view;
  const number = view.hours.length <= 3 ? sizes.hours[0] : view.hours.length === 4 ? sizes.hours[1] : sizes.hours[2];
  return (
    <div data-testid="longest" className={`relative flex flex-col text-surface-fg ${sizes.gap}`}>
      <p className={`${sizes.lead} ${sizes.leadPull} leading-[1.4] ${HEADLINE}`}><NoBreakUnits text={view.lead} /></p>
      <h2 aria-label={view.headline} className={`relative flex items-end gap-3 ${sizes.numberGap}`}>
        <span className={`recap-num ${number} leading-[0.92] tracking-[-0.04em] tabular-nums text-recap-ink`}>{view.hours}</span>
        <span className={`${sizes.unit} ${sizes.lift} -rotate-6 rounded-full bg-recap-base leading-[1.2] whitespace-nowrap text-recap-on-base`}>小時</span>
      </h2>
      <div data-testid="longest-ticket" className="relative overflow-hidden rounded-[18px] bg-white text-recap-ink">
        <div className={sizes.inset}>
          <Picture view={view} sizes={sizes} lazy={mode === "page"} />
        </div>
        <p title={ticket.title} className={`mx-3.5 ${sizes.title} ${sizes.clamp} leading-[1.4] text-pretty wrap-anywhere text-recap-ink`}>{glueUnits(ticket.title)}</p>
        {ticket.time !== "" && (
          <p className={`mx-3.5 ${sizes.time} text-balance text-recap-strong`}><NoBreakUnits text={ticket.time} /></p>
        )}
        <div data-testid="longest-tear" aria-hidden="true" className={`pointer-events-none relative ${sizes.tear}`}>
          <span className={`absolute inset-x-4 ${sizes.dash} border-t-2 border-dashed border-recap-soft`} />
          <span className={`absolute ${sizes.punch} -left-2.5 h-5 w-5 rounded-full bg-surface-bg`} />
          <span className={`absolute ${sizes.punch} -right-2.5 h-5 w-5 rounded-full bg-surface-bg`} />
        </div>
        <div className={`flex items-center justify-between gap-2 ${sizes.stub}`}>
          <span className={sizes.stubText}>入場券</span>
          {ticket.no !== "" && <span className={`recap-num-label ${sizes.no} tracking-[0.08em] whitespace-nowrap text-recap-strong`}>{ticket.no}</span>}
        </div>
      </div>
      {mode === "page" && ticket.link && (
        <a
          href={ticket.link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-3 inline-flex items-center gap-1 self-center py-3 text-[14px] leading-[1.5] whitespace-nowrap text-recap-strong hover:text-recap-ink"
        >
          {ticket.link.label}
          <ExternalLink size={14} strokeWidth={2.2} aria-hidden />
        </a>
      )}
      <Sparkle size={sizes.star} color="accent" className="pointer-events-none absolute top-[30px] right-[6px]" />
    </div>
  );
}
