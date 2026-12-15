import type { ReactNode } from "react";
import { heldRuns } from "./recap/NoBreakUnits";

/**
 * A number as the timeline writes one: its digits, and what a clock time, a thousands group or a decimal puts inside it: the colon of 「20:04」, the
 * comma of 「1,620」 and the point of 「11.6」. A slash is not one of them, so 「12/17」 is two numbers with the slash between them.
 */
const NUMBER = /\d[\d,.:]*/g;

/** `piece`, which begins at `offset` in the text, with each number of it in a span of `numberClass` and the words between them as they are. */
function setNumbers(piece: string, offset: number, numberClass: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of piece.matchAll(NUMBER)) {
    if (match.index > from) parts.push(piece.slice(from, match.index));
    parts.push(<span key={offset + match.index} className={numberClass}>{match[0]}</span>);
    from = match.index + match[0].length;
  }
  if (from < piece.length) parts.push(piece.slice(from));
  return parts;
}

/**
 * Times and counts in the words of the timeline, 「已播 1 小時 33 分」 and 「今天 21:00 開台，還有 30 分」, set so that the numbers are Nunito's and each
 * one stays with its unit (site redesign §13.1). The digits are in `.tl-num`, Nunito 800, or with `big` in `.tl-num-big`, Nunito 900; the unit and
 * the words around them stay in the type of the page. What a line may not break inside is what `heldRuns` says, as the recap's `NoBreakUnits` holds it:
 * a number and its unit, 「33 分」, and the other pairs that it knows. Each is a `whitespace-pre` span with the plain space of the text inside it,
 * so that the text reads as it was written and holds no no-break space. It is `pre` and not `nowrap`, as in `NoBreakUnits`, which says why: WebKit
 * lays a nowrap span out as if it were narrower by the space inside it, so a line ran past its box.
 *
 * The text is one `span`, which has the `className` it is given, so that it is one item of a flex or a grid row, as a run of loose text and spans
 * would not be. A pair may begin in the middle of a number: the 「00」 of 「21:00 開台」 is held to its 「開」, and the 「21:」 before it is not. That reads
 * and breaks as one number does, since a line does not break between a colon and the digit after it.
 */
export default function NumberText({ text, big = false, className }: { text: string; big?: boolean; className?: string }) {
  const numberClass = big ? "tl-num-big" : "tl-num";
  const parts: ReactNode[] = [];
  let from = 0;
  for (const [start, end] of heldRuns(text)) {
    if (start > from) parts.push(...setNumbers(text.slice(from, start), from, numberClass));
    parts.push(<span key={`held-${start}`} className="whitespace-pre">{setNumbers(text.slice(start, end), start, numberClass)}</span>);
    from = end;
  }
  if (from < text.length) parts.push(...setNumbers(text.slice(from), from, numberClass));
  return <span className={className}>{parts}</span>;
}
