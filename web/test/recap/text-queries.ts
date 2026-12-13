// The text queries the card tests share. `getByText` reads only the text nodes of one element, so a string that NoBreakUnits has
// cut into spans (「晚上 10 點播最多」, 「22:00–23:00：102 小時」) is never found whole by it; these read the text of an element and
// everything inside it.
import { screen, within } from "@testing-library/react";

/**
 * What a reader takes `glueUnits` to have written: a no-break space is a space, and a word joiner (U+2060: between the two characters of
 * 「小時」 and 「週年」, and between a Chinese numeral and its unit, 「一場」 and the 「十二月」 of a title) is nothing. A query for the view's own words
 * finds them either way.
 */
const spaced = (text: string | null): string => (text ?? "").replaceAll("\u00a0", " ").replaceAll("\u2060", "");

/**
 * The innermost element whose whole text is `text`, in `scope` or on the whole screen: for a string that NoBreakUnits has cut into spans, which
 * getByText cannot find whole, and for a title that `glueUnits` has written, whose joiners getByText does not take for white space. A no-break
 * space of `glueUnits` counts as the plain space of the view's own string, and its word joiners count as nothing.
 */
export function byWholeText(text: string, scope?: HTMLElement): HTMLElement {
  return (scope ? within(scope) : screen).getByText(
    (_, element) => element !== null && spaced(element.textContent) === text && ![...element.children].some((child) => spaced(child.textContent) === text),
  );
}

/**
 * Every piece of text a render shows, one per text node. A `<wbr>` between two text nodes, a place to break that a card writes, does not end a
 * piece: the text on both sides of it is one, as a reader sees it.
 */
export function textsOf(container: HTMLElement): string[] {
  const pieces: string[] = [];
  let last: Node | null = null;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const before = node.previousSibling;
    if (last !== null && before?.nodeName === "WBR" && before.previousSibling === last) pieces[pieces.length - 1] += node.textContent ?? "";
    else pieces.push(node.textContent ?? "");
    last = node;
  }
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

/**
 * The text right before each place to break (`<wbr>`) that `element` holds, in order: what each line that breaks there may end with. An address
 * that breaks after its slashes has the slash at the end of each.
 */
export function textBeforeBreaks(element: Element): string[] {
  return [...element.querySelectorAll("wbr")].map((mark) => mark.previousSibling?.textContent ?? "");
}

/**
 * Each place to break (`<wbr>`) that `element` holds, as the text right before it and the run right after it that a span holds whole (NoBreakUnits), or
 * null where no such span is right after it. A lead that holds the VTuber's name has its place to break right before the name: 「，」 and the name.
 */
export function breaksBeforeHeld(element: Element): Array<[before: string, held: string | null]> {
  return [...element.querySelectorAll("wbr")].map((mark) => {
    const next = mark.nextSibling;
    return [mark.previousSibling?.textContent ?? "", next instanceof HTMLElement && next.matches("span.whitespace-pre") ? next.textContent : null];
  });
}
