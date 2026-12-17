// @vitest-environment node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { ImageResponse } from "next/og";
import { createElement, Fragment, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShareFrame } from "@/app/components/recap/ShareFrame";
import { paletteVars } from "@/app/components/recap/surfaces";
import { generateMetadata } from "@/app/recap/[year]/[slug]/page";
import { GET, dynamic, dynamicParams, generateStaticParams } from "@/app/recap/og/[year]/[file]/route";
import { OgGeneric, OgSummary } from "@/app/recap/og/OgImages";
import { channelAliases, channelProfiles } from "@/lib/channel-aliases";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { genericRecapMetadata, recapMetadata } from "@/lib/recap/metadata";
import { DEFAULT_PALETTE, PALETTE_ROLES, oklchOfHex, paletteOf, type Palette } from "@/lib/recap/palette";
import {
  GENERIC_OG_FILE, OG_LAYOUT_VERSION, avatarDataUrl, buildContext, ogFileFor, ogFonts, ogImagePath, personalOgFiles, recapOgFonts, textOf,
} from "@/lib/recap/og";
import type { RecapDocument } from "@/lib/recap/types";
import { summaryView, type SummaryView } from "@/lib/recap/views/labels";
import { MINA_ID, NAME_22, NAME_BEYOND, recapContext, recapIndex, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { NOT_IN_AN_IMAGE } from "./card-helpers";
import { BANNED_WORDS } from "./copy-guard";

// The link previews of the recap pages (UI §8, data §6.9): the file names of the images, their fonts, their two layouts, the
// route that exports them, the metadata that points at them, and the script that checks the exported site. Every expected
// string is written out by hand. In the fixtures 汐月ミナ's year is 512 hours, 182 sessions and 168 days, and her recap is
// filed under the registry's channel with the slug `hitomi` (FOMIRA_ID here), where a test needs a channel the build knows a
// slug for: the numbers stay fictional.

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
const [FOMIRA_ID, fomira] = Object.entries(channelProfiles).find(([, profile]) => profile.slug === "hitomi")!;
const GENERIC_DESCRIPTION = "你推這一年播了多久？點進來看看";
/** The longest name in the registry, which is the headline the layout has the least room for. */
const LONGEST_NAME = Object.values(channelProfiles).map((profile) => profile.name).reduce((longest, name) => (name.length > longest.length ? name : longest));

/** 汐月ミナ's 2026 recap, filed under a channel of the registry. */
function yearOf(channelId: string = FOMIRA_ID): RecapDocument {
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
    listedPalettes: () => ({}),
    timelineFont: () => null,
  };
}

/** What the build read while nothing is published. */
const NOTHING_PUBLISHED = (): RecapBuildData => ({
  index: { version: "1.0.0", generated_at: "", periods: [] }, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null,
});

/**
 * The palettes the link preview is looked at in: the violet of the mockups, the default pink, and a base of each other route (Review Focus 5),
 * a bright one with dark text on it and a pastel one.
 */
const PALETTES = {
  violet: paletteOf(oklchOfHex("#6A58E0"), null),
  default: DEFAULT_PALETTE,
  bright: paletteOf({ L: 0.86, C: 0.16, h: 95 }, null),
  pastel: paletteOf({ L: 0.82, C: 0.06, h: 340 }, null),
} satisfies Record<string, Palette>;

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
    const a = ogFileFor(recapContext(), DEFAULT_PALETTE);
    expect(a).toMatch(new RegExp(`^${MINA_ID}-[0-9a-f]{10}\\.png$`));
    expect(ogFileFor(recapContext(), DEFAULT_PALETTE)).toBe(a);
    const later = yearDocument();
    later.generated_at = "2027-02-01T00:00:00Z";
    expect(ogFileFor(recapContext(later), DEFAULT_PALETTE)).toBe(a); // the same image keeps the same name
    const changed = yearDocument();
    changed.totals.minutes += 60;
    expect(ogFileFor(recapContext(changed), DEFAULT_PALETTE)).not.toBe(a); // a new number gets a new name (data §6.9)
  });

  it("is the first ten digits of the SHA-256 of the layout's version, the summary's view and the palette, so the name moves with anything the image shows", () => {
    const ctx = recapContext();
    const hash = createHash("sha256")
      .update(`${OG_LAYOUT_VERSION}:${JSON.stringify(summaryView(ctx))}:${JSON.stringify(DEFAULT_PALETTE)}`)
      .digest("hex").slice(0, 10);
    expect(ogFileFor(ctx, DEFAULT_PALETTE)).toBe(`${MINA_ID}-${hash}.png`);
    const renamed = yearDocument();
    renamed.channel.displayName = "汐月ミナ（改名）";
    expect(ogFileFor(recapContext(renamed), DEFAULT_PALETTE)).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE));
    const newAvatar = yearDocument();
    newAvatar.channel.avatar = "https://yt3.ggpht.com/mina-fictional-2=s800";
    expect(ogFileFor(recapContext(newAvatar), DEFAULT_PALETTE)).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE));
  });

  // The year is published early, counted to 11/30, and again in January, counted whole. The image of the first says 「算到 11/30」, so the second has to
  // be named otherwise, or a platform that keeps the preview of the first would go on showing it for the whole year.
  it("gives a year counted to 11/30 another image name than the same year counted to 12/31", () => {
    const early = yearDocument();
    early.period = { ...early.period, to: "2026-11-30" };
    expect(ogFileFor(recapContext(early), DEFAULT_PALETTE)).not.toBe(ogFileFor(recapContext(), DEFAULT_PALETTE));
  });

  // The image is drawn in the channel's palette, so a colour that changes (an override, or a new avatar sampled again) has to give the image
  // another name, or a platform that keeps a preview would go on showing the old colours.
  it("names a channel's image after its palette too, so that a new colour makes a new name", () => {
    const ctx = recapContext();
    const names = Object.values(PALETTES).map((palette) => ogFileFor(ctx, palette));
    expect(new Set(names).size).toBe(Object.keys(PALETTES).length);
    for (const name of names) expect(name).toMatch(new RegExp(`^${MINA_ID}-[0-9a-f]{10}\\.png$`));
    expect(ogFileFor(ctx, { ...PALETTES.violet })).toBe(ogFileFor(ctx, PALETTES.violet)); // the same colours keep the name
    // Any one role, and the route, which decides the tokens of the base, is enough.
    for (const role of PALETTE_ROLES) {
      expect(ogFileFor(ctx, { ...DEFAULT_PALETTE, [role]: "#123456" }), role).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE));
    }
    expect(ogFileFor(ctx, { ...DEFAULT_PALETTE, route: "pastel" })).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE));
    // A palette read back from palettes.json is the same palette whatever order its keys come in.
    const reordered = Object.fromEntries(Object.entries(DEFAULT_PALETTE).reverse()) as Palette;
    expect(ogFileFor(ctx, reordered)).toBe(ogFileFor(ctx, DEFAULT_PALETTE));
  });

  // The review of the whole branch: a platform keeps a preview for a long time, and an image drawn another way under the name of the old
  // one would be shown as the old one. The name hashes the version of the layouts as well, so that a change to how the images are drawn,
  // made after some were published, gives every one of them a new name. Release 2 drew the year's image again.
  it("moves every name with layout version 2", () => {
    expect(OG_LAYOUT_VERSION).toBe(2);
    const ctx = recapContext();
    const names = [1, 2, 3].map((version) => ogFileFor(ctx, DEFAULT_PALETTE, version));
    expect(new Set(names).size).toBe(3);
    for (const name of names) expect(name).toMatch(new RegExp(`^${MINA_ID}-[0-9a-f]{10}\\.png$`));
    expect(ogFileFor(ctx, DEFAULT_PALETTE)).toBe(ogFileFor(ctx, DEFAULT_PALETTE, 2));
    expect(ogFileFor(ctx, DEFAULT_PALETTE)).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE, 1));
  });
});

describe("buildContext", () => {
  it("is the context of a listed channel's document in a period, on the channel's main slug", () => {
    const data = buildOf([yearOf()]);
    const ctx = buildContext(data, "2026", FOMIRA_ID);
    expect(ctx).toEqual({ doc: yearOf(), period: data.index.periods[0], index: data.index, slug: "hitomi" });
  });

  it("is null for what the page could not show either: no document, a period the index lacks, a channel it does not list, a channel with no slug", () => {
    expect(buildContext(buildOf([]), "2026", FOMIRA_ID)).toBeNull();
    expect(buildContext(buildOf([yearOf()]), "2027", FOMIRA_ID)).toBeNull();
    expect(buildContext(NOTHING_PUBLISHED(), "2026", FOMIRA_ID)).toBeNull();
    // A document the snapshot holds for a channel the index no longer lists (withdrawn since) gets no personal preview.
    expect(buildContext(buildOf([yearOf()], [MINA_ID]), "2026", FOMIRA_ID)).toBeNull();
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
    expect(buildContext(buildOf([yearOf()]), "2026", FOMIRA_ID)).not.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("has no personal image, and the other channels of the year keep theirs", () => {
    quiet();
    const good = yearOf(FOMIRA_ID);
    const data = buildOf([withoutTotals(12), good]);
    expect(personalOgFiles(data, 2026).map(({ ctx }) => ctx.doc.channel.id)).toEqual([FOMIRA_ID]);
    build.data = data;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T12:00:00+08:00") });
    expect(generateStaticParams()).toEqual([
      { year: "2026", file: "generic.png" },
      { year: "2026", file: ogFileFor(buildContext(data, "2026", FOMIRA_ID)!, DEFAULT_PALETTE) },
    ]);
  });

  // The final review (S3): one document that cannot be drawn is no reason to keep the others from their previews, and the build only
  // warns. A regression in what draws the summary would be every document at once, and a green build would ship the generic image for
  // every channel of the year. So a year whose index lists two or more channels, and in which none of them gets an image of its own, stops
  // the build. A year that lists a single channel only warns: one odd document is what the warning is for.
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
      build.data = buildOf([], [FOMIRA_ID, CHANNELS[17]!]);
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
    const other = Object.keys(channelProfiles).find((id) => id !== FOMIRA_ID)!;
    const data = buildOf([yearOf(), yearOf(other), yearDocument()], [FOMIRA_ID, other, MINA_ID, "UCwithdrawn0000000000000"]);
    const files = personalOgFiles(data, 2026);
    expect(files.map(({ ctx }) => ctx.doc.channel.id)).toEqual([FOMIRA_ID, other]);
    expect(files.map(({ file }) => file)).toEqual(files.map(({ ctx }) => ogFileFor(ctx, DEFAULT_PALETTE)));
    expect(files.map(({ ctx }) => ctx.slug)).toEqual(["hitomi", channelProfiles[other]!.slug]);
  });

  // Each channel's image is drawn in the palette the build computed for it, and named after it.
  it("gives each file the palette the build has for its channel, and names the file after it", () => {
    const other = Object.keys(channelProfiles).find((id) => id !== FOMIRA_ID)!;
    const data: RecapBuildData = { ...buildOf([yearOf(), yearOf(other)]), palette: (id) => (id === FOMIRA_ID ? PALETTES.violet : PALETTES.pastel) };
    const files = personalOgFiles(data, 2026);
    expect(files.map(({ palette }) => palette)).toEqual([PALETTES.violet, PALETTES.pastel]);
    expect(files.map(({ file }) => file)).toEqual(files.map(({ ctx, palette }) => ogFileFor(ctx, palette)));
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
    const file = ogFileFor(buildContext(build.data, "2026", FOMIRA_ID)!, DEFAULT_PALETTE);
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

/**
 * What Google Fonts answers a client it does not know, such as Node's fetch: one stylesheet per family, with a TrueType file for each weight
 * it was asked for, or for 400 when it was asked for none, but those that `omit` leaves out. A request with no weight is next/og's own, for a
 * character that no font it was given has: the tests' fonts have none of the Chinese and Japanese ones. The stylesheet has no `unicode-range`,
 * so next/og finds no font in it for them, and goes on with the fonts it has.
 */
function fontsNetwork(fail: (url: string) => number | null = () => null, omit: (url: string, weight: number) => boolean = () => false) {
  const requested: string[] = [];
  const fetchImpl = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    requested.push(url);
    const status = fail(url);
    if (status !== null) return new Response("failed", { status });
    if (url.startsWith("https://fonts.googleapis.com/css2?")) {
      const family = /family=([^:&]+)/.exec(url)![1]!.toLowerCase().replace(/\+/g, "-");
      const asked = /:wght@([\d;]+)/.exec(url)?.[1]?.split(";").map(Number) ?? [400];
      const weights = asked.filter((weight) => !omit(url, weight));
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
  // of its first character. In a Noto subset that held ASCII, the Latin letters and the space of 「碧Fomira的 2026」 would be drawn in Noto,
  // at Noto's widths, while the next word is placed at DM Sans's: the space after 「的」 shrinks, grows or goes.
  it("keeps every ASCII character out of the Chinese and Japanese subsets, so that Latin letters, digits and spaces are drawn in DM Sans", async () => {
    const network = fontsNetwork();
    await ogFonts("碧Fomira的 2026 · YouTube × Twitch 10/1 起", network);
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) {
      const asked = requestedText(network.requested, family);
      expect(asked).toBe("碧的·×起"); // what is not ASCII, in the order it comes: 「·」 and 「×」 are DM Sans's own, and words of their own
      expect(asked).not.toMatch(/[ -~]/);
    }
    expect(network.requested[0]).not.toContain("text="); // DM Sans comes whole
  });

  it("asks the Chinese and Japanese subsets for a character no image draws when there is no other, since an empty text is answered with the whole font", async () => {
    const network = fontsNetwork();
    const fonts = await ogFonts("Fomira 2026", network);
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
    await expect(ogFonts("汐", fontsNetwork(() => null, (url, weight) => url.includes("DM+Sans") && weight === 700))).rejects.toThrow(/700.*DM Sans/);
  });
});

// The year's link preview is the collector's card, set as the card is: its words in Huninn, which has one weight, and its numbers in
// Nunito 800 and 900, with Noto Sans TC and JP after Huninn for a character it does not have. Each is cut down by Google Fonts' `text=` to the
// characters of the image: Huninn to all of them, Nunito to the ASCII, since only numbers are set in it, and Noto to what is beyond ASCII. A
// Latin letter or a space in a Noto file would be measured in Huninn and drawn in Noto (the comment on ogFonts says why).
describe("recapOgFonts", () => {
  const CSS = "https://fonts.googleapis.com/css2?family=";

  it("asks for Huninn 400, Nunito 800 and 900 and the Noto fallbacks, each cut to the image's characters", async () => {
    const network = fontsNetwork();
    const fonts = await recapOgFonts("汐月ミナ 2026 年 512 小時 · 汐月", network);
    expect(network.requested.filter((url) => url.startsWith(CSS))).toEqual([
      `${CSS}Huninn:wght@400&text=${encodeURIComponent("汐月ミナ 206年51小時·…")}`,
      `${CSS}Nunito:wght@800;900&text=${encodeURIComponent(" 20651")}`,
      `${CSS}Noto+Sans+TC:wght@400&text=${encodeURIComponent("汐月ミナ年小時·")}`,
      `${CSS}Noto+Sans+JP:wght@400&text=${encodeURIComponent("汐月ミナ年小時·")}`,
    ]);
    expect(fonts.map(({ name, weight, style }) => [name, weight, style])).toEqual([
      ["Huninn", 400, "normal"], ["Nunito", 800, "normal"], ["Nunito", 900, "normal"], ["Noto Sans TC", 400, "normal"], ["Noto Sans JP", 400, "normal"],
    ]);
    const files = fonts.map(({ data }) => new TextDecoder().decode(data));
    expect(files).toEqual([
      "https://fonts.gstatic.test/huninn-400.ttf", "https://fonts.gstatic.test/nunito-800.ttf", "https://fonts.gstatic.test/nunito-900.ttf",
      "https://fonts.gstatic.test/noto-sans-tc-400.ttf", "https://fonts.gstatic.test/noto-sans-jp-400.ttf",
    ]);
  });

  // Satori ends a name that it cuts off after two lines (a name beyond the longest that is published) with 「…」, which no text of the image holds.
  it("asks Huninn for the 「…」 that satori ends a clamped name with, once, and Noto for no ASCII at all", async () => {
    const network = fontsNetwork();
    await recapOgFonts("汐月ミナ / Shiozuki Mina 2nd Season Official…", network);
    expect(requestedText(network.requested, "Huninn")).toBe("汐月ミナ /ShiozukMna2desOfcl…");
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) expect(requestedText(network.requested, family)).toBe("汐月ミナ…");
  });

  // An empty `text=` is answered with the whole family, split into slices of which the first is not the one the image needs.
  it("asks no family for nothing: a text with no ASCII has no Nunito, and one with nothing beyond ASCII no Noto", async () => {
    const network = fontsNetwork();
    expect((await recapOgFonts("汐月", network)).map(({ name }) => name)).toEqual(["Huninn", "Noto Sans TC", "Noto Sans JP"]);
    expect((await recapOgFonts("2026", network)).map(({ name }) => name)).toEqual(["Huninn", "Nunito", "Nunito"]);
  });

  it("rejects when a stylesheet or a font file is not OK, or a stylesheet has no file for a weight", async () => {
    await expect(recapOgFonts("汐 2026", fontsNetwork((url) => (url.includes("family=Huninn") ? 500 : null)))).rejects.toThrow(/500.*Huninn/);
    await expect(recapOgFonts("汐 2026", fontsNetwork((url) => (url.endsWith("nunito-900.ttf") ? 503 : null)))).rejects.toThrow(/503.*nunito-900\.ttf/);
    await expect(recapOgFonts("汐 2026", fontsNetwork(() => null, (url, weight) => url.includes("Nunito") && weight === 800))).rejects.toThrow(/800.*Nunito/);
  });

  // The image holds a word whole and a number to its unit with U+FEFF, the zero width no-break space (OgImages.tsx), which none of the four
  // families has. Satori has next/og fetch a font for a character that no font it was given has, and next/og, when that fails, says nothing and
  // the image draws a box for every one of them. So the image's own fonts hold it: Noto Sans 400, which has it, cut down to it alone, and only for
  // a text that holds one, as every other family's request does; and a request for it that is not OK rejects, as theirs do.
  it("asks Noto Sans 400 for the zero width no-break space alone, when the text holds one", async () => {
    const network = fontsNetwork();
    const fonts = await recapOgFonts("汐\ufeff月 2026", network);
    expect(network.requested).toContain(`${CSS}Noto+Sans:wght@400&text=${encodeURIComponent("\ufeff")}`);
    expect(requestedText(network.requested, "Noto+Sans")).toBe("\ufeff");
    const noto = fonts.filter(({ name }) => name === "Noto Sans");
    expect(noto.map(({ weight, style, data }) => [weight, style, new TextDecoder().decode(data)])).toEqual([
      [400, "normal", "https://fonts.gstatic.test/noto-sans-400.ttf"],
    ]);
  });

  it("asks no Noto Sans for a text without the zero width no-break space", async () => {
    const network = fontsNetwork();
    const fonts = await recapOgFonts("汐月ミナ 2026 年 512 小時", network);
    expect(network.requested.filter((url) => url.includes("family=Noto+Sans:"))).toEqual([]);
    expect(fonts.map(({ name }) => name)).not.toContain("Noto Sans");
  });

  it("rejects when Noto Sans's stylesheet or file is not OK", async () => {
    await expect(recapOgFonts("汐\ufeff月", fontsNetwork((url) => (url.includes("family=Noto+Sans:") ? 500 : null)))).rejects.toThrow(/500.*Noto\+Sans:/);
    await expect(recapOgFonts("汐\ufeff月", fontsNetwork((url) => (url.endsWith("/noto-sans-400.ttf") ? 503 : null)))).rejects.toThrow(/503.*noto-sans-400\.ttf/);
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

/**
 * An element of an image as satori reads it: its tag, its style, its other props and what it holds. A function component is called, as satori calls
 * it, and a fragment, an array, null, false and undefined hold nothing of their own.
 */
interface Drawn { type: string; style: CSSProperties; props: Record<string, unknown>; children: (Drawn | string)[] }

function drawnOf(node: ReactNode): (Drawn | string)[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(drawnOf);
  if (!isValidElement(node)) return [];
  const { type, props } = node as ReactElement<{ children?: ReactNode; style?: CSSProperties }>;
  if ((type as unknown) === Fragment) return drawnOf(props.children);
  if (typeof type === "function") return drawnOf((type as (props: unknown) => ReactNode)(props));
  const { children, style, ...rest } = props;
  return [{ type: type as string, style: style ?? {}, props: rest, children: drawnOf(children) }];
}

/** The one element an image is drawn from. */
const rootOf = (node: ReactNode): Drawn => drawnOf(node)[0] as Drawn;

/** `drawn` and every element inside it, in the order of the document. */
const allOf = (drawn: Drawn): Drawn[] => [drawn, ...drawn.children.flatMap((child) => (typeof child === "string" ? [] : allOf(child)))];

/** The text an element holds itself, and not in an element inside it. */
const ownText = (drawn: Drawn): string => drawn.children.filter((child) => typeof child === "string").join("");

/** A text as a reader takes it: the zero width no-break space and the word joiner are nothing, and a no-break space is a space. */
const plain = (text: string): string => text.replace(/[\ufeff\u2060]/g, "").replaceAll("\u00a0", " ");

/** The element of a drawing that holds `text` itself, as a reader takes it. */
function holding(drawn: Drawn, text: string): Drawn {
  const found = allOf(drawn).filter((element) => plain(ownText(element)) === text);
  expect(found, text).toHaveLength(1);
  return found[0]!;
}

/**
 * The <div>s below `node` that satori refuses to draw, by what each holds: its source (next/dist/compiled/@vercel/og) throws on a <div> whose
 * `children` are anything but one string, a number, an element or an array alike, unless the <div> says `display: flex`, `contents` or `none`.
 */
function refusedDivs(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(refusedDivs);
  if (!isValidElement(node)) return [];
  const { type, props } = node as ReactElement<{ children?: ReactNode; style?: CSSProperties }>;
  if (typeof type === "function") return refusedDivs((type as (props: unknown) => ReactNode)(props));
  const refused = type === "div" && Boolean(props.children) && typeof props.children !== "string"
    && !["flex", "contents", "none"].includes(String(props.style?.display));
  return [...(refused ? [plain(textOf(node))] : []), ...refusedDivs(props.children)];
}

/** The styles that an element hands to what it holds, of those that the tests read: satori inherits them as a browser does. */
const INHERITED = ["fontFamily", "fontWeight", "fontSize", "color"] as const;
type Inherited = Pick<CSSProperties, (typeof INHERITED)[number]>;

/** Each text of a drawing with the font, weight, size and colour it is drawn in: those of its element, or of the nearest element above it that sets them. */
function textsOf(drawn: Drawn, inherited: Inherited = {}): { text: string; style: Inherited }[] {
  const style: Inherited = { ...inherited };
  for (const key of INHERITED) if (drawn.style[key] !== undefined) Object.assign(style, { [key]: drawn.style[key] });
  return drawn.children.flatMap((child) => (typeof child === "string" ? [{ text: child, style }] : textsOf(child, style)));
}

/** The words of the collector's card, and its numbers: Huninn, then Nunito before it for a number, and the Noto families after both. */
const TEXT_FONT = "Huninn, Noto Sans TC, Noto Sans JP";
const NUMBER_FONT = "Nunito, Huninn, Noto Sans TC, Noto Sans JP";

/** The site's icon, as the data URL of a picture satori can draw: the avatar of the tests, which have no picture of a VTuber. */
const ICON = `data:image/png;base64,${readFileSync(join(import.meta.dirname, "..", "..", "app", "icon.png")).toString("base64")}`;

/** The year's view with a name of the length a test needs. */
function namedView(name: string): SummaryView {
  const doc = yearDocument();
  doc.channel.displayName = name;
  return summaryView(recapContext(doc));
}

/** A year with no archetype, which is not the year of a debut: it has no title. */
function untitledYear(): RecapDocument {
  const doc = yearDocument();
  doc.archetype = null;
  return doc;
}

/**
 * What the landscape share image of a view says, in its order (ShareFrame's Landscape): the frame is rendered with the avatar it has, so
 * that it draws the picture and no initial, and its tags are taken off.
 */
function frameText(doc: RecapDocument): string {
  const ctx = recapContext(doc);
  return renderToStaticMarkup(createElement(ShareFrame, { ctx, size: "landscape", view: summaryView(ctx) })).replace(/<[^>]*>/g, "");
}

// The year's link preview is the landscape share image of the collector's card again (spec §11): ShareFrame's Landscape at 3×, through `u`, at
// 1200 × 630, on the light paper of the channel's palette. Satori draws it at build time, so the palette comes as its values (paletteVars), and
// not as CSS variables. Every expected string is written out: 汐月ミナ's year is 512 hours, 182 streams and a longest stream of 11.6 hours.
describe("the summary image", () => {
  const view = summaryView(recapContext());
  const image = (shown: SummaryView = view, avatar: string | null = ICON, palette: Palette = PALETTES.violet) =>
    createElement(OgSummary, { view: shown, avatar, palette });
  /** Each way a year's image can be drawn: each palette, a picture and the initial, a title, a sticker and none, and the names of each length. */
  const VARIANTS: [string, SummaryView, string | null, Palette][] = [
    ...Object.entries(PALETTES).flatMap(([name, palette]): [string, SummaryView, string | null, Palette][] => [
      [`${name}, with the avatar`, view, ICON, palette],
      [`${name}, with the initial`, view, null, palette],
    ]),
    ["the sticker", summaryView(recapContext(yearEdgeDocument())), ICON, PALETTES.violet],
    ["the debut", summaryView(recapContext(yearDebutDocument())), null, PALETTES.bright],
    ["no title", summaryView(recapContext(untitledYear())), ICON, PALETTES.pastel],
    ["NAME_22", namedView(NAME_22), ICON, PALETTES.violet],
    ["NAME_BEYOND", namedView(NAME_BEYOND), null, PALETTES.default],
  ];

  it("says what the landscape share image says, in its order: the name, the title, the period, the hours, the other numbers, the address and the note", () => {
    expect(plain(textOf(image()))).toBe(
      "汐月ミナ黃金時段 × 穩定2026 年512小時182 場直播 · 最長 11.6 小時timeline.oshi.tw/recap/2026/mina非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起",
    );
    for (const doc of [yearDocument(), yearEdgeDocument(), yearDebutDocument(), untitledYear()]) {
      expect(plain(textOf(image(summaryView(recapContext(doc)))))).toBe(plain(frameText(doc)));
    }
  });

  it("is the landscape share image at 3×: the sizes of its type, its avatar, its column and its spacing are the frame's, tripled", () => {
    const root = rootOf(image(summaryView(recapContext(yearEdgeDocument()))));
    expect(root.style).toMatchObject({ display: "flex", alignItems: "center", width: "100%", height: "100%", padding: 42, gap: 48 });
    const [identity, numbers] = root.children as Drawn[];
    expect(identity!.style).toMatchObject({ display: "flex", flexDirection: "column", alignItems: "center", position: "relative", width: 372, gap: 18 });
    expect(numbers!.style).toMatchObject({ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 18 });
    const [avatar] = allOf(root).filter((element) => element.type === "img");
    expect(avatar!.style).toMatchObject({ width: 288, height: 288 });
    const sizes = (text: string) => holding(root, text).style.fontSize;
    expect([
      sizes("汐月ミナ"), sizes("全天候 × 高頻"), sizes("歌回系"), sizes("2026 年"), sizes("1,620"), sizes("小時"), sizes("400 場直播"),
      sizes("timeline.oshi.tw/recap/2026/mina"), sizes("非官方統計 · 算到 12/31 · YouTube 2/1 起 · Twitch 10/1 起"),
    ]).toEqual([42, 36, 33, 39, 132, 48, 39, 30, 30]);
  });

  // Satori gives a text no baseline of its own, so a row aligned on baselines lines up the bottoms of its texts, and the unit stood 17 px below the
  // number's line. A line's box goes below its baseline by half of what its line height leaves of the font's ascent and descent (hhea, in ems:
  // Nunito 1.011 and 0.353, Huninn 0.94 and 0.18); the unit is lifted by how much deeper the number's goes.
  it("stands the hours' unit on the number's baseline, as the frame's `items-baseline` does", () => {
    const root = rootOf(image());
    const number = holding(root, "512");
    const unit = holding(root, "小時");
    const row = allOf(root).find((element) => element.children.includes(number))!;
    expect(row.children).toEqual([number, unit]);
    expect(row.style).toMatchObject({ display: "flex", alignItems: "flex-end" });
    expect(number.style).toMatchObject({ fontSize: 132, lineHeight: 1 });
    expect(unit.style).toMatchObject({ fontSize: 48, lineHeight: 1 });
    const depth = (size: number, ascent: number, descent: number) => (size * (1 - ascent + descent)) / 2;
    expect(Number(unit.style.marginBottom) + depth(48, 0.94, 0.18)).toBeCloseTo(depth(132, 1.011, 0.353), 6);
    expect(unit.style.marginBottom).toBeCloseTo(16.81, 2);
  });

  it("draws the collector's card in the palette's roles: light paper, base title, strong numbers", () => {
    for (const [name, palette] of Object.entries(PALETTES)) {
      const vars = paletteVars(palette);
      const dots = vars["--recap-light-dots"];
      const root = rootOf(image(view, null, palette));
      // The paper is the card's light surface, with its dots: one 9 px across every 54 px, a page's 3 px every 18 px (globals.css), in the
      // colour between light and soft. Satori draws no dot from a stop in px, so the stops are shares of the dot's radius.
      expect(root.style, name).toMatchObject({
        backgroundColor: palette.light, color: palette.ink, backgroundSize: "54px 54px",
        backgroundImage: `radial-gradient(circle 4.8px, ${dots} 93.75%, ${dots}00 100%)`,
      });
      expect(holding(root, "黃金時段 × 穩定").style, name).toMatchObject({ backgroundColor: palette.base, color: palette.onBase });
      expect(holding(root, "2026 年").style.color, name).toBe(palette.strong);
      expect(holding(root, "512").style.color, name).toBe(palette.strong);
      // The rest is in the paper's ink, as the frame's `text-surface-fg` is.
      for (const text of ["汐月ミナ", "小時", "182 場直播 · 最長 11.6 小時", "timeline.oshi.tw/recap/2026/mina"]) {
        expect(holding(root, text).style.color, `${name}: ${text}`).toBeUndefined();
      }
      // The roles of the palette and the colours every palette shares, and nothing else: the dots' colour at no opacity is where a dot ends.
      const written = JSON.stringify(allOf(root).map((element) => element.style));
      const allowed = [...PALETTE_ROLES.map((role) => palette[role]), dots, `${dots}00`, "#FDE68A", "#FBBF24", "#F59E0B", "#FFFFFF"];
      for (const [colour] of written.matchAll(/#[0-9a-f]{3,8}\b/gi)) expect(allowed, `${name}: ${colour}`).toContain(colour);
      expect(written).not.toMatch(/rgba?\(|hsla?\(|transparent/i);
    }
  });

  it("titles the image with the year's archetype and its sticker, and leaves the title out of a year without one", () => {
    const titled = rootOf(image());
    expect(holding(titled, "黃金時段 × 穩定").style).toMatchObject({ display: "flex", whiteSpace: "nowrap" });
    expect(plain(textOf(image()))).not.toContain("歌回系");

    // The karaoke flavour's sticker is the card's, tilted 6°, on the avatar's bottom-right: the column is what it is placed in, and the avatar
    // is the column's first 288 px.
    const edge = rootOf(image(summaryView(recapContext(yearEdgeDocument()))));
    holding(edge, "全天候 × 高頻");
    const identity = edge.children[0] as Drawn;
    expect(identity.style.position).toBe("relative");
    expect(identity.children.at(-1)).toBe(holding(edge, "歌回系"));
    expect(holding(edge, "歌回系").style).toMatchObject({
      position: "absolute", top: 210, right: 0, transform: "rotate(6deg)", backgroundColor: "#FDE68A", color: PALETTES.violet.ink, whiteSpace: "nowrap",
    });

    expect(plain(textOf(image(summaryView(recapContext(yearDebutDocument())))))).toContain("初登場");
    const untitled = rootOf(image(summaryView(recapContext(untitledYear()))));
    expect(allOf(untitled).filter((element) => element.style.backgroundColor === PALETTES.violet.base)).toEqual([]);
    expect(plain(textOf(image(summaryView(recapContext(untitledYear())))))).toBe(
      "汐月ミナ2026 年512小時182 場直播 · 最長 11.6 小時timeline.oshi.tw/recap/2026/mina非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起",
    );
  });

  // Review Focus 5: avatarDataUrl gives null for a channel with no avatar, a host that does not give it, and a picture satori cannot draw, such
  // as a WebP. The image then draws the initial as the cards do (PaletteAvatar): strong on soft, and not the site's gradient.
  it("draws the initial where the avatar cannot be drawn", () => {
    for (const [name, palette] of Object.entries(PALETTES)) {
      const root = rootOf(image(view, null, palette));
      expect(allOf(root).filter((element) => element.type === "img"), name).toEqual([]);
      expect(holding(root, "汐").style, name).toMatchObject({
        display: "flex", alignItems: "center", justifyContent: "center", width: 288, height: 288, borderRadius: 144,
        backgroundColor: palette.soft, color: palette.strong, fontSize: 120,
      });
    }
    expect(plain(textOf(image(view, null)))).toBe(`汐${plain(textOf(image(view, ICON)))}`);
    expect(plain(textOf(image({ ...view, name: "merin" }, null)))).toMatch(/^M/);
    expect(plain(textOf(image({ ...view, name: "  " }, null)))).toMatch(/^V/);

    // With the picture, the same circle holds it, cropped as the frame crops it.
    const pictured = rootOf(image(view, ICON));
    const circle = allOf(pictured).find((element) => element.children.some((child) => typeof child !== "string" && child.type === "img"))!;
    expect(circle.style).toMatchObject({ width: 288, height: 288, borderRadius: 144, overflow: "hidden", backgroundColor: PALETTES.violet.soft });
    expect(circle.children).toEqual([
      { type: "img", style: { width: 288, height: 288, objectFit: "cover", objectPosition: "50% 40%" }, props: { src: ICON, alt: "", width: 288, height: 288 }, children: [] },
    ]);
  });

  it("sets nothing under 30 px, and no bold, shadow or gradient text", () => {
    for (const [name, shown, avatar, palette] of VARIANTS) {
      const root = rootOf(image(shown, avatar, palette));
      const sizes = allOf(root).flatMap((element) => (element.style.fontSize === undefined ? [] : [element.style.fontSize]));
      expect(sizes.length, name).toBeGreaterThan(0);
      for (const size of sizes) expect(size, name).toBeGreaterThanOrEqual(30);
      // Huninn has one weight, and the fonts rule is never bold (spec §12): only a number, in Nunito, is set heavier.
      for (const { text, style } of textsOf(root)) {
        if (String(style.fontFamily).startsWith("Nunito")) expect([800, 900], `${name}: ${text}`).toContain(style.fontWeight);
        else expect(style.fontWeight ?? 400, `${name}: ${text}`).toBe(400);
      }
      const markup = renderToStaticMarkup(image(shown, avatar, palette));
      expect(markup, name).not.toMatch(NOT_IN_AN_IMAGE);
      expect(markup, name).not.toMatch(/text-shadow|filter|color:transparent/);
    }
  });

  it("sets its words in Huninn and its numbers in Nunito, with the Noto families after them for a character they lack", () => {
    for (const [name, shown, avatar, palette] of VARIANTS) {
      for (const { text, style } of textsOf(rootOf(image(shown, avatar, palette)))) {
        const numbers = [shown.period, shown.stats[0]!.value].includes(plain(text));
        expect(style.fontFamily, `${name}: ${text}`).toBe(numbers ? NUMBER_FONT : TEXT_FONT);
      }
    }
    // The period is the label of a number, Nunito 800, and the hours are a big number, Nunito 900 (.recap-num-label, .recap-num).
    const root = rootOf(image());
    expect(holding(root, "2026 年").style).toMatchObject({ fontFamily: NUMBER_FONT, fontWeight: 800 });
    expect(holding(root, "512").style).toMatchObject({ fontFamily: NUMBER_FONT, fontWeight: 900 });
  });

  // Satori throws on a <div> whose children are anything but one string, unless it says `display: flex`, `contents` or `none` (its source, in
  // next/dist/compiled/@vercel/og): so every box with more than one child is a flex box, and so is every box with one element in it. It cuts off
  // only a block's lines, and a clamp that is balanced as well loses the end of a text that fits (satori measures the text in the lines that the
  // clamp has already cut, so it cannot tell two lines from more, and narrows them): a clamp is a block of nothing but text, and is not balanced.
  it("holds to what satori draws: every box with more than one child is a flex box", async () => {
    buildNetwork("picture");
    const fonts = ["Huninn", "Nunito", "Nunito", "Noto Sans TC", "Noto Sans JP"].map((name, index) => ({
      name, data: FONT_FILE, weight: ([400, 800, 900, 400, 400] as const)[index]!, style: "normal" as const,
    }));
    for (const [name, shown, avatar, palette] of VARIANTS) {
      expect(refusedDivs(image(shown, avatar, palette)), name).toEqual([]);
      for (const element of allOf(rootOf(image(shown, avatar, palette)))) {
        if (element.style.lineClamp !== undefined) {
          expect(element.style.display, name).toBe("block");
          expect(element.children.every((child) => typeof child === "string"), name).toBe(true);
          expect(element.style.textWrap, name).toBeUndefined();
        }
      }
      const png = Buffer.from(await new ImageResponse(image(shown, avatar, palette), { width: 1200, height: 630, fonts }).arrayBuffer());
      expect(pngSize(png), name).toEqual({ signature: true, width: 1200, height: 630 });
    }
  });

  // The name breaks as a headline does, between its words and balanced, in the 372 px of its column. Only a name beyond the longest that is
  // published is cut, after two lines, with the 「…」 of the clamp. Satori breaks a line between any two CJK characters, so the characters of a word
  // are held to each other by the zero width no-break space, which it draws as nothing (`break-keep`). Satori balances by laying a text out at
  // narrower widths: with `break-word` it split a word for good and ended 「星見ミナ 3」 without its unit, and it leaves a balanced line of its own
  // right of the middle (the visual check). So a name of one line is not balanced, a name of two is balanced with its words whole, and a name with
  // a word that no line holds breaks it where its line ends, unbalanced, as the frame's `wrap-anywhere` does.
  it("breaks a name between its words and balances it, and cuts only a name beyond the longest that is published, after two lines", () => {
    const nameOf = (name: string) => holding(rootOf(image(namedView(name))), name);
    const wrapOf = (name: string) => ({ textWrap: nameOf(name).style.textWrap, wordBreak: nameOf(name).style.wordBreak });
    for (const name of ["汐月ミナ", "十二月的星見ミナ", NAME_22, "星見ミナ 3 週年紀念", "にじさんじ所属星野ユメカ", "Mina Shiozukiminatsukiko"]) {
      expect(nameOf(name).style, name).toMatchObject({ display: "flex", justifyContent: "center" });
      expect(nameOf(name).style.lineClamp, name).toBeUndefined();
    }
    expect(wrapOf("汐月ミナ")).toEqual({ textWrap: undefined, wordBreak: undefined });
    expect(wrapOf("十二月的星見ミナ")).toEqual({ textWrap: undefined, wordBreak: undefined }); // 8 em, on a line of 8.9
    expect(wrapOf(NAME_22)).toEqual({ textWrap: "balance", wordBreak: undefined });
    expect(wrapOf("星見ミナ 3 週年紀念")).toEqual({ textWrap: "balance", wordBreak: undefined });
    expect(wrapOf("にじさんじ所属星野ユメカ")).toEqual({ textWrap: undefined, wordBreak: "break-word" }); // 12 em, on a line of 8.9
    expect(wrapOf("Mina Shiozukiminatsukiko")).toEqual({ textWrap: undefined, wordBreak: "break-word" }); // a word of 9.5 em
    expect(nameOf(NAME_BEYOND).style).toMatchObject({ display: "block", lineClamp: 2, wordBreak: "break-word" });
    expect(nameOf(NAME_BEYOND).style.textWrap).toBeUndefined();
    expect(ownText(nameOf("汐月ミナ"))).toBe("汐\ufeff月\ufeffミ\ufeffナ");
    // Each full-width character of the name is held to the next, and the slash to them by a no-break space, so it stays on the first line; the Latin
    // words are free to break between them.
    const [fullWidth, latin] = NAME_22.split(" / ");
    expect(ownText(nameOf(NAME_22))).toBe(`${[...fullWidth!].join("\ufeff")}\u00a0/ ${latin}`);
    expect(ownText(nameOf("にじさんじ所属星野ユメカ"))).toBe("にじさんじ所属星野ユメカ"); // 12 em: no line holds it, so it is not held
    // A word is a run of letters and digits, which is what keep-all holds together: a 「・」 ends one as a space does, and a line may break after it. Each
    // word of 「ほしぞら荘・星野ユメカ」 is 5 em and held whole, and the name, 11 em, is balanced on two lines.
    expect(wrapOf("ほしぞら荘・星野ユメカ")).toEqual({ textWrap: "balance", wordBreak: undefined });
    expect(ownText(nameOf("ほしぞら荘・星野ユメカ"))).toBe("ほ\ufeffし\ufeffぞ\ufeffら\ufeff荘・星\ufeff野\ufeffユ\ufeffメ\ufeffカ");
    // A letter and the mark on it are one character to the eye, and nothing goes between them: 「カ」 with a combining 「゙」 is 「ガ」.
    expect(ownText(nameOf("汐月ナカ\u3099ミ"))).toBe("汐\ufeff月\ufeffナ\ufeffカ\u3099\ufeffミ");
  });

  it("holds every number to its unit with the zero width no-break space, which satori draws as nothing, and never with the word joiner", () => {
    const root = rootOf(image());
    expect(ownText(holding(root, "2026 年"))).toBe("2026\u00a0年");
    expect(ownText(holding(root, "182 場直播 · 最長 11.6 小時"))).toBe("182\u00a0場直播\u00a0· 最長 11.6\u00a0小\ufeff時");
    // The note is held phrase by phrase: the spaces inside a phrase are no-break spaces, the plain space after each dot is the one place where a line breaks,
    // and the characters of each word are held by the zero width no-break space. The line above is no note, and keeps the spaces that it has.
    expect(ownText(holding(root, "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起")))
      .toBe("非\ufeff官\ufeff方\ufeff統\ufeff計\u00a0· 算\ufeff到\u00a012/31\u00a0· YouTube\u00a0全\ufeff年\u00a0· Twitch\u00a010/1\u00a0起");
    expect(ownText(holding(rootOf(image(namedView("星見ミナ 3 週年紀念"))), "星見ミナ 3 週年紀念"))).toBe("星\ufeff見\ufeffミ\ufeffナ 3\u00a0週\ufeff年\ufeff紀\ufeff念");
    expect(ownText(holding(rootOf(image(namedView("十二月的星見ミナ"))), "十二月的星見ミナ"))).toBe("十\ufeff二\ufeff月\ufeff的\ufeff星\ufeff見\ufeffミ\ufeffナ");
    for (const [name, shown, avatar, palette] of VARIANTS) expect(textOf(image(shown, avatar, palette)), name).not.toContain("\u2060");
  });

  it("speaks of the VTuber in the third person, like every card, and has none of the words a card may not", () => {
    for (const [name, shown, avatar, palette] of VARIANTS) {
      const text = plain(textOf(image(shown, avatar, palette)));
      for (const word of BANNED_WORDS) expect(text, name).not.toContain(word);
    }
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
  const CSS = "https://fonts.googleapis.com/css2?family=";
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

  // The generic image is no collector's card. It keeps the night look of release 1, and DM Sans with the Noto families at 400, 700 and 900.
  it("keeps the generic image and its fonts as they are", async () => {
    build.data = NOTHING_PUBLISHED();
    const requested = buildNetwork("picture");
    await drawn(await GET(request("2026", "generic.png"), params("2026", "generic.png")));
    const shown = encodeURIComponent(beyondAscii(textOf(createElement(OgGeneric, { year: 2026, coverage: "YouTube 全年 · Twitch 10/1 起" }))));
    expect(requested.filter((url) => url.includes(":wght@"))).toEqual([
      `${CSS}DM+Sans:wght@400;700;900`, `${CSS}Noto+Sans+TC:wght@400;700;900&text=${shown}`, `${CSS}Noto+Sans+JP:wght@400;700;900&text=${shown}`,
    ]);
    // The layout is release 1's, element for element and style for style: these are the SHA-256 of its tree (drawnOf) as 0076488, the commit
    // before the year's image was drawn again, has it, with the coverage of 2026 and with none.
    const treeHash = (coverage: string | null) =>
      createHash("sha256").update(JSON.stringify(drawnOf(createElement(OgGeneric, { year: 2026, coverage })))).digest("hex");
    expect(treeHash("YouTube 全年 · Twitch 10/1 起")).toBe("3449e37b5fee513f8a19cb42db21b7fa04a2a1575d6997889868e11cf5260cfc");
    expect(treeHash(null)).toBe("4d5deedd2001f127c6202b22ff714985ddc39fc452b1f129183ee8d55d36da66");
  });

  it("draws a channel's image in its palette, with its avatar, and asks Huninn for every character it shows, Nunito for the ASCII, Noto for the rest and Noto Sans for U+FEFF", async () => {
    build.data = { ...buildOf([yearOf()]), palette: () => PALETTES.violet };
    const requested = buildNetwork("picture");
    const ctx = buildContext(build.data, "2026", FOMIRA_ID)!;
    const file = ogFileFor(ctx, PALETTES.violet);
    const response = await GET(request("2026", file), params("2026", file));
    const bytes = Buffer.from(await response.arrayBuffer());
    expect({ status: response.status, type: response.headers.get("content-type"), ...pngSize(bytes) }).toEqual({
      status: 200, type: "image/png", signature: true, width: 1200, height: 630,
    });
    // Its corner is the light paper of the channel's palette, which no dot reaches.
    const { data } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    expect(`#${[...data.subarray(0, 3)].map((channel) => channel.toString(16).padStart(2, "0")).join("").toUpperCase()}`).toBe(PALETTES.violet.light);
    expect(requested).toContain(AVATAR_URL);
    const shown = [...new Set(textOf(createElement(OgSummary, { view: summaryView(ctx), avatar: ICON, palette: PALETTES.violet })))];
    expect(requestedText(requested, "Huninn")).toBe(`${shown.join("")}…`);
    expect(requestedText(requested, "Nunito")).toBe(shown.filter((character) => /[ -~]/.test(character)).join(""));
    for (const family of ["Noto+Sans+TC", "Noto+Sans+JP"]) expect(requestedText(requested, family)).toBe(beyondAscii(shown.join("")));
    expect(shown).toContain("\ufeff");
    expect(requestedText(requested, "Noto+Sans")).toBe("\ufeff");
    expect(requested.filter((url) => url.includes("DM+Sans"))).toEqual([]);
  });

  it("draws the image of a channel whose avatar cannot be had, with the initial of its name in the avatar's place", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    build.data = buildOf([yearOf()]);
    buildNetwork("gone");
    const file = ogFileFor(buildContext(build.data, "2026", FOMIRA_ID)!, DEFAULT_PALETTE);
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
    const file = ogFileFor(buildContext(build.data, "2026", FOMIRA_ID)!, DEFAULT_PALETTE);
    expect((await drawn(await GET(request("2026", file), params("2026", file)))).width).toBe(1200);
    expect(requested).not.toContain(AVATAR_URL);
    expect(requestedText(requested, "Noto+Sans+TC")).toContain("所屬");
  });

  it("answers 404 for a file the build did not name", async () => {
    build.data = buildOf([yearOf()]);
    buildNetwork("picture");
    expect((await GET(request("2026", `${FOMIRA_ID}-0000000000.png`), params("2026", `${FOMIRA_ID}-0000000000.png`))).status).toBe(404);
    expect((await GET(request("2026", "nothing.png"), params("2026", "nothing.png"))).status).toBe(404);
    expect((await GET(request("abcd", "generic.png"), params("abcd", "generic.png"))).status).toBe(404);
  });
});

describe("the metadata of a recap page", () => {
  const params = (slug: string, year = "2026") => ({ params: Promise.resolve({ year, slug }) });
  const published = () => {
    build.data = buildOf([yearOf()]);
    return ogFileFor(buildContext(build.data, "2026", FOMIRA_ID)!, DEFAULT_PALETTE);
  };

  // The page points at the image of the channel's own palette, under the name the route builds it by.
  it("points at the image drawn in the channel's palette, which the route builds under that name", () => {
    build.data = { ...buildOf([yearOf()]), palette: () => PALETTES.pastel };
    const ctx = buildContext(build.data, "2026", FOMIRA_ID)!;
    const file = ogFileFor(ctx, PALETTES.pastel);
    expect(file).not.toBe(ogFileFor(ctx, DEFAULT_PALETTE));
    expect(recapMetadata(FOMIRA_ID, 2026, build.data)).toMatchObject({ openGraph: { images: [{ url: `/recap/og/2026/${file}` }] } });
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T00:00:00+08:00") });
    expect(generateStaticParams()).toContainEqual({ year: "2026", file });
  });

  it("shows a published recap's own image and its numbers, in a large-image card", () => {
    const file = published();
    const metadata = recapMetadata(FOMIRA_ID, 2026, build.data!);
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
    expect(file).toMatch(new RegExp(`^${FOMIRA_ID}-[0-9a-f]{10}\\.png$`));
  });

  it("shows the year's generic image and no numbers while the year is not published", () => {
    build.data = buildOf([yearOf()]);
    const metadata = recapMetadata(FOMIRA_ID, 2027, build.data);
    expect(metadata).toMatchObject({
      description: GENERIC_DESCRIPTION,
      openGraph: { description: GENERIC_DESCRIPTION, images: [{ url: "/recap/og/2027/generic.png", width: 1200, height: 630, alt: "2027 直播回顧" }] },
      twitter: { card: "summary_large_image" },
    });
  });

  it("shows the generic image when the channel is listed but its document could not be read, or is not listed at all", () => {
    build.data = { ...buildOf([yearOf()]), document: () => null };
    expect(recapMetadata(FOMIRA_ID, 2026, build.data)).toMatchObject({
      description: GENERIC_DESCRIPTION, openGraph: { images: [{ url: "/recap/og/2026/generic.png" }] },
    });
    build.data = buildOf([yearOf()], [MINA_ID]);
    expect(recapMetadata(FOMIRA_ID, 2026, build.data)).toMatchObject({ openGraph: { images: [{ url: "/recap/og/2026/generic.png" }] } });
  });

  it("is on the channel's main slug, with the main slug's image, whichever alias the page was reached by", async () => {
    const file = published();
    for (const slug of [fomira.slug, ...fomira.aliases]) {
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
      const [image] = recapMetadata(FOMIRA_ID, year, build.data!).openGraph!.images as { url: string }[];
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
  const PERSONAL = `${FOMIRA_ID}-0123456789.png`;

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
        const image = `${SITE}/recap/og/${year}/${id === FOMIRA_ID ? PERSONAL : "generic.png"}`;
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
