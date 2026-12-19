import type { CSSProperties } from "react";
import type { ChannelPalettes } from "@/lib/channel-looks";
import type { HubSection } from "@/lib/recap/entries";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import { ownPalette } from "./look";
import { HeldName, SCRIPT_CHANGE } from "./NameCard";
import { HOLOGRAPHIC_FRAME } from "./recap/cards/holographic";
import { PaletteAvatar } from "./recap/cards/PaletteAvatar";
import { paletteVars } from "./recap/surfaces";

/**
 * How many of the page's columns a shelf spans, by how many VTubers it has: a column for each, up to a row, which is three on a phone and five from 640 px. The
 * first is for a shelf of one, the last for five and more. Each is written out whole, since Tailwind builds no class from a template.
 */
const SHELF_SPAN = ["col-span-1", "col-span-2", "col-span-3", "col-span-3 sm:col-span-4", "col-span-3 sm:col-span-5"];
/** The columns of a shelf's own grid of cards, in the same order: as many as the shelf spans, so that its cards stand on the page's columns. */
const SHELF_COLUMNS = ["grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-3 sm:grid-cols-4", "grid-cols-3 sm:grid-cols-5"];
/** A shelf's heading, and the line after its company's name; a shelf of one VTuber adds a class to each under 350 px (see the note on the heading below). */
const SHELF_HEADING = "mt-4 ml-0.5 flex items-center gap-2.5 self-end";
const SHELF_RULE = "h-[1.5px] min-w-0 flex-1 bg-[var(--tl-line)]";

/** The name on a card: 13 px in the VTuber's ink, in up to three lines, balanced, and underlined under a pointer. */
const CARD_NAME =
  "line-clamp-3 min-h-[34px] flex-1 px-[3px] pt-1.5 pb-px text-[13px] leading-[1.3] text-balance wrap-anywhere text-recap-ink group-hover:underline";

/**
 * Whether a name is one run: no space in it, and no change of script (SCRIPT_CHANGE). Under the page's `keep-all` such a name, when it is wider than its line, has
 * no place to break, and `overflow-wrap` broke it wherever the line ran out, often with one character left alone on the next line. With `word-break: normal` a name
 * of Chinese or Japanese may break between any two of its characters, so that `text-balance` splits it evenly; a Latin word is as it was.
 */
function isOneRun(name: string): boolean {
  return !/\s/.test(name) && !SCRIPT_CHANGE.test(name);
}

/**
 * The VTubers of the recaps' hub as cards on the shelves of their companies (hub redesign §5.6 to §5.8). The page is a grid of three columns, five from 640 px, and a
 * shelf spans as many of them as it has VTubers, up to a row. The shelves go on in their order, and one that does not fit what is left of a row starts the next one and
 * leaves the rest of it empty: no shelf is moved up into a gap, so the order that is seen is the order that a key and a screen reader go through. A shelf takes two rows
 * of the page's grid, its heading's and its cards', as a subgrid of rows, so that the headings of a row sit together at its foot and the cards under them start on one
 * line, however many lines a company's name takes. The page's rows are 14 px apart, which is the room between a heading and its cards; a heading has 16 px over it, so
 * 30 px stand between a row of cards and the next heading, and between the filter panel and the first one. The cards of a shelf are a grid of their own, of as many
 * columns as the shelf spans and with the page's 14 px between them, so they stand on the page's columns with no subgrid of columns. Every current browser has
 * subgrid; in one that had none, a shelf's rows would be its own, and the headings of a row would no longer share a line.
 *
 * A shelf is headed by its company in an `h2`, so that a screen reader can go from one company to the next: 「個人勢」 for the VTubers who have none, and 「其他」 for
 * those that the snapshot does not list. The name is the rail's sticker, which may take a second line on a narrow shelf (`.tl-sticker-wrap`). There a Chinese name
 * breaks between any two of its characters, and not only where the page's `keep-all` lets it, which is nowhere inside a run with no space, so that its balance splits
 * it evenly, two characters over two and not three over one. A Latin name breaks between its words, and a word that has no room even so breaks anywhere rather than run
 * into the next shelf. A line after it runs on to the end of the shelf, as decoration, and gives all its room up to the name when the name needs it. Under 350 px a shelf of
 * one VTuber is a single narrow column, and there the 10 px gap before the line stays when the line has shrunk to nothing, which left a name of two Latin words too little
 * room for its first, so that it broke inside the word. That shelf drops the gap and the line there (`max-[350px]:gap-0` and `max-[350px]:hidden`), so that the sticker has
 * their room and the name wraps at its space. The sticker is rotated, so its corner then reaches about 1 px into the 14 px gutter, which is accepted. A shelf of two or more
 * keeps both. Without a snapshot nobody's company is known, and the one shelf there is has no heading. Its cards take the second row all the same: the first row is
 * empty and has no height, but the 14 px between the rows stays, so the cards stand 28 px under the filter panel, about where a first heading stands (30 px), and not
 * 14 px under it, close against the panel.
 *
 * A card is a recap's cover made small, in the VTuber's own colours: the frame of the cover's gradient round their picture and their name, and a plate of their base
 * 5 px behind it, to the right and down. A VTuber that the build has no palette for, one published after it, is in the recap's default pink, which their own recap
 * shows them in without one, and not in the timeline's grey, which would make the card the page's and not a recap's. The card is one plain <a>, named by the name; the
 * picture and the plate are decoration. The link's box takes the plate in, so that the page's ring round a focused card goes round all of it, and the link has the card's
 * corners (`rounded-[14px]`): the ring is an outline, which follows the border radius, so it is round as the card is and not square, and the link has no background and no
 * overflow, so nothing is clipped. A cell of a shelf is a row of flex that the link fills, and the frame fills the link, so the cards of a row are as tall as the tallest of
 * them. The link is no wider than its cell (`min-w-0`), where a flex item is as wide as the widest run in it, so that a card keeps to its column whatever its name holds. A
 * card does not tilt, and nothing on it moves.
 *
 * The name is 13 px in the VTuber's ink, in up to three lines, which the longest name that is published takes on a phone; a longer one is cut there, and its title
 * has it whole. It is balanced, and the 「 · 」 or 「 / 」 between its parts stays at the end of a line (HeldName). The part that is held to the mark does not break:
 * on the narrowest phones it can be wider than its line, and the clamp cuts it at the name's edge, mark and all. The page keeps its Chinese and its Japanese whole
 * (`keep-all`), which sees no place to break inside a run that has no space. So a line may also break where the rest of a name changes script with no space, from Han or
 * kana to Latin letters or back (HeldName's `scriptBreaks`), and a name that is one run, with no space and no change of script, breaks between any two of its Chinese or
 * Japanese characters (isOneRun), so that its balance splits it evenly. A word that has no room even so breaks anywhere. A pointer over the card underlines the name.
 * The pictures are asked for as they come near the screen.
 */
export default function RecapHubShelves({ sections, palettes }: { sections: HubSection[]; palettes: ChannelPalettes }) {
  return (
    <div className="grid grid-cols-3 gap-x-3.5 gap-y-3.5 pt-3.5 pb-12 sm:grid-cols-5">
      {sections.map(({ heading, channels }) => {
        const size = Math.min(channels.length, SHELF_SPAN.length) - 1;
        // A shelf of one VTuber, whose heading gives up its gap and its line under 350 px (see the note on the heading above).
        const lone = size === 0;
        return (
          // A shelf is known by its heading: a company heads one shelf only, and the one shelf of a hub that has no snapshot has none.
          <section key={heading ?? ""} className={`row-span-2 grid grid-rows-subgrid ${SHELF_SPAN[size]!}`}>
            {heading !== null && (
              <h2 className={lone ? `${SHELF_HEADING} max-[350px]:gap-0` : SHELF_HEADING}>
                <span className="tl-sticker tl-sticker-wrap min-w-0 text-balance wrap-anywhere">{heading}</span>
                <span aria-hidden="true" className={lone ? `${SHELF_RULE} max-[350px]:hidden` : SHELF_RULE} />
              </h2>
            )}
            {/* The second row, even with no heading over it (see the note on a hub without a snapshot above). */}
            <ul className={`row-start-2 grid ${SHELF_COLUMNS[size]!} gap-x-3.5 gap-y-5`}>
              {channels.map((channel) => (
                <li key={channel.channelId} className="flex">
                  <a
                    href={channel.href}
                    className="group relative flex min-w-0 flex-1 flex-col rounded-[14px] pr-[5px] pb-[5px]"
                    style={paletteVars(ownPalette(palettes, channel.channelId) ?? DEFAULT_PALETTE) as CSSProperties}
                  >
                    <span aria-hidden="true" className="absolute inset-[5px_0_0_5px] rounded-[14px] bg-recap-base" />
                    <div className={`relative flex flex-1 flex-col rounded-[14px] p-[5px] ${HOLOGRAPHIC_FRAME}`}>
                      <PaletteAvatar src={channel.avatar} name={channel.displayName} lazy className="aspect-[214/252] w-full rounded-[9px]" initialSize="text-[36px]" />
                      <span title={channel.displayName} className={isOneRun(channel.displayName) ? `${CARD_NAME} [word-break:normal]` : CARD_NAME}>
                        <HeldName name={channel.displayName} scriptBreaks />
                      </span>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
