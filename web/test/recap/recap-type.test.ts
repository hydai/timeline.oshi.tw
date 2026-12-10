import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** The stylesheet of the site, without its comments. */
const GLOBALS_CSS = readFileSync(join(import.meta.dirname, "../../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** What the rule written with exactly `selector` declares, on one line. A missing rule fails the test that asks for it. */
function declarationsOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(GLOBALS_CSS)?.[1];
  if (body === undefined) throw new Error(`No rule for ${selector} in globals.css`);
  return body.replace(/\s+/g, " ").trim();
}

/** The rule that sets the elements that default to bold to 400 inside `.recap-type`: what it matches, what it leaves out, what it declares. */
function headingRule() {
  const rule = /\.recap-type\s+:is\(([^)]*)\)\s*:not\(([^)]*)\)\s*\{([^}]*)\}/.exec(GLOBALS_CSS);
  if (!rule) throw new Error("No rule for the headings of .recap-type in globals.css");
  const items = (list: string) => list.split(",").map((item) => item.trim());
  return { matches: items(rule[1]!), leavesOut: items(rule[2]!), declarations: rule[3]!.replace(/\s+/g, " ").trim() };
}

describe("the type of the recap, in globals.css", () => {
  it("sets the elements that default to bold to 400 inside .recap-type", () => {
    const rule = headingRule();
    expect(rule.matches).toEqual(["h1", "h2", "h3", "h4", "h5", "h6", "b", "strong", "th"]);
    expect(rule.declarations).toBe("font-weight: 400;");
  });

  // That rule is (0,2,1) in specificity, and `.recap-num` and `.recap-num-label` are (0,1,0). Left to match them, it made a
  // `<strong class="recap-num">` 400 and an `<h2 class="recap-num-label">` 400 in headless Chrome, where they ask for 900 and 800.
  // The scope of the night (the share panel and the copy toast, which the deck wraps in it) is the old night's type as well: the panel's
  // title asks for 900 with a utility, and this rule, which is in no layer, would make it 400.
  it("leaves out of that rule the numbers and their labels, which set their own weight, and the old night with its scope", () => {
    expect(headingRule().leavesOut).toEqual([".recap-num", ".recap-num-label", ".recap-night *", ".recap-night-scope *"]);
  });

  it("gives a big number Nunito 900 and the label of a small one Nunito 800", () => {
    expect(declarationsOf(".recap-num")).toContain("font-weight: 900;");
    expect(declarationsOf(".recap-num-label")).toContain("font-weight: 800;");
  });
});
