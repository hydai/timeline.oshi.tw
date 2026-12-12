"use client";

import { Fragment } from "react";
import type { BadgeFace, BadgeItem, BadgesView } from "@/lib/recap/views/labels";
import { popDelays, useMotionPhase } from "../motion";
import { glueUnits, NO_BREAK_SPACE, NoBreakUnits } from "../NoBreakUnits";
import { Sparkle } from "../Sparkle";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { NameLead, type NameLeadSizes } from "./NameLead";
import { widthEm } from "./nameWidth";

interface Sizes {
  /** The lead (NameLead): its size for a name of up to 7 full-width characters and for a wider one, and its lines for a name beyond the longest. */
  lead: NameLeadSizes;
  headline: string;
  /** The sticker yellow's star by the headline's right end, in px. */
  star: number;
  /** The room over the grid, between its rows, and between a badge and its name. */
  gridAt: string;
  rowGap: string;
  nameAt: string;
  /** The least size of the card's text (spec §12): 11 px on the page, 10 px in an image, where a pixel is three of the picture. */
  floor: number;
  /** The page's alone: the steps under 359 px, the list of what each badge was for under a row of four, and the link. */
  page: boolean;
  /** A post's alone (spec §11): the names alone, whatever the count, each one line. */
  post: boolean;
}

/**
 * The page is the mockup (year/13-badges): a lead at 18 px, the headline at 34 px, the sticker yellow's star of 24 px by its right end, and the grid 20 px
 * under it, its rows 14 px apart and its columns 8 px apart; a name is 8 px under its badge and what it was for 2 px under the name. Under a row of four,
 * 32 px down, the list has a name and its sentence to a line, at 13 px and 12, the names in a column of their own 12 px from the sentences, and the
 * lines 6 px apart: eight are 192 px where a name over its sentence took 396. The link is 32 px under the grid or the list. The story is the page's
 * card but for the steps under 359 px, the list and the link. A post (spec §11) has big words of 30 px (the least of §12's 30 to 40 px), the star
 * at 16 px, and the badges 12 px under them with their names alone, 6 px under each badge, the rows 10 px apart.
 *
 * Measured in Chromium (Task 10): the six badges of the year are a card of 434 px on a page of 390, 381 in a story (155 px to spare) and 285 in a post
 * (61). Eleven kinds of badge make three rows of four at the most, and a post's names are a line each, so a post of three rows is as tall whatever its
 * badges are: 329.1 px with a short name and 327.7 with a long one, 17.1 and 18.5 px to spare, and 1 px with a name beyond the longest published (its
 * body 17.5 px shorter). The page of eight is 559 px and the page of ten 704, which scrolls a little even at 390 by 844; at the UI's 390 by 660 a page
 * of seven or more scrolls, for the list that it must have.
 */
const PAGE: Sizes = {
  lead: { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" },
  headline: "text-[34px]",
  star: 24,
  gridAt: "mt-5",
  rowGap: "gap-y-3.5",
  nameAt: "mt-2",
  floor: 11,
  page: true,
  post: false,
};

const SIZES: Record<CardMode, Sizes> = {
  page: PAGE,
  story: { ...PAGE, floor: 10, page: false },
  post: {
    lead: { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" },
    headline: "text-[30px]",
    star: 16,
    gridAt: "mt-3",
    rowGap: "gap-y-2.5",
    nameAt: "mt-1.5",
    floor: 10,
    page: false,
    post: true,
  },
};

/** How wide a column of a grid is, in px: `width` across, less the gaps between `columns` columns `gap` px apart. */
const columnOf = (width: number, columns: number, gap: number): number => (width - gap * (columns - 1)) / columns;

/**
 * What a row of three and a row of four are drawn with (spec §8.8).
 *
 * A badge of a row of three is 76 px, and its face is 64 px inside its ring of 6; a badge of a row of four is 56 px, its face 44 px. A face has the number
 * over its unit, or a word alone, and every number of a card is set at one size, the size at which its longest number fits its face, as the platform
 * legend's two hours move together (Task 7); so is every word. The mockup's 24 px number has three characters at the most: 「1,000」 is 64.1 px at 24 px
 * (Nunito's digits are 0.6 em and its comma 0.27), past the 64 px face, and 53.4 at 20 px, so a card with a number of four or five characters sets its
 * numbers at 20 px; a row of four sets them at 18 px and at 13 (34.7 px), and 「雙平台」, 54 px at 18 px, at 13 (39 px). A number of six characters, which
 * no rule reaches yet, is 17 px and 11 px. The unit is 11 px under the number, and 10 px in an image of a row of four.
 *
 * A name and a sentence break between their words (HEADLINE) and step down a pixel at a time, from their size to the least the mode has, only as far as the
 * widest run of them that a line cannot break needs for it to fit its column, where the column is narrowest: on a page of 359 px (319 across), on a page
 * under that at 320 (280 across, where a row of four is 4 px apart: `narrowGap`), and in an image (320 across). An image is 360 px wide whatever the screen,
 * so nothing of it asks how wide the screen is.
 */
interface Grid {
  columns: string;
  gap: string;
  narrowGap: string;
  badge: string;
  /** The face's numbers, for a longest of up to three characters, of four or five, and of more. */
  value: readonly [number, number, number];
  /** The face's words, for a longest of up to two characters and of three. */
  word: readonly [number, number];
  /** The unit under the number, on the page and in an image. */
  unit: { page: number; image: number };
  /** The size a name is set at, and a sentence: the sentences are a row of three's alone. */
  name: number;
  description: number;
  /** A column where it is narrowest, in px: a page of 359 px, a page under it at 320 px, and an image. */
  room: { page: number; narrow: number; image: number };
}

const GRIDS: Record<BadgesView["columns"], Grid> = {
  3: {
    columns: "grid-cols-3", gap: "gap-x-2", narrowGap: "", badge: "h-[76px] w-[76px]",
    value: [24, 20, 17], word: [18, 18], unit: { page: 11, image: 11 }, name: 15, description: 12,
    room: { page: columnOf(319, 3, 8), narrow: columnOf(280, 3, 8), image: columnOf(320, 3, 8) },
  },
  4: {
    columns: "grid-cols-4", gap: "gap-x-2", narrowGap: "max-[359px]:gap-x-1", badge: "h-[56px] w-[56px]",
    value: [18, 13, 11], word: [18, 13], unit: { page: 11, image: 10 }, name: 13, description: 12,
    room: { page: columnOf(319, 4, 8), narrow: columnOf(280, 4, 4), image: columnOf(320, 4, 8) },
  },
};

/** The sizes of the card's text as classes, which Tailwind must find written out whole: on any screen, and on a page under 359 px. */
const TEXT_SIZE: Readonly<Record<number, string>> = {
  24: "text-[24px]", 20: "text-[20px]", 18: "text-[18px]", 17: "text-[17px]", 15: "text-[15px]", 14: "text-[14px]", 13: "text-[13px]",
  12: "text-[12px]", 11: "text-[11px]", 10: "text-[10px]",
};
const NARROW_TEXT_SIZE: Readonly<Record<number, string>> = {
  15: "max-[359px]:text-[15px]", 14: "max-[359px]:text-[14px]", 13: "max-[359px]:text-[13px]", 12: "max-[359px]:text-[12px]", 11: "max-[359px]:text-[11px]",
};

/** The rings in turn (spec §8.8): the sticker yellow, the palette's accent, its light and its soft. */
const RINGS = ["border-[#FDE68A]", "border-recap-accent", "border-recap-light", "border-recap-soft"] as const;

/** The largest size from `from` down to `floor`, a pixel at a time, at which `em` em fits `room` px, and the floor where none does. */
function fit(em: number, from: number, floor: number, room: number): number {
  let px = from;
  while (px > floor && em * px > room) px -= 1;
  return px;
}

/**
 * Where a badge's sentence may break besides its spaces: right after the 「週年」 of an anniversary, 「8/20 出道 10 週年那天有開台」, where its two phrases
 * meet and `break-keep` sees no break. At 320 px a 10th anniversary's 「10 週年那天有開台」 is wider than its 88 px column even at the 11 px floor, and
 * `wrap-anywhere` broke it anywhere, which left 「台」 alone. The sentence is sized by the runs of its phrases (widestRun), so the widest of an
 * anniversary's is 「那天有開台」, and it is the size of its neighbours.
 */
const AFTER_ANNIVERSARY = /(?<=\d 週年)(?=\p{Script=Han})/u;

/**
 * The widest run of `text` that a line cannot break, in em of Huninn (widthEm): the text between its spaces and its places to break (AFTER_ANNIVERSARY),
 * a number held to its unit at its space as the card holds it (glueUnits), and the CJK between two of them whole, as `break-keep` keeps it.
 */
function widestRun(text: string): number {
  const runs = text.split(AFTER_ANNIVERSARY).flatMap((phrase) => glueUnits(phrase, { joiner: "" }).split(" "));
  return Math.max(...runs.map((run) => widthEm(run.replaceAll(NO_BREAK_SPACE, " "))));
}

/** A badge's sentence: its phrases (AFTER_ANNIVERSARY), with a place to break between them, and each phrase's numbers held to their units. */
function Sentence({ text }: { text: string }) {
  return text.split(AFTER_ANNIVERSARY).map((phrase, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      <NoBreakUnits text={phrase} />
    </Fragment>
  ));
}

/** The classes that size a name or a sentence of the grid: the size at which its widest run fits its column, and the page's step under 359 px. */
function sizeInColumn(text: string, from: number, sizes: Sizes, grid: Grid): string {
  const widest = widestRun(text);
  if (!sizes.page) return TEXT_SIZE[fit(widest, from, sizes.floor, grid.room.image)]!;
  const full = fit(widest, from, sizes.floor, grid.room.page);
  const narrow = fit(widest, from, sizes.floor, grid.room.narrow);
  return narrow === full ? TEXT_SIZE[full]! : `${TEXT_SIZE[full]} ${NARROW_TEXT_SIZE[narrow]}`;
}

/** The sizes of the card's faces: every number at the size its longest fits its face at, and every word likewise. */
function faceSizes(items: BadgeItem[], grid: Grid, sizes: Sizes): { value: number; word: number; unit: number } {
  const longest = (part: (face: BadgeFace) => string | null) => Math.max(0, ...items.map(({ face }) => [...(part(face) ?? "")].length));
  const digits = longest((face) => face.value);
  return {
    value: grid.value[digits <= 3 ? 0 : digits <= 5 ? 1 : 2],
    word: grid.word[longest((face) => face.word) <= 2 ? 0 : 1],
    unit: sizes.page ? grid.unit.page : grid.unit.image,
  };
}

/**
 * A badge (spec §8.8): round, its ring in its turn of the four, and its light face, in ink, with the number in the numbers' font and the palette's strong
 * over its unit, or a word alone. It pops (`recap-pop`) `delay` ms after its card comes into view. The face says what the name under it says, so it says
 * nothing to a screen reader.
 */
function Face({ face, ring, badge, sizes, delay }: {
  face: BadgeFace; ring: number; badge: string; sizes: { value: number; word: number; unit: number }; delay: number | undefined;
}) {
  return (
    <span
      data-testid="badge-face"
      aria-hidden="true"
      className={`recap-pop grid ${badge} flex-none place-items-center rounded-full border-[6px] ${RINGS[ring % RINGS.length]} bg-recap-light text-center text-recap-ink`}
      style={{ animationDelay: delay === undefined ? undefined : `${delay}ms` }}
    >
      {face.word === null ? (
        <span className="block">
          <span data-testid="badge-value" className={`recap-num block ${TEXT_SIZE[sizes.value]} leading-none text-recap-strong`}>{face.value}</span>
          <span data-testid="badge-unit" className={`block ${TEXT_SIZE[sizes.unit]} leading-[14px]`}>{face.unit}</span>
        </span>
      ) : (
        <span data-testid="badge-word" className={`block ${TEXT_SIZE[sizes.word]} leading-[1.2] whitespace-nowrap`}>{face.word}</span>
      )}
    </span>
  );
}

/**
 * A badge's name: under its badge, broken between its words as a headline is (HEADLINE). A post's is one line, stepped down from its size to the 10 px of
 * an image until it fits its column, as a milestone's caption is in a post (Task 8), and cut there with 「…」 where it does not, the whole name in
 * `title`; a cut line is nothing but text, its numbers held to their units in the text itself (glueUnits).
 */
function Name({ text, sizes, grid }: { text: string; sizes: Sizes; grid: Grid }) {
  if (sizes.post) {
    const width = widthEm(text);
    const px = fit(width, grid.name, sizes.floor, grid.room.image);
    return width * px > grid.room.image ? (
      <p data-testid="badge-name" title={text} className={`${sizes.nameAt} ${TEXT_SIZE[px]} leading-[1.35] line-clamp-1 text-pretty wrap-anywhere`}>
        {glueUnits(text)}
      </p>
    ) : (
      <p data-testid="badge-name" className={`${sizes.nameAt} ${TEXT_SIZE[px]} leading-[1.35] whitespace-nowrap`}>
        <NoBreakUnits text={text} />
      </p>
    );
  }
  return (
    <p data-testid="badge-name" className={`${sizes.nameAt} ${sizeInColumn(text, grid.name, sizes, grid)} leading-[1.35] ${HEADLINE}`}>
      <NoBreakUnits text={text} />
    </p>
  );
}

/**
 * The year's badges (spec §8.8, §17.8): a lead that says when and who, the headline that says how many (「拿到 6 個成就」), the sticker yellow's star by
 * it, and the badges in a grid, in the document's order. Up to six are 76 px, three to a row, each with its name and, under that, what it was for; seven
 * or more are 56 px, four to a row, with their names alone, and the page lists each name and what it was for under the grid, a term and its definition,
 * which a screen reader is given in place of the grid. A story is the page's card but for that list and the link, and a post has the names alone,
 * whatever the count (§11). The rings turn through the sticker yellow, the accent, the light and the soft; on the page each badge pops once the card
 * comes into view, 80 ms after the one before (popDelays), and a share image draws them still. The page links its last sentence to how each badge is
 * earned.
 *
 * The lead carries the VTuber's name (NameLead), and it and the headline break as a headline does (HEADLINE). The star stands at the headline's top, 20 px
 * in from its right end, where the mockup has it 8 px higher: there it would touch the end of the lead of a long name, which runs to the end of its line.
 * The colours are the palette's roles, through the surface's tokens: the names and the sentences are in the base surface's own colour (onBase, 4.5:1 or
 * more on the base by the palette's checks), and a face's ink and strong are 7:1 or more on its light.
 */
export function BadgesCard({ view, mode }: { view: BadgesView; mode: CardMode }) {
  const [ref, phase] = useMotionPhase<HTMLDivElement>(mode === "page");
  const sizes = SIZES[mode];
  const grid = GRIDS[view.columns];
  const faces = faceSizes(view.items, grid, sizes);
  const delays = popDelays(view.items.length);
  const described = view.described && !sizes.post;
  const listed = sizes.page && !view.described;
  return (
    <div ref={ref} data-testid="badges" data-motion={phase} className="relative flex flex-col text-surface-fg">
      <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="badges-lead" />
      <div className="relative">
        <h2 className={`${sizes.headline} leading-[1.25] ${HEADLINE}`}><NoBreakUnits text={view.headline} /></h2>
        <Sparkle size={sizes.star} color="yellow" className="absolute top-0 right-5" />
      </div>
      <ul
        data-testid="badge-grid"
        data-columns={view.columns}
        aria-hidden={listed || undefined}
        className={`grid ${grid.columns} ${grid.gap} ${sizes.page ? grid.narrowGap : ""} ${sizes.rowGap} ${sizes.gridAt}`}
      >
        {view.items.map((item, index) => (
          <li key={item.id} data-testid="badge" className="flex min-w-0 flex-col items-center text-center">
            <Face face={item.face} ring={index} badge={grid.badge} sizes={faces} delay={delays[index]} />
            <Name text={item.name} sizes={sizes} grid={grid} />
            {described && (
              <p data-testid="badge-description" className={`mt-0.5 ${sizeInColumn(item.description, grid.description, sizes, grid)} leading-[1.4] ${HEADLINE}`}>
                <Sentence text={item.description} />
              </p>
            )}
          </li>
        ))}
      </ul>
      {listed && (
        <dl data-testid="badge-list" className="mt-8 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5">
          {view.items.map((item) => (
            <Fragment key={item.id}>
              <dt className="text-[13px] leading-[1.4] text-balance break-keep"><NoBreakUnits text={item.name} /></dt>
              <dd className="text-[12px] leading-[1.4] text-balance break-keep"><Sentence text={item.description} /></dd>
            </Fragment>
          ))}
        </dl>
      )}
      {sizes.page && (
        <p className="mt-8 text-center text-[13px] leading-[1.55] text-balance break-keep">
          <a href={view.aboutHref} className="-my-4 py-4 underline hover:opacity-80">{view.footer}</a>
        </p>
      )}
    </div>
  );
}
