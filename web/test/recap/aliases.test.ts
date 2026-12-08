import { describe, expect, it } from "vitest";
import { channelIdFromSlug, channelPath } from "@/lib/channel-aliases";

describe("the channels that had no slug", () => {
  it.each([
    ["UC5pN7zP6awYB8igfmrOCo0g", "omaimaimaii"],
    ["UCCMewRU0D8tnmCtm0CH6TMA", "lanyue"],
    ["UCEcq4_inIwAX93PSGvILYwA", "bluenight1022"],
    ["UCVRp6sqBbkU7wmytzHYY8tQ", "resa1007_kimina"],
    ["UCd1bKfF_ded-VJcxAQfNsBg", "abei"],
    ["UCn1yfWxwtlWyXV4aqrkYGqw", "lullabye_v"],
  ])("gives %s the main slug %s", (channelId, slug) => {
    expect(channelPath(channelId)).toBe(`/v/${slug}`);
    expect(channelIdFromSlug(slug)).toBe(channelId);
  });
});
