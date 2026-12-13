import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { HEADLINE } from "./headline";
import { heldName, nameTier } from "./nameWidth";

/**
 * What a card sets its lead in, in one mode: the size for a name of up to 7 full-width characters (`full`) and for a wider one (`long`), which
 * nameTier tells apart, and the lines that the lead of a name beyond the longest that is published is cut to (`clamp`).
 */
export interface NameLeadSizes {
  full: string;
  long: string;
  clamp: string;
}

interface NameLeadProps {
  /** The lead, which carries the name: 「2026 年，汐月ミナ最常在」. */
  text: string;
  /** The name that the lead carries, whose width (nameTier) sets the lead's size and whether it is cut. */
  name: string;
  /** The card's sizes for the mode. */
  sizes: NameLeadSizes;
  /** The card's own classes for the lead, such as the room around it. */
  className?: string;
  testid?: string;
}

/**
 * The lead of a card that carries the VTuber's name, set as every lead is (1.4 line height, and broken as a headline is: HEADLINE) in the size
 * that the name's width gives it. The lead is whole for every name that is published, up to the longest, with its numbers held to their
 * units (NoBreakUnits). A name beyond that cuts it to the card's clamp, with the whole lead in `title`; the cut lead is nothing but text, since an
 * image draws the 「…」 of a clamp only on an element with no element inside it, so its numbers are held to their units in the text itself
 * (glueUnits).
 *
 * A line never breaks inside the name (NoBreakUnits' `whole`): where the name does not fit on the line, the whole of it goes to the next. On real
 * data a name with a separator dot broke at its dot in the archetype card's story, one half of the name on each line. A name of two spellings,
 * 「愛海ヒソラ / Manaumi Hisora」, is two names, each held whole, and breaks after its slash: held as one, the longest name that is published would
 * take a line of its own at 320 px, and leave 「最常在」 alone on a third. The name is held in a span that does not wrap, as a number's pair is, and
 * not in an inline block, which would add a place to break after the name, before the 「的」 or the 「最常在」 that `break-keep` keeps with it.
 *
 * A line may break right before the name, after the 「，」: NoBreakUnits writes a `<wbr>` there. Under `keep-all` WebKit does not break between the
 * 「，」 and a span that does not wrap, so it kept the name on the line of the 「，」 and broke the words after it, 「2026 年，<name>的直播型態」 over
 * 「是」 in the archetype card at 360 px and 「…<name>最常」 over 「在」 in the rhythm card at 320 px, where Chromium breaks after the 「，」:
 * 「2026 年，」 over 「<name>…」. With the `<wbr>` WebKit draws the lines that Chromium does.
 *
 * Which name the lead holds is heldName's to say. A name beyond the longest is not held: it would go to a line that the clamp cuts away, and a
 * post's lead of one line would show no name at all. Nor is a name with a spelling wider than the narrowest line that a lead is set on: a span that
 * does not wrap would run out of the card. The leads that carry the name with one size for every name and no clamp, the totals card's and a month's
 * stamp card's and highlight's, hold it by the same rule (TotalsCard, StampsCard, HighlightCard).
 *
 * A card whose lead carries the name has the name in its view beside the lead (RhythmView's `name`), keeps a NameLeadSizes for each mode in its
 * SIZES, and passes its own classes for the room around the lead; what it does for a name beyond the longest elsewhere on the card is its own
 * too. It measures NAME_22 and NAME_BEYOND in each mode in a browser, as the rhythm card did (Task 4):
 *
 *   <NameLead text={view.lead} name={view.name} sizes={sizes.lead} testid="rhythm-lead" />
 */
export function NameLead({ text, name, sizes, className, testid }: NameLeadProps) {
  const tier = nameTier(name);
  const look = `${sizes[tier === "full" ? "full" : "long"]} leading-[1.4] ${HEADLINE}${className === undefined ? "" : ` ${className}`}`;
  return tier === "beyond" ? (
    <p data-testid={testid} title={text} className={`${look} ${sizes.clamp}`}>
      {glueUnits(text)}
    </p>
  ) : (
    <p data-testid={testid} className={look}>
      <NoBreakUnits text={text} whole={heldName(name)} />
    </p>
  );
}
