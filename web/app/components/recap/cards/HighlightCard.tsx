"use client";

import { ExternalLink } from "lucide-react";
import type { HighlightView } from "@/lib/recap/views/highlight";
import { useMotionPhase } from "../motion";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { Medal } from "./Medal";
import { heldName } from "./nameWidth";
import { StreamPicture } from "./StreamPicture";

interface Sizes {
  lead: string;
  /** The space between the lead, the medal and the stream. */
  gap: string;
  /** The medal's size for a number of up to three characters, and for a longer one (「1,000」), which needs a wider face to keep to spec §12's 76 px. */
  medal: readonly [number, number];
  /** The stream's panel: the room round what it holds, the picture and the size of the channel's initial in it, and the words. */
  panel: string;
  picture: string;
  avatar: string;
  initial: string;
  began: string;
  title: string;
  /** The title's clamp: two lines, and one in a post. */
  clamp: string;
  /** The two stars: the accent one beside the medal's upper left, and the white one by its lower right, with where each stands. */
  stars: readonly [number, number];
  starAt: readonly [string, string];
}

/**
 * Spec §12 sets the sizes, the mockup (month/08-milestone) the rest: a lead at 18 px (the mockup's 20 is over it), the medal at 230 px with the
 * words of its own sizes (Medal), and the stream's words at 12 and 16 px. A number of four characters or more (a thousand sessions, 2,000
 * hours) gets a wider medal, so that its number is still 76 px or more where it fits. The story is the page's card as it is. A post has 450 px
 * for the frame's own parts as well as the card, so the same parts are smaller: the medal 150 px, the stream's picture and its title on one line
 * (spec §11).
 *
 * The stream's picture is 16:9 or a little wider, in whole pixels: YouTube's hqdefault.jpg is 4:3 with its 16:9 picture between a black bar over it
 * and one under it, each an eighth of the height, and `object-cover` into such a box crops them away. A box a little taller (`aspect-video`, 47.25 px
 * at 84 px wide) left a hair of the bar at its edge in an exported image.
 */
const PAGE: Sizes = {
  lead: "text-[18px]", gap: "gap-3", medal: [230, 250], panel: "gap-3 p-3", picture: "h-[46px] w-[84px]", avatar: "top-1 left-[23px] h-[38px] w-[38px]", initial: "text-[20px]",
  began: "text-[12px] leading-4", title: "mt-0.5 text-[16px]", clamp: "line-clamp-2", stars: [22, 16],
  starAt: ["top-1 -left-[34px]", "top-[170px] left-[calc(100%+16px)]"],
};

/**
 * A page under 360 px is 280 px across at 320, and the stars beside the medal, 34 px to its left and 16 px past its right, ran 5 and 3 px past the card's
 * sides there, and 15 and 13 px by a medal of 250 px. The page draws them in its corners' room there, the medal being round: 14 px to its left, and 2 px
 * inside its right. A story is 360 px wide whatever the screen, and keeps the places of the page at 360.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { ...PAGE, starAt: ["top-1 -left-[34px] max-[359px]:-left-[14px]", "top-[170px] left-[calc(100%+16px)] max-[359px]:left-[calc(100%-2px)]"] },
  story: PAGE,
  post: {
    lead: "text-[15px]", gap: "gap-2", medal: [150, 164], panel: "gap-2.5 p-2", picture: "h-[35px] w-[64px]", avatar: "top-1 left-[18px] h-[27px] w-[27px]", initial: "text-[13px]",
    began: "text-[11px] leading-[14px]", title: "mt-0.5 text-[14px]", clamp: "line-clamp-1", stars: [18, 12],
    starAt: ["top-0 -left-[26px]", "top-[112px] left-[calc(100%+10px)]"],
  },
};

/**
 * The highlight (spec §7.9): the lead that says what day it was and whose milestone it is, the medal with what it is on it, and the stream of that
 * day in a white panel with its picture, when it began and its title in two lines at most. A debut or an anniversary of a day with no stream has
 * no panel. On the page, and not in an image, there is the way to the stream under the panel.
 *
 * The medal pops once when the card comes into view (spec §10): the card's root holds the ref that watches it and the phase in `data-motion`, and
 * a share frame draws its own copy of the card, with its own `still` phase, outside this one's subtree, since a pending card hides
 * every `.recap-pop` below it. What is only for the eye and out of the flow (the stars, the medal's ribbons) lets a click through
 * (`pointer-events-none`): it is positioned, so it paints over what is not, and the link is one of those.
 *
 * The lead carries the VTuber's name and breaks by the headline's rule, at the spaces of the copy and after its 「，」, and for a run that cannot
 * fit its line, where it cannot. It holds the name whole, as a NameLead does (NoBreakUnits' `whole`), for each name that heldName says: where the
 * name does not fit on the line, the whole of it goes to the next, after the 「，」 before it, where NoBreakUnits writes a `<wbr>`. Without it WebKit
 * does not break between a 「，」 and the held name. The two crossed lines put the name right after a 「是」 or a 「讓」, and have no `<wbr>` there: under
 * `keep-all` neither engine breaks between it and the name, so the line holds the two together, and the name goes to the next line only when the
 * two do not fit on one, where `overflow-wrap: anywhere` breaks (a 280 px line at 18 px, in Chromium 156 and WebKit 27.2). A held name wider than
 * the line less one character still moves there and leaves the 「是」 or the 「讓」 alone on its line (a name of 15 full-width characters does, with a
 * `<wbr>` or without); while the name is held whole, nothing avoids that. A run that cannot fit its line is cut outside the name. Each line of the
 * lead is a line of its own. The stream's title is the VTuber's own words: it breaks between any two characters like any text, kept from a last
 * line of a character or two by `text-pretty` (as far as a browser manages), and a run that cannot fit its line breaks where it has to. It is
 * clamped, so it holds nothing but text, its numbers held to their units by no-break spaces: the share image draws the 「…」 of a clamp only on such
 * an element (glueUnits), and the whole title is in `title`.
 *
 * The colours are the palette's roles, through the surface's own tokens, and the sticker yellow of the medal's ring: on a base that is yellow (a
 * bright palette's) the ring is a paler yellow than its ground, and the stars are the accent and white, which a base of any palette shows.
 */
export function HighlightCard({ view, mode }: { view: HighlightView; mode: CardMode }) {
  const [ref, phase] = useMotionPhase<HTMLDivElement>(mode === "page");
  const sizes = SIZES[mode];
  const { stream, medal } = view;
  const size = sizes.medal[(medal.value?.length ?? 0) > 3 ? 1 : 0];
  const whole = heldName(view.name);
  return (
    <div ref={ref} data-testid="highlight" data-motion={phase} className={`relative flex flex-col text-surface-fg ${sizes.gap}`}>
      <p data-testid="highlight-lead" className={`${sizes.lead} leading-[1.4] ${HEADLINE}`}>
        {view.lead.map((line) => (
          <span key={line} className="block"><NoBreakUnits text={line} whole={whole} /></span>
        ))}
      </p>
      <div className="relative self-center">
        <h2 aria-label={view.headline}>
          <Medal above={medal.above} value={medal.value} below={medal.below} ring="yellow" ribbon="accent" size={size} className="recap-pop" />
        </h2>
        <Sparkle size={sizes.stars[0]} color="accent" className={`pointer-events-none absolute ${sizes.starAt[0]}`} />
        <Sparkle size={sizes.stars[1]} color="white" className={`pointer-events-none absolute ${sizes.starAt[1]}`} />
      </div>
      {stream && (
        <div data-testid="highlight-stream" className={`flex items-center rounded-[14px] bg-white text-recap-ink ${sizes.panel}`}>
          <StreamPicture
            thumbnail={stream.picture.kind === "thumbnail" ? stream.picture.src : null}
            avatar={view.avatar}
            name={view.name}
            lazy={mode === "page"}
            testId="highlight-picture"
            className={`relative shrink-0 overflow-hidden rounded-[8px] bg-recap-base ${sizes.picture}`}
            avatarClassName={sizes.avatar}
            initialSize={sizes.initial}
          />
          <div className="min-w-0 flex-1">
            {stream.began !== "" && <p className={`${sizes.began} text-balance text-recap-strong`}><NoBreakUnits text={stream.began} /></p>}
            <p title={stream.title} className={`${sizes.title} ${sizes.clamp} leading-[1.4] text-pretty wrap-anywhere`}>{glueUnits(stream.title)}</p>
          </div>
        </div>
      )}
      {mode === "page" && stream?.link && (
        <a
          href={stream.link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-3 inline-flex items-center gap-1 self-center py-3 text-[14px] leading-[1.5] whitespace-nowrap text-surface-fg underline underline-offset-4 hover:opacity-80"
        >
          {stream.link.label}
          <ExternalLink size={14} strokeWidth={2.2} className="shrink-0" aria-hidden />
        </a>
      )}
    </div>
  );
}
