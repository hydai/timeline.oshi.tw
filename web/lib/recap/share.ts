// What the share images say that the card does not already say for itself (UI §7), kept apart from the views so that the link
// preview (built on the server) and the share panel (drawn in the browser) put the same words on the same image.
// Client-safe: no node module comes in here.
import type { SummaryView } from "./views/labels";

/**
 * How each of the summary's boxes reads as a pill of the landscape image (decision 11). The key is the box's label, which is
 * what the summary view calls it; a box the view does not have gives no pill.
 */
const PILL_OF_BOX = new Map<string, (value: string) => string>([
  ["場直播", (value) => `${value} 場`],
  ["天有開台", (value) => `${value} 天`],
  ["小時的最長一場", (value) => `最長 ${value} 小時`],
]);

/**
 * The pills of the summary's landscape image: 「182 場」 「168 天」 「最長 11.6 小時」 and the archetype's name, each left out when the
 * view has no value for it. The numbers are the card's own, read from its boxes and written the way the card writes them. A month
 * gives its longest stream a sentence of its own instead of a box, and has no archetype, so its landscape has two pills.
 */
export function landscapePills(view: SummaryView): string[] {
  const pills = view.boxes.flatMap((box) => {
    const pill = PILL_OF_BOX.get(box.label)?.(box.value);
    return pill === undefined ? [] : [pill];
  });
  return view.archetype ? [...pills, view.archetype] : pills;
}
