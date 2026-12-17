import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import NumberText from "@/app/components/NumberText";

/** What each element of the container that matches the selector reads, in order. */
const texts = (container: HTMLElement, selector: string) => [...container.querySelectorAll(selector)].map((element) => element.textContent);

// jsdom lays nothing out, so these tests pin what the component writes into the DOM: which text is a number, and what is held to it. The wrapping
// itself is proved in a browser.
describe("NumberText", () => {
  it("sets the numbers in Nunito and keeps each with its unit", () => {
    const { container } = render(<NumberText text="已播 1 小時 33 分" />);
    expect(container.textContent).toBe("已播 1 小時 33 分");
    expect(texts(container, ".tl-num")).toEqual(["1", "33"]);
    expect(texts(container, ".whitespace-pre")).toEqual(["1 小時", "33 分"]);
    for (const number of container.querySelectorAll(".tl-num")) expect(number.closest(".whitespace-pre")).not.toBeNull();
    // A pair is held by a `pre` span, as NoBreakUnits holds it, and not by a `nowrap` one, which WebKit lays out narrower than it is.
    expect(container.querySelector(".whitespace-nowrap")).toBeNull();

    const { container: big } = render(<NumberText text="已播 1 小時 33 分" big />);
    expect(big.textContent).toBe("已播 1 小時 33 分");
    expect(texts(big, ".tl-num-big")).toEqual(["1", "33"]);
    expect(big.querySelector(".tl-num")).toBeNull();
  });

  it("holds the plain space of a pair as it is, and never writes a no-break space", () => {
    const { container } = render(<NumberText text="還有 30 分開台" />);
    expect(container.textContent).toBe("還有 30 分開台");
    expect(container.textContent).not.toContain(String.fromCharCode(0xa0));
    expect(texts(container, ".whitespace-pre")).toEqual(["30 分"]);
  });

  it("writes a clock time, a thousands group and a decimal as one number each", () => {
    expect(texts(render(<NumberText text="今天 21:00" />).container, ".tl-num")).toEqual(["21:00"]);
    const { container } = render(<NumberText text="1,620 場，11.6 天" />);
    expect(texts(container, ".tl-num")).toEqual(["1,620", "11.6"]);
    expect(texts(container, ".whitespace-pre")).toEqual(["1,620 場", "11.6 天"]);
  });

  it("writes a date as one number, and a clock time that a unit follows as one as well", () => {
    const { container } = render(<NumberText text="12/17 20:00 開台" />);
    expect(container.textContent).toBe("12/17 20:00 開台");
    // The 「20:00」 is one run in Nunito, the colon in it too, though the pair 「00 開」 begins inside it: the pair takes the whole number.
    expect(texts(container, ".tl-num")).toEqual(["12/17", "20:00"]);
    expect(texts(container, ".whitespace-pre")).toEqual(["20:00 開"]);
    for (const number of container.querySelectorAll(".tl-num")) {
      if (number.textContent === "20:00") expect(number.closest(".whitespace-pre")).not.toBeNull();
    }
  });

  it("leaves a comma, a point or a colon at the end of a number out of it", () => {
    for (const text of ["第 1,", "約 2.", "比 3:", "共 4 場,"]) {
      const { container } = render(<NumberText text={text} />);
      expect(container.textContent).toBe(text);
      expect(texts(container, ".tl-num")).toEqual([text.match(/\d/)![0]]);
    }
  });

  it("sets every digit of a text in Nunito, a clock time that a unit follows as well as one that none does", () => {
    const { container } = render(<NumberText text="20:04 開台，已經播了 26 分" />);
    expect(container.textContent).toBe("20:04 開台，已經播了 26 分");
    expect(texts(container, ".tl-num").join("")).toBe("20:0426");
  });

  it("leaves words with no number as plain text", () => {
    const { container } = render(<NumberText text="剛開始" />);
    expect(container.textContent).toBe("剛開始");
    expect(container.querySelector(".tl-num, .tl-num-big, .whitespace-pre")).toBeNull();
  });

  it("puts the class it is given on the one element that holds the text, so that the text is one item of a row", () => {
    const { container } = render(<NumberText text="已播 22 分" className="text-[12px]" />);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toHaveClass("text-[12px]");
    expect(container.firstElementChild?.textContent).toBe("已播 22 分");
  });
});
