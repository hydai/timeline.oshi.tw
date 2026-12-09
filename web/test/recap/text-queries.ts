// The text queries the card tests share. `getByText` reads only the text nodes of one element, so a string that NoBreakUnits has
// cut into spans (「晚上 10 點播最多」, 「22:00–23:00：102 小時」) is never found whole by it; these read the text of an element and
// everything inside it.
import { screen } from "@testing-library/react";

/** A no-break space is a space to a reader and to a query: `glueUnits` writes one where a number meets its unit. */
const spaced = (text: string | null): string => (text ?? "").replaceAll(" ", " ");

/**
 * The innermost element whose whole text is `text`: for a string that NoBreakUnits has cut into spans, which getByText cannot find
 * whole. A no-break space of `glueUnits` counts as the plain space of the view's own string.
 */
export function byWholeText(text: string): HTMLElement {
  return screen.getByText(
    (_, element) => element !== null && spaced(element.textContent) === text && ![...element.children].some((child) => spaced(child.textContent) === text),
  );
}

/** Every piece of text a render shows, one per text node. */
export function textsOf(container: HTMLElement): string[] {
  const texts: string[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim();
    if (text) texts.push(text);
  }
  return texts;
}
