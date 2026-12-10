import { readFileSync } from "node:fs";
import { join } from "node:path";

// jsdom reads no stylesheet, so the tests that hold the recap's CSS to its spec read globals.css as text.

/** The stylesheet of the site, without its comments. */
export const GLOBALS_CSS = readFileSync(join(import.meta.dirname, "../../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

interface Rule {
  selectors: string[];
  declarations: string;
}

/** The selectors in the head of a rule: one for each comma that is not inside brackets, so that `.a :is(b, c), .d` is two. */
function selectorsOf(head: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < head.length; at++) {
    const char = head[at];
    if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === "," && depth === 0) {
      selectors.push(head.slice(start, at));
      start = at + 1;
    }
  }
  selectors.push(head.slice(start));
  return selectors.map((selector) => selector.replace(/\s+/g, " ").trim()).filter((selector) => selector !== "");
}

/**
 * Every rule of the stylesheet, in the order of the file. A rule inside an at-rule is read on its own, as if it stood outside it, and
 * the statements that end in a semicolon before a rule (`@import`, `@custom-variant`) are not part of its selector.
 */
const RULES: Rule[] = [...GLOBALS_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, head, body]) => ({
  selectors: selectorsOf(head!.split(";").at(-1)!),
  declarations: body!.replace(/\s+/g, " ").trim(),
}));

/** What each rule that names exactly `selector`, alone or in a list, declares on one line, in the order of the file. */
export function allDeclarationsOf(selector: string): string[] {
  return RULES.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.declarations);
}

/** What the first rule that names exactly `selector` declares, on one line. A missing rule fails the test that asks for it. */
export function declarationsOf(selector: string): string {
  const [first] = allDeclarationsOf(selector);
  if (first === undefined) throw new Error(`No rule for ${selector} in globals.css`);
  return first;
}

/** The custom properties that `selector` ends up with, from every rule that names it: where two set one, the later rule's value is the one. */
export function customPropertiesOf(selector: string): Record<string, string> {
  const properties: Record<string, string> = {};
  for (const declarations of allDeclarationsOf(selector)) {
    for (const [, name, value] of declarations.matchAll(/(--[\w-]+):\s*([^;]+);/g)) properties[name!] = value!.trim();
  }
  if (Object.keys(properties).length === 0) throw new Error(`No custom property is set for ${selector} in globals.css`);
  return properties;
}

/** Every selector of the stylesheet that has `text` in it. */
export function selectorsContaining(text: string): string[] {
  return RULES.flatMap((rule) => rule.selectors).filter((selector) => selector.includes(text));
}
