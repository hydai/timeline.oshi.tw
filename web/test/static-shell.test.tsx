import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Header from "@/app/components/Header";
import NotFound from "@/app/not-found";
import { hasPrerenderedHomeLink } from "../scripts/lib/static-shell.mjs";

// scripts/verify-static-aliases.mjs reads the HTML that a cold request gets, because a static export can finish while an alias holds a prerendered 404.
// It wants a page with a header whose link to "/" is the home page's wordmark or, on the page of a VTuber, the way back to all of them. The pages here
// are made of the markup of the real components, so that a header that the check cannot read fails these tests and not the end of a build. Around
// them is what the export writes around every page: a head that names the site, which is why the check reads the header and not the page, and the
// payload of the router in a script.

/** A page as the export writes it. */
const pageOf = (body: string, payload = '<script>self.__next_f.push([1,"a"])</script>') =>
  '<!DOCTYPE html><html lang="zh-Hant"><head><meta charSet="utf-8"/><title>timeline.oshi.tw — 直播時間軸</title>' +
  '<link rel="canonical" href="https://timeline.oshi.tw"/><meta property="og:url" content="https://timeline.oshi.tw"/></head>' +
  `<body class="font-sans">${body}${payload}</body></html>`;

const HOME_HEADER = renderToStaticMarkup(<Header updatedAt="" nowMs={0} />);
const VTUBER_HEADER = renderToStaticMarkup(<Header updatedAt="" nowMs={0} page="vtuber" />);

const HOME = pageOf(`<div class="tl-page">${HOME_HEADER}</div>`);
const VTUBER = pageOf(`<div class="tl-page">${VTUBER_HEADER}</div>`);
const NOT_FOUND = pageOf(renderToStaticMarkup(<NotFound />));

describe("the check of the static export for a real page", () => {
  it("accepts the home page, whose header has the wordmark: a link to / that is labelled with the site's name", () => {
    expect(hasPrerenderedHomeLink(HOME, "home")).toBe(true);
  });

  it("accepts the page of a VTuber, whose header has the way back: a link to / whose words are 「所有 VTuber」", () => {
    expect(hasPrerenderedHomeLink(VTUBER, "vtuber")).toBe(true);
  });

  it("refuses a not-found page, which has no such header, for either kind of page", () => {
    expect(hasPrerenderedHomeLink(NOT_FOUND, "home")).toBe(false);
    expect(hasPrerenderedHomeLink(NOT_FOUND, "vtuber")).toBe(false);
  });

  it("refuses the page of one kind where the other is wanted", () => {
    expect(hasPrerenderedHomeLink(HOME, "vtuber")).toBe(false);
    expect(hasPrerenderedHomeLink(VTUBER, "home")).toBe(false);
  });

  it("does not take the payload of the router, a script, for the header", () => {
    const payload = `<script>self.__next_f.push([1,${JSON.stringify(HOME_HEADER + VTUBER_HEADER)}])</script><script>${HOME_HEADER}${VTUBER_HEADER}</script>`;
    expect(hasPrerenderedHomeLink(pageOf("<main>nothing</main>", payload), "home")).toBe(false);
    expect(hasPrerenderedHomeLink(pageOf("<main>nothing</main>", payload), "vtuber")).toBe(false);
  });

  it("wants the link in a header, and not anywhere in the page", () => {
    const link = '<a href="/" aria-label="timeline.oshi.tw 首頁">timeline.oshi.tw</a><a href="/">所有 VTuber</a>';
    expect(hasPrerenderedHomeLink(pageOf(`<main>${link}</main>`), "home")).toBe(false);
    expect(hasPrerenderedHomeLink(pageOf(`<main>${link}</main>`), "vtuber")).toBe(false);
    expect(hasPrerenderedHomeLink(pageOf(`<header>${link}</header>`), "home")).toBe(true);
    expect(hasPrerenderedHomeLink(pageOf(`<header>${link}</header>`), "vtuber")).toBe(true);
  });

  const links: { name: string; link: string; page: "home" | "vtuber"; accepted: boolean }[] = [
    { name: "the label of the wordmark, with the link's other attributes before it", link: '<a class="a" href="/" aria-label="timeline.oshi.tw 首頁"><span>x</span></a>', page: "home", accepted: true },
    { name: "the label of the wordmark, with the link's other attributes after it", link: '<a aria-label="timeline.oshi.tw 首頁" href="/" class="a"><span>x</span></a>', page: "home", accepted: true },
    { name: "the words of the wordmark, when it has no label, with the dot in a tag of its own", link: '<a href="/"><span>timeline<span class="a">.</span>oshi.tw</span></a>', page: "home", accepted: true },
    { name: "the words of the wordmark, with a comment between them", link: '<a href="/">timeline<!-- -->.oshi.tw</a>', page: "home", accepted: true },
    { name: "a label that names another page", link: '<a href="/" aria-label="另一個頁面"><span>x</span></a>', page: "home", accepted: false },
    { name: "the words of the site in a link to another page", link: '<a href="/recap" aria-label="timeline.oshi.tw 首頁">timeline.oshi.tw</a>', page: "home", accepted: false },
    { name: "the words of the site, with more words around them", link: '<a href="/">回到 timeline.oshi.tw</a>', page: "home", accepted: false },
    { name: "the way back, with the arrow before its words", link: '<a class="a" href="/"><svg><path d="m15 18-6-6 6-6"></path></svg>所有 VTuber</a>', page: "vtuber", accepted: true },
    { name: "the way back, with its attributes in the other order", link: '<a href="/" class="a">所有 VTuber</a>', page: "vtuber", accepted: true },
    { name: "the way back to another page", link: '<a href="/recap">所有 VTuber</a>', page: "vtuber", accepted: false },
    { name: "a link to / with other words", link: '<a href="/">回到直播時間軸</a>', page: "vtuber", accepted: false },
  ];

  for (const { name, link, page, accepted } of links) {
    it(`${accepted ? "accepts" : "refuses"} ${name}`, () => {
      expect(hasPrerenderedHomeLink(pageOf(`<header>${link}</header>`), page)).toBe(accepted);
    });
  }

  it("stops at a kind of page that it does not know, which it neither accepts nor refuses", () => {
    expect(() => hasPrerenderedHomeLink(HOME, "alias" as "home")).toThrow(RangeError);
  });
});
