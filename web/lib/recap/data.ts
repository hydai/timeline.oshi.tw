// Where the recap data is and how to read it (data §6.9 and §6.10).
import { fetchCachedJson, HttpStatusError, type CacheOptions } from "../data-cache";
import { SNAPSHOT_URL } from "../snapshot";
import type { RecapDocument, RecapIndex, RecapPeriod } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** What the index reads as while nothing is published. */
export const EMPTY_RECAP_INDEX: RecapIndex = { version: "1.0.0", generated_at: "", periods: [] };

/** The `recap/` directory next to the snapshot, the way `archive/` is: `https://data.oshi.tw/streams/v1/recap/`. */
export function recapBaseUrl(snapshotUrl: string): string {
  const clean = snapshotUrl.split(/[?#]/, 1)[0] ?? snapshotUrl;
  return `${clean.slice(0, clean.lastIndexOf("/") + 1)}recap/`;
}

export const RECAP_BASE_URL = recapBaseUrl(SNAPSHOT_URL);

/** `base` is a recap directory, which ends in a slash. */
export function recapIndexUrl(base: string): string {
  return `${base}index.json`;
}

export function recapDocumentUrl(base: string, periodId: string, channelId: string): string {
  return `${base}${periodId}/channels/${channelId}.json`;
}

/** The Worker's period id: `2026` for a year, `2026-01` for a month. */
export function periodIdOf(year: number, month: number | null): string {
  return month === null ? String(year) : `${year}-${String(month).padStart(2, "0")}`;
}

/** `?month=`: null when there is none (the year), the month for 1 to 12 with or without a leading zero, and "invalid" for anything else. */
export function parseMonthParam(raw: string | null): number | null | "invalid" {
  if (raw === null) return null;
  return /^(0?[1-9]|1[0-2])$/.test(raw) ? Number(raw) : "invalid";
}

const PERIOD_ID = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isListedChannel = (value: unknown): boolean =>
  isRecord(value) && typeof value.id === "string" && typeof value.displayName === "string";

/** Checks the fields a page finds a period and its channels by: id, kind and the channel list. The rest (dates, rules) is the Worker's contract and is read as typed. */
function isPeriod(value: unknown): value is RecapPeriod {
  return isRecord(value) && typeof value.id === "string" && PERIOD_ID.test(value.id)
    && (value.kind === "year" || value.kind === "month")
    && Array.isArray(value.channels) && value.channels.every(isListedChannel);
}

/** Keeps the periods that pass `isPeriod`, in the order the Worker wrote them. Anything but a version 1 index throws. */
export function parseRecapIndex(raw: unknown): RecapIndex {
  if (!isRecord(raw) || raw.version !== "1.0.0" || !Array.isArray(raw.periods)) throw new Error("invalid recap index");
  return {
    version: "1.0.0",
    generated_at: typeof raw.generated_at === "string" ? raw.generated_at : "",
    periods: raw.periods.filter(isPeriod),
  };
}

const hasId = (value: unknown): boolean => isRecord(value) && typeof value.id === "string" && value.id !== "";

/** Checks what the viewer needs to pick the document apart: the version, the ids and the card list. The blocks are read as typed. */
function isDocument(raw: unknown): raw is RecapDocument {
  return isRecord(raw) && raw.version === "1.0.0" && hasId(raw.channel) && hasId(raw.period) && Array.isArray(raw.cards);
}

export function parseRecapDocument(raw: unknown): RecapDocument {
  if (!isDocument(raw)) throw new Error("invalid recap document");
  return raw;
}

/**
 * The published index. A 404 means nothing is published yet, so it reads as an empty index; it is not
 * cached, and the next call asks again. Any other failure rejects with its status. The snapshot has
 * priority 1, so these entries are the first to be evicted.
 */
export async function fetchRecapIndex(url: string, options?: CacheOptions<RecapIndex>): Promise<RecapIndex> {
  try {
    return await fetchCachedJson(url, parseRecapIndex, { freshFor: 5 * MINUTE, maxAge: DAY, priority: 0 }, options);
  } catch (error) {
    if (error instanceof HttpStatusError && error.status === 404) return EMPTY_RECAP_INDEX;
    throw error;
  }
}

/** One channel's document. A document that is not there rejects with its status, and the viewer shows 找不到. */
export function fetchRecapDocument(url: string, options?: CacheOptions<RecapDocument>): Promise<RecapDocument> {
  return fetchCachedJson(url, parseRecapDocument, { freshFor: HOUR, maxAge: 7 * DAY, priority: 0 }, options);
}

export function findPeriod(index: RecapIndex, periodId: string): RecapPeriod | null {
  return index.periods.find((period) => period.id === periodId) ?? null;
}

export function listsChannel(period: RecapPeriod, channelId: string): boolean {
  return period.channels.some((channel) => channel.id === channelId);
}
