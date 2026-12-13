import { describe, expect, it, vi } from "vitest";
import { SITE_URL } from "@/lib/site";
import { SITE_HOST } from "@/lib/recap/config";
import { cardUrl, intentUrls, shareFileName } from "@/lib/recap/share";

// What a share sends and saves (UI §7.2): the file's name, the card's address and where the text goes. Each expectation is written
// out by hand from the spec's own examples, with the fictional 汐月ミナ.

describe("shareFileName", () => {
  it("is the slug, the period, the card and the size, in a .png", () => {
    expect(shareFileName("mina", "2026", "rhythm", "story")).toBe("mina-2026-rhythm-story.png");
    expect(shareFileName("mina", "2026", "summary", "landscape")).toBe("mina-2026-summary-landscape.png");
  });

  it("keeps a month's number in it", () => {
    expect(shareFileName("mina", "2026-11", "rhythm", "post")).toBe("mina-2026-11-rhythm-post.png");
  });

  // The redesign adds four cards to a month's deck (spec §7.1), which are shared under their own ids.
  it.each([
    ["tease", "story", "mina-2026-11-tease-story.png"],
    ["longest", "post", "mina-2026-11-longest-post.png"],
    ["night", "story", "mina-2026-11-night-story.png"],
    ["highlight", "post", "mina-2026-11-highlight-post.png"],
  ] as const)("names the image of the new card %s, in the %s size", (card, size, name) => {
    expect(shareFileName("mina", "2026-11", card, size)).toBe(name);
  });
});

describe("cardUrl", () => {
  it("is the card's address on the site, which a month asks for with ?month=", () => {
    expect(cardUrl("mina", "2026", "rhythm")).toBe("https://timeline.oshi.tw/recap/2026/mina#rhythm");
    expect(cardUrl("mina", "2026-11", "rhythm")).toBe("https://timeline.oshi.tw/recap/2026/mina?month=11#rhythm");
  });

  it("is the page itself for the cover, which a page opens on", () => {
    expect(cardUrl("mina", "2026", "cover")).toBe("https://timeline.oshi.tw/recap/2026/mina");
  });

  it.each(["tease", "longest", "night", "highlight"] as const)("is the address of the new card %s of a month, which has its id after the #", (card) => {
    expect(cardUrl("mina", "2026-11", card)).toBe(`https://timeline.oshi.tw/recap/2026/mina?month=11#${card}`);
  });

  it("writes the slug the way the page's address does", () => {
    expect(cardUrl("実hitomi", "2026", "summary")).toBe(`https://timeline.oshi.tw/recap/2026/${encodeURIComponent("実hitomi")}#summary`);
  });

  // The recap keeps its own copy of the host, since the site's (site.ts) comes with the channel registry. The two are one address.
  it("is written from the recap's own host, which is the site's", () => {
    expect(SITE_HOST).toBe(new URL(SITE_URL).host);
    expect(cardUrl("mina", "2026", "rhythm")).toBe(`${SITE_URL}/recap/2026/mina#rhythm`);
  });
});

// The deck of a recap page loads share.ts for the address of a card, and share.ts read the host from site.ts, which imports the
// channel registry: 14 KB of every channel's names and handles in a page that has no use for them (the review of the whole branch).
describe("what a card's share loads", () => {
  it("does not load the channel registry, however the deck is reached", async () => {
    vi.resetModules();
    vi.doMock("@/lib/channel-aliases", () => {
      throw new Error("the channel registry was loaded");
    });
    try {
      await expect(import("@/lib/recap/share")).resolves.toHaveProperty("cardUrl");
      await expect(import("@/lib/recap/format")).resolves.toHaveProperty("displayUrl");
      await expect(import("@/app/components/recap/RecapDeck")).resolves.toHaveProperty("default");
    } finally {
      vi.doUnmock("@/lib/channel-aliases");
      vi.resetModules();
    }
  });
});

describe("intentUrls", () => {
  const text = "汐月ミナ的 2026 直播回顧 https://timeline.oshi.tw/recap/2026/mina #2026直播回顧";

  it("opens the post box of X, Threads and LINE with the text in it", () => {
    expect(intentUrls(text)).toEqual({
      x: `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
      threads: `https://www.threads.com/intent/post?text=${encodeURIComponent(text)}`,
      line: `https://line.me/R/share?text=${encodeURIComponent(text)}`,
    });
  });

  it("encodes the address and the hashtag, so that neither ends the text", () => {
    const { x } = intentUrls(text);
    expect(new URL(x).searchParams.get("text")).toBe(text);
    expect(x).not.toContain("#");
    expect(x).not.toContain(" ");
  });
});
