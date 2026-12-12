import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { BreakAfterSlashes } from "@/app/components/recap/BreakAfterSlashes";

// The address of a recap, as a card and a share image print it, breaks after a slash, and inside a slug only where it must: a month's query is held to its slug,
// and each hyphen of the address to the character after it. jsdom lays nothing out, so these tests pin what the component writes into the DOM; the real browser
// proves the wrapping, in the task's screenshots.

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key.
  expect(errors).toEqual([]);
});

/** A place to break, as the DOM writes it. */
const BREAK = "<wbr>";

/** A run that a line does not break inside, as the DOM writes it: the span that does not wrap, which holds a run of a text (NoBreakUnits) as well. */
const held = (run: string) => `<span class="whitespace-pre">${run}</span>`;

/** What the component wrote into a paragraph, in order: the text of each text node, and the markup of each element. */
function writtenFor(text: string) {
  const { container } = render(<p><BreakAfterSlashes text={text} /></p>);
  const paragraph = container.firstElementChild!;
  return {
    nodes: [...paragraph.childNodes].map((node) => (node instanceof Element ? node.outerHTML : node.textContent)),
    text: paragraph.textContent,
  };
}

describe("BreakAfterSlashes", () => {
  // The address of a year's collector's card has three slashes: after the host, after 「recap」 and after the year. A place to break stands right after
  // each, so that a line may end with a slash and the next one begin with what follows it; no line starts with a slash.
  it("writes a place to break right after each of the three slashes of an address, and the address itself as its text", () => {
    const address = "timeline.oshi.tw/recap/2026/mina";
    expect(writtenFor(address)).toEqual({ nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, "mina"], text: address });
  });

  // The helper adds no place to break to an address with no slash: not at the dots of the host, and not at the dot and the underscore of a name. An address with no
  // hyphen and no query has no span either.
  it("writes no place to break in an address with no slash", () => {
    for (const address of ["mina", "timeline.oshi.tw", "mina.official_2"]) {
      expect(writtenFor(address), address).toEqual({ nodes: [address], text: address });
    }
  });

  // A month's address is its year's with `?month=11` after the slug. A browser breaks a line after a 「?」 on its own, which left 「month=11」 alone on a line, so
  // the query, from the 「?」 to the end, is one element that does not wrap, right after the slug, and the slug before it is plain text: a line breaks after the last
  // slash and moves the slug and its query together.
  it("holds a month's query in one element that does not wrap, right after the slug, and leaves the slug as plain text", () => {
    const address = "timeline.oshi.tw/recap/2026/mina?month=11";
    expect(writtenFor(address)).toEqual({
      nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, "mina", held("?month=11")],
      text: address,
    });
  });

  // A reader cannot tell the hyphen of an address from one that a line break adds, and a browser breaks a line after a hyphen as it does in a word: on real data
  // 「timeline.oshi.tw/recap/2026/lily-」 over 「linglan」. So the hyphen is held to the character after it, in one element that does not wrap, and nothing else of the slug
  // is: the rest is plain text, which `overflow-wrap` can still break when the slug is longer than a whole line. A line never breaks before a hyphen.
  it("holds the hyphen of a slug to the character after it, and leaves the rest of the slug as plain text", () => {
    const address = "timeline.oshi.tw/recap/2026/shiozuki-mina";
    expect(writtenFor(address)).toEqual({
      nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, "shiozuki", held("-m"), "ina"],
      text: address,
    });
  });

  it("holds both the hyphen of a slug and the query of a month's address", () => {
    const address = "timeline.oshi.tw/recap/2026/shiozuki-mina?month=11";
    expect(writtenFor(address)).toEqual({
      nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, "shiozuki", held("-m"), "ina", held("?month=11")],
      text: address,
    });
  });

  // Every hyphen is held, so that a line breaks after none of them: two apart are each held to the character after them, and a run of hyphens is held whole to the
  // character after the run (held in pairs, the last hyphen of 「a--b」 would be left with a break after it). A hyphen that ends the text, or the path before a query,
  // has nothing after it to hold and is left alone: the end of the text has no break to take, and a line does not break before the 「?」 of a query.
  it.each<[string, string, string[]]>([
    ["a slug with two hyphens apart", "a-b-c", ["a", held("-b"), held("-c")]],
    ["a slug with a doubled hyphen", "a--b", ["a", held("--b")]],
    ["a slug that ends with a hyphen", "a-", ["a-"]],
    ["a path that ends with a hyphen before a query", "a-?b=1", ["a-", held("?b=1")]],
  ])("holds each run of hyphens in %s with the character after it, when there is one", (_, text, nodes) => {
    expect(writtenFor(text)).toEqual({ nodes, text });
  });

  // The query is held whole, hyphens and all: a hyphen of it is not held a second time, to the character after it, in an element inside the query's.
  it("holds a hyphen of the query with the query, in the one element", () => {
    const address = "timeline.oshi.tw/recap/2026/mina?month=11-12";
    expect(writtenFor(address)).toEqual({
      nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, "mina", held("?month=11-12")],
      text: address,
    });
  });

  // A slug is written as the channel's page writes it: a name in Chinese or in kana is percent-escaped (here 「汐月ミナ」), and a slug may have a dot and an
  // underscore. The helper adds no place to break to them, nor to the percent sign, and holds nothing of the slug but the query after it: a browser does not break
  // a line at any of them, and `overflow-wrap` breaks a slug that is longer than a whole line.
  it.each([
    ["a dot and an underscore", "mina.official_2"],
    ["a name that is percent-escaped", "%E6%B1%90%E6%9C%88%E3%83%9F%E3%83%8A"],
  ])("adds no place to break in a slug with %s, and holds only the query after it", (_, slug) => {
    const address = `timeline.oshi.tw/recap/2026/${slug}?month=11`;
    expect(writtenFor(address)).toEqual({
      nodes: ["timeline.oshi.tw/", BREAK, "recap/", BREAK, "2026/", BREAK, slug, held("?month=11")],
      text: address,
    });
  });

  // Texts that no address is, written down so that the choice is explicit: an empty text writes nothing, a slash with nothing after it still has its place to break,
  // which ends a line and does nothing, and a hyphen right before a slash is held to it, with the place to break after the slash, outside the element that holds them.
  it.each<[string, string[]]>([
    ["", []],
    ["/", ["/", BREAK]],
    ["a/", ["a/", BREAK]],
    ["a-/b", ["a", held("-/"), BREAK, "b"]],
  ])("writes %j as %j", (text, nodes) => {
    expect(writtenFor(text)).toEqual({ nodes, text });
  });
});
