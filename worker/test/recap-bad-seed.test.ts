import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { upsertChannelId } from "../src/db";
import { deleteRecapObjects, listRecapKeys } from "../src/r2";
import { parsePeriodId } from "../src/recap/period";
import { ensurePeriodRows, getResult, markComputed, replaceResults } from "../src/recap/store";
import { CH, NOW, sampleDocument } from "./recap-helpers";

// The shipped overrides file, replaced by one that its schema refuses, for a Worker imported after this line.
vi.mock("../seed/recap-overrides.json", () => ({ default: { excludeVideos: [], forceKind: {}, channels: {}, extra: 1 } }));

const adminEnv = { ...env, MANUAL_TRIGGER_TOKEN: "test-token" };
const OCT = parsePeriodId("2026-10");
const OBJECT = `streams/v1/recap/2026-10/channels/${CH}.json`;
const RECAP_PREFIX = "streams/v1/recap/";
/** A day on which no period is due to freeze. */
const BEFORE_FREEZE = "2026-11-02T00:00:00.000Z";

/** The Worker with the bad file. The Worker the other test files import was loaded with the shipped one. */
let worker: (typeof import("../src/index"))["default"];

/** What the operator sends: the token, and a JSON body when there is one. */
const send = (method: string, path: string, body?: unknown): Promise<Response> =>
  worker.fetch(new Request(`https://worker.example${path}`, {
    method, headers: { "X-Trigger-Token": "test-token" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), adminEnv);

let consoleError: MockInstance<typeof console.error>;

beforeAll(async () => {
  vi.resetModules();
  worker = (await import("../src/index")).default;
});

beforeEach(async () => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  // Children before parents: foreign keys are enforced, and streams and milestones do not cascade.
  await env.DB.exec(
    "DELETE FROM recap_results; DELETE FROM recap_channel_prefs; DELETE FROM recap_names; DELETE FROM recap_dirty; DELETE FROM recap_periods; "
    + "DELETE FROM twitch_stream_changes; DELETE FROM twitch_streams; DELETE FROM twitch_inbox; DELETE FROM twitch_state; DELETE FROM twitch_accounts; "
    + "DELETE FROM streams; DELETE FROM milestones; DELETE FROM channels;",
  );
  await deleteRecapObjects(env.DATA_PUBLIC, await listRecapKeys(env.DATA_PUBLIC, RECAP_PREFIX));
  await upsertChannelId(env.DB, CH, NOW);
  await ensurePeriodRows(env.DB, [OCT]);
  await markComputed(env.DB, "2026-10", "frozen", NOW);
  await replaceResults(env.DB, "2026-10", [{ channelId: CH, document: sampleDocument({ period: OCT, state: "frozen" }, CH), anomalies: [] }], NOW, "all");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the Worker, when the overrides file does not parse", () => {
  it("still publishes, holds, reads, unpublishes and opts a channel out", async () => {
    expect(await (await send("POST", "/recap/publish?period=2026-10")).json()).toEqual({ written: 1, removed: 0 });
    expect(await env.DATA_PUBLIC.get(OBJECT)).not.toBeNull();

    expect((await send("POST", "/recap/prefs", { channelId: CH, hold: true })).status).toBe(200);
    expect(await env.DATA_PUBLIC.get(OBJECT)).toBeNull(); // held, so not public
    expect((await send("GET", `/recap/result?period=2026-10&channel=${CH}`)).status).toBe(200);

    expect((await send("POST", "/recap/prefs", { channelId: CH, hold: false })).status).toBe(200);
    expect(await env.DATA_PUBLIC.get(OBJECT)).not.toBeNull();
    expect(await (await send("POST", "/recap/unpublish?period=2026-10")).json()).toEqual({ removed: 1 });

    await send("POST", "/recap/publish?period=2026-10");
    const optOut = await send("POST", "/recap/prefs", { channelId: CH, optOut: true });
    expect([optOut.status, await optOut.json()]).toEqual([200, { ok: true, prefs: { channelId: CH, hold: false, optedOut: true, hiddenCards: [] } }]);
    expect(await env.DATA_PUBLIC.get(OBJECT)).toBeNull();
    expect(await getResult(env.DB, "2026-10", CH)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("answers a run and a recompute with a JSON 500 and no-store, not with an unhandled exception", async () => {
    vi.setSystemTime(new Date(BEFORE_FREEZE));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith(`${env.TWVTUBER_BASE}/v1/vtubers`)) return Response.json({ results: [] });
      throw new Error(`unexpected fetch: ${url}`);
    });
    for (const path of ["/recap/run", "/recap/recompute?period=2026-10"]) {
      const response = await send("POST", path);
      expect([path, response.status]).toEqual([path, 500]);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Content-Type")).toMatch(/^application\/json/);
      expect(await response.json()).toEqual({ error: expect.stringContaining("extra") });
    }
    expect(consoleError).toHaveBeenCalledTimes(2);
    expect((await send("POST", "/recap/prefs", { channelId: CH, hold: true })).status).toBe(200); // the lease is free
  });

  it("rejects the daily run in the promise it gives waitUntil, so that the platform logs it", async () => {
    vi.setSystemTime(new Date(BEFORE_FREEZE));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ results: [] }));
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "40 20 * * *" }), adminEnv, ctx);
    await expect(waitOnExecutionContext(ctx)).rejects.toThrow(/extra/);
  });
});
