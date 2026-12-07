import type { ArchiveIndex, ArchiveMonth, Snapshot } from "./types";

// NEVER change the prefix away from streams/ — the vod/ prefix belongs to prism.
export const SNAPSHOT_KEY = "streams/v1/snapshot.json";
export const ARCHIVE_INDEX_KEY = "streams/v1/archive/index.json";
const CACHE_CONTROL = "public, max-age=300, stale-if-error=86400";

export function archiveMonthKey(month: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(`invalid archive month: ${month}`);
  return `streams/v1/archive/${month}.json`;
}

async function writeJson(bucket: R2Bucket, key: string, value: unknown): Promise<void> {
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json", cacheControl: CACHE_CONTROL },
  });
}

async function readJson<T>(bucket: R2Bucket, key: string): Promise<T | null> {
  const obj = await bucket.get(key);
  if (!obj) return null;
  return (await obj.json()) as T;
}

export async function writeSnapshot(bucket: R2Bucket, snapshot: Snapshot): Promise<void> {
  await bucket.put(SNAPSHOT_KEY, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=60, must-revalidate" },
  });
}

export async function readSnapshot(bucket: R2Bucket): Promise<Snapshot | null> {
  return readJson<Snapshot>(bucket, SNAPSHOT_KEY);
}

export async function writeArchiveIndex(bucket: R2Bucket, index: ArchiveIndex): Promise<void> {
  await writeJson(bucket, ARCHIVE_INDEX_KEY, index);
}

export async function readArchiveIndex(bucket: R2Bucket): Promise<ArchiveIndex | null> {
  return readJson<ArchiveIndex>(bucket, ARCHIVE_INDEX_KEY);
}

export async function writeArchiveMonth(bucket: R2Bucket, archive: ArchiveMonth): Promise<void> {
  await writeJson(bucket, archiveMonthKey(archive.month), archive);
}

// Recap objects (recap design §6.10): one index, and one object per period and channel.
const RECAP_PREFIX = "streams/v1/recap/";
export const RECAP_INDEX_KEY = "streams/v1/recap/index.json";
const RECAP_PERIOD_ID = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
/** A YouTube channel id. The operator endpoints check the ids they are given against it before any key is built. */
export const RECAP_CHANNEL_ID = /^UC[\w-]{22}$/;
// R2 deletes at most 1000 keys in one call.
const R2_DELETE_MAX_KEYS = 1000;

/** The recap helpers only ever touch the recap prefix: the rest of the bucket is not theirs, least of all vod/. */
function assertRecapKey(key: string): void {
  if (!key.startsWith(RECAP_PREFIX)) throw new Error(`not a recap key: ${key}`);
}

/** `streams/v1/recap/<period>/`, the prefix of everything one period has published. Throws on an id that is not `YYYY` or `YYYY-MM`. */
export function recapPeriodPrefix(periodId: string): string {
  if (!RECAP_PERIOD_ID.test(periodId)) throw new Error(`invalid recap period id: ${periodId}`);
  return `${RECAP_PREFIX}${periodId}/`;
}

/** One channel's object in one period. Throws on a bad period id, and on a channel id that is not a YouTube channel id. */
export function recapChannelKey(periodId: string, channelId: string): string {
  const prefix = recapPeriodPrefix(periodId);
  if (!RECAP_CHANNEL_ID.test(channelId)) throw new Error(`invalid recap channel id: ${channelId}`);
  return `${prefix}channels/${channelId}.json`;
}

/**
 * Writes a recap object as JSON that a cache may keep for five minutes and must then revalidate, even when the origin
 * fails: unlike the archive's, it is never served stale, so a removal, hold, opt-out or hidden card is gone in five.
 */
export async function writeRecapJson(bucket: R2Bucket, key: string, value: unknown): Promise<void> {
  assertRecapKey(key);
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=300, must-revalidate" },
  });
}

/** Every key under `prefix`: a listing page holds at most 1000, so this follows the cursor to the last page. */
export async function listRecapKeys(bucket: R2Bucket, prefix: string): Promise<string[]> {
  assertRecapKey(prefix);
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const object of page.objects) keys.push(object.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return keys;
}

/** Deletes the objects at `keys`, 1000 to a call. A key with no object is not an error. Every key is checked before the first delete. */
export async function deleteRecapObjects(bucket: R2Bucket, keys: string[]): Promise<void> {
  for (const key of keys) assertRecapKey(key);
  for (let i = 0; i < keys.length; i += R2_DELETE_MAX_KEYS) await bucket.delete(keys.slice(i, i + R2_DELETE_MAX_KEYS));
}
