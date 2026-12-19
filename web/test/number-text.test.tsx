import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import NumberText from "@/app/components/NumberText";

// NumberText holds the runs that `heldRuns` gives it. A test may set `held.runs` to hand it runs of its own; with none set, which is how every test starts,
// `heldRuns` is the recap's own.
const held = vi.hoisted(() => ({ runs: null as Array<[number, number]> | null }));
vi.mock("@/app/components/recap/NoBreakUnits", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/recap/NoBreakUnits")>();
  return { ...actual, heldRuns: (...args: Parameters<typeof actual.heldRuns>) => held.runs ?? actual.heldRuns(...args) };
});
afterEach(() => {
  held.runs = null;
});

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

  it("takes a run that ends inside a number out to the number's end", () => {
    // No run of `heldRuns` ends inside a number today, so the test hands one in: the run of 「開 20」, which stops inside the clock time 「20:00」. NumberText takes
    // it out to the end of the number, so that the clock time is one number in one run of Nunito, and not a 「20」 and a 「00」.
    held.runs = [[0, 4]];
    const { container } = render(<NumberText text="開 20:00 起" />);
    expect(container.textContent).toBe("開 20:00 起");
    expect(texts(container, ".whitespace-pre")).toEqual(["開 20:00"]);
    expect(texts(container, ".tl-num")).toEqual(["20:00"]);
  });

  it("holds the dot of the live sticker to the word before it, and each count to its unit", () => {
    // The sticker of a live VTuber, through the real `heldRuns`. The dot is held to the 「中」 before it, so that a line breaks after the dot, at the space that
    // follows it, and never starts with it.
    const { container: minutes } = render(<NumberText text="直播中 · 26 分" />);
    expect(minutes.textContent).toBe("直播中 · 26 分");
    expect(texts(minutes, ".whitespace-pre")).toEqual(["中 ·", "26 分"]);
    const { container: hours } = render(<NumberText text="直播中 · 1 小時 33 分" />);
    expect(hours.textContent).toBe("直播中 · 1 小時 33 分");
    expect(texts(hours, ".whitespace-pre")).toEqual(["中 ·", "1 小時", "33 分"]);
  });

  it("holds a note of facts phrase by phrase with `phrases`, its numbers in Nunito", () => {
    // The coverage note of the recap's hub, through the real `heldRuns` with its `phrases`: each fact is one `pre` span with its dot at the end of it, and the plain space
    // after a dot, between two spans, is the one place where a line breaks. Without `phrases` the same text is held at its dots and its number pairs alone, so a line could
    // end with 「YouTube」 and leave its date to the next one. The numbers inside a phrase are still in Nunito, and the words around them are as they were written.
    const { container } = render(<NumberText text="算到 11/30 · YouTube 1/1 起 · Twitch 10/1 起" phrases />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.textContent).toBe("算到 11/30 · YouTube 1/1 起 · Twitch 10/1 起");
    expect(texts(root, "span.whitespace-pre")).toEqual(["算到 11/30 ·", "YouTube 1/1 起 ·", "Twitch 10/1 起"]);
    expect([...root.childNodes].map((node) => node.textContent)).toEqual(["算到 11/30 ·", " ", "YouTube 1/1 起 ·", " ", "Twitch 10/1 起"]);
    expect(texts(root, ".tl-num")).toEqual(["11/30", "1/1", "10/1"]);
  });
});
