// The copy guard every view test shares (UI §12): the words no card may carry, and a way to collect every string a view
// holds so a test can check them all. A view test passes its views through `wordsOf` and expects none of the banned words.

/** Every string a view holds, however deep. */
export function wordsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(wordsOf);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(wordsOf);
  return [];
}

/** Cards speak in the third person and never lean on the current year; their wording is fair to the VTuber (UI §12). */
export const BANNED_WORDS = ["今年", "你", "休息", "斷更", "取消", "遲到", "比去年少"] as const;
