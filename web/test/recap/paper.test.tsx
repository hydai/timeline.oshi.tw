import type { CSSProperties } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Paper } from "@/app/components/recap/Paper";
import { Sparkle } from "@/app/components/recap/Sparkle";
import type { Surface } from "@/app/components/recap/surfaces";

// The two small pieces that the cards of the redesign are drawn with (spec §6): the paper a card lies on, and the four-point star.

afterEach(cleanup);

describe("Paper", () => {
  it.each<Surface>(["light", "soft", "base", "deep", "sky"])("is the %s surface, and nothing of the night", (surface) => {
    render(<Paper surface={surface} testId="paper">內容</Paper>);
    const paper = screen.getByTestId("paper");
    expect(paper).toHaveClass(`recap-surface-${surface}`);
    expect(paper).not.toHaveClass("recap-night");
    expect(paper).toHaveTextContent("內容");
  });

  // The night's own gradient is the paint of `.recap-night`, which the surface of the night (the deep tokens) does not have.
  it("carries the night's look beside its tokens when it is the night", () => {
    render(<Paper surface="night" testId="paper" />);
    expect(screen.getByTestId("paper")).toHaveClass("recap-surface-night", "recap-night");
  });

  it("keeps the classes that place it, after its own", () => {
    render(<Paper surface="soft" className="absolute inset-0" testId="paper" />);
    expect(screen.getByTestId("paper").className).toBe("recap-surface-soft absolute inset-0");
  });

  // A share frame is the paper of its card, and sets its fonts and its spacing on that element (ShareFrame): the style is the one place that
  // a custom property or a font that belongs to the element itself can go, as the classes are for its layout.
  it("takes the style that sets what is its own beside its surface", () => {
    render(<Paper surface="soft" testId="paper" style={{ fontFamily: "Huninn", "--spacing": "4px" } as CSSProperties} />);
    const paper = screen.getByTestId("paper");
    expect(paper).toHaveClass("recap-surface-soft");
    expect(paper.style.fontFamily).toBe("Huninn");
    expect(paper.style.getPropertyValue("--spacing")).toBe("4px");
  });

  it("has no style unless it is given one", () => {
    render(<Paper surface="light" testId="paper" />);
    expect(screen.getByTestId("paper")).not.toHaveAttribute("style");
  });

  it("is one element and nothing else: it paints, and the card inside it does the rest", () => {
    const { container } = render(<Paper surface="base"><p>一</p><p>二</p></Paper>);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild!.tagName).toBe("DIV");
    expect(container.firstElementChild!.children).toHaveLength(2);
    expect(container.firstElementChild).not.toHaveAttribute("data-testid");
  });
});

describe("Sparkle", () => {
  it("is a four-point star for the eye only", () => {
    const { container } = render(<Sparkle size={34} color="yellow" />);
    const star = container.querySelector("svg")!;
    expect(star).toHaveAttribute("aria-hidden", "true");
    expect(star).toHaveAttribute("data-sparkle");
    expect(star).toHaveAttribute("viewBox", "0 0 24 24");
    expect(star).toHaveAttribute("width", "34");
    expect(star).toHaveAttribute("height", "34");
    expect(star.querySelectorAll("path")).toHaveLength(1);
    // The star of the mockups: a point at the middle of each side, and a waist of 9.4 and 14.6 between them.
    expect(star.querySelector("path")).toHaveAttribute("d", "M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z");
    expect(star.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
  });

  // jsdom reads a colour back as `rgb(...)`, as a browser does, so each hex of the spec has its channels written beside it.
  it.each([
    ["yellow", "#FDE68A", "rgb(253, 230, 138)"],
    ["gold", "#FBBF24", "rgb(251, 191, 36)"],
    ["white", "#FFFFFF", "rgb(255, 255, 255)"],
    ["accent", "the VTuber's accent", "var(--recap-accent)"],
  ] as const)("is %s, %s", (color, _name, fill) => {
    const { container } = render(<Sparkle size={20} color={color} />);
    expect(container.querySelector<SVGElement>("svg")!.style.fill).toBe(fill);
  });

  it("takes the classes that place it", () => {
    const { container } = render(<Sparkle size={20} color="white" className="absolute top-[150px] right-[30px]" />);
    expect(container.querySelector("svg")).toHaveClass("absolute", "top-[150px]", "right-[30px]");
  });

  it("lets a click through to what is under it, with classes that place it or without", () => {
    const { container } = render(<><Sparkle size={20} color="white" /><Sparkle size={20} color="gold" className="absolute top-1" /></>);
    const stars = [...container.querySelectorAll("svg")];
    expect(stars).toHaveLength(2);
    for (const star of stars) expect(star).toHaveClass("pointer-events-none");
  });

  it("does not move or flash: no animation, no transition", () => {
    const { container } = render(<Sparkle size={20} color="gold" />);
    expect(container.querySelector("svg")!.getAttribute("class") ?? "").not.toMatch(/animate|transition/);
  });
});
