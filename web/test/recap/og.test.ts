// @vitest-environment node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMetadata } from "@/app/recap/[year]/[slug]/page";
import { GET, dynamic, dynamicParams, generateStaticParams } from "@/app/recap/og/[year]/[file]/route";
import { OgGeneric, OgSummary } from "@/app/recap/og/OgImages";
import { channelAliases, channelProfiles } from "@/lib/channel-aliases";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { genericRecapMetadata, recapMetadata } from "@/lib/recap/metadata";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import {
  GENERIC_OG_FILE, OG_LAYOUT_VERSION, avatarDataUrl, buildContext, ogFileFor, ogFonts, ogImagePath, personalOgFiles, textOf,
} from "@/lib/recap/og";
import type { RecapDocument } from "@/lib/recap/types";
import { summaryView } from "@/lib/recap/views/labels";
import { MINA_ID, recapContext, recapIndex, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";

// The link previews of the recap pages (UI §8, data §6.9): the file names of the images, their fonts, their two layouts, the
// route that exports them, the metadata that points at them, and the script that checks the exported site. Every expected
// string is written out by hand. In the fixtures 汐月ミナ's year is 512 hours, 182 sessions and 168 days, and her recap is
// filed under 実Hitomi's channel where a test needs a channel the build knows a slug for: the numbers stay fictional.

// What the build read, for the tests of the route and of the page's metadata: the real thing reads web/.recap-data, which is
// whatever the last build left there.
const build = vi.hoisted(() => ({ data: null as RecapBuildData | null }));
vi.mock("@/lib/recap/build-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recap/build-data")>();
  return { ...actual, readRecapBuildData: () => build.data ?? actual.readRecapBuildData() };
});

// The recap page pulls in the viewer, which names the page's fonts, and those come from next/font, whose loaders only the build can run.
vi.mock("@/app/components/recap/fonts", () => ({ RECAP_FONT_VARIABLES: "huninn-variable nunito-variable" }));

const execFileAsync = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "verify-recap-pages.mjs");
const SITE = "https://timeline.oshi.tw";
const [HITOMI_ID, hitomi] = Object.entries(channelProfiles).find(([, profile]) => profile.slug === "hitomi")!;
const GENERIC_DESCRIPTION = "你推這一年播了多久？點進來看看";
/** The longest name in the registry, which is the headline the layout has the least room for. */
const LONGEST_NAME = Object.values(channelProfiles).map((profile) => profile.name).reduce((longest, name) => (name.length > longest.length ? name : longest));

/** 汐月ミナ's 2026 recap, filed under a channel of the registry. */
function yearOf(channelId: string = HITOMI_ID): RecapDocument {
  const doc = yearDocument();
  doc.channel.id = channelId;
  return doc;
}

/** What the build read once these documents are downloaded: every period of the index lists these channels, which defaults to the documents' own. */
function buildOf(documents: RecapDocument[], listed: string[] = documents.map((doc) => doc.channel.id)): RecapBuildData {
  const index = recapIndex();
  for (const period of index.periods) period.channels = listed.map((id) => ({ id, displayName: "汐月ミナ" }));
  return {
    index,
    document: (periodId, channelId) => documents.find((doc) => doc.period.id === periodId && doc.channel.id === channelId) ?? null,
    palette: () => DEFAULT_PALETTE,
  };
}

/** What the build read while nothing is published. */
const NOTHING_PUBLISHED = (): RecapBuildData => ({ index: { version: "1.0.0", generated_at: "", periods: [] }, document: () => null, palette: () => DEFAULT_PALETTE });

/** The first 24 bytes of a PNG that is `width` × `height`: its signature and the start of its IHDR chunk, which is all that tells the size. */
function pngHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(24);
  header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  header.writeUInt32BE(13, 8);
  header.write("IHDR", 12, "ascii");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

/** The size a PNG says it has. */
function pngSize(bytes: Buffer): { signature: boolean; width: number; height: number } {
  return {
    signature: bytes.subarray(0, 8).equals(pngHeader(0, 0).subarray(0, 8)),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

beforeEach(() => {
  // Nothing in this file may reach the network: a test that does gets what a build with no connection would.
  vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed: the tests have no network"); });
});

afterEach(() => {
  build.data = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the names of the preview images", () => {
  it("puts a year's images at /recap/og/<year>/<file>, and the generic one is generic.png", () => {
    expect(GENERIC_OG_FILE).toBe("generic.png");
    expect(ogImagePath(2026, GENERIC_OG_FILE)).toBe("/recap/og/2026/generic.png");
    expect(ogImagePath(2027, "UCabc-0123456789.png")).toBe("/recap/og/2027/UCabc-0123456789.png");
  });

  it("names a channel's image after the channel and a hash of what the image shows, and keeps the name while that stays the same", () => {
    const a = ogFileFor(recapContext());
    expect(a).toMatch(new RegExp(`^${MINA_ID}-[0-9a-f]{10}\\.png$`));
    expect(ogFileFor(recapContext())).toBe(a);
    const later = yearDocument();
    later.generated_at = "2027-02-01T00:00:00Z";
    expect(ogFileFor(recapContext(later))).toBe(a); // the same image keeps the same name
    const changed = yearDocument();
    changed.totals.minutes += 60;
    expect(ogFileFor(recapContext(changed))).not.toBe(a); // a new number gets a new name (data §6.9)
  });

  it("is the first ten digits of the SHA-256 of the layout's version and the summary's view, so the name moves with anything the image shows", () => {
    const ctx = recapContext();
    const hash = createHash("sha256").update(`${OG_LAYOUT_VERSION}:${JSON.stringify(summaryView(ctx))}`).digest("hex").slice(0, 10);
    expect(ogFileFor(ctx)).toBe(`${MINA_ID}-${hash}.png`);
    const renamed = yearDocument();
    renamed.channel.displayName = "汐月ミナ（改名）";
    expect(ogFileFor(recapContext(renamed))).not.toBe(ogFileFor(ctx));
    const newAvatar = yearDocument();
    newAvatar.channel.avatar = "https://yt3.ggpht.com/mina-fictional-2=s800";
    expect(ogFileFor(recapContext(newAvatar))).not.toBe(ogFileFor(ctx));
  });

  // The review of the whole branch: a platform keeps a preview for a long time, and an image drawn another way under the name of the old
  // one would be shown as the old one. The name hashes the version of the layouts as well, so that a change to how the images are drawn,
  // made after some were published, gives every one of them a new name.
  it("moves with the version of the layouts, so that an image drawn another way after it was published has another name", () => {
    const ctx = recapContext();
    const names = [1, 2, 3].map((version) => ogFileFor(ctx, version));
    expect(new Set(names).size).toBe(3);
    for (const name of names) expect(name).toMatch(new RegExp(`^${MINA_ID}-[0-9a-f]{10}\\.png$`));
    expect(ogFileFor(ctx)).toBe(ogFileFor(ctx, OG_LAYOUT_VERSION));
    expect(Number.isInteger(OG_LAYOUT_VERSION) && OG_LAYOUT_VERSION >= 1).toBe(true);
  });
});

describe("buildContext", () => {
  it("is the context of a listed channel's document in a period, on the channel's main slug", () => {
    const data = buildOf([yearOf()]);
    const ctx = buildContext(data, "2026", HITOMI_ID);
    expect(ctx).toEqual({ doc: yearOf(), period: data.index.periods[0], index: data.index, slug: "hitomi" });
  });

  it("is null for what the page could not show either: no document, a period the index lacks, a channel it does not list, a channel with no slug", () => {
    expect(buildContext(buildOf([]), "2026", HITOMI_ID)).toBeNull();
    expect(buildContext(buildOf([yearOf()]), "2027", HITOMI_ID)).toBeNull();
    expect(buildContext(NOTHING_PUBLISHED(), "2026", HITOMI_ID)).toBeNull();
    // A document the snapshot holds for a channel the index no longer lists (withdrawn since) gets no personal preview.
    expect(buildContext(buildOf([yearOf()], [MINA_ID]), "2026", HITOMI_ID)).toBeNull();
    // 汐月ミナ is no channel of the registry, so she has no slug to address a page by.
    expect(buildContext(buildOf([yearDocument()]), "2026", MINA_ID)).toBeNull();
  });
});

// The review of the whole branch: a document that parses (it has its version, its ids and its card list, which is all `parseRecapDocument`
// asks) but lacks a block that the summary reads used to stop the whole build, from the route that draws its image and from the metadata of
// its page. It is a recap with nothing to draw, as one that cannot be read is: its page gets the generic preview and the others are built.
// The build says so in the log, with the channel and the period and nothing of what the document holds.
describe("a recap whose summary cannot be built", () => {
  const CHANNELS = Object.keys(channelProfiles);
  /** A year of the registry's `n`th channel (each test has a channel of its own, since the build says it once for each) with the block of totals gone. */
  function withoutTotals(n: number): RecapDocument {
    const doc = yearOf(CHANNELS[n]!);
    doc.totals = null as unknown as RecapDocument["totals"];
    doc.channel.displayName = "秘密の名前ミナ";
    return doc;
  }
  const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

  it("is no recap to draw, and the log names the channel and the period and says nothing of the document", () => {
    const warn = quiet();
    const data = buildOf([withoutTotals(10)]);
    expect(buildContext(data, "2026", CHANNELS[10]!)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = warn.mock.calls[0]!.map(String).join(" ");
    expect(line).toContain(CHANNELS[10]!);
    expect(line).toContain("2026");
    expect(line).not.toContain("秘密の名前ミナ");
    expect(line).not.toMatch(/Cannot read|TypeError/);
  });

  it("says so once, however often the build asks for it: every image and every page asks", () => {
    const warn = quiet();
    const data = buildOf([withoutTotals(11)]);
    for (let asked = 0; asked < 5; asked += 1) expect(buildContext(data, "2026", CHANNELS[11]!)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("says nothing of a recap that can be drawn", () => {
    const warn = quiet();
    expect(buildContext(buildOf([yearOf()]), "2026", HITOMI_ID)).not.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("has no personal image, and the other channels of the year keep theirs", () => {
    quiet();
    const good = yearOf(HITOMI_ID);
    const data = buildOf([withoutTotals(12), good]);
    expect(personalOgFiles(data, 2026).map(({ ctx }) => ctx.doc.channel.id)).toEqual([HITOMI_ID]);
    build.data = data;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T12:00:00+08:00") });
    expect(generateStaticParams()).toEqual([
      { year: "2026", file: "generic.png" },
      { year: "2026", file: ogFileFor(buildContext(data, "2026", HITOMI_ID)!) },
    ]);
  });

  // The final review (S3): one document that cannot be drawn is no reason to keep the others from their previews, and the build only
  // warns. A regression in what draws the summary would be every document at once, and a green build would ship the generic image for
  // every channel of the year. So a year whose index lists two or more channels, and in which none of them gets an image of its own, stops
  // the build. A year that lists a single channel only warns: one odd document is what the warning is for (Ruling R49).
  describe("in a year where none of the listed channels gets an image of its own", () => {
    const nowIn2026 = () => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T12:00:00+08:00") });

    it("stops the build, and says which year and how many channels, after the warning that each of them was given", () => {
      const warn = quiet();
      build.data = buildOf([withoutTotals(14), withoutTotals(15)]);
      nowIn2026();
      expect(() => generateStaticParams()).toThrow(/recap 2026: .*lists 2 channels\b.* none of them has a preview image of its own/);
      expect(warn).toHaveBeenCalledTimes(2);
    });

    it("only warns for a year that lists a single channel whose document cannot be drawn: that is one odd document, and the warning names it", () => {
      const warn = quiet();
      build.data = buildOf([withoutTotals(16)]);
      nowIn2026();
      expect(generateStaticParams()).toEqual([{ year: "2026", file: "generic.png" }]);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = warn.mock.calls[0]!.map(String).join(" ");
      expect(line).toContain(CHANNELS[16]!);
      expect(line).toContain("2026");
    });

    it("stops the build when the year lists channels whose documents were not downloaded", () => {
      build.data = buildOf([], [HITOMI_ID, CHANNELS[17]!]);
      nowIn2026();
      expect(() => generateStaticParams()).toThrow(/recap 2026: .*lists 2 channels/);
    });

    it("looks at each year of the build by itself", () => {
      quiet();
      const data = buildOf([yearOf()]);
      const second = structuredClone(data.index.periods[0]!);
      second.id = "2027";
      second.channels = [CHANNELS[18]!, CHANNELS[19]!].map((id) => ({ id, displayName: "秘密の名前ミナ" }));
      data.index.periods.unshift(second);
      build.data = data;
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T00:00:00+08:00") });
      expect(() => generateStaticParams()).toThrow(/recap 2027: /);
    });

    it("does not stop a build that has nothing to draw: no year listed, or a year that lists no channel", () => {
      nowIn2026();
      build.data = NOTHING_PUBLISHED();
      expect(generateStaticParams()).toEqual([{ year: "2026", file: "generic.png" }]);
      build.data = buildOf([], []);
      expect(generateStaticParams()).toEqual([{ year: "2026", file: "generic.png" }]);
    });
  });

  it("gives its page the year's generic image and the generic line, and does not stop the page", () => {
    quiet();
    const data = buildOf([withoutTotals(13)]);
    expect(recapMetadata(CHANNELS[13]!, 2026, data)).toMatchObject({
      description: GENERIC_DESCRIPTION,
      openGraph: { description: GENERIC_DESCRIPTION, images: [{ url: "/recap/og/2026/generic.png", width: 1200, height: 630, alt: "2026 直播回顧" }] },
      twitter: { card: "summary_large_image" },
    });
  });
});

describe("personalOgFiles", () => {
  it("lists a file for every channel the year lists whose document was downloaded and that has a slug", () => {
    const other = Object.keys(channelProfiles).find((id) => id !== HITOMI_ID)!;
    const data = buildOf([yearOf(), yearOf(other), yearDocument()], [HITOMI_ID, other, MINA_ID, "UCwithdrawn0000000000000"]);
    const files = personalOgFiles(data, 2026);
    expect(files.map(({ ctx }) => ctx.doc.channel.id)).toEqual([HITOMI_ID, other]);
    expect(files.map(({ file }) => file)).toEqual(files.map(({ ctx }) => ogFileFor(ctx)));
    expect(files.map(({ ctx }) => ctx.slug)).toEqual(["hitomi", channelProfiles[other]!.slug]);
  });

  it("lists nothing for a year the index does not list", () => {
    expect(personalOgFiles(buildOf([yearOf()]), 2027)).toEqual([]);
    expect(personalOgFiles(NOTHING_PUBLISHED(), 2026)).toEqual([]);
  });
});

describe("the route's static params", () => {
  it("is static, and makes no image the build did not ask for", () => {
    expect(dynamic).toBe("force-static");
    expect(dynamicParams).toBe(false);
  });

  it("is a generic image for every year of the build and a personal one for every published channel", () => {
    build.data = buildOf([yearOf()]);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T00:00:00+08:00") });
    const file = ogFileFor(buildContext(build.data, "2026", HITOMI_ID)!);
    expect(generateStaticParams()).toEqual([
      { year: "2026", file: "generic.png" },
      { year: "2026", file },
      { year: "2027", file: "generic.png" },
    ]);
  });

  it("is the generic image of the year of the build while nothing is published", () => {
    build.data = NOTHING_PUBLISHED();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T12:00:00+08:00") });
    expect(generateStaticParams()).toEqual([{ year: "2026", file: "generic.png" }]);
  });
});

/** What Google Fonts answers a client it does not know, such as Node's fetch: one stylesheet per family, with a TrueType file for each weight. */
function fontsNetwork(fail: (url: string) => number | null = () => null, omit: (url: string) => boolean = () => false) {
  const requested: string[] = [];
  const fetchImpl = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    requested.push(url);
    const status = fail(url);
    if (status !== null) return new Response("failed", { status });
    if (url.startsWith("https://fonts.googleapis.com/css2?")) {
      const family = /family=([^:&]+)/.exec(url)![1]!.toLowerCase().replace(/\+/g, "-");
      const weights = [400, 700, 900].filter((weight) => !(weight === 700 && omit(url)));
      const faces = weights.map((weight) => (
        `@font-face {\n  font-family: '${family}';\n  font-style: normal;\n  font-weight: ${weight};\n`
        + `  src: url(https://fonts.gstatic.test/${family}-${weight}.ttf) format('truetype');\n}`
      ));
      return new Response(faces.join("\n"));
    }
    if (url.startsWith("https://fonts.gstatic.test/")) return new Response(new TextEncoder().encode(url)); // the bytes say which file they are
    return new Response("not found", { status: 404 });
  };
  return Object.assign(fetchImpl, { requested });
}

/** The text a stylesheet request asks a family for. */
const requestedText = (requested: string[], family: string): string => {
  const url = requested.find((request) => request.includes(`family=${family}:`));
  return decodeURIComponent(/&text=(.*)$/.exec(url ?? "")?.[1] ?? "");
};

/** The characters of a text that DM Sans lacks, each once: all but the printable ASCII, from the space to the tilde, which is all the Chinese and Japanese fonts are asked for. */
const beyondAscii = (text: string): string => [...new Set(text)].filter((character) => !/[ -~]/.test(character)).join("");

describe("ogFonts", () => {
  const CSS = "https://fonts.googleapis.com/css2?family=";

  it("asks for DM Sans in full and for the Chinese and Japanese subsets of the characters it is given that DM Sans lacks, once each", async () => {
    const network = fontsNetwork();
    await ogFonts("汐月ミナ 2026 汐月", network);
    expect(network.requested[0]).toBe(`${CSS}DM+Sans:wght@400;700;900`);
    const text = encodeURIComponent("汐月ミナ");
    expect(network.requested).toContain(`${CSS}Noto+Sans+TC:wght@400;700;900&text=${text}`);
    expect(network.requested).toContain(`${CSS}Noto+Sans+JP:wght@400;700;900&text=${text}`);
  });

  // Satori measures every character in the first font of the stack that has it, which is DM Sans for ASCII, but draws a word in the font
  // of its first character. In a Noto subset that held ASCII, the Latin letters and the space of 「実Hitomi的 2026」 would be drawn in Noto,
  // at Noto's widths, while the next word is placed at DM Sans's: the space after 「的」 shrinks, grows or goes.
  it("keeps every ASCII character out of the Chinese and Japanese subsets, so that Latin letters, digits and spaces are drawn in DM Sans", async () => {
    const network = fontsNetwork();
    await ogFonts("実Hitomi的 2026 · YouTube × Twitch 10/1 起", network);
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) {
      const asked = requestedText(network.requested, family);
      expect(asked).toBe("実的·×起"); // what is not ASCII, in the order it comes: 「·」 and 「×」 are DM Sans's own, and words of their own
      expect(asked).not.toMatch(/[ -~]/);
    }
    expect(network.requested[0]).not.toContain("text="); // DM Sans comes whole
  });

  it("asks the Chinese and Japanese subsets for a character no image draws when there is no other, since an empty text is answered with the whole font", async () => {
    const network = fontsNetwork();
    const fonts = await ogFonts("Hitomi 2026", network);
    expect(fonts).toHaveLength(9);
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) expect(requestedText(network.requested, family)).toBe(String.fromCodePoint(0x3000)); // the ideographic space
  });

  it("returns the three weights of the three families, each with the file its stylesheet names for it", async () => {
    const fonts = await ogFonts("汐", fontsNetwork());
    expect(fonts).toHaveLength(9);
    expect(fonts.map(({ name, weight, style }) => [name, weight, style])).toEqual([
      ["DM Sans", 400, "normal"], ["DM Sans", 700, "normal"], ["DM Sans", 900, "normal"],
      ["Noto Sans TC", 400, "normal"], ["Noto Sans TC", 700, "normal"], ["Noto Sans TC", 900, "normal"],
      ["Noto Sans JP", 400, "normal"], ["Noto Sans JP", 700, "normal"], ["Noto Sans JP", 900, "normal"],
    ]);
    const files = fonts.map(({ data }) => new TextDecoder().decode(data));
    expect(files[0]).toBe("https://fonts.gstatic.test/dm-sans-400.ttf");
    expect(files[5]).toBe("https://fonts.gstatic.test/noto-sans-tc-900.ttf");
    expect(files[7]).toBe("https://fonts.gstatic.test/noto-sans-jp-700.ttf");
  });

  it("rejects when a stylesheet is not OK", async () => {
    await expect(ogFonts("汐", fontsNetwork((url) => (url.includes("Noto+Sans+JP") ? 500 : null)))).rejects.toThrow(/500.*Noto\+Sans\+JP/);
    await expect(ogFonts("汐", fontsNetwork((url) => (url.includes("DM+Sans") ? 404 : null)))).rejects.toThrow(/404.*DM\+Sans/);
  });

  it("rejects when a font file is not OK", async () => {
    await expect(ogFonts("汐", fontsNetwork((url) => (url.endsWith("noto-sans-tc-900.ttf") ? 503 : null)))).rejects.toThrow(/503.*noto-sans-tc-900\.ttf/);
  });

  it("rejects when a stylesheet has no file for a weight, since a missing weight would be drawn in another one", async () => {
    await expect(ogFonts("汐", fontsNetwork(() => null, (url) => url.includes("DM+Sans")))).rejects.toThrow(/700.*DM Sans/);
  });
});

describe("textOf", () => {
  const Part = ({ label }: { label: string }) => createElement("b", null, label);

  it("is every string and number below an element, in order, whatever holds it", () => {
    const tree = createElement(
      "div", { style: { display: "flex" } },
      "汐", createElement("span", null, 512, " 小時"), [createElement("i", { key: "a" }, "場")], null, false, undefined,
      createElement(Fragment, null, "天", "·"),
    );
    expect(textOf(tree)).toBe("汐512 小時場天·");
  });

  it("goes into a component, as satori does when it draws one", () => {
    expect(textOf(createElement("div", null, createElement(Part, { label: "內" }), "外"))).toBe("內外");
  });
});

describe("avatarDataUrl", () => {
  const png = readFileSync(join(import.meta.dirname, "..", "..", "app", "icon.png"));
  const answer = (response: () => Response) => vi.fn(async () => response());

  it("is the picture as a data URL of its own type", async () => {
    const fetchImpl = answer(() => new Response(png, { headers: { "content-type": "image/png" } }));
    expect(await avatarDataUrl("https://yt3.ggpht.com/a=s800", fetchImpl)).toBe(`data:image/png;base64,${png.toString("base64")}`);
    expect(fetchImpl).toHaveBeenCalledWith("https://yt3.ggpht.com/a=s800", expect.anything());
  });

  it("names the type by what the file is, and not by what the host says it is, for the JPEG and the GIF that satori also draws", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const gif = Buffer.from("GIF89a\u0001\u0000\u0001\u0000", "latin1");
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response(jpeg, { headers: { "content-type": "application/octet-stream" } }))))
      .toBe(`data:image/jpeg;base64,${jpeg.toString("base64")}`);
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response(gif)))).toBe(`data:image/gif;base64,${gif.toString("base64")}`);
  });

  it("is null when there is no picture to ask for, or the host does not give one, so the avatar falls back to the initial", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await avatarDataUrl(null, answer(() => new Response(png)))).toBeNull();
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response("gone", { status: 404 })))).toBeNull();
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response("<html>", { headers: { "content-type": "text/html" } })))).toBeNull();
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", vi.fn(async () => { throw new TypeError("fetch failed"); }))).toBeNull();
  });

  it("is null for a picture satori cannot draw, as a WebP is, because drawing it would fail the whole image and with it the build", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const webp = Buffer.from("RIFF$\u0000\u0000\u0000WEBPVP8 ", "latin1");
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response(webp, { headers: { "content-type": "image/webp" } })))).toBeNull();
  });

  // The review of the whole branch: every way the avatar could fail was silent, so a build whose host refused it (or whose pictures were
  // all WebP) drew the initial for every channel and said nothing. The build goes on with the initial, as before, and the log says which
  // avatar was left out and why.
  describe("in the log", () => {
    const webp = Buffer.from("RIFF$\u0000\u0000\u0000WEBPVP8 ", "latin1");
    const lines = (warn: { mock: { calls: unknown[][] } }) => warn.mock.calls.map((call) => call.map(String).join(" "));

    it("names the avatar and what the host answered, when it did not answer with the picture", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await avatarDataUrl("https://yt3.ggpht.com/gone", answer(() => new Response("gone", { status: 404 })))).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(lines(warn)[0]).toContain("https://yt3.ggpht.com/gone");
      expect(lines(warn)[0]).toContain("404");
    });

    it("names the avatar and the failure, when the host cannot be reached", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await avatarDataUrl("https://yt3.ggpht.com/down", vi.fn(async () => { throw new TypeError("fetch failed"); }))).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(lines(warn)[0]).toContain("https://yt3.ggpht.com/down");
      expect(lines(warn)[0]).toContain("fetch failed");
    });

    it("names the avatar and the kinds of picture the preview can draw, when what it got is another kind", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await avatarDataUrl("https://yt3.ggpht.com/webp", answer(() => new Response(webp, { headers: { "content-type": "image/webp" } })))).toBeNull();
      expect(await avatarDataUrl("https://yt3.ggpht.com/html", answer(() => new Response("<html>", { headers: { "content-type": "text/html" } })))).toBeNull();
      expect(warn).toHaveBeenCalledTimes(2);
      for (const [index, address] of ["https://yt3.ggpht.com/webp", "https://yt3.ggpht.com/html"].entries()) {
        expect(lines(warn)[index]).toContain(address);
        expect(lines(warn)[index]).toContain("PNG, JPEG or GIF");
      }
    });

    it("says that the host did not answer in time, when it did not", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new DOMException("The operation timed out.", "TimeoutError")));
      const hangs = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => reject(init?.signal?.reason)));
      expect(await avatarDataUrl("https://yt3.ggpht.com/slow", hangs as unknown as typeof fetch)).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(lines(warn)[0]).toContain("https://yt3.ggpht.com/slow");
      expect(lines(warn)[0]).toContain("timed out");
    });

    it("says nothing when there is no avatar to ask for, or when the picture is had", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await avatarDataUrl(null, answer(() => new Response(png)))).toBeNull();
      expect(await avatarDataUrl("", answer(() => new Response(png)))).toBeNull();
      expect(await avatarDataUrl("https://yt3.ggpht.com/a", answer(() => new Response(png)))).not.toBeNull();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it("gives up on a host that does not answer in time, rather than hold the build", async () => {
    // The timeout is a real one (AbortSignal.timeout, which fake timers do not drive), so the test has it run out at once.
    const expired = AbortSignal.abort(new DOMException("The operation timed out.", "TimeoutError"));
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(expired);
    const hangs = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) reject(init.signal.reason);
      else init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await avatarDataUrl("https://yt3.ggpht.com/a", hangs as unknown as typeof fetch)).toBeNull();
    expect(timeout).toHaveBeenCalledWith(expect.any(Number));
    expect(hangs).toHaveBeenCalledWith("https://yt3.ggpht.com/a", { signal: expired });
  });
});

describe("the summary image", () => {
  const view = summaryView(recapContext());
  const AVATAR = "data:image/png;base64,AAAA";
  const markup = (avatar: string | null, shown = view) => renderToStaticMarkup(createElement(OgSummary, { view: shown, avatar }));
  const textOfSummary = (avatar: string | null, shown = view) => textOf(createElement(OgSummary, { view: shown, avatar }));

  it("shows who and when, the coverage, the hours, the four pills, the address and the footnote", () => {
    const text = textOfSummary(AVATAR);
    for (const shown of [
      "汐月ミナ的\u00a02026", "YouTube 全年 · Twitch 10/1 起", "512", "小時", "182 場", "168 天", "最長 11.6 小時", "黃金時段 × 穩定",
      "timeline.oshi.tw/recap/2026/mina", "非官方統計 · 算到 2026/12/31",
    ]) expect(text).toContain(shown);
  });

  it("is the summary view's own strings, the period of the headline held whole by no-break spaces: the pills are the shared ones, and nothing is counted again", () => {
    const text = textOfSummary(AVATAR);
    expect(text).toBe(
      `汐月ミナ的\u00a02026${view.coverage}${view.hours}小時182 場168 天最長 11.6 小時黃金時段 × 穩定${view.url}${view.footnote}`,
    );
    expect(text.replaceAll("\u00a0", " ")).toBe(
      `${view.headline}${view.coverage}${view.hours}小時182 場168 天最長 11.6 小時黃金時段 × 穩定${view.url}${view.footnote}`,
    );
  });

  // Ruling R42: the landscape share image draws the same headline, and both break its lines the same way. Satori breaks a line by the
  // Unicode line breaking rules, so the period stays whole at its no-break spaces and a number stays with its unit.
  const headlineStyle = (name: string): string => {
    const doc = yearDocument();
    doc.channel.displayName = name;
    return /style="([^"]*font-weight:900;line-height:1\.15[^"]*)"/.exec(markup(AVATAR, summaryView(recapContext(doc))))![1]!;
  };

  // Satori's balance measures a text in lines that its clamp has already cut off after two, so with a clamp it cannot tell two lines from
  // more: it shrinks the width to half of the longest line, and cuts off the end of a headline that fits in two (the review of the whole
  // branch: 「星野ユメカ 3 週年記念ライブ的 2026」 came out as 「星野ユメカ」 and 「3 週年記念ライ…」). So a headline that goes in two lines is
  // balanced and has no clamp, and one that does not is clamped and not balanced.
  it.each([
    ["汐月ミナ", "a line"],
    ["音魂ヒビク / Otodama Hibiku", "two lines"],
    ["星野ユメカ 3 週年記念ライブ", "two lines, with a number in it"],
  ])("balances the lines of a headline that goes in two, and gives it no clamp: %s (%s)", (name) => {
    const style = headlineStyle(name);
    expect(style).toContain("text-wrap:balance");
    expect(style).not.toContain("line-clamp");
  });

  it("cuts off a headline that does not go in two lines at 14 px after two, and does not balance it", () => {
    const style = headlineStyle("あ".repeat(40));
    expect(style).toContain("line-clamp:2");
    expect(style).not.toContain("text-wrap");
    expect(style).toContain("font-size:42px");
  });

  it("never asks satori for a balance and a clamp together", () => {
    for (const name of ["汐月ミナ", "音魂ヒビク / Otodama Hibiku", "あ".repeat(31), "あ".repeat(32), LONGEST_NAME, "あ".repeat(80)]) {
      const style = headlineStyle(name);
      expect(style.includes("text-wrap:balance") && style.includes("line-clamp"), name).toBe(false);
      expect(style.includes("text-wrap:balance") || style.includes("line-clamp:2"), name).toBe(true);
    }
  });

  // Satori draws U+2060, the word joiner of the share image, as a gap as wide as a space, and U+FEFF, which breaks no line either, as
  // nothing (Ruling R43, check (d)): the two characters of a unit are held by that one.
  it("holds a number in a name to its unit, and the two characters of the unit to each other, with no word joiner in it", () => {
    const named = (name: string) => {
      const doc = yearDocument();
      doc.channel.displayName = name;
      return textOfSummary(AVATAR, summaryView(recapContext(doc)));
    };
    expect(named("星見ミナ 3 週年紀念")).toContain("星見ミナ 3\u00a0週\ufeff年紀念的\u00a02026");
    expect(named("連續 8 小時的星見ミナ")).toContain("連續 8\u00a0小\ufeff時的星見ミナ的\u00a02026");
    expect(named("星見ミナ 3 週年紀念")).not.toContain("\u2060");
  });

  // hydai, 2026-12-11 (option A): a Chinese numeral in a name is held to its unit by the same joiner, and never by the word joiner that satori draws as a gap.
  it("holds a Chinese numeral in a name to its unit with the zero width no-break space, and with no word joiner in it", () => {
    const named = (name: string) => {
      const doc = yearDocument();
      doc.channel.displayName = name;
      return textOfSummary(AVATAR, summaryView(recapContext(doc)));
    };
    expect(named("星見ミナ 二號機")).toContain("星見ミナ 二\ufeff號機的\u00a02026");
    expect(named("十二月的星見ミナ")).toContain("十\ufeff二\ufeff月的星見ミナ的\u00a02026");
    expect(named("星見ミナ 二號機")).not.toContain("\u2060");
  });

  it("leaves out a pill whose value is missing", () => {
    const doc = yearDocument();
    doc.archetype = null;
    doc.summary.longest = null;
    const text = textOfSummary(AVATAR, summaryView(recapContext(doc)));
    expect(text).toContain("182 場");
    expect(text).toContain("168 天");
    expect(text).not.toContain("最長");
    expect(text).not.toContain("×");
  });

  it("draws the avatar when it has the picture, and the initial of the name on the brand's gradient when it does not", () => {
    const GRADIENT = "linear-gradient(135deg, #F9A8D4, #93C5FD)"; // the pink and the blue of the night's accents, as the avatar of the pages has them
    const count = (html: string) => html.split(GRADIENT).length - 1;
    const withPicture = markup(AVATAR);
    const fallback = markup(null);
    expect(withPicture).toContain(`<img src="${AVATAR}"`);
    expect(fallback).not.toContain("<img");
    expect(textOfSummary(null)).toBe(`汐${textOfSummary(AVATAR)}`);
    expect(count(fallback)).toBe(count(withPicture) + 1);
  });

  it("takes the initial of a name that starts with a letter in capitals, as the avatar of the pages does, and V when there is no name", () => {
    expect(textOfSummary(null, { ...view, name: "otodama" })).toMatch(/^O/);
    expect(textOfSummary(null, { ...view, name: "  " })).toMatch(/^V/);
  });

  it("speaks of the VTuber in the third person, like every card, and has none of the words a card may not", () => {
    const text = textOfSummary(AVATAR);
    for (const word of BANNED_WORDS) expect(text).not.toContain(word);
  });

  it("sets the headline in the largest size it fits in: one line at 66 px, two at 54 px, and the longest names in two at 42 px", () => {
    const headlineSize = (name: string): number => {
      const doc = yearDocument();
      doc.channel.displayName = name;
      return Number(/font-size:(\d+)px;font-weight:900;line-height:1\.15/.exec(markup(AVATAR, summaryView(recapContext(doc))))?.[1]);
    };
    expect(headlineSize("汐月ミナ")).toBe(66);
    expect(headlineSize("音魂ヒビク / Otodama Hibiku")).toBe(54);
    expect(headlineSize(LONGEST_NAME)).toBe(42);
  });
});

describe("the generic image", () => {
  const markup = (year: number, coverage: string | null) => renderToStaticMarkup(createElement(OgGeneric, { year, coverage }));
  const text = (year: number, coverage: string | null) => textOf(createElement(OgGeneric, { year, coverage }));

  it("says what the page is, asks the reader, names the coverage and gives the address", () => {
    expect(text(2026, "YouTube 全年 · Twitch 10/1 起")).toBe(
      "2026 直播回顧你推這一年播了多久？點進來看看YouTube 全年 · Twitch 10/1 起timeline.oshi.tw/recap",
    );
  });

  it("has no coverage line for a year that has no wording for one, and nothing personal", () => {
    expect(text(2027, null)).toBe("2027 直播回顧你推這一年播了多久？點進來看看timeline.oshi.tw/recap");
    expect(markup(2027, null)).not.toContain("<img");
  });
});

/** A font file for satori to read: the one next/og carries as its own fallback. The tests have no network, so every family and weight is it. */
const FONT_FILE = readFileSync(join(import.meta.dirname, "..", "..", "node_modules", "next", "dist", "compiled", "@vercel", "og", "Geist-Regular.ttf"));
const AVATAR_URL = "https://yt3.ggpht.com/mina-fictional=s800";

/** The network of a build: Google Fonts, and the avatar host, which answers with the site's own icon or does not. */
function buildNetwork(avatar: "picture" | "gone") {
  const requested: string[] = [];
  const fonts = fontsNetwork();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    requested.push(url);
    if (url === AVATAR_URL) {
      return avatar === "picture"
        ? new Response(readFileSync(join(import.meta.dirname, "..", "..", "app", "icon.png")), { headers: { "content-type": "image/png" } })
        : new Response("gone", { status: 404 });
    }
    if (url.startsWith("https://fonts.gstatic.test/")) return new Response(FONT_FILE);
    return fonts(input);
  });
  return requested;
}

describe("the route", () => {
  const params = (year: string, file: string) => ({ params: Promise.resolve({ year, file }) });
  const request = (year: string, file: string) => new Request(`${SITE}/recap/og/${year}/${file}`);

  /** The response's PNG: its status and type, and the size its IHDR gives. */
  async function drawn(response: Response) {
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, type: response.headers.get("content-type"), ...pngSize(bytes) };
  }

  it("draws the generic image of a year as a 1200 × 630 PNG, with the Chinese and Japanese fonts for exactly the characters it shows that are not ASCII", async () => {
    build.data = NOTHING_PUBLISHED();
    const requested = buildNetwork("picture");
    expect(await drawn(await GET(request("2026", "generic.png"), params("2026", "generic.png")))).toEqual({
      status: 200, type: "image/png", signature: true, width: 1200, height: 630,
    });
    const shown = textOf(createElement(OgGeneric, { year: 2026, coverage: "YouTube 全年 · Twitch 10/1 起" }));
    expect(requestedText(requested, "Noto+Sans+TC")).toBe(beyondAscii(shown));
    expect(requestedText(requested, "Noto+Sans+JP")).toBe(beyondAscii(shown));
    expect(requested.filter((url) => url === AVATAR_URL)).toEqual([]);
  });

  it("draws a year with no coverage wording too", async () => {
    build.data = NOTHING_PUBLISHED();
    buildNetwork("picture");
    expect((await drawn(await GET(request("2027", "generic.png"), params("2027", "generic.png")))).width).toBe(1200);
  });

  it("draws a channel's image with its avatar, from the picture the host gave, and asks the Chinese and Japanese fonts for the characters it shows that are not ASCII", async () => {
    build.data = buildOf([yearOf()]);
    const requested = buildNetwork("picture");
    const file = ogFileFor(buildContext(build.data, "2026", HITOMI_ID)!);
    expect(await drawn(await GET(request("2026", file), params("2026", file)))).toEqual({
      status: 200, type: "image/png", signature: true, width: 1200, height: 630,
    });
    expect(requested).toContain(AVATAR_URL);
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) {
      const asked = requestedText(requested, family);
      for (const shown of ["汐月ミナ的 2026", "YouTube 全年 · Twitch 10/1 起", "512", "182 場", "黃金時段 × 穩定", `timeline.oshi.tw/recap/2026/hitomi`, "非官方統計"]) {
        for (const character of beyondAscii(shown)) expect(asked).toContain(character);
      }
      expect(asked).not.toMatch(/[ -~]/); // no Latin letter, digit or space: DM Sans draws those
      expect(asked).toBe([...new Set(asked)].join("")); // no character twice
    }
  });

  it("draws the image of a channel whose avatar cannot be had, with the initial of its name in the avatar's place", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    build.data = buildOf([yearOf()]);
    buildNetwork("gone");
    const file = ogFileFor(buildContext(build.data, "2026", HITOMI_ID)!);
    expect(await drawn(await GET(request("2026", file), params("2026", file)))).toEqual({
      status: 200, type: "image/png", signature: true, width: 1200, height: 630,
    });
    // The build goes on, and says which avatar it left out.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain(AVATAR_URL);
  });

  it("draws the longest display name of the registry, over two lines, and a channel with no avatar at all", async () => {
    const doc = yearOf();
    doc.channel.displayName = LONGEST_NAME;
    doc.channel.avatar = null;
    build.data = buildOf([doc]);
    const requested = buildNetwork("picture");
    const file = ogFileFor(buildContext(build.data, "2026", HITOMI_ID)!);
    expect((await drawn(await GET(request("2026", file), params("2026", file)))).width).toBe(1200);
    expect(requested).not.toContain(AVATAR_URL);
    expect(requestedText(requested, "Noto+Sans+TC")).toContain("所屬");
  });

  it("answers 404 for a file the build did not name", async () => {
    build.data = buildOf([yearOf()]);
    buildNetwork("picture");
    expect((await GET(request("2026", `${HITOMI_ID}-0000000000.png`), params("2026", `${HITOMI_ID}-0000000000.png`))).status).toBe(404);
    expect((await GET(request("2026", "nothing.png"), params("2026", "nothing.png"))).status).toBe(404);
    expect((await GET(request("abcd", "generic.png"), params("abcd", "generic.png"))).status).toBe(404);
  });
});

describe("the metadata of a recap page", () => {
  const params = (slug: string, year = "2026") => ({ params: Promise.resolve({ year, slug }) });
  const published = () => {
    build.data = buildOf([yearOf()]);
    return ogFileFor(buildContext(build.data, "2026", HITOMI_ID)!);
  };

  it("shows a published recap's own image and its numbers, in a large-image card", () => {
    const file = published();
    const metadata = recapMetadata(HITOMI_ID, 2026, build.data!);
    const title = "汐月ミナ的 2026 直播回顧｜timeline.oshi.tw";
    const description = "汐月ミナ的 2026 直播回顧：播了 512 小時、開了 182 場";
    expect(metadata).toMatchObject({
      title, description,
      alternates: { canonical: `${SITE}/recap/2026/hitomi` },
      openGraph: {
        type: "website", locale: "zh_TW", siteName: "timeline.oshi.tw", title, description, url: `${SITE}/recap/2026/hitomi`,
        images: [{ url: `/recap/og/2026/${file}`, width: 1200, height: 630, alt: description }],
      },
      twitter: { card: "summary_large_image" },
    });
    expect(file).toMatch(new RegExp(`^${HITOMI_ID}-[0-9a-f]{10}\\.png$`));
  });

  it("shows the year's generic image and no numbers while the year is not published", () => {
    build.data = buildOf([yearOf()]);
    const metadata = recapMetadata(HITOMI_ID, 2027, build.data);
    expect(metadata).toMatchObject({
      description: GENERIC_DESCRIPTION,
      openGraph: { description: GENERIC_DESCRIPTION, images: [{ url: "/recap/og/2027/generic.png", width: 1200, height: 630, alt: "2027 直播回顧" }] },
      twitter: { card: "summary_large_image" },
    });
  });

  it("shows the generic image when the channel is listed but its document could not be read, or is not listed at all", () => {
    build.data = { ...buildOf([yearOf()]), document: () => null };
    expect(recapMetadata(HITOMI_ID, 2026, build.data)).toMatchObject({
      description: GENERIC_DESCRIPTION, openGraph: { images: [{ url: "/recap/og/2026/generic.png" }] },
    });
    build.data = buildOf([yearOf()], [MINA_ID]);
    expect(recapMetadata(HITOMI_ID, 2026, build.data)).toMatchObject({ openGraph: { images: [{ url: "/recap/og/2026/generic.png" }] } });
  });

  it("is on the channel's main slug, with the main slug's image, whichever alias the page was reached by", async () => {
    const file = published();
    for (const slug of [hitomi.slug, ...hitomi.aliases]) {
      expect(await generateMetadata(params(slug))).toMatchObject({
        alternates: { canonical: `${SITE}/recap/2026/hitomi` },
        openGraph: { url: `${SITE}/recap/2026/hitomi`, images: [{ url: `/recap/og/2026/${file}` }] },
      });
    }
    expect(await generateMetadata(params("実hitomi"))).toMatchObject({ alternates: { canonical: `${SITE}/recap/2026/hitomi` } });
  });

  it("points every page at an image the route builds", () => {
    const file = published();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T00:00:00+08:00") });
    const built = generateStaticParams().map((entry) => `${entry.year}/${entry.file}`);
    const pointedAt = [2026, 2027].map((year) => {
      const [image] = recapMetadata(HITOMI_ID, year, build.data!).openGraph!.images as { url: string }[];
      return image!.url.replace("/recap/og/", "");
    });
    expect(pointedAt).toEqual([`2026/${file}`, "2027/generic.png"]);
    for (const image of pointedAt) expect(built).toContain(image);
  });
});

describe("genericRecapMetadata", () => {
  const nowIn = (iso: string) => Date.parse(iso);

  it("gives /recap and /recap/about the generic image of the newest published year", () => {
    const data = buildOf([yearOf()]);
    for (const [title, path] of [["直播回顧｜timeline.oshi.tw", "/recap"], ["統計方式｜timeline.oshi.tw", "/recap/about"]] as const) {
      expect(genericRecapMetadata(title, path, data, nowIn("2026-12-08T12:00:00+08:00"))).toMatchObject({
        title, description: GENERIC_DESCRIPTION,
        alternates: { canonical: `${SITE}${path}` },
        openGraph: {
          type: "website", locale: "zh_TW", siteName: "timeline.oshi.tw", title, description: GENERIC_DESCRIPTION, url: `${SITE}${path}`,
          images: [{ url: "/recap/og/2026/generic.png", width: 1200, height: 630, alt: "2026 直播回顧" }],
        },
        twitter: { card: "summary_large_image" },
      });
    }
  });

  it("keeps the newest published year's image after a newer year has begun, which has pages of its own", () => {
    const metadata = genericRecapMetadata("直播回顧｜timeline.oshi.tw", "/recap", buildOf([yearOf()]), nowIn("2027-03-01T00:00:00+08:00"));
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: "/recap/og/2026/generic.png" })]);
  });

  it("falls back to the year of the build while nothing is published", () => {
    const metadata = genericRecapMetadata("直播回顧｜timeline.oshi.tw", "/recap", NOTHING_PUBLISHED(), nowIn("2027-03-01T00:00:00+08:00"));
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: "/recap/og/2027/generic.png", alt: "2027 直播回顧" })]);
  });

  it("goes by years only: a published month is not a published year", () => {
    const data = buildOf([yearOf()]);
    data.index.periods = data.index.periods.filter((period) => period.kind === "month"); // 2026-12, 2026-11 and 2026-10
    const metadata = genericRecapMetadata("直播回顧｜timeline.oshi.tw", "/recap", data, nowIn("2027-03-01T00:00:00+08:00"));
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: "/recap/og/2027/generic.png" })]);
  });
});

// scripts/verify-recap-pages.mjs reads the exported site (out/) the way a crawler would, and fails the build when a recap page
// would be shared without a preview. Here it reads an `out/` of its own: the head of each page as Next writes it, and PNGs
// that are only their first 24 bytes, which is all the script reads.
describe("scripts/verify-recap-pages.mjs", () => {
  const tempDirs: string[] = [];
  const PERSONAL = `${HITOMI_ID}-0123456789.png`;

  const pageHtml = (canonical: string, image: string, card = "summary_large_image") =>
    `<!DOCTYPE html><html><head><link rel="canonical" href="${canonical}"/><meta property="og:image" content="${image}"/>`
    + `<meta name="twitter:card" content="${card}"/></head><body></body></html>`;

  /** A new directory for an `out/`, removed again after the test. */
  function tempOut(): string {
    const dir = mkdtempSync(join(tmpdir(), "verify-recap-pages-"));
    tempDirs.push(dir);
    return dir;
  }

  const put = (root: string, path: string, content: string | Buffer) => {
    const file = join(root, path);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, content);
  };

  /**
   * What `next build` leaves for the given years, which is all it takes: a page for every alias, both images and the not-found page. A
   * page is a file named with the slug's own letters, `実hitomi.html`, and its canonical URL spells the main slug percent-encoded.
   */
  function exported(years: string[] = ["2026"]): string {
    const root = tempOut();
    put(root, "recap/404.html", "<html></html>");
    for (const year of years) {
      put(root, `recap/og/${year}/generic.png`, pngHeader(1200, 630));
      put(root, `recap/og/${year}/${PERSONAL}`, pngHeader(1200, 630));
      for (const [id, profile] of Object.entries(channelProfiles)) {
        const canonical = `${SITE}/recap/${year}/${encodeURIComponent(profile.slug)}`;
        const image = `${SITE}/recap/og/${year}/${id === HITOMI_ID ? PERSONAL : "generic.png"}`;
        for (const slug of [profile.slug, ...profile.aliases]) put(root, `recap/${year}/${slug}.html`, pageHtml(canonical, image));
      }
    }
    return root;
  }

  const verify = (root: string) => execFileAsync(process.execPath, [SCRIPT, root]);
  const failsWith = (root: string, message: RegExp | string) => expect(verify(root)).rejects.toMatchObject({ stderr: expect.stringMatching(message) });

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("passes an export in which every alias of every year has its canonical URL, its image and its card", async () => {
    const { stdout } = await verify(exported());
    expect(stdout.trim()).toBe(`Verified ${channelAliases.size} recap pages and their preview images.`);
    expect((await verify(exported(["2026", "2027"]))).stdout.trim()).toBe(`Verified ${2 * channelAliases.size} recap pages and their preview images.`);
  });

  it("also checks the hub and the about page once they are there, and counts them", async () => {
    const root = exported();
    put(root, "recap.html", pageHtml(`${SITE}/recap`, `${SITE}/recap/og/2026/generic.png`));
    put(root, "recap/about.html", pageHtml(`${SITE}/recap/about`, `${SITE}/recap/og/2026/generic.png`));
    expect((await verify(root)).stdout.trim()).toBe(`Verified ${channelAliases.size + 2} recap pages and their preview images.`);
  });

  it("fails a hub or about page whose image is missing, the wrong size or a channel's own, or whose card is the small one", async () => {
    const withHub = (html: string) => { const root = exported(); put(root, "recap.html", html); return root; };
    await failsWith(withHub(pageHtml(`${SITE}/recap`, `${SITE}/recap/og/2028/generic.png`)), /\/recap: .*og\/2028\/generic\.png was not exported/);
    await failsWith(withHub(pageHtml(`${SITE}/recap`, `${SITE}/recap/og/2026/${PERSONAL}`)), /\/recap: .*generic/);
    await failsWith(withHub(pageHtml(`${SITE}/recap`, `${SITE}/recap/og/2026/generic.png`, "summary")), /\/recap: twitter:card/);
    // Only the about page points at this image, so it is the one that fails.
    const small = exported();
    put(small, "recap/og/2027/generic.png", pngHeader(1200, 600));
    put(small, "recap/about.html", pageHtml(`${SITE}/recap/about`, `${SITE}/recap/og/2027/generic.png`));
    await failsWith(small, /\/recap\/about: .*is 1200 × 600, expected 1200 × 630/);
  });

  it("fails when an alias has no page", async () => {
    const root = exported();
    rmSync(join(root, "recap", "2026", "実hitomi.html"));
    await failsWith(root, /\/recap\/2026\/実hitomi: .*not exported/);
  });

  it("fails when a page's canonical URL is not the main slug's, as an alias's own would be", async () => {
    const root = exported();
    put(root, "recap/2026/UC2mtxQezpgWjqMXF6WkuMiw.html", pageHtml(`${SITE}/recap/2026/UC2mtxQezpgWjqMXF6WkuMiw`, `${SITE}/recap/og/2026/${PERSONAL}`));
    await failsWith(root, /\/recap\/2026\/UC2mtxQezpgWjqMXF6WkuMiw: canonical URL is .*\/recap\/2026\/UC2mtxQezpgWjqMXF6WkuMiw, expected .*\/recap\/2026\/hitomi/);
  });

  it("fails when a page's image is not one of this year's, is not on this site, or is not named", async () => {
    const otherYear = exported(["2026", "2027"]);
    put(otherYear, "recap/2026/hitomi.html", pageHtml(`${SITE}/recap/2026/hitomi`, `${SITE}/recap/og/2027/generic.png`));
    await failsWith(otherYear, /\/recap\/2026\/hitomi: og:image is .*\/recap\/og\/2027\/generic\.png/);
    const otherHost = exported();
    put(otherHost, "recap/2026/hitomi.html", pageHtml(`${SITE}/recap/2026/hitomi`, "https://example.com/recap/og/2026/generic.png"));
    await failsWith(otherHost, /\/recap\/2026\/hitomi: og:image is https:\/\/example\.com/);
    const noImage = exported();
    put(noImage, "recap/2026/hitomi.html", `<html><head><link rel="canonical" href="${SITE}/recap/2026/hitomi"/><meta name="twitter:card" content="summary_large_image"/></head></html>`);
    await failsWith(noImage, /\/recap\/2026\/hitomi: .*no og:image/);
  });

  it("fails when the image a page names was not exported, is not 1200 × 630, or is not a PNG", async () => {
    const missing = exported();
    rmSync(join(missing, "recap", "og", "2026", PERSONAL));
    await failsWith(missing, new RegExp(`${PERSONAL}.* not exported`));
    const wrongSize = exported();
    put(wrongSize, `recap/og/2026/${PERSONAL}`, pngHeader(1200, 628));
    await failsWith(wrongSize, new RegExp(`${PERSONAL}.* is 1200 × 628, expected 1200 × 630`));
    const notPng = exported();
    put(notPng, `recap/og/2026/${PERSONAL}`, Buffer.from("<!DOCTYPE html><html><body>not an image at all</body></html>"));
    await failsWith(notPng, new RegExp(`${PERSONAL}.* is not a PNG`));
    const empty = exported();
    put(empty, `recap/og/2026/${PERSONAL}`, Buffer.alloc(0));
    await failsWith(empty, new RegExp(`${PERSONAL}.* is not a PNG`));
  });

  it("fails when a page's card is not the large-image one", async () => {
    const root = exported();
    put(root, "recap/2026/hitomi.html", pageHtml(`${SITE}/recap/2026/hitomi`, `${SITE}/recap/og/2026/${PERSONAL}`, "summary"));
    await failsWith(root, /\/recap\/2026\/hitomi: twitter:card is summary, expected summary_large_image/);
  });

  it("fails when the not-found page was not exported (decision 20), or when no year was", async () => {
    const root = exported();
    rmSync(join(root, "recap", "404.html"));
    await failsWith(root, /out\/recap\/404\.html was not exported/);
    const noYears = tempOut();
    put(noYears, "recap/404.html", "<html></html>");
    await failsWith(noYears, /no recap year pages/);
  });
});
