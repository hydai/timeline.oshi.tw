// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { channelProfiles } from "@/lib/channel-aliases";
import { DEFAULT_PALETTE, PALETTE_ROLES, paletteFromOverride, paletteFromSample, sampleAvatar } from "@/lib/recap/palette";
import type { Palette } from "@/lib/recap/palette";
import {
  PALETTES_FILE, SHEET_FILE, avatarAt240, buildPalettes, decodeAvatar, readOverrides, readPalettesFile, runPalettes, writePalettes,
} from "../../scripts/lib/recap-palettes.mjs";
import type { PaletteEntry } from "../../scripts/lib/recap-palettes.mjs";
import { hex, image, solid } from "../fixtures/images";

// The step that computes every channel's palette before `next build` (redesign §5.4, §5.5). Every channel and every avatar here is
// fictional or generated: the repo is public. The avatar host and the decoder are fakes, except where a test is about the decoder itself.

const execFileAsync = promisify(execFile);
const SCRIPTS = join(import.meta.dirname, "..", "..", "scripts");
/** Preloaded into the scripts a test runs as child processes, so that none of them reaches the avatar host. */
const AVATAR_HOST = pathToFileURL(join(import.meta.dirname, "..", "fixtures", "avatar-host.mjs")).href;

/**
 * How many of the registry's channels the file of overrides names. A test that runs the real registry with the real overrides counts
 * them, so that it stays right when the file holds an override: the first one will be added before the first release.
 */
const OVERRIDDEN_IN_REGISTRY = (() => {
  const overrides: Record<string, unknown> = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "lib", "recap", "palette-overrides.json"), "utf8"));
  return Object.keys(channelProfiles).filter((id) => Object.hasOwn(overrides, id)).length;
})();

const tempDirs: string[] = [];

/** A new, empty directory, removed again after the test. */
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "recap-palettes-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.useRealTimers();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A channel of the registry, with its avatar at 800 px as the registry has it. */
const channel = (id: string, name: string, avatar: string | null = `https://yt3.ggpht.com/${id}=s800-c-k-c0x00ffffff-no-rj`) => ({ id, name, avatar });
const MINA = channel("UCminaFictional000000000", "汐月ミナ");
const OTHER = channel("UCotherFictional00000000", "別の誰か");
const THIRD = channel("UCthirdFictional00000000", "仮の名前");
const HELD = channel("UCheldFictional000000000", "止めてある人");
const ALSO = channel("UCalsoFictional000000000", "もう一人");
const OVERRIDDEN = channel("UCoverriddenFictional000", "指定された人");
const NO_AVATAR = channel("UCnoavatarFictional0000", "顔のない人", null);

/** Where the build fetches a channel's avatar. */
const at240 = (of: { avatar: string | null }): string => avatarAt240(of.avatar!);

/** What an avatar of #6A58E0, all over, becomes. */
const SOLID_PALETTE = paletteFromSample(sampleAvatar(solid("#6A58E0")));
/** The palette of the main colour #3BA3F5, which an override gives and no avatar here does. */
const OVERRIDE = paletteFromOverride("#3BA3F5");

const avatarEntry = (palette: Palette, main: string | null, status: PaletteEntry["status"] = "auto"): PaletteEntry =>
  ({ source: "avatar", status, main, palette });

type Answers = Record<string, Uint8Array | number | string>;

/**
 * The avatar host and the decoder, as fakes. An avatar URL answers with a picture (pixels), with a status code, or with a body that is
 * not an image (a string); anything not listed is a 404. The body names its picture, and `decode` turns it back into the pixels.
 */
function avatarHost(answers: Answers) {
  const fetchImpl = vi.fn(async (url: string, _init: { signal: AbortSignal }): Promise<Response> => {
    const answer = answers[url];
    if (answer === undefined) return new Response("not here", { status: 404 });
    if (typeof answer === "number") return new Response("no", { status: answer });
    return new Response(typeof answer === "string" ? answer : url);
  });
  const decode = vi.fn(async (bytes: Uint8Array): Promise<Uint8Array> => {
    const picture = answers[new TextDecoder().decode(bytes)];
    if (!(picture instanceof Uint8Array)) throw new Error("not an image");
    return picture;
  });
  const wait = vi.fn(async (_ms: number): Promise<void> => {});
  const log = vi.fn<(message: string) => void>();
  return { fetchImpl, decode, wait, log };
}

/** What was logged, one string a line. */
const logged = (log: ReturnType<typeof avatarHost>["log"]): string[] => log.mock.calls.map(([line]) => line);

/** Whether some line of the log names the channel, by its id and its name, and says `word`. */
const names = (log: ReturnType<typeof avatarHost>["log"], of: { id: string; name: string }, word: string): boolean =>
  logged(log).some((line) => line.includes(of.id) && line.includes(of.name) && line.includes(word));

describe("avatarAt240", () => {
  it.each([
    ["https://yt3.ggpht.com/abc-_xyz=s800-c-k-c0x00ffffff-no-rj", "https://yt3.ggpht.com/abc-_xyz=s240-c-k-c0x00ffffff-no-rj"],
    ["https://yt3.ggpht.com/abc=s88-c-k-c0x00ffffff-no-rj", "https://yt3.ggpht.com/abc=s240-c-k-c0x00ffffff-no-rj"],
    ["https://yt3.ggpht.com/abc=s0", "https://yt3.ggpht.com/abc=s240"],
    ["https://yt3.ggpht.com/abc=s240-c", "https://yt3.ggpht.com/abc=s240-c"],
  ])("writes %s as %s", (url, expected) => {
    expect(avatarAt240(url)).toBe(expected);
  });

  it.each(["https://yt3.ggpht.com/abc", "https://yt3.ggpht.com/abc=w800-h800", "https://example.test/avatar.png?size=800", ""])(
    "leaves %j as it is, since it names no =s<digits> size",
    (url) => {
      expect(avatarAt240(url)).toBe(url);
    },
  );

  it("turns every avatar of the registry into one at 240 px", () => {
    for (const profile of Object.values(channelProfiles)) {
      if (profile.avatar !== null) expect(avatarAt240(profile.avatar)).toMatch(/=s240-c-k-c0x00ffffff-no-rj$/);
    }
  });
});

describe("buildPalettes", () => {
  it("fetches each avatar at 240 px, one after another", async () => {
    let inFlight = 0;
    let mostInFlight = 0;
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0"), [at240(OTHER)]: solid("#6A58E0") });
    const fetchImpl = vi.fn(async (url: string, init: { signal: AbortSignal }) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5)); // with the avatars fetched together, both would be in flight here
      try {
        return await host.fetchImpl(url, init);
      } finally {
        inFlight -= 1;
      }
    });
    await buildPalettes({ channels: [MINA, OTHER], overrides: {}, previous: {}, ...host, fetchImpl });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://yt3.ggpht.com/UCminaFictional000000000=s240-c-k-c0x00ffffff-no-rj",
      "https://yt3.ggpht.com/UCotherFictional00000000=s240-c-k-c0x00ffffff-no-rj",
    ]);
    expect(fetchImpl.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
    expect(mostInFlight).toBe(1);
  });

  it("samples an avatar into its palette", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host });
    expect(entries).toEqual({ [MINA.id]: { source: "avatar", status: "auto", main: "#6A58E0", palette: SOLID_PALETTE } });
    expect(entries[MINA.id]!.palette.base).toBe("#715DEF");
    expect(host.decode).toHaveBeenCalledTimes(1);
    expect(host.wait).not.toHaveBeenCalled();
  });

  it("leaves no timer running once the avatar is read, which would hold the build open", async () => {
    vi.useFakeTimers();
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("marks what the sample says: weak, and lowChroma with the main colour it has, or none", async () => {
    const host = avatarHost({
      [at240(MINA)]: solid("#7E8FB4"),
      [at240(OTHER)]: solid("#808080"),
      [at240(THIRD)]: image((x, y) => hex(x < 6 && y < 6 ? "#E04848" : "#808080")),
    });
    const entries = await buildPalettes({ channels: [MINA, OTHER, THIRD], overrides: {}, previous: {}, ...host });
    expect(entries[MINA.id]).toMatchObject({ source: "avatar", status: "weak", main: "#7E8FB4" });
    expect(entries[OTHER.id]).toEqual(avatarEntry(paletteFromSample(sampleAvatar(solid("#808080"))), null, "lowChroma"));
    expect(entries[THIRD.id]).toMatchObject({ source: "avatar", status: "lowChroma", main: "#E04848" });
    expect(entries[OTHER.id]!.palette.route).toBe("pastel");
  });

  it("goes on with the next try when one fails, and waits once for each failure", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const answers = [new Response("slow down", { status: 429 }), new Response(at240(MINA))];
    const fetchImpl = vi.fn(async () => answers.shift()!);
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(host.wait.mock.calls).toEqual([[1000]]);
    expect(entries[MINA.id]).toMatchObject({ source: "avatar", status: "auto", main: "#6A58E0" });
  });

  it("tries an avatar three times, 1 s and 3 s apart, then keeps the previous palette", async () => {
    const host = avatarHost({ [at240(MINA)]: 429 });
    const previous: Record<string, PaletteEntry> = { [MINA.id]: avatarEntry(OVERRIDE, "#3BA3F5", "weak") };
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous, ...host });
    expect(host.fetchImpl).toHaveBeenCalledTimes(3);
    expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
    expect(entries).toEqual({ [MINA.id]: { source: "previous", status: "weak", main: "#3BA3F5", palette: OVERRIDE } });
    expect(names(host.log, MINA, "previous")).toBe(true);
  });

  it("treats a request that gets no answer like a failed fetch", async () => {
    const host = avatarHost({});
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw new TypeError("fetch failed"); });
    const previous: Record<string, PaletteEntry> = { [MINA.id]: avatarEntry(OVERRIDE, "#3BA3F5") };
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous, ...host, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
    expect(entries[MINA.id]).toMatchObject({ source: "previous" });
  });

  it("gives up on an avatar that takes more than 10 s, and tries again", async () => {
    vi.useFakeTimers();
    const host = avatarHost({});
    const fetchImpl = vi.fn((_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    const done = buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host, fetchImpl });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(host.wait).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(host.wait.mock.calls).toEqual([[1000]]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await done)[MINA.id]).toMatchObject({ source: "default" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
    expect(names(host.log, MINA, "10 s")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  // Three tries of 10 s each, a channel after the next, and no limit for the run: a host that answers nothing would hold a build of 46 channels for about 26
  // minutes, and one that answers 429 for 3.5. After five channels in a row that the host failed, it is not asked again: what counts as the host failing is said
  // below, and a channel whose own avatar is gone, or is no picture, does not count.
  describe("when the avatar host keeps failing", () => {
    /** Fictional channels that nothing is known of but their ids, `count` of them. */
    const channelsOf = (count: number) => Array.from({ length: count }, (_, index) => channel(`UCsilent${index}Fictional0000`, `沈黙${index}`));

    it("stops asking after five channels in a row that could not read their avatar, so that the rest keep their previous palette or get the default", async () => {
      vi.useFakeTimers();
      const host = avatarHost({});
      // A host that never answers: each try is cut off at 10 s.
      const fetchImpl = vi.fn((_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
      const channels = channelsOf(8);
      const previous: Record<string, PaletteEntry> = { [channels[6]!.id]: avatarEntry(OVERRIDE, "#3BA3F5", "weak") };
      const done = buildPalettes({ channels, overrides: {}, previous, ...host, fetchImpl });
      // The most that the run can take, every channel's three tries cut off at 10 s: it ends sooner than that when it stops asking, after 5 of the 8.
      await vi.advanceTimersByTimeAsync(channels.length * 3 * 10_000);
      const entries = await done;
      // Three tries for each of the five, and none for the three after them.
      expect(fetchImpl).toHaveBeenCalledTimes(3 * 5);
      expect(new Set(fetchImpl.mock.calls.map(([url]) => url))).toEqual(new Set(channels.slice(0, 5).map(at240)));
      expect(Object.values(entries).map((entry) => entry.source)).toEqual(["default", "default", "default", "default", "default", "default", "previous", "default"]);
      expect(entries[channels[6]!.id]).toEqual({ source: "previous", status: "weak", main: "#3BA3F5", palette: OVERRIDE });
      for (const skipped of channels.slice(5)) expect(names(host.log, skipped, "was not asked")).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("says once how many channels it did not ask for, before the totals", async () => {
      const host = avatarHost(Object.fromEntries(channelsOf(7).map((silent) => [at240(silent), 429])));
      await buildPalettes({ channels: channelsOf(7), overrides: {}, previous: {}, ...host });
      const lines = logged(host.log);
      const says = lines.filter((line) => line.includes("in a row"));
      expect(says).toEqual(["recap palettes: 5 channels in a row could not read their avatar, so the avatar host was not asked for the 2 channels after them: each keeps the palette of the last build, or gets the default pink"]);
      expect(lines.at(-1)).toMatch(/^recap palettes: 7 channels: /);
      expect(lines.indexOf(says[0]!)).toBe(lines.length - 2);
    });

    it("says nothing of it, and asks for every avatar, when the failures are never five in a row", async () => {
      // Four that fail, one that reads, four that fail: nine channels, and none left unasked.
      const channels = channelsOf(9);
      const host = avatarHost(Object.fromEntries(channels.map((one, index) => [at240(one), index === 4 ? solid("#6A58E0") : 429])));
      const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
      expect(host.fetchImpl).toHaveBeenCalledTimes(4 * 3 + 1 + 4 * 3);
      expect(Object.values(entries).map((entry) => entry.source)).toEqual(Array.from({ length: 9 }, (_, index) => (index === 4 ? "avatar" : "default")));
      expect(logged(host.log).some((line) => line.includes("in a row") || line.includes("not asked"))).toBe(false);
    });

    it("does not count a channel that has an override or no avatar, since it asks the host for nothing, and does not let it end the run either", async () => {
      // Four that fail, an override, a channel with no avatar, a fifth that fails: the run is five, and the channel after it, which would have read, is not asked.
      const failing = channelsOf(5);
      const reads = channel("UCreadsFictional00000000", "読める人");
      const channels = [...failing.slice(0, 4), OVERRIDDEN, NO_AVATAR, failing[4]!, reads];
      const host = avatarHost({ ...Object.fromEntries(failing.map((one) => [at240(one), 429])), [at240(reads)]: solid("#6A58E0") });
      const entries = await buildPalettes({ channels, overrides: { [OVERRIDDEN.id]: { main: "#3BA3F5" } }, previous: {}, ...host });
      expect(host.fetchImpl).toHaveBeenCalledTimes(3 * 5);
      expect(entries[OVERRIDDEN.id]).toMatchObject({ source: "override" });
      expect(entries[NO_AVATAR.id]).toMatchObject({ source: "default" });
      expect(entries[reads.id]).toMatchObject({ source: "default" });
      expect(names(host.log, reads, "was not asked")).toBe(true);
      // The channel with no avatar did not need the host, so it is not among the channels left unasked.
      expect(logged(host.log).filter((line) => line.includes("in a row"))).toEqual([expect.stringContaining("for the 1 channel after them")]);
    });

    // The host fails when a request gets no answer (it throws, or our 10 s cuts it off), when it answers 429 or a 5xx, or when it breaks off in the middle of a body.
    // An avatar that the host answers for with a 403, a 404 or a 410, or with a body that is not a picture, is that channel's own: the host answered, so the channel
    // ends the run, as one that reads does. What a channel adds to the run is what its last try says, the try whose reason is logged.
    describe("what counts as the host failing", () => {
      /** Whether the log says that the host was given up on. */
      const gaveUp = (host: ReturnType<typeof avatarHost>) => logged(host.log).some((line) => line.includes("in a row") || line.includes("not asked"));

      /** A host whose tries for an address answer with these statuses, in the order of the tries, and with a 404 after them. */
      const answering = (statuses: number[]) => {
        const asked = new Map<string, number>();
        return vi.fn(async (url: string, _init: { signal: AbortSignal }): Promise<Response> => {
          const attempt = asked.get(url) ?? 0;
          asked.set(url, attempt + 1);
          return new Response("no", { status: statuses[attempt] ?? 404 });
        });
      };

      it.each([403, 404, 410])("asks for the sixth avatar after five that the host answered with a %i, since it answered", async (status) => {
        const channels = channelsOf(6);
        const host = avatarHost(Object.fromEntries(channels.map((gone) => [at240(gone), status])));
        const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
        // Three tries for each of the six, the sixth included.
        expect(host.fetchImpl).toHaveBeenCalledTimes(3 * 6);
        expect(new Set(host.fetchImpl.mock.calls.map(([url]) => url))).toEqual(new Set(channels.map(at240)));
        expect(Object.values(entries).map((entry) => entry.source)).toEqual(Array.from({ length: 6 }, () => "default"));
        expect(gaveUp(host)).toBe(false);
        // Each channel's line still says why its avatar could not be read, and never where it was asked for.
        for (const gone of channels) expect(names(host.log, gone, `answered ${status}`), gone.id).toBe(true);
        expect(logged(host.log).some((line) => line.includes("yt3.ggpht.com"))).toBe(false);
      });

      it("asks for the sixth avatar after five whose bodies are not pictures, since the host answered", async () => {
        const channels = channelsOf(6);
        const host = avatarHost(Object.fromEntries(channels.map((broken) => [at240(broken), "<html>Service Unavailable</html>"])));
        const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
        expect(host.fetchImpl).toHaveBeenCalledTimes(3 * 6);
        expect(host.decode).toHaveBeenCalledTimes(3 * 6);
        expect(new Set(host.fetchImpl.mock.calls.map(([url]) => url))).toEqual(new Set(channels.map(at240)));
        expect(Object.values(entries).map((entry) => entry.source)).toEqual(Array.from({ length: 6 }, () => "default"));
        expect(gaveUp(host)).toBe(false);
        for (const broken of channels) expect(names(host.log, broken, "not an image"), broken.id).toBe(true);
      });

      it("asks for the sixth avatar after five that the real decoder cannot read, since the host answered", async () => {
        const channels = channelsOf(6);
        const host = avatarHost(Object.fromEntries(channels.map((broken) => [at240(broken), "<html>Service Unavailable</html>"])));
        await buildPalettes({ channels, overrides: {}, previous: {}, ...host, decode: decodeAvatar });
        expect(host.fetchImpl).toHaveBeenCalledTimes(3 * 6);
        expect(gaveUp(host)).toBe(false);
      });

      it.each([429, 500, 502, 503, 504])("stops asking after five channels in a row that the host answered with a %i", async (status) => {
        const channels = channelsOf(7);
        const host = avatarHost(Object.fromEntries(channels.map((one) => [at240(one), status])));
        const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
        expect(host.fetchImpl).toHaveBeenCalledTimes(3 * 5);
        expect(Object.values(entries).map((entry) => entry.source)).toEqual(Array.from({ length: 7 }, () => "default"));
        for (const skipped of channels.slice(5)) expect(names(host.log, skipped, "was not asked"), skipped.id).toBe(true);
        expect(logged(host.log).filter((line) => line.includes("in a row"))).toEqual([expect.stringContaining("for the 2 channels after them")]);
        for (const failed of channels.slice(0, 5)) expect(names(host.log, failed, `answered ${status}`), failed.id).toBe(true);
      });

      it("stops asking after five channels in a row whose request throws, which is no answer or a network error", async () => {
        const channels = channelsOf(7);
        const host = avatarHost({});
        const fetchImpl = vi.fn(async (_url: string, _init: { signal: AbortSignal }): Promise<Response> => { throw new TypeError("fetch failed"); });
        await buildPalettes({ channels, overrides: {}, previous: {}, ...host, fetchImpl });
        expect(fetchImpl).toHaveBeenCalledTimes(3 * 5);
        for (const skipped of channels.slice(5)) expect(names(host.log, skipped, "was not asked"), skipped.id).toBe(true);
        for (const failed of channels.slice(0, 5)) expect(names(host.log, failed, "fetch failed"), failed.id).toBe(true);
      });

      it("stops asking after five channels in a row whose body breaks off while it is read", async () => {
        const channels = channelsOf(7);
        const host = avatarHost({});
        const fetchImpl = vi.fn(async (_url: string, _init: { signal: AbortSignal }) => ({
          ok: true, status: 200, arrayBuffer: async (): Promise<ArrayBuffer> => { throw new TypeError("terminated"); },
        }));
        await buildPalettes({ channels, overrides: {}, previous: {}, ...host, fetchImpl });
        expect(fetchImpl).toHaveBeenCalledTimes(3 * 5);
        expect(host.decode).not.toHaveBeenCalled();
        for (const skipped of channels.slice(5)) expect(names(host.log, skipped, "was not asked"), skipped.id).toBe(true);
        for (const failed of channels.slice(0, 5)) expect(names(host.log, failed, "terminated"), failed.id).toBe(true);
      });

      it("ends the run at an avatar that is gone: four that the host fails on, a 404, and four more are not five in a row", async () => {
        // Nine channels, and a tenth that reads: the host answered the fifth, so the four before it are not counted with the four after it.
        const channels = channelsOf(10);
        const host = avatarHost(Object.fromEntries(channels.map((one, index) => [at240(one), index === 4 ? 404 : index === 9 ? solid("#6A58E0") : 503])));
        const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
        expect(host.fetchImpl).toHaveBeenCalledTimes(9 * 3 + 1);
        expect(entries[channels[9]!.id]).toMatchObject({ source: "avatar", status: "auto" });
        expect(gaveUp(host)).toBe(false);
      });

      it("ends the run at a body that is not a picture as well, and at one that reads", async () => {
        const channels = channelsOf(12);
        const answers = channels.map((one, index) => [at240(one), index === 4 ? "<html>Service Unavailable</html>" : index === 9 ? solid("#6A58E0") : 503] as const);
        const host = avatarHost(Object.fromEntries(answers));
        const entries = await buildPalettes({ channels, overrides: {}, previous: {}, ...host });
        // Four, a body that is not a picture, four, a picture, and two: the run is never five, and every channel is asked.
        expect(host.fetchImpl).toHaveBeenCalledTimes(11 * 3 + 1);
        expect(entries[channels[9]!.id]).toMatchObject({ source: "avatar" });
        expect(gaveUp(host)).toBe(false);
      });

      it("goes by the last try of a channel: ending at the host failing adds to the run, and ending at an answer ends it", async () => {
        const channels = channelsOf(7);
        // 404, 404, 503: the first two tries are the avatar's, and the last is the host's. Five channels in a row, and the host is not asked for the others.
        const failing = avatarHost({});
        const failingFetch = answering([404, 404, 503]);
        await buildPalettes({ channels, overrides: {}, previous: {}, ...failing, fetchImpl: failingFetch });
        expect(failingFetch).toHaveBeenCalledTimes(3 * 5);
        expect(names(failing.log, channels[6]!, "was not asked")).toBe(true);
        expect(names(failing.log, channels[0]!, "answered 503")).toBe(true);
        // 503, 503, 404: the first two are the host's, and the last is the avatar's, so the host answered in the end and none adds to the run.
        const answered = avatarHost({});
        const answeredFetch = answering([503, 503, 404]);
        await buildPalettes({ channels, overrides: {}, previous: {}, ...answered, fetchImpl: answeredFetch });
        expect(answeredFetch).toHaveBeenCalledTimes(3 * 7);
        expect(gaveUp(answered)).toBe(false);
        expect(names(answered.log, channels[0]!, "answered 404")).toBe(true);
      });

      it("keeps three tries and the waits of 1 s and 3 s for an avatar that is gone", async () => {
        const host = avatarHost({ [at240(MINA)]: 404 });
        await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host });
        expect(host.fetchImpl).toHaveBeenCalledTimes(3);
        expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
      });
    });
  });

  it("uses the default palette and names the channel when there is nothing before", async () => {
    const host = avatarHost({ [at240(MINA)]: 404 });
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host });
    expect(entries).toEqual({ [MINA.id]: { source: "default", status: null, main: null, palette: DEFAULT_PALETTE } });
    expect(names(host.log, MINA, "default")).toBe(true);
  });

  it("does not keep a default palette as a previous one, so that the log lists the channel until its avatar is read", async () => {
    const host = avatarHost({ [at240(MINA)]: 404 });
    const previous: Record<string, PaletteEntry> = { [MINA.id]: { source: "default", status: null, main: null, palette: DEFAULT_PALETTE } };
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous, ...host });
    expect(entries[MINA.id]).toEqual({ source: "default", status: null, main: null, palette: DEFAULT_PALETTE });
    expect(names(host.log, MINA, "default")).toBe(true);
  });

  it("treats a body that is not an image like a failed fetch", async () => {
    const host = avatarHost({ [at240(MINA)]: "<html>Service Unavailable</html>" });
    const previous: Record<string, PaletteEntry> = { [MINA.id]: avatarEntry(OVERRIDE, "#3BA3F5") };
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous, ...host });
    expect(host.decode).toHaveBeenCalledTimes(3);
    expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
    expect(entries[MINA.id]).toMatchObject({ source: "previous", palette: OVERRIDE });
  });

  it("does the same with the real decoder", async () => {
    const host = avatarHost({ [at240(MINA)]: "<html>Service Unavailable</html>" });
    const entries = await buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host, decode: decodeAvatar });
    expect(entries[MINA.id]).toMatchObject({ source: "default" });
    expect(host.wait.mock.calls).toEqual([[1000], [3000]]);
  });

  it("takes an override without fetching the avatar", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const entries = await buildPalettes({
      channels: [MINA], overrides: { [MINA.id]: { main: "#3BA3F5", note: "2026-12-20 本人在 Discord 要求" } }, previous: {}, ...host,
    });
    expect(entries).toEqual({ [MINA.id]: { source: "override", status: null, main: "#3BA3F5", palette: OVERRIDE } });
    expect(OVERRIDE.base).toBe("#0079C4");
    expect(host.fetchImpl).not.toHaveBeenCalled();
    expect(host.wait).not.toHaveBeenCalled();
  });

  it("takes an override over the previous palette too, and writes its main in upper case", async () => {
    const host = avatarHost({});
    const previous: Record<string, PaletteEntry> = { [MINA.id]: avatarEntry(SOLID_PALETTE, "#6A58E0") };
    const entries = await buildPalettes({ channels: [MINA], overrides: { [MINA.id]: { main: "#3ba3f5" } }, previous, ...host });
    expect(entries[MINA.id]).toEqual({ source: "override", status: null, main: "#3BA3F5", palette: OVERRIDE });
  });

  it("names the channel when its override is not a #RRGGBB colour", async () => {
    const host = avatarHost({});
    for (const main of ["red", "#3BA3F", "3BA3F5", "", undefined, 0x3ba3f5]) {
      const failure = buildPalettes({ channels: [MINA], overrides: { [MINA.id]: { main: main as string } }, previous: {}, ...host });
      await expect(failure, String(main)).rejects.toThrow(MINA.id);
      await expect(failure, String(main)).rejects.toThrow(MINA.name);
      await expect(failure, String(main)).rejects.toThrow("#RRGGBB");
    }
  });

  it("goes without a fetch for a channel with no avatar, to its previous palette, or else to the default", async () => {
    const host = avatarHost({});
    const withPrevious: Record<string, PaletteEntry> = { [NO_AVATAR.id]: avatarEntry(OVERRIDE, "#3BA3F5") };
    const kept = await buildPalettes({ channels: [NO_AVATAR], overrides: {}, previous: withPrevious, ...host });
    expect(kept[NO_AVATAR.id]).toEqual({ source: "previous", status: "auto", main: "#3BA3F5", palette: OVERRIDE });
    const none = await buildPalettes({ channels: [NO_AVATAR], overrides: {}, previous: {}, ...host });
    expect(none[NO_AVATAR.id]).toEqual({ source: "default", status: null, main: null, palette: DEFAULT_PALETTE });
    expect(host.fetchImpl).not.toHaveBeenCalled();
    expect(names(host.log, NO_AVATAR, "default")).toBe(true);
  });

  it("keeps a channel's failure to itself, and keeps the order of the channels", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0"), [at240(OTHER)]: 429, [at240(THIRD)]: solid("#6A58E0") });
    const entries = await buildPalettes({ channels: [MINA, OTHER, THIRD], overrides: {}, previous: {}, ...host });
    expect(Object.keys(entries)).toEqual([MINA.id, OTHER.id, THIRD.id]);
    expect(Object.values(entries).map((entry) => entry.source)).toEqual(["avatar", "default", "avatar"]);
  });

  it("leaves out of what it returns the palettes of channels that are no longer listed", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const previous: Record<string, PaletteEntry> = { [OTHER.id]: avatarEntry(OVERRIDE, "#3BA3F5") };
    expect(Object.keys(await buildPalettes({ channels: [MINA], overrides: {}, previous, ...host }))).toEqual([MINA.id]);
  });

  it("stops with the channel's name when a palette fails a check", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const failure = buildPalettes({ channels: [MINA], overrides: {}, previous: {}, ...host, check: () => ["ink/light 6.50 < 7"] });
    await expect(failure).rejects.toThrow(MINA.id);
    await expect(failure).rejects.toThrow(MINA.name);
    await expect(failure).rejects.toThrow("ink/light 6.50 < 7");
  });

  it("checks the palette of every channel, whatever it came from, and names every channel that fails", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    // Only the pink of the default, which an avatar that cannot be read gets, and which the previous palette of HELD is, fails.
    const check = vi.fn((palette: Palette) => (palette.base === DEFAULT_PALETTE.base ? ["bar/white 2.90 < 3"] : []));
    const failure = buildPalettes({
      channels: [MINA, OTHER, THIRD, HELD], overrides: { [THIRD.id]: { main: "#3BA3F5" } },
      previous: { [HELD.id]: avatarEntry(DEFAULT_PALETTE, "#D33086") }, ...host, check,
    });
    await expect(failure).rejects.toThrow(`${OTHER.id} (${OTHER.name})`);
    await expect(failure).rejects.toThrow(`${HELD.id} (${HELD.name})`);
    await expect(failure).rejects.toThrow("bar/white 2.90 < 3");
    expect(check).toHaveBeenCalledTimes(4);
    expect(check.mock.calls.map(([palette]) => palette.base)).toEqual([SOLID_PALETTE.base, DEFAULT_PALETTE.base, OVERRIDE.base, DEFAULT_PALETTE.base]);
  });

  // A failure that names only the channel leaves it to be found out whether to look at its avatar, its override, the palette of the last build or the default.
  it("names where each palette that fails came from: its avatar, an override, the last build, or the default", async () => {
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const failure = buildPalettes({
      channels: [MINA, OTHER, THIRD, HELD], overrides: { [THIRD.id]: { main: "#3BA3F5" } },
      previous: { [HELD.id]: avatarEntry(OVERRIDE, "#3BA3F5") }, ...host, check: () => ["ink/light 6.50 < 7"],
    });
    const error = await failure.then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message.split("\n")).toEqual([
      "recap palettes: 4 palettes fail the contrast checks, and the build stops instead of shipping text that cannot be read:",
      `  ${MINA.id} (${MINA.name}), source avatar: ink/light 6.50 < 7`,
      `  ${OTHER.id} (${OTHER.name}), source default: ink/light 6.50 < 7`,
      `  ${THIRD.id} (${THIRD.name}), source override: ink/light 6.50 < 7`,
      `  ${HELD.id} (${HELD.name}), source previous: ink/light 6.50 < 7`,
    ]);
  });

  it("passes the palettes of every source through the contrast checks of the palette module", async () => {
    const host = avatarHost({
      [at240(MINA)]: solid("#6A58E0"), [at240(OTHER)]: solid("#7E8FB4"), [at240(THIRD)]: solid("#808080"), [at240(HELD)]: 404,
    });
    const entries = await buildPalettes({
      channels: [MINA, OTHER, THIRD, HELD, OVERRIDDEN], overrides: { [OVERRIDDEN.id]: { main: "#3BA3F5" } }, previous: {}, ...host,
    });
    expect(Object.values(entries).map((entry) => entry.source)).toEqual(["avatar", "avatar", "avatar", "default", "override"]);
  });

  it("logs the totals as its last line, and before it names the weak and lowChroma channels and every fallback", async () => {
    const host = avatarHost({
      [at240(MINA)]: solid("#6A58E0"), // auto
      [at240(OTHER)]: solid("#7E8FB4"), // weak
      [at240(THIRD)]: solid("#808080"), // lowChroma
      [at240(HELD)]: 429, // nothing before: the default
      [at240(ALSO)]: 429, // something before: the previous palette
    });
    await buildPalettes({
      channels: [MINA, OTHER, THIRD, HELD, ALSO, NO_AVATAR, OVERRIDDEN],
      overrides: { [OVERRIDDEN.id]: { main: "#3BA3F5" } },
      previous: { [ALSO.id]: avatarEntry(OVERRIDE, "#3BA3F5") },
      ...host,
    });
    const lines = logged(host.log);
    expect(lines.at(-1)).toBe("recap palettes: 7 channels: 1 auto, 1 weak, 1 lowChroma, 1 override, 1 previous, 2 default");
    expect(lines.every((line) => line.startsWith("recap palettes: "))).toBe(true);
    expect(names(host.log, OTHER, "weak")).toBe(true);
    expect(names(host.log, THIRD, "lowChroma")).toBe(true);
    expect(names(host.log, HELD, "default")).toBe(true);
    expect(names(host.log, ALSO, "previous")).toBe(true);
    expect(names(host.log, NO_AVATAR, "default")).toBe(true);
    expect(lines.some((line) => line.includes(MINA.id))).toBe(false); // a channel that is as it should be needs no line
    expect(lines.some((line) => line.includes(HELD.id) && line.includes("429"))).toBe(true); // and why its avatar could not be read
  });

  it("logs the totals even when there is no channel", async () => {
    const host = avatarHost({});
    expect(await buildPalettes({ channels: [], overrides: {}, previous: {}, ...host })).toEqual({});
    expect(logged(host.log)).toEqual(["recap palettes: 0 channels: 0 auto, 0 weak, 0 lowChroma, 0 override, 0 previous, 0 default"]);
  });
});

describe("palettes.json and the sheet", () => {
  const CHANNELS = [MINA, OTHER, THIRD, HELD];
  const ENTRIES: Record<string, PaletteEntry> = {
    [MINA.id]: avatarEntry(SOLID_PALETTE, "#6A58E0"),
    [OTHER.id]: { source: "override", status: null, main: "#3BA3F5", palette: OVERRIDE },
    [THIRD.id]: { source: "previous", status: "weak", main: "#7E8FB4", palette: paletteFromSample(sampleAvatar(solid("#7E8FB4"))) },
    [HELD.id]: { source: "default", status: null, main: null, palette: DEFAULT_PALETTE },
  };

  it("writes palettes.json and a sheet with every channel's swatches, and makes the directory", async () => {
    const dir = join(tempDir(), "not", "yet");
    await writePalettes(dir, ENTRIES, CHANNELS);
    expect(readdirSync(dir).sort()).toEqual([SHEET_FILE, PALETTES_FILE]);
    expect(JSON.parse(readFileSync(join(dir, PALETTES_FILE), "utf8"))).toEqual({ version: 1, palettes: ENTRIES });
    expect(await readPalettesFile(dir)).toEqual(ENTRIES);

    const sheet = readFileSync(join(dir, SHEET_FILE), "utf8");
    expect(sheet.startsWith("<!doctype html>")).toBe(true);
    for (const { name, avatar } of CHANNELS) {
      expect(sheet).toContain(name);
      expect(sheet).toContain(avatarAt240(avatar!)); // the avatar, as it was fetched
    }
    for (const entry of Object.values(ENTRIES)) {
      for (const role of PALETTE_ROLES) expect(sheet).toContain(entry.palette[role]);
    }
    // Each channel's row says where its palette came from and how sure that was.
    const rows = sheet.split("<tr").slice(2); // what is before the first row is the page's heading and the table's
    const rowOf = (name: string) => rows.find((row) => row.includes(name))!;
    expect(rowOf(MINA.name)).toContain("avatar");
    expect(rowOf(MINA.name)).toContain("auto");
    expect(rowOf(OTHER.name)).toContain("override");
    expect(rowOf(THIRD.name)).toContain("previous");
    expect(rowOf(THIRD.name)).toContain("weak");
    expect(rowOf(HELD.name)).toContain("default");
  });

  it("shows a light panel and a soft panel with ink on them, and a base pill with its text colour", async () => {
    const dir = tempDir();
    await writePalettes(dir, { [MINA.id]: ENTRIES[MINA.id]! }, [MINA]);
    const sheet = readFileSync(join(dir, SHEET_FILE), "utf8");
    const { light, soft, ink, base, onBase } = SOLID_PALETTE;
    expect(sheet).toContain(`background:${light};color:${ink}`);
    expect(sheet).toContain(`background:${soft};color:${ink}`);
    expect(sheet).toContain(`background:${base};color:${onBase}`);
  });

  it("writes a name and an address as text, so that nothing in the registry can add markup to the sheet", async () => {
    const dir = tempDir();
    const odd = channel("UCoddFictional0000000000", `<img src=x onerror=alert(1)> & "quoted"`, `https://yt3.ggpht.com/a"onerror="x=s800`);
    await writePalettes(dir, { [odd.id]: ENTRIES[MINA.id]! }, [odd]);
    const sheet = readFileSync(join(dir, SHEET_FILE), "utf8");
    expect(sheet).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quoted&quot;");
    expect(sheet).not.toContain("<img src=x");
    expect(sheet).not.toContain('"onerror="');
  });

  it("has no row for a channel that it has no palette for", async () => {
    const dir = tempDir();
    await writePalettes(dir, { [MINA.id]: ENTRIES[MINA.id]! }, [MINA, OTHER]);
    const sheet = readFileSync(join(dir, SHEET_FILE), "utf8");
    expect(sheet).toContain(MINA.name);
    expect(sheet).not.toContain(OTHER.name);
  });

  it("replaces what an earlier run wrote", async () => {
    const dir = tempDir();
    await writePalettes(dir, ENTRIES, CHANNELS);
    await writePalettes(dir, { [MINA.id]: ENTRIES[MINA.id]! }, [MINA]);
    expect(Object.keys(await readPalettesFile(dir))).toEqual([MINA.id]);
    expect(readFileSync(join(dir, SHEET_FILE), "utf8")).not.toContain(OTHER.name);
  });
});

describe("readPalettesFile", () => {
  const write = (dir: string, body: unknown) => writeFileSync(join(dir, PALETTES_FILE), typeof body === "string" ? body : JSON.stringify(body));
  const entry = { source: "avatar", status: "auto", main: "#6A58E0", palette: SOLID_PALETTE };

  it("reads no palettes when the file, or the directory, is missing", async () => {
    expect(await readPalettesFile(tempDir())).toEqual({});
    expect(await readPalettesFile(join(tempDir(), "missing"))).toEqual({});
  });

  it("reads what was written", async () => {
    const dir = tempDir();
    write(dir, { version: 1, palettes: { [MINA.id]: entry, [OTHER.id]: { ...entry, source: "default", status: null, main: null } } });
    expect(await readPalettesFile(dir)).toEqual({
      [MINA.id]: entry, [OTHER.id]: { source: "default", status: null, main: null, palette: SOLID_PALETTE },
    });
  });

  it.each([
    ["is not JSON", "{ not json"],
    ["is another version", { version: 2, palettes: {} }],
    ["has no version", { palettes: {} }],
    ["has no palettes", { version: 1 }],
    ["lists its palettes as an array", { version: 1, palettes: [entry] }],
    ["is an array", [1, 2, 3]],
    ["is null", null],
  ])("refuses a file that %s, and names it", async (_what, body) => {
    const dir = tempDir();
    write(dir, body);
    await expect(readPalettesFile(dir)).rejects.toThrow(join(dir, PALETTES_FILE));
  });

  it.each([
    ["has no palette", { source: "avatar", status: "auto", main: "#6A58E0" }],
    ["has a palette without a role", { ...entry, palette: { ...SOLID_PALETTE, sky: undefined } }],
    ["has a colour in lower case", { ...entry, palette: { ...SOLID_PALETTE, base: "#715def" } }],
    ["has a route that is none of the three", { ...entry, palette: { ...SOLID_PALETTE, route: "neon" } }],
    ["is a colour, not an entry", "#6A58E0"],
    ["is null", null],
  ])("refuses an entry that %s, and names its channel", async (_what, body) => {
    const dir = tempDir();
    write(dir, { version: 1, palettes: { [OTHER.id]: entry, [MINA.id]: body } });
    await expect(readPalettesFile(dir)).rejects.toThrow(MINA.id);
  });

  it("reads a channel whose id is no ordinary name as itself, without touching the prototype of what it returns", async () => {
    const dir = tempDir();
    write(dir, `{ "version": 1, "palettes": { "__proto__": ${JSON.stringify(entry)} } }`);
    const read = await readPalettesFile(dir);
    expect(Object.keys(read)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
  });
});

describe("decodeAvatar", () => {
  const SIZE = 80 * 80 * 3;
  /**
   * A picture made of these raw pixels, in the format asked for. sharp writes sRGB with three channels unless it is told otherwise, so a picture
   * of one channel (or two, with alpha) is only made by saying `b-w`.
   */
  const picture = (pixels: Uint8Array, width: number, height: number, channels: 1 | 2 | 3 | 4, format: "png" | "jpeg") =>
    sharp(Buffer.from(pixels), { raw: { width, height, channels } }).toColourspace(channels <= 2 ? "b-w" : "srgb")[format]().toBuffer();

  it("gives 80 × 80 pixels of three bytes for an avatar that is not square, cut square from the middle", async () => {
    // 160 × 80: the left half red, the right half blue. `cover` keeps the middle 80 columns, so red is left of the middle and blue right of it.
    const pixels = new Uint8Array(160 * 80 * 3);
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 160; x++) pixels.set(hex(x < 80 ? "#E04848" : "#4870E0"), (y * 160 + x) * 3);
    }
    const rgb = await decodeAvatar(await picture(pixels, 160, 80, 3, "png"));
    expect(rgb).toBeInstanceOf(Uint8Array);
    expect(rgb.length).toBe(SIZE);
    expect([...rgb.subarray(0, 3)]).toEqual(hex("#E04848")); // the first pixel of the first row
    expect([...rgb.subarray(79 * 3, 80 * 3)]).toEqual(hex("#4870E0")); // the last pixel of the first row
    expect([...rgb.subarray(79 * 80 * 3, 79 * 80 * 3 + 3)]).toEqual(hex("#E04848")); // the first pixel of the last row
  });

  it("gives the pixels of an 80 × 80 avatar as they are, so that the sampler sees what the spike saw", async () => {
    const rgb = await decodeAvatar(await picture(solid("#6A58E0"), 80, 80, 3, "png"));
    expect(Buffer.from(rgb).equals(Buffer.from(solid("#6A58E0")))).toBe(true);
    expect(paletteFromSample(sampleAvatar(rgb))).toEqual(SOLID_PALETTE);
  });

  it("takes the alpha channel off a picture that has one, and keeps the colour that was under it", async () => {
    const opaque = new Uint8Array(40 * 40 * 4).map((_, index) => [106, 88, 224, 255][index % 4]!);
    const opaqueRgb = await decodeAvatar(await picture(opaque, 40, 40, 4, "png"));
    expect(opaqueRgb.length).toBe(SIZE);
    expect([...opaqueRgb.subarray(0, 3)]).toEqual([106, 88, 224]);
    // Half transparent: resizing works on premultiplied colours, which costs a unit of a channel here and there, the spike's as well.
    const half = new Uint8Array(40 * 40 * 4).map((_, index) => [106, 88, 224, 128][index % 4]!);
    const halfRgb = await decodeAvatar(await picture(half, 40, 40, 4, "png"));
    expect(halfRgb.length).toBe(SIZE);
    [106, 88, 224].forEach((value, channel) => expect(Math.abs(halfRgb[channel]! - value)).toBeLessThanOrEqual(2));
  });

  it.each(["png", "jpeg"] as const)("gives three bytes a pixel for a greyscale %s, which has one channel, and a palette for it", async (format) => {
    const grey = await picture(new Uint8Array(40 * 40).fill(128), 40, 40, 1, format);
    expect((await sharp(grey).metadata()).channels).toBe(1); // it really is a picture of one channel
    const rgb = await decodeAvatar(grey);
    expect(rgb.length).toBe(SIZE);
    const sample = sampleAvatar(rgb);
    expect(sample).toMatchObject({ main: null, status: "lowChroma" }); // no colour at all
    expect(paletteFromSample(sample).route).toBe("pastel"); // the pale violet of §5.3, not an error
  });

  it("gives three bytes a pixel for a greyscale picture with an alpha channel", async () => {
    const greyAlpha = await picture(new Uint8Array(40 * 40 * 2).fill(128), 40, 40, 2, "png");
    expect((await sharp(greyAlpha).metadata()).channels).toBe(2);
    expect((await decodeAvatar(greyAlpha)).length).toBe(SIZE);
  });

  it("refuses bytes that are not a picture", async () => {
    await expect(decodeAvatar(new TextEncoder().encode("<html>Service Unavailable</html>"))).rejects.toThrow();
    await expect(decodeAvatar(new Uint8Array(0))).rejects.toThrow();
  });
});

describe("runPalettes", () => {
  it("computes a palette for each channel of the registry, and writes palettes.json and the sheet", async () => {
    const dir = tempDir();
    const ids = Object.keys(channelProfiles);
    const host = avatarHost({});
    const fetchImpl = vi.fn(async (url: string, _init: { signal: AbortSignal }) => new Response(url));
    const decode = vi.fn(async () => solid("#6A58E0"));
    await runPalettes({ dir, previous: {}, fetchImpl, decode, wait: host.wait, log: host.log });
    const written = await readPalettesFile(dir);
    expect(Object.keys(written)).toEqual(ids);
    expect(Object.values(written).filter((entry) => entry.source === "override")).toHaveLength(OVERRIDDEN_IN_REGISTRY);
    const fetched = Object.entries(channelProfiles).filter(([id, profile]) => written[id]!.source !== "override" && profile.avatar !== null);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(fetched.map(([, profile]) => avatarAt240(profile.avatar!)));
    expect(readdirSync(dir).sort()).toEqual([SHEET_FILE, PALETTES_FILE]);
    expect(readFileSync(join(dir, SHEET_FILE), "utf8")).toContain(Object.values(channelProfiles)[0]!.name);
    expect(logged(host.log).at(-1)).toMatch(new RegExp(`^recap palettes: ${ids.length} channels: `));
  });

  it("uses the channels and overrides it is given, and the previous palettes", async () => {
    const dir = tempDir();
    const host = avatarHost({ [at240(MINA)]: 429 });
    const previous: Record<string, PaletteEntry> = { [MINA.id]: avatarEntry(SOLID_PALETTE, "#6A58E0") };
    await runPalettes({ dir, previous, channels: [MINA, OTHER], overrides: { [OTHER.id]: { main: "#3BA3F5" } }, ...host });
    expect(await readPalettesFile(dir)).toEqual({
      [MINA.id]: { ...previous[MINA.id], source: "previous" },
      [OTHER.id]: { source: "override", status: null, main: "#3BA3F5", palette: OVERRIDE },
    });
  });

  it("writes nothing when a palette fails its check", async () => {
    const dir = join(tempDir(), "recap-data");
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    await expect(runPalettes({ dir, previous: {}, channels: [MINA], overrides: {}, ...host, check: () => ["ink/light 6.50 < 7"] })).rejects.toThrow(MINA.id);
    expect(() => readdirSync(dir)).toThrow(); // not even the directory
  });

  it("warns in one line, with their ids, of overrides for channels it does not list, and goes on", async () => {
    const dir = tempDir();
    const host = avatarHost({ [at240(MINA)]: solid("#6A58E0") });
    const overrides = { [OTHER.id]: { main: "#3BA3F5" }, [MINA.id]: { main: "#3BA3F5" }, [THIRD.id]: { main: "#3BA3F5" } };
    const entries = await runPalettes({ dir, previous: {}, channels: [MINA], overrides, ...host });
    expect(Object.keys(entries)).toEqual([MINA.id]);
    expect(entries[MINA.id]!.source).toBe("override");
    const warnings = logged(host.log).filter((line) => line.includes("WARNING"));
    expect(warnings).toEqual([expect.stringContaining(`${OTHER.id}, ${THIRD.id}`)]);
    expect(warnings[0]).not.toContain(MINA.id);
    expect(logged(host.log).at(-1)).toMatch(/^recap palettes: 1 channels: /);
  });

  it("warns of nothing when every override is for a channel it lists", async () => {
    const dir = tempDir();
    const host = avatarHost({});
    await runPalettes({ dir, previous: {}, channels: [MINA, OTHER], overrides: { [OTHER.id]: { main: "#3BA3F5" } }, ...host });
    expect(logged(host.log).filter((line) => line.includes("WARNING"))).toEqual([]);
  });
});

describe("readOverrides", () => {
  /** A file of overrides holding `text`, in a directory of its own. */
  const overridesFile = (text: string): string => {
    const file = join(tempDir(), "palette-overrides.json");
    writeFileSync(file, text);
    return file;
  };

  it("reads the main colours of a file of overrides", async () => {
    const file = overridesFile(JSON.stringify({ [MINA.id]: { main: "#3BA3F5", note: "the colour of the costume" } }));
    expect(await readOverrides(file)).toEqual({ [MINA.id]: { main: "#3BA3F5", note: "the colour of the costume" } });
  });

  it("reads the repo's own file as an object", async () => {
    expect(await readOverrides()).toEqual(expect.any(Object));
  });

  it("stops with the file's path when the file is not JSON", async () => {
    const file = overridesFile(`{ "${MINA.id}": { "main": "#3BA3F5" }, }`);
    await expect(readOverrides(file)).rejects.toThrow(`recap palettes: ${file} is not JSON`);
  });

  it("stops with the file's path when the file is not an object of channel ids", async () => {
    for (const text of ["[]", "null", '"#3BA3F5"', "1"]) {
      const file = overridesFile(text);
      await expect(readOverrides(file), text).rejects.toThrow(`recap palettes: ${file} must be an object of channel ids`);
    }
  });
});

/** Runs a build script in `cwd` with the avatar host stubbed out, and says how it ended. */
async function runScript(script: string, cwd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    return { code: 0, ...(await execFileAsync(process.execPath, ["--import", AVATAR_HOST, join(SCRIPTS, script)], { cwd, encoding: "utf8" })) };
  } catch (error) {
    const { code, stdout, stderr } = error as { code: number; stdout: string; stderr: string };
    return { code, stdout, stderr };
  }
}

describe("scripts/recap-palettes.mjs", () => {
  it("computes every channel's palette into .recap-data under the working directory, and says where the sheet is", async () => {
    const cwd = tempDir();
    const result = await runScript("recap-palettes.mjs", cwd);
    expect(result).toMatchObject({ code: 0, stderr: "" });
    const ids = Object.keys(channelProfiles);
    const dir = join(cwd, ".recap-data");
    expect(Object.keys(await readPalettesFile(dir))).toEqual(ids);
    expect(readdirSync(dir).sort()).toEqual([SHEET_FILE, PALETTES_FILE]);
    expect(result.stdout).toContain(
      `recap palettes: ${ids.length} channels: ${ids.length - OVERRIDDEN_IN_REGISTRY} auto, 0 weak, 0 lowChroma, ${OVERRIDDEN_IN_REGISTRY} override, 0 previous, 0 default`,
    );
    expect(result.stdout.trimEnd().split("\n").at(-1)).toContain(join(realpathSync(cwd), ".recap-data", SHEET_FILE));
  });

  it("leaves what else is in .recap-data alone, since the dev server reads it", async () => {
    const cwd = tempDir();
    const dir = join(cwd, ".recap-data");
    mkdirSync(join(dir, "2026", "channels"), { recursive: true });
    writeFileSync(join(dir, "index.json"), '{"version":"1.0.0","generated_at":"","periods":[]}');
    writeFileSync(join(dir, "2026", "channels", `${MINA.id}.json`), "{}");
    expect(await runScript("recap-palettes.mjs", cwd)).toMatchObject({ code: 0, stderr: "" });
    expect(readdirSync(dir).sort()).toEqual(["2026", "index.json", SHEET_FILE, PALETTES_FILE]);
    expect(readdirSync(join(dir, "2026", "channels"))).toEqual([`${MINA.id}.json`]);
  });

  it("exits with 1 when the palettes it finds are not a version 1 palettes file, and leaves that file as it was", async () => {
    const cwd = tempDir();
    const dir = join(cwd, ".recap-data");
    mkdirSync(dir);
    writeFileSync(join(dir, PALETTES_FILE), JSON.stringify({ version: 2, palettes: {} }));
    const result = await runScript("recap-palettes.mjs", cwd);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("recap palettes failed");
    expect(result.stderr).toContain(PALETTES_FILE);
    expect(JSON.parse(readFileSync(join(dir, PALETTES_FILE), "utf8"))).toEqual({ version: 2, palettes: {} });
  });
});
