"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import type { MilestoneMedal, MilestonesView } from "@/lib/recap/views/content";
import { popDelays, useMotionPhase } from "../motion";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { Medal } from "./Medal";
import { NameLead, type NameLeadSizes } from "./NameLead";
import { nameTier, widthEm } from "./nameWidth";

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  headline: string;
  /** How many medals the row draws (spec §8.6, §11), and their size for one, two and three of them. */
  most: number;
  medal: readonly [number, number, number];
  /** The room over the row, and between its columns for two medals and for three. */
  rowAt: string;
  gap: readonly [string, string];
  /** The room between a medal and its caption, and a caption's line height. */
  captionAt: string;
  leading: string;
  /** The room over the box, and the box's padding. */
  boxAt: string;
  box: string;
  /** The sticker yellow's star over the row's right end, and the white one by the first medal's ribbons. */
  stars: { yellow: number; yellowAt: string; white: number; whiteAt: string };
  /** The page's alone: the links, the list of the medals past the row, and the note on what was counted. */
  page: boolean;
  /** For a name beyond the longest that is published (nameTier), where the mode needs room for it: the room over the row and over the box. */
  beyond?: { rowAt: string; boxAt: string };
}

/**
 * The page is the mockup (year/11-milestones): a lead at 18 px, the headline at 34 px, and the row 24 px under it, its medals 150 px for one, 140 for
 * two and 100 for three. Two stand in columns 16 px apart, which sets them where the mockup's are at 390 px (their middles 103.5 and 286.5 px
 * across, against its 104 and 286), and three in columns 8 px apart. A caption is 12 px under its medal; the box is 48 px under the row or the list,
 * padded 14 px at the sides and 10 at the top and bottom, and the note 10 px under the box. The yellow star of 22 px stands over the row's right end,
 * 6 px in, and the white one of 12 px by the first medal's ribbons, 4 px past it. The story is the page's card but for the links, the list and the
 * note, and the steps for a narrow page (NARROW_MEDAL, NARROW_DAY). A post (spec §11) has two medals of 110 px, 12 px under big words of 30 px
 * (the least of §12's 30 to 40 px), each caption one line 6 px under its medal, and the box 12 px under them, padded 12 px and 8; its stars are 16 and
 * 10 px.
 *
 * A post's caption has half the body less the gap between the columns, 156 px, or the whole 320 for one medal (oneLine). Of the fixtures' captions,
 * 「當天開了週年台」 and 「出道當天的直播」 keep 14 px, 「〈【雜談】週二晚間閒聊〉」 12 px, 「4/2 是 timeline 上的第 300 場」 steps to 11 px and
 * 「11/24 是 timeline 上的第 500 場」 to 10, all whole. A threshold of hours says its day in a post's words (MilestoneMedal's `postSentence`), without
 * 「在 timeline 上」, which the box under the row says: its whole words, 「6/1 在 timeline 上累計到 1,000 小時」, are 165 px at 10 px and were cut there
 * into another number, and 「6/1 累計到 1,000 小時」 is 143 px at 14 px and keeps it. The widest, a count of four digits on a day of two digits and two,
 * 「12/28 累計到 1,000 小時」, is 161 px at 14 px and steps to 13 (149 px).
 *
 * A post's frame gives a name beyond the longest that is published a second line, which leaves the body 328.7 px where a published name leaves it
 * 346.2: so the row and the box come 6 px closer to what is over them for such a name in a post (`beyond`), as the rhythm card's clock and panel do,
 * and nothing is smaller. The least room the card leaves is then a post's for a year with no anniversary and no debut, whose big words are a
 * threshold's sentence on two lines: 7.9 px for 汐月ミナ, 9.3 for the longest name that is published, and 3.8 for a name beyond it, which without the
 * closer room is 8.2 px over. A post of the fixtures' three years leaves 38.5 px at the least, a story 32.8, and the page at 390 px is 513.9 px tall
 * at the most. (Measured in Chromium 151.)
 */
const PAGE: Sizes = {
  lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
  headline: "text-[34px]",
  most: 3,
  medal: [150, 140, 100],
  rowAt: "mt-6",
  gap: ["gap-x-4", "gap-x-2"],
  captionAt: "mt-3",
  leading: "leading-[1.5]",
  boxAt: "mt-12",
  box: "px-3.5 py-2.5",
  stars: { yellow: 22, yellowAt: "-top-[23px] right-[6px]", white: 12, whiteAt: "bottom-0 left-[calc(100%+4px)]" },
  page: true,
};

const SIZES: Record<CardMode, Sizes> = {
  page: PAGE,
  story: { ...PAGE, page: false },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" },
    headline: "text-[30px]",
    most: 2,
    medal: [110, 110, 110],
    rowAt: "mt-3",
    gap: ["gap-x-2", "gap-x-2"],
    captionAt: "mt-1.5",
    leading: "leading-[1.4]",
    boxAt: "mt-3",
    box: "px-3 py-2",
    stars: { yellow: 16, yellowAt: "-top-[16px] right-[6px]", white: 10, whiteAt: "bottom-0 left-[calc(100%+3px)]" },
    page: false,
    beyond: { rowAt: "mt-1.5", boxAt: "mt-1.5" },
  },
};

/**
 * The medals' sizes on a page under 360 px, which is 280 px across at 320: three of 88 px in columns of 88 with their gaps of 8, and two of 120 px in
 * columns of 132. A sentence there takes up to four lines (「4/2 是」「timeline」「上的第」「300 場」), none cut, and 「1,000」 is 69.4 px of a face of 76.
 */
const NARROW_MEDAL = [150, 120, 88] as const;

/**
 * The size of the first medal's day, and of it on a page under 360 px in a row of three. 「當天開了週年台」 and 「出道當天的直播」 have no place to
 * break, and keep their words whole (`break-keep`): 98 px at 14 px is past a column of 88 at 320 and of 94.7 at 340, where 84 px at 12 fits. A row of two
 * has 132 px for it there, and a story or a post is the same 360 px image on any screen, so they keep 14 px.
 */
const DAY = "text-[14px]";
const NARROW_DAY = "text-[12px]";

const COLUMNS = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3"] as const;

/** A share image's body (ShareFrame: 360 px less its sides of 20), which a post's row takes, and the room between its two columns (`gap-x-2`). */
const IMAGE_BODY_PX = 320;
const POST_GAP_PX = 8;
/** A post's caption is one line, from its page size down to this (spec §12: an image's least) where it does not fit, and cut there. */
const CAPTION_FLOOR_PX = 10;
const CAPTION_SIZE: Readonly<Record<number, string>> = {
  14: "text-[14px]", 13: "text-[13px]", 12: "text-[12px]", 11: "text-[11px]", 10: "text-[10px]",
};

/** The page under 360 px, as Tailwind's `max-[359px]:` has it, which the other cards step their sizes down for. */
const NARROW_PAGE = "(width < 359px)";

function subscribeToWidth(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(NARROW_PAGE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const isNarrowPage = () => typeof window.matchMedia === "function" && window.matchMedia(NARROW_PAGE).matches;

/**
 * Whether the page is under 360 px. A medal's size is a number that every part of it is worked out from (Medal), which a class cannot change under a
 * width, so the card asks the browser, and follows it when the window changes. The server, which has no width, draws the full sizes.
 */
function useNarrowPage(): boolean {
  return useSyncExternalStore(subscribeToWidth, isNarrowPage, () => false);
}

/**
 * The size of a post's caption (spec §11, decision 4): the largest from `from` down to CAPTION_FLOOR_PX at which the caption fits `room` on one line, by
 * Huninn's advances (widthEm), and the floor, cut, where none does.
 */
function oneLine(text: string, from: number, room: number): { px: number; cut: boolean } {
  for (let px = from; px >= CAPTION_FLOOR_PX; px -= 1) if (widthEm(text) * px <= room) return { px, cut: false };
  return { px: CAPTION_FLOOR_PX, cut: true };
}

/** A link of the page to a stream, in a new tab, that reaches 44 px with the padding that its negative margin takes back (UI §13). */
function StreamAnchor({ link, children }: { link: NonNullable<MilestoneMedal["link"]>; children: ReactNode }) {
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" title={link.label} className="-my-3 block py-3 hover:opacity-80">
      {children}
    </a>
  );
}

/**
 * The caption under a medal: under the first, what its day held and its stream's title, and under each of the others its dated sentence. On the page a
 * caption with a link is that link. A post's caption is one line: the first medal's day, or its title when it has none, or the sentence in a post's
 * words (`postSentence`), which a threshold of hours says without 「在 timeline 上」.
 */
function Caption({ medal, first, mode, sizes, room, align, daySize }: {
  medal: MilestoneMedal; first: boolean; mode: CardMode; sizes: Sizes; room: number; align: string; daySize: string;
}) {
  const look = `${sizes.captionAt} ${align}`;
  if (mode === "post") {
    const text = first ? (medal.day ?? medal.title) : medal.postSentence;
    if (text === null) return null;
    const title = first && medal.day === null;
    const { px, cut } = oneLine(text, title ? 12 : 14, room);
    const colour = title ? "text-recap-soft" : "";
    return (
      <div data-testid="milestone-caption" className={look}>
        {cut ? (
          <p title={text} className={`${CAPTION_SIZE[px]} ${sizes.leading} line-clamp-1 text-pretty wrap-anywhere ${colour}`}>{glueUnits(text)}</p>
        ) : (
          <p className={`${CAPTION_SIZE[px]} ${sizes.leading} whitespace-nowrap ${colour}`}>{title ? glueUnits(text) : <NoBreakUnits text={text} />}</p>
        )}
      </div>
    );
  }
  const lines = first ? (
    medal.day === null && medal.title === null ? null : (
      <>
        {medal.day !== null && <p className={`${daySize} ${sizes.leading} text-balance break-keep`}>{medal.day}</p>}
        {medal.title !== null && (
          // The title is the VTuber's own words: it breaks between any two characters, kept from a last line of a character or two (`text-pretty`), and it
          // is cut to two lines, so it is nothing but text, its numbers held to their units by no-break spaces (glueUnits).
          <p title={medal.title} className={`text-[12px] ${sizes.leading} line-clamp-2 text-pretty wrap-anywhere text-recap-soft`}>{glueUnits(medal.title)}</p>
        )}
      </>
    )
  ) : (
    <p className={`text-[14px] ${sizes.leading} text-balance break-keep`}><NoBreakUnits text={medal.sentence} /></p>
  );
  if (lines === null) return null;
  return (
    <div data-testid="milestone-caption" className={look}>
      {sizes.page && medal.link ? <StreamAnchor link={medal.link}>{lines}</StreamAnchor> : lines}
    </div>
  );
}

/**
 * The year's milestones (spec §8.6): a lead that says when and who, the headline, which is the sentence of the milestone that heads the card (the
 * anniversary, the debut, the most sessions crossed, then the most hours), and a row of medals, one a milestone, the head first and the others by date
 * (the view's order). A row has three at most (§11): the page lists the others under it, each its sentence, a link to its stream where it has one; a
 * story keeps the first three and a post the first two. A medal is the month's (Medal), with its number and unit on its face (「3」「週年」,
 * 「500」「場」, and 「出道」 alone), its ring the sticker yellow and the line in turn, and its ribbons the accent and the sticker yellow; on the page
 * each pops once the card comes into view, 80 ms after the one before (popDelays), and a share image draws them still. Under the first medal is what
 * its day held (「當天開了週年台」) and its stream's title, which a threshold heading the card has alone and a milestone with no stream has neither;
 * under each of the others, its dated sentence. On the page a caption with a stream is a link to it, whose `title` says what it opens. Under the
 * row is the lifetime box, ink on the palette's light, its lead in strong; and under that, on the page alone, the note on what was counted.
 *
 * The lead carries the VTuber's name (NameLead), and it and the headline break as a headline does (HEADLINE); a caption keeps its words whole
 * (`break-keep`), but for a stream's title, the VTuber's own words, which breaks anywhere and is cut to two lines. The colours are the palette's roles,
 * through the surface's tokens. The title and the note are in the mockup's muted colour, a step down from the white of the rest, which the deep surface
 * has no token for: they are the palette's soft, the role nearest that colour in lightness, and soft is 9.77:1 or more on deep over every palette (a
 * sweep of the hues and chromas of the main colour, which are all that the two roles are made from). The medals are pictures, hidden from a screen
 * reader, which has the heading and the captions.
 */
export function MilestonesCard({ view, mode }: { view: MilestonesView; mode: CardMode }) {
  const [ref, phase] = useMotionPhase<HTMLDivElement>(mode === "page");
  const narrow = useNarrowPage();
  const sizes = SIZES[mode];
  const row = view.medals.slice(0, sizes.most);
  const rest = sizes.page ? view.medals.slice(sizes.most) : [];
  const count = row.length;
  const size = (mode === "page" && narrow ? NARROW_MEDAL : sizes.medal)[count - 1]!;
  const daySize = mode === "page" && narrow && count === 3 ? NARROW_DAY : DAY;
  const delays = popDelays(count);
  const room = count === 1 ? IMAGE_BODY_PX : (IMAGE_BODY_PX - POST_GAP_PX) / 2;
  const align = count === 1 ? "text-center" : "text-left";
  const beyond = nameTier(view.name) === "beyond" ? sizes.beyond : undefined;
  const rowAt = beyond?.rowAt ?? sizes.rowAt;
  const boxAt = beyond?.boxAt ?? sizes.boxAt;
  const { lifetime } = view;
  return (
    <div ref={ref} data-testid="milestones" data-motion={phase} className="relative flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="milestones-lead" />
      <h2 className={`${sizes.headline} leading-[1.25] ${HEADLINE}`}><NoBreakUnits text={view.headline} /></h2>
      <div data-testid="medal-row" data-count={count} className={`relative grid ${COLUMNS[count]} ${count > 1 ? sizes.gap[count - 2] : ""} ${rowAt}`}>
        <Sparkle size={sizes.stars.yellow} color="yellow" className={`absolute ${sizes.stars.yellowAt}`} />
        {row.map((medal, index) => (
          <div key={medal.sentence} data-testid="milestone" className="flex min-w-0 flex-col">
            <div aria-hidden="true" className="relative self-center">
              <Medal
                above={medal.medal.above}
                value={medal.medal.value}
                below={medal.medal.below}
                ring={index % 2 === 0 ? "yellow" : "line"}
                ribbon={index % 2 === 0 ? "accent" : "yellow"}
                size={size}
                className="recap-pop"
                delay={delays[index]}
              />
              {index === 0 && <Sparkle size={sizes.stars.white} color="white" className={`absolute ${sizes.stars.whiteAt}`} />}
            </div>
            <Caption medal={medal} first={index === 0} mode={mode} sizes={sizes} room={room} align={align} daySize={daySize} />
          </div>
        ))}
      </div>
      {rest.length > 0 && (
        <ul data-testid="milestone-list" className="mt-6 flex flex-col gap-6">
          {rest.map((medal) => (
            <li key={medal.sentence} className={`text-[14px] ${sizes.leading} text-balance break-keep`}>
              {medal.link ? (
                <StreamAnchor link={medal.link}><NoBreakUnits text={medal.sentence} /></StreamAnchor>
              ) : (
                <NoBreakUnits text={medal.sentence} />
              )}
            </li>
          ))}
        </ul>
      )}
      {lifetime !== null && (
        <div data-testid="lifetime-box" className={`${boxAt} rounded-[14px] bg-recap-light text-recap-ink ${sizes.box}`}>
          <p className="text-[12px] leading-[1.5] text-balance break-keep text-recap-strong">{lifetime.lead}</p>
          <p className="recap-num-label mt-0.5 text-[22px] leading-[1.25] text-balance break-keep"><NoBreakUnits text={lifetime.value} /></p>
        </div>
      )}
      {sizes.page && lifetime !== null && (
        <p data-testid="lifetime-note" className="mt-2.5 text-[12px] leading-[1.5] text-balance break-keep text-recap-soft">
          <NoBreakUnits text={lifetime.note} />
        </p>
      )}
    </div>
  );
}
