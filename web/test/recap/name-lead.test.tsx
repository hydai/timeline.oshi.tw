import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { NameLead, type NameLeadSizes } from "@/app/components/recap/cards/NameLead";
import { NAME_22, NAME_BEYOND } from "../fixtures/recap";
import { breaksBeforeHeld } from "./text-queries";

// The lead of a card that carries the VTuber's name (as release 1 sets a name). jsdom lays nothing out, so this pins what the lead writes
// for each width of name; a card that uses it proves in a browser that its sizes fit (the rhythm card's report, Task 4).

/** A post's lead in the rhythm card: a step smaller for a wider name, and one line for a name beyond the longest that is published. */
const SIZES: NameLeadSizes = { full: "text-[15px]", long: "text-[14px]", clamp: "line-clamp-1" };

const leadOf = (name: string) => `2026 年，${name}最常在`;

/** The text of the spans that hold a number to its unit (NoBreakUnits). */
const gluedIn = (element: HTMLElement) => [...element.querySelectorAll("span")].map((span) => span.textContent);

describe("NameLead", () => {
  it("sets the lead whole in the full size for a name of up to 7 full-width characters, with its numbers held to their units", () => {
    render(<NameLead text={leadOf("汐月ミナ")} name="汐月ミナ" sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(lead.tagName).toBe("P");
    expect(lead).toHaveClass("text-[15px]", "leading-[1.4]", ...HEADLINE.split(" "));
    expect(lead.className.match(/text-\[\d+px\]/g)).toEqual(["text-[15px]"]);
    expect(lead.className).not.toMatch(/line-clamp/);
    expect(lead).not.toHaveAttribute("title");
    expect(lead.textContent).toBe(leadOf("汐月ミナ"));
    expect(gluedIn(lead)).toEqual(["2026 年", "汐月ミナ"]);
  });

  // A name in a lead is never split: where it does not fit on its line, the whole of it goes to the next. On real data a name with a separator dot
  // broke at its dot in the archetype card's story, one half of the name on each line.
  it.each([
    ["a separator dot", "星野 · ルナ"],
    ["a space", "汐月 ミナ"],
    ["a space, set in the long size", "Shiozuki Mina"],
  ])("holds a name with %s whole, in one span that does not wrap", (_, name) => {
    render(<NameLead text={leadOf(name)} name={name} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(gluedIn(lead)).toEqual(["2026 年", name]);
    for (const span of lead.querySelectorAll("span")) expect(span).toHaveClass("whitespace-pre");
    expect(lead.textContent).toBe(leadOf(name));
  });

  // A name of two spellings is two names. Held whole, the longest name that is published would take a line of its own, and its lead three lines at
  // 320 px with 「最常在」 alone on the last; held a spelling at a time, it breaks after its slash, at the one plain space inside it.
  it("holds each spelling of a name of two spellings whole, with a plain space after the slash", () => {
    render(<NameLead text={leadOf(NAME_22)} name={NAME_22} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(gluedIn(lead)).toEqual(["2026 年", "愛海ヒソラ /", "Manaumi Hisora"]);
    const [, first, second] = lead.querySelectorAll("span");
    expect(first!.nextSibling).toBe(second!.previousSibling);
    expect(first!.nextSibling!.nodeType).toBe(Node.TEXT_NODE);
    expect(first!.nextSibling!.textContent).toBe(" ");
    expect(lead.textContent).toBe(leadOf(NAME_22));
  });

  // Under `keep-all` WebKit does not break between the 「，」 and the held name: it kept the name on the line of the 「，」 and broke the words after it,
  // 「…<name>最常」 over 「在」 in the rhythm card at 320 px, where Chromium breaks after the 「，」. A place to break (`<wbr>`) right before the name has
  // WebKit break there too; a name of two spellings has it before its first spelling alone.
  it.each([
    ["汐月ミナ", "汐月ミナ"],
    ["星野 · ルナ", "星野 · ルナ"],
    [NAME_22, "愛海ヒソラ /"],
  ])("writes a place to break right before the name %s, after the 「，」", (name, first) => {
    render(<NameLead text={leadOf(name)} name={name} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(breaksBeforeHeld(lead)).toEqual([["，", first]]);
    expect(lead.textContent).toBe(leadOf(name));
  });

  // A span that does not wrap runs out of a line that is narrower than it: 27 capitals, about 18 em, are a long name by their count, but wider than the
  // narrowest line of a lead, 15.56 em (heldName). The lead is set whole in the long size, and the name is not held: it breaks where the line ends.
  it("leaves a name wider than the narrowest line of a lead unheld, with no place to break before it, and sets the lead whole", () => {
    const capitals = "HOSHINOMINATOSHIOZUKIRUNARU";
    render(<NameLead text={leadOf(capitals)} name={capitals} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(lead).toHaveClass("text-[14px]", ...HEADLINE.split(" "));
    expect(lead.className).not.toMatch(/line-clamp/);
    expect(gluedIn(lead)).toEqual(["2026 年"]);
    expect(lead.querySelectorAll("wbr")).toHaveLength(0);
    expect(lead.textContent).toBe(leadOf(capitals));
  });

  it("holds every place the name stands in the lead, and nothing more in a lead that does not carry it", () => {
    const twice = "星野 · ルナ的 2026 年，星野 · ルナ最常在";
    const { unmount } = render(<NameLead text={twice} name="星野 · ルナ" sizes={SIZES} testid="lead" />);
    expect(gluedIn(screen.getByTestId("lead"))).toEqual(["星野 · ルナ", "2026 年", "星野 · ルナ"]);
    expect(screen.getByTestId("lead").textContent).toBe(twice);
    unmount();
    render(<NameLead text="2026 年，最常在" name="星野 · ルナ" sizes={SIZES} testid="lead" />);
    expect(gluedIn(screen.getByTestId("lead"))).toEqual(["2026 年"]);
  });

  // Up to the longest name that is published (NAME_22, 14.4 wide) and on to 15 full-width characters, nothing is cut.
  it.each([NAME_22, "ミ".repeat(15)])("sets the lead whole in the long size for a wider name, %s", (name) => {
    render(<NameLead text={leadOf(name)} name={name} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(lead).toHaveClass("text-[14px]", "leading-[1.4]", ...HEADLINE.split(" "));
    expect(lead.className.match(/text-\[\d+px\]/g)).toEqual(["text-[14px]"]);
    expect(lead.className).not.toMatch(/line-clamp/);
    expect(lead).not.toHaveAttribute("title");
    expect(lead.textContent).toBe(leadOf(name));
    expect(gluedIn(lead)).toContain("2026 年");
  });

  // An image draws the 「…」 of a clamp only on an element with no element inside it, so the cut lead is nothing but text, with its numbers
  // held to their units, and the space before the slash of a name, by no-break spaces in the text itself (glueUnits). Its name is not held whole:
  // it would go to a line that the clamp cuts away.
  it("cuts the lead of a name beyond the longest that is published to the card's clamp, as text alone, with the whole lead in its title", () => {
    render(<NameLead text={leadOf(NAME_BEYOND)} name={NAME_BEYOND} sizes={SIZES} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(lead).toHaveClass("text-[14px]", "leading-[1.4]", "line-clamp-1", ...HEADLINE.split(" "));
    expect(lead.className.match(/text-\[\d+px\]/g)).toEqual(["text-[14px]"]);
    expect(lead).toHaveAttribute("title", leadOf(NAME_BEYOND));
    expect(lead.childElementCount).toBe(0);
    expect(lead.textContent).toBe(`2026\u00a0年，${NAME_BEYOND.replace(" /", "\u00a0/")}最常在`);
  });

  it("cuts to the clamp that the card gives for the mode", () => {
    const story: NameLeadSizes = { full: "text-[18px]", long: "text-[18px]", clamp: "line-clamp-2" };
    render(<NameLead text={leadOf(NAME_BEYOND)} name={NAME_BEYOND} sizes={story} testid="lead" />);
    const lead = screen.getByTestId("lead");
    expect(lead).toHaveClass("text-[18px]", "line-clamp-2");
    expect(lead.className).not.toMatch(/line-clamp-1/);
  });

  // The room around the lead is the card's own.
  it.each(["汐月ミナ", NAME_BEYOND])("adds the card's own classes to the lead of %s", (name) => {
    const { container } = render(<NameLead text={leadOf(name)} name={name} sizes={SIZES} className="mt-1" />);
    const lead = container.querySelector("p")!;
    expect(lead).toHaveClass("mt-1", "leading-[1.4]");
    expect(lead).not.toHaveAttribute("data-testid");
  });
});
