import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { NameLead, type NameLeadSizes } from "@/app/components/recap/cards/NameLead";
import { NAME_22, NAME_BEYOND } from "../fixtures/recap";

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
    expect(gluedIn(lead)).toEqual(["2026 年"]);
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
  // held to their units, and the space before the slash of a name, by no-break spaces in the text itself (glueUnits).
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
