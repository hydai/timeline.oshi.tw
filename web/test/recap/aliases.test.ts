import { describe, expect, it } from "vitest";
import { channelIdFromSlug, channelPath, channelProfiles } from "@/lib/channel-aliases";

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

describe("channel aliases", () => {
  it("resolves every channel by its own channel ID", () => {
    for (const channelId of Object.keys(channelProfiles)) expect(channelIdFromSlug(channelId)).toBe(channelId);
  });

  it.each([
    ["iseri", "UC8XL4U2dRKDi4DcjsPnc4Zg"], // prism slug
    ["xiangtsai51121", "UCzYlwbBTuTm1Y8m0wVFwX3Q"], // prism slug
    ["resa1007", "UCVRp6sqBbkU7wmytzHYY8tQ"], // prism slug of a new channel
    ["cesium.paradox", "UCT_kqRa3WdG03MMB2zzlHbA"], // handle
    ["実hitomi", "UC2mtxQezpgWjqMXF6WkuMiw"], // an existing alias stays
  ])("resolves %s", (alias, channelId) => {
    expect(channelIdFromSlug(alias)).toBe(channelId);
  });
});
