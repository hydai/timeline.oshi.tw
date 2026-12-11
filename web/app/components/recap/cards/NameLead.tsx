import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import { HEADLINE } from "./headline";
import { nameTier } from "./nameWidth";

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
      <NoBreakUnits text={text} />
    </p>
  );
}
