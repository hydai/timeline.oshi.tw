import { readFileSync } from "node:fs";
import { join } from "node:path";

// jsdom reads no stylesheet, so the tests that hold the recap's CSS to its spec read globals.css as text.

/** The stylesheet of the site, without its comments. */
export const GLOBALS_CSS = readFileSync(join(import.meta.dirname, "../../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

interface Rule {
  selectors: string[];
  declarations: string;
}

/** The items of a list that is written with commas: one for each comma that is not inside brackets, so that `a(b, c), d` is two. */
export function commaList(text: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === "," && depth === 0) {
      items.push(text.slice(start, at));
      start = at + 1;
    }
  }
  items.push(text.slice(start));
  return items.map((item) => item.replace(/\s+/g, " ").trim()).filter((item) => item !== "");
}

/** The selectors in the head of a rule: one for each comma that is not inside brackets, so that `.a :is(b, c), .d` is two. */
const selectorsOf = commaList;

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

/**
 * What `selector` ends up with for `property`, from every rule that names it exactly: where two set it, the later rule's value is the one, as
 * in the cascade for rules of one weight. `undefined` when no rule sets it.
 */
export function propertyOf(selector: string, property: string): string | undefined {
  let value: string | undefined;
  for (const declarations of allDeclarationsOf(selector)) {
    for (const [, name, written] of declarations.matchAll(/(?:^|\s)([\w-]+):\s*([^;]+);/g)) {
      if (name === property) value = written!.trim();
    }
  }
  return value;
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
