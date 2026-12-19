import { Fragment, type ReactNode } from "react";
import { Clock } from "lucide-react";
import type { Sticker } from "@/lib/live-time";
import NumberText from "./NumberText";
import { PaletteAvatar } from "./recap/cards/PaletteAvatar";
import { nameUnits } from "./recap/cards/nameWidth";
import { Sparkle } from "./recap/Sparkle";

/** A name wider than this, in full-width characters (`nameUnits`), is set a size smaller. */
const STEPS_DOWN_ABOVE = 9;
/**
 * A name wider than this is set smaller still on a phone: its second line, which at 24 px takes 190 px for the longest name that is published, does not fit the
 * column of the name, which is 172 px at 360 and 187 at 375, so the name would take a third line, which the clamp cuts. It is 24 px from 390, where the column is 202.
 */
const STEPS_DOWN_FURTHER_ABOVE = 12;

/** The size of a name: 30 px, 38 from 640; 24 and 30 for a long one; and for the longest, 20 on the narrowest phones, 22 from 375, 24 from 390 and 30 from 640. */
function nameSize(name: string): string {
  const units = nameUnits(name);
  if (units > STEPS_DOWN_FURTHER_ABOVE) return "text-[20px] min-[375px]:text-[22px] min-[390px]:text-[24px] sm:text-[30px]";
  return units > STEPS_DOWN_ABOVE ? "text-[24px] sm:text-[30px]" : "text-[30px] sm:text-[38px]";
}

/**
 * A change of script with no space at it: a Han character or a kana on the one side and a Latin letter on the other, either way round, as in 「碧Fomira」. The
 * page keeps its Chinese and its Japanese whole (`keep-all`, on `.tl-type`), which sees no place to break there, so a name that runs from one script into the
 * other with no space is one run, and only `overflow-wrap` breaks it, wherever its line runs out.
 */
export const SCRIPT_CHANGE = /(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])(?=\p{Script=Latin})|(?<=\p{Script=Latin})(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u;

/** The text with a `<wbr>` at each change of script that has no space at it (SCRIPT_CHANGE). A `<wbr>` holds no character, so the text is what it was. */
function breakAtScripts(text: string): ReactNode[] {
  return text.split(SCRIPT_CHANGE).flatMap((piece, at) => (at === 0 ? [piece] : [<wbr key={at} />, piece]));
}

/**
 * The name, with the 「 · 」 or the 「 / 」 that stands between its parts held to the part before it, so that a line ends with the mark and the next begins with a
 * part. Left alone, a line breaks at the space before the mark and the next begins with the mark, 「· 第二段」. The mark and the space before it are in a
 * `whitespace-pre` span, as a number is held to its unit.
 *
 * With `scriptBreaks`, a line may also break where the rest of the name changes script with no space (SCRIPT_CHANGE): 「碧Fomira」 before its 「F」, where
 * `overflow-wrap` would break the run wherever its line ran out. A held part has no such place, since it does not break at all. The cards of the recaps' hub ask
 * for it, whose names are 13 px in a third of a phone; the name card here does not, and its name is as it was.
 */
export function HeldName({ name, scriptBreaks = false }: { name: string; scriptBreaks?: boolean }) {
  return name.split(/(\S+ [·・/])(?= )/).map((piece, index) => {
    if (index % 2 === 1) return <span key={index} className="whitespace-pre">{piece}</span>;
    return scriptBreaks ? <Fragment key={index}>{breakAtScripts(piece)}</Fragment> : piece;
  });
}

/**
 * The name card at the head of a VTuber's page (site redesign §9.1). On the left is the holo card: the VTuber's picture in a frame of the fixed gradient, tilted 4
 * degrees to the left, with a block of their base 7 px behind it, the month they debuted at its foot, and two stars beside it, one in their accent and one in
 * gold. On the right is the column of the name: the name itself, which is the page's heading, with the channel's own title under it, then their group, then the
 * sticker of the status of their stream.
 *
 * The month of the debut is in the archive's index, which is read beside the snapshot and may come after it. Until it has come, the place of its words is held at the
 * foot of the frame (`debutPending`): a block in the colour of the page's lines, as high as the words that will stand there, which a screen reader skips. So the frame
 * is not a line taller when the month is written. A VTuber who has no debut month loses the place when the index has answered, as the row of tiles under the card
 * loses its third.
 *
 * The name is 30 px, 38 from 640, and steps down to 24 and 30 when it is a long one, and further on a phone for the longest (nameSize). It is in the VTuber's ink
 * (`--tl-fg`, which is their light in dark), balanced, and at most two lines, which the longest name takes at 360 px. A word that cannot fit its line is broken
 * rather than left to run out of the column.
 * The clamp cuts at the bottom of the second line, which is 1.15 times the size of the type, and in Huninn the tail of a g or a j runs 0.011 em below that, and that of
 * a p, a q or a y 0.006 em. So the name has 0.06 em of room under its lines, inside the clamp, which its margin takes back so that nothing after the name moves. The
 * room is less than where the ink of a third line begins (0.111 em down, for 「, the nearest in the subset), so a name that takes three lines is cut as it was, with
 * none of the third showing.
 * The channel's title is left out when it says what the name does, as it does when no recap names the VTuber. The card is above the fold, so its picture is not
 * asked for late.
 *
 * The block, the stars and the dot of the sticker are decoration. The holo card is not a control: nothing on it takes a click.
 */
export default function NameCard({ name, channelTitle, avatar, group, debutMonth, debutPending, sticker }: {
  name: string;
  /** The channel's own name on its platform, which the page keeps when it shows the VTuber by the name of their recap. */
  channelTitle?: string;
  avatar: string | null;
  group: string | null;
  /** The month of the debut, as "YYYY-MM", when the archive knows it. */
  debutMonth?: string;
  /**
   * True while the archive's index, which has the month of the debut, has not answered: the line's place is held, so that the frame is not a line taller when the
   * month comes. It does nothing when `debutMonth` is given.
   */
  debutPending?: boolean;
  sticker: Sticker | null;
}) {
  const title = channelTitle && channelTitle !== name ? channelTitle : null;
  return (
    <div className="relative min-h-[176px]">
      <div className="absolute left-1 top-1 w-[124px] -rotate-4">
        <span aria-hidden="true" className="absolute inset-[7px_-7px_-7px_7px] rounded-[18px] bg-recap-base" />
        <div className="tl-holo relative rounded-[18px] p-1.5">
          <PaletteAvatar src={avatar} name={name} lazy={false} className="h-32 w-28 rounded-xl" initialSize="text-[44px]" />
          {debutMonth && (
            <p className="tl-num pt-[5px] pr-[3px] text-right text-[11px] leading-none text-recap-ink">{debutMonth.replace("-", ".")} 出道</p>
          )}
          {!debutMonth && debutPending && (
            <p aria-hidden="true" className="pt-[5px] pr-[3px]"><span className="ml-auto block h-[11px] w-16 rounded-[3px] bg-[var(--tl-line)]" /></p>
          )}
        </div>
      </div>
      <Sparkle size={20} color="accent" className="absolute left-32 top-0" />
      <Sparkle size={14} color="gold" className="absolute left-[134px] top-[148px]" />
      <div className="ml-[156px] min-w-0 pt-3.5 pb-2">
        <h1 className={`${nameSize(name)} line-clamp-2 wrap-anywhere pb-[0.06em] -mb-[0.06em] leading-[1.15] text-balance text-[var(--tl-fg)]`}><HeldName name={name} /></h1>
        {title && <p className="mt-1 line-clamp-2 wrap-anywhere text-[12px] leading-snug text-[var(--tl-muted)]">{title}</p>}
        {group && (
          <p className="mt-2 flex">
            <span className="rounded-full border-[1.5px] border-[var(--tl-line)] bg-[var(--tl-card)] px-2.5 py-[3px] text-[13px] leading-snug text-[var(--tl-muted)]">{group}</span>
          </p>
        )}
        {sticker && (
          <p className="mt-3.5 flex">
            <span className="flex -rotate-3 items-center gap-1.5 rounded-full bg-recap-base px-[13px] py-1.5 text-[15px] leading-tight text-balance text-recap-on-base">
              {sticker.tone === "live"
                ? <span aria-hidden="true" className="h-[7px] w-[7px] flex-none rounded-full bg-current" />
                : <Clock size={14} strokeWidth={2.2} aria-hidden="true" className="flex-none" />}
              <NumberText text={sticker.text} />
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
