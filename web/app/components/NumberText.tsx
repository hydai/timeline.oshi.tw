import type { ReactNode } from "react";
import { heldRuns } from "./recap/NoBreakUnits";

/**
 * A number as the timeline writes one: its digits and the groups that follow them after a comma, a point, a colon or a slash, so that 「1,620」, 「11.6」,
 * 「20:04」 and 「12/17」 are one number each, in one run of Nunito. A mark at the end of a number is not part of it, and neither is one that no digit
 * follows: the comma of 「共 4 場,」 and the colon of 「比 3:」 are the words'.
 */
const NUMBER = /\d+(?:[,.:/]\d+)*/g;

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
 * What a line may not break inside, as [start, end) in order: the runs of `heldRuns`, each taken out to the edges of a number that it cuts. A pair's number is
 * digits and the groups after a comma, a point or a slash, and not after a colon, so that the pair of 「20:00 開台」 is the 「00 開」, which begins in the
 * middle of the clock time. Left so, the 「20:」 before it would be set apart from its 「00」; taken out, the run is 「20:00 開」, and the clock time is one
 * number in one run of Nunito, that no line breaks inside. Two runs that meet inside a number are one. `phrases` is `heldRuns`'s own: the runs of a note that is held
 * phrase by phrase are taken out to the edges of a number like any other.
 */
function runsOf(text: string, phrases: boolean): Array<[number, number]> {
  const numbers = [...text.matchAll(NUMBER)].map((match): [number, number] => [match.index, match.index + match[0].length]);
  const merged: Array<[number, number]> = [];
  for (const [held, heldEnd] of heldRuns(text, { phrases })) {
    const start = numbers.find(([from, to]) => from < held && held < to)?.[0] ?? held;
    const end = numbers.find(([from, to]) => from < heldEnd && heldEnd < to)?.[1] ?? heldEnd;
    const last = merged.at(-1);
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/**
 * Times and counts in the words of the timeline, 「已播 1 小時 33 分」 and 「今天 21:00 開台，還有 30 分」, set so that the numbers are Nunito's and each
 * one stays with its unit (site redesign §13.1). The digits are in `.tl-num`, Nunito 800, or with `big` in `.tl-num-big`, Nunito 900; the unit and
 * the words around them stay in the type of the page. What a line may not break inside is what `heldRuns` says, as the recap's `NoBreakUnits` holds it:
 * a number and its unit, 「33 分」, and the other pairs that it knows. Each is a `whitespace-pre` span with the plain space of the text inside it,
 * so that the text reads as it was written and holds no no-break space. It is `pre` and not `nowrap`, as in `NoBreakUnits`, which says why: WebKit
 * lays a nowrap span out as if it were narrower by the space inside it, so a line ran past its box.
 *
 * With `phrases`, a note of facts joined by middle dots, 「算到 11/30 · YouTube 1/1 起 · Twitch 10/1 起」, is held phrase by phrase, as `NoBreakUnits` holds one with its
 * own `phrases`: each phrase is one such span with its dot at the end of it, and a line breaks only at the plain space after a dot. A phrase does not wrap inside
 * itself, so one wider than its line runs past it. Without `phrases` the runs are the ones above.
 *
 * The text is one `span`, which has the `className` it is given, so that it is one item of a flex or a grid row, as a run of loose text and spans
 * would not be.
 */
export default function NumberText({ text, big = false, phrases = false, className }: { text: string; big?: boolean; phrases?: boolean; className?: string }) {
  const numberClass = big ? "tl-num-big" : "tl-num";
  const parts: ReactNode[] = [];
  let from = 0;
  for (const [start, end] of runsOf(text, phrases)) {
    if (start > from) parts.push(...setNumbers(text.slice(from, start), from, numberClass));
    parts.push(<span key={`held-${start}`} className="whitespace-pre">{setNumbers(text.slice(start, end), start, numberClass)}</span>);
    from = end;
  }
  if (from < text.length) parts.push(...setNumbers(text.slice(from), from, numberClass));
  return <span className={className}>{parts}</span>;
}
