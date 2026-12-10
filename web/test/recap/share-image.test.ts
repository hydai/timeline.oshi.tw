import { afterEach, describe, expect, it, vi } from "vitest";
import { snapdom } from "@zumer/snapdom";
import { fontSubsetCssUrl, inlinePicture, loadShareFonts, renderToPng, SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";

vi.mock("@zumer/snapdom", () => ({ snapdom: vi.fn() }));

/** The stylesheet that Google Fonts answers a request for `family` with: one face, whose file is `file`. */
const fontCss = (family: string, file: string) =>
  `@font-face { font-family: '${family}'; font-weight: 400; src: url(https://fonts.gstatic.com/${file}.woff2) format('woff2'); }`;

/**
 * Google Fonts, in place of `fetch`: each request is answered with the stylesheet of the family it asks for, whose font file is `file`,
 * after `delay` ms. The answer is there when it is asked for: a real Response reads its body through timers, which the tests that fake
 * the timers have stopped.
 */
const googleFonts = (file = "x", delay = 0) => async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
  const family = new URL(String(input)).searchParams.get("family")!.split(":")[0]!;
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  return { ok: true, text: async () => fontCss(family, file) } as Response;
};

/** The distinct characters of `text` in a fixed order, so that two texts with the same set of characters are the same string. */
const characterSet = (text: string) => [...new Set(text)].sort().join("");

/** What a request to Google Fonts asks for: the family with its weights, and the set of characters. */
function requestOf(input: unknown) {
  const url = new URL(String(input));
  return { family: url.searchParams.get("family"), characters: characterSet(url.searchParams.get("text") ?? "") };
}

// jsdom ships no FontFaceSet, so a test that needs one installs it and takes it away again.
function stubFontFaceSet(load: (font: string, text?: string) => Promise<unknown[]>) {
  Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(snapdom).mockReset();
  Reflect.deleteProperty(document, "fonts");
  document.head.querySelectorAll("style[data-recap-fonts]").forEach((style) => style.remove());
});

describe("fontSubsetCssUrl", () => {
  it("asks Google Fonts for one family in its weights, each distinct character once", () => {
    const url = new URL(fontSubsetCssUrl("Nunito", [800, 900], "1122 小時"));
    expect(url.origin + url.pathname).toBe("https://fonts.googleapis.com/css2");
    expect(url.searchParams.get("family")).toBe("Nunito:wght@800;900");
    expect([...url.searchParams.get("text")!].sort().join("")).toBe([..."12 小時"].sort().join(""));
    expect(url.searchParams.get("display")).toBe("block");
  });

  it("asks for a family that has one weight with that weight alone", () => {
    const url = new URL(fontSubsetCssUrl("Huninn", [400], "汐月"));
    expect(url.searchParams.get("family")).toBe("Huninn:wght@400");
  });
});

/** Loads `text` against a Google Fonts that answers every request, and gives the characters that each family was asked for, if it was. */
async function askedFor(text: string) {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
  await loadShareFonts(text);
  const requests = fetchMock.mock.calls.map(([input]) => requestOf(input));
  return {
    huninn: requests.find(({ family }) => family?.startsWith("Huninn"))?.characters,
    nunito: requests.find(({ family }) => family?.startsWith("Nunito"))?.characters,
  };
}

describe("loadShareFonts", () => {
  it("asks for Huninn with every character and Nunito with the Latin ones, the space with each", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    await loadShareFonts("汐月ミナ 11/30");
    const requests = fetchMock.mock.calls.map(([input]) => requestOf(input));
    expect(requests).toHaveLength(2);
    expect(requests).toContainEqual({ family: "Huninn:wght@400", characters: characterSet("汐月ミナ 11/30") });
    expect(requests).toContainEqual({ family: "Nunito:wght@800;900", characters: characterSet(" 1/30") });
  });

  it("asks for no Nunito when the text has no Latin character", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    await expect(loadShareFonts("汐月ミナ、直播")).resolves.toBe(true);
    expect(fetchMock.mock.calls.map(([input]) => requestOf(input).family)).toEqual(["Huninn:wght@400"]);
    expect(document.querySelector('style[data-recap-fonts="Recap Nunito"]')).toBeNull();
  });

  // A space is no number: Nunito has nothing to draw until the text has a character from U+0021 to U+007E, and a request for a space,
  // the no-break space or the middle dot alone is a request for a font that no number of the frame is set in.
  it.each(["汐月 ミナ", " ", "汐月\xa0\xb7ミナ"])("asks for no Nunito when the text has no character from U+0021 to U+007E: %j", async (text) => {
    const asked = await askedFor(text);
    expect(asked.huninn).toBe(characterSet(text));
    expect(asked.nunito).toBeUndefined();
    expect(document.querySelector('style[data-recap-fonts="Recap Nunito"]')).toBeNull();
  });

  // The page draws the label of a number, 「No.2026-11 · 11/30」, in the Nunito of next/font, whose Latin subset has these as well: the
  // no-break space, 「·」, 「×」, the dashes, 「…」 and U+2060. The image has to ask for them, or Huninn draws them, and the middle dot
  // comes out smaller and higher than the page's.
  it("takes for Nunito the characters of U+0020 to U+007E, of U+00A0 to U+00FF and of U+2000 to U+206F", async () => {
    const text = "A \xa0\xb7\xd7\xe9\xff\u{2000}\u{2014}\u{2026}\u{2060}\u{206f}";
    const asked = await askedFor(text);
    expect(asked.nunito).toBe(characterSet(text));
  });

  it("takes for Nunito no character outside those: the controls, U+0100 to U+1FFF, U+2070 on, U+3000, the Chinese", async () => {
    const asked = await askedFor("A\x1f\x7f\x80\x9f\u{100}\u{1fff}\u{2070}\u{3000}汐１");
    expect(asked.nunito).toBe(characterSet("A"));
  });

  it("asks Huninn for the spaces and the word joiner as it does for the other characters: U+0020, U+00A0, U+3000 and U+2060", async () => {
    const text = "汐月 ミナ\xa0１\u{3000}２\u{2060}";
    const asked = await askedFor(text);
    expect(asked.huninn).toBe(characterSet(text));
  });

  it("leaves a newline, a tab and every other control character out of what it asks for", async () => {
    const asked = await askedFor("汐月\n\tミナ\r\x00\x1f\x7f 1\n2");
    expect(asked.huninn).toBe(characterSet("汐月ミナ 12"));
    expect(asked.nunito).toBe(characterSet(" 12"));
  });

  it("sends U+00A0 to Huninn, and to Nunito too when the text has a character from U+0021 to U+007E", async () => {
    const asked = await askedFor("11\xa0月");
    expect(asked.huninn).toBe(characterSet("1\xa0月"));
    expect(asked.nunito).toBe(characterSet("1\xa0"));
  });

  // An empty `text` is no subset: Google Fonts answers it with every face of the family, 111 of them for Huninn.
  it.each([
    ["no text at all", ""],
    ["only control characters", "\n\t\r\x00\x1f\x7f"],
  ])("asks for nothing when no character is left to ask for, %s, and has nothing to wait for", async (_name, text) => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    await expect(loadShareFonts(text)).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves false when the font CSS cannot be fetched", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    await expect(loadShareFonts("直播")).resolves.toBe(false);
    expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
  });

  it("resolves false when Google Fonts answers with an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 400 }));
    await expect(loadShareFonts("直播")).resolves.toBe(false);
    expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
  });

  it("resolves false when only the Nunito stylesheet cannot be fetched", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (requestOf(input).family?.startsWith("Nunito")) throw new TypeError("offline");
      return googleFonts()(input);
    });
    await expect(loadShareFonts("直播 512")).resolves.toBe(false);
  });

  it("injects each subset under its own family name, Recap Huninn and Recap Nunito", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    await expect(loadShareFonts("直播 512")).resolves.toBe(true);
    for (const [family, renamed] of [["Huninn", "Recap Huninn"], ["Nunito", "Recap Nunito"]] as const) {
      const style = document.querySelector(`style[data-recap-fonts="${renamed}"]`)!;
      expect(style.textContent).toContain(`'${renamed}'`);
      expect(style.textContent).not.toContain(`'${family}'`);
    }
  });

  it("keeps one style element for each family, the newest", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts("first"));
    await loadShareFonts("直播 512");
    fetchMock.mockImplementation(googleFonts("second"));
    await loadShareFonts("回顧 99");
    expect(document.querySelectorAll("style[data-recap-fonts]")).toHaveLength(2);
    for (const renamed of ["Recap Huninn", "Recap Nunito"]) {
      const styles = document.querySelectorAll(`style[data-recap-fonts="${renamed}"]`);
      expect(styles).toHaveLength(1);
      expect(styles[0]!.textContent).toContain("second.woff2");
    }
  });

  it("waits for Huninn 400 and Nunito 800 and 900 to load", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    const load = vi.fn(async () => [{}]);
    stubFontFaceSet(load);
    await expect(loadShareFonts("直播 512")).resolves.toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
    expect(load).toHaveBeenCalledWith('400 16px "Recap Huninn"', "直播 512");
    expect(load).toHaveBeenCalledWith('800 16px "Recap Nunito"', " 512");
    expect(load).toHaveBeenCalledWith('900 16px "Recap Nunito"', " 512");
  });

  it("waits for Huninn 400 alone when the text has no Latin character", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    const load = vi.fn(async () => [{}]);
    stubFontFaceSet(load);
    await expect(loadShareFonts("直播")).resolves.toBe(true);
    expect(load.mock.calls).toEqual([['400 16px "Recap Huninn"', "直播"]]);
  });

  it("resolves false when a font file cannot be loaded", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    stubFontFaceSet(async () => { throw new DOMException("font failed", "NetworkError"); });
    await expect(loadShareFonts("直播")).resolves.toBe(false);
  });

  it("resolves false when the injected CSS defines no face for the family", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("/* nothing */"));
    stubFontFaceSet(async () => []);
    await expect(loadShareFonts("直播")).resolves.toBe(false);
  });

  // Ruling R6: the share panel waits for this before it draws, so it has to come back, and it has to be true only when the image
  // will really be set in the subsets: Huninn 400 for the text, and Nunito 800 and 900 for the numbers and their labels.
  it.each([
    ["Huninn 400", '400 16px "Recap Huninn"'],
    ["Nunito 800", '800 16px "Recap Nunito"'],
    ["Nunito 900", '900 16px "Recap Nunito"'],
  ])("resolves false when %s does not load, whichever of the others do", async (_name, failing) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
    stubFontFaceSet(async (font) => (font === failing ? [] : [{}]));
    await expect(loadShareFonts("直播 512")).resolves.toBe(false);
  });

  it("gives the font CSS requests an eight second timeout and resolves false when that runs out", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    // Requests that never answer, and reject the way fetch does when its signal aborts.
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
    );
    const loading = loadShareFonts("直播 512");
    expect(timeoutSpy).toHaveBeenCalledWith(8000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, expect.stringContaining("fonts.googleapis.com"), { signal: timeout.signal });
    expect(fetchMock).toHaveBeenNthCalledWith(2, expect.stringContaining("fonts.googleapis.com"), { signal: timeout.signal });
    timeout.abort(new DOMException("The operation timed out.", "TimeoutError"));
    await expect(loading).resolves.toBe(false);
    expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
  });

  // Ruling R6 again: a font file that stalls keeps 「分享圖片」 disabled just as a stylesheet that stalls does, so the eight seconds
  // are the whole load's, from its start, and a font request still pending then is let go of, not waited for.
  describe("when it takes longer than eight seconds in all", () => {
    /** What the load resolved to, once it has, and nothing before. */
    function watch(loading: Promise<boolean>) {
      const outcome: { value?: boolean } = {};
      void loading.then((value) => {
        outcome.value = value;
      });
      return outcome;
    }

    it("resolves false at eight seconds when the stylesheets came and a font load never settles", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
      const load = vi.fn(() => new Promise<unknown[]>(() => {}));
      stubFontFaceSet(load);
      const outcome = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(7999);
      // It got as far as asking for Huninn 400 and Nunito 800 and 900, and has been waiting for them since.
      expect(load).toHaveBeenCalledTimes(3);
      expect(document.querySelectorAll("style[data-recap-fonts]")).toHaveLength(2);
      expect(outcome.value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
    });

    // Fix round 1, finding A, drawn through the real panel with font files that never came: a face of the subset that is still loading
    // when the deadline passes makes snapdom fetch the file that is not coming, to embed it, and wait for it (3 s in Chromium), and keeps
    // WebKit's font set "loading" (1.5 s more). Taking the styles out of the page at the deadline spares the draw both, and sets the
    // image in the system fonts, as the false says it will be: 13.0 s to 9.9 s in Chromium, 9.9 s to 8.4 s in WebKit.
    it("takes the subsets out of the page at the deadline, so that no face that is still loading is left in it", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
      stubFontFaceSet(() => new Promise<unknown[]>(() => {}));
      const outcome = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(7999);
      expect(document.querySelectorAll("style[data-recap-fonts]")).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("takes out only its own styles: a later load's stay", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
      const stalled = new Promise<unknown[]>(() => {});
      stubFontFaceSet(() => stalled);
      const first = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(5000);
      // A second load, begun at five seconds, puts its own styles in, in place of the first's.
      const second = watch(loadShareFonts("回顧 99"));
      await vi.advanceTimersByTimeAsync(3000);
      expect(first.value).toBe(false);
      expect(second.value).toBeUndefined();
      expect(document.querySelectorAll("style[data-recap-fonts]")).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect(second.value).toBe(false);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("counts the eight seconds from the start, not from when the stylesheets came", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts("x", 5000));
      stubFontFaceSet(() => new Promise<unknown[]>(() => {}));
      const outcome = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(7999);
      expect(outcome.value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
    });

    it("does not put the subsets into the page when the stylesheets come after the deadline", async () => {
      vi.useFakeTimers();
      // Requests that ignore their signal and answer at nine seconds.
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts("x", 9000));
      stubFontFaceSet(async () => [{}]);
      const outcome = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(8000);
      expect(outcome.value).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("leaves no timer behind when the fonts come in time", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(googleFonts());
      stubFontFaceSet(async () => [{}]);
      const outcome = watch(loadShareFonts("直播 512"));
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome.value).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

// The avatar of a share image (the release check, Task 20): yt3.ggpht.com answered 8 of about 25 of snapdom's own requests for it with
// 429, now and then with nothing else going on, and snapdom drew a grey circle with 「img」 in it. The panel fetches the avatar itself, asks
// once more when it fails, and hands snapdom a data: URL, which snapdom draws as it is, or nothing, and the frame draws the initial.
describe("inlinePicture", () => {
  const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
  /** The first three bytes of a JPEG, which are 「/9j/」 in base64. */
  const picture = () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } });
  const refused = () => new Response("slow down", { status: 429 });

  it("fetches the picture once, cross-origin and with no referrer, as the page's own pictures are, and gives it as a data: URL", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(picture());
    await expect(inlinePicture(AVATAR)).resolves.toBe("data:image/jpeg;base64,/9j/");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(AVATAR, expect.objectContaining({ mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" }));
  });

  it("gives each request three seconds, as snapdom gives its own", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(picture());
    await inlinePicture(AVATAR);
    expect(timeoutSpy).toHaveBeenCalledWith(3000);
    expect(fetchMock).toHaveBeenCalledWith(AVATAR, expect.objectContaining({ signal: timeout.signal }));
  });

  it("asks once more, a second after an answer that is an error, and gives what the second brings", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(refused()).mockResolvedValueOnce(picture());
    const inlining = inlinePicture(AVATAR);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(inlining).resolves.toBe("data:image/jpeg;base64,/9j/");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives null after two answers that are errors, and asks no third time", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => refused());
    const inlining = inlinePicture(AVATAR);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(inlining).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives null after two requests that fail, as one does that CORS refuses or that runs out of time", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const inlining = inlinePicture(AVATAR);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(inlining).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("takes an answer that is not a picture for an error", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }));
    const inlining = inlinePicture(AVATAR);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(inlining).resolves.toBeNull();
  });

  it("asks for nothing for a channel with no avatar", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(inlinePicture(null)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("SHARE_TEXT_FONT and SHARE_NUMBER_FONT", () => {
  it("set the text in the Huninn subset, then the system fonts", () => {
    expect(SHARE_TEXT_FONT).toBe('"Recap Huninn", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif');
  });

  it("set the numbers in the Nunito subset, then the text fonts for what it lacks", () => {
    expect(SHARE_NUMBER_FONT).toBe(`"Recap Nunito", ${SHARE_TEXT_FONT}`);
  });
});

describe("renderToPng", () => {
  const png = new Blob(["png"], { type: "image/png" });
  const size = { width: 1080, height: 1920 };

  /** A node that the browser has laid out `width` CSS px wide, which jsdom does not do. */
  function laidOutAt(width: number): HTMLElement {
    const node = document.createElement("div");
    Object.defineProperty(node, "offsetWidth", { value: width, configurable: true });
    return node;
  }

  it("renders with snapdom at 3x, one pixel per pixel, and asks for a PNG instead of its SVG default", async () => {
    const toBlob = vi.fn(async () => png);
    vi.mocked(snapdom).mockResolvedValue({ toBlob } as never);
    const node = laidOutAt(360);
    await expect(renderToPng(node, size)).resolves.toBe(png);
    expect(snapdom).toHaveBeenCalledWith(node, { scale: 3, dpr: 1, invalidate: true });
    expect(toBlob).toHaveBeenCalledWith({ format: "png" });
  });

  it("is 3x for a post frame and for the landscape's, which are a third of their images", async () => {
    vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
    await renderToPng(laidOutAt(360), { width: 1080, height: 1350 });
    await renderToPng(laidOutAt(400), { width: 1200, height: 630 });
    expect(vi.mocked(snapdom).mock.calls.map(([, options]) => options?.scale)).toEqual([3, 3]);
  });

  it("scales a frame to the width of the image, however wide the browser laid the frame out", async () => {
    vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
    await renderToPng(laidOutAt(300), size);
    expect(snapdom).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ scale: 3.6 }));
  });

  it("falls back to 3x for a node that has no layout", async () => {
    vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
    await renderToPng(document.createElement("div"), size);
    expect(snapdom).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ scale: 3 }));
  });

  // The race fix (R1 of the final review): on WebKit snapdom answers with a PNG as soon as its picture has ink and holds still, and the
  // picture is a document of its own that loads its own copy of the fonts a little later. A drawing that is made before that has every
  // glyph of the CJK face missing (WebKit shows nothing for a face that is loading), and nothing in it tells. The fonts have come by the
  // time the drawing is over, so a drawing of the same capture that follows is complete: the capture is drawn again, until two drawings in
  // a row are the same PNG.
  describe("drawing the capture until two drawings agree", () => {
    /** A PNG of these bytes: two drawings agree when their bytes are the same, whichever blobs they are. */
    const drawing = (bytes: string) => new Blob([bytes], { type: "image/png" });

    /** A capture whose successive drawings are these, the last of them again for every one after. */
    function capturing(...drawings: Blob[]) {
      let drawn = 0;
      const toBlob = vi.fn(async () => drawings[Math.min(drawn++, drawings.length - 1)]!);
      vi.mocked(snapdom).mockResolvedValue({ toBlob } as never);
      return toBlob;
    }

    it("draws the capture a second time, and keeps that one when it is the same as the first", async () => {
      const first = drawing("complete");
      const second = drawing("complete");
      const toBlob = capturing(first, second);
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(second);
      expect(toBlob).toHaveBeenCalledTimes(2);
      expect(toBlob).toHaveBeenNthCalledWith(1, { format: "png" });
      expect(toBlob).toHaveBeenNthCalledWith(2, { format: "png" });
    });

    it("captures the frame once: the repeats are drawings of that capture, not new captures", async () => {
      capturing(drawing("blank"), drawing("complete"), drawing("complete"));
      await renderToPng(laidOutAt(360), size);
      expect(snapdom).toHaveBeenCalledOnce();
    });

    it("draws again when the second drawing is not the first, and keeps the first one that is the same as the one before it", async () => {
      const blank = drawing("no text");
      const complete = drawing("with text");
      const again = drawing("with text");
      const toBlob = capturing(blank, complete, again);
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(again);
      expect(toBlob).toHaveBeenCalledTimes(3);
    });

    it("tells drawings apart by their bytes, however alike they are: the same size is not the same drawing", async () => {
      const toBlob = capturing(drawing("text A"), drawing("text B"), drawing("text B"));
      await expect(renderToPng(laidOutAt(360), size).then((blob) => blob.text())).resolves.toBe("text B");
      expect(toBlob).toHaveBeenCalledTimes(3);
    });

    it("waits for a drawing before it makes the next, so that the fonts of the picture have the main thread between them", async () => {
      const settle: Array<(blob: Blob) => void> = [];
      const toBlob = vi.fn(() => new Promise<Blob>((resolve) => { settle.push(resolve); }));
      vi.mocked(snapdom).mockResolvedValue({ toBlob } as never);
      const drawing1 = renderToPng(laidOutAt(360), size);
      await vi.waitFor(() => expect(toBlob).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(toBlob).toHaveBeenCalledTimes(1);
      settle[0]!(drawing("a"));
      await vi.waitFor(() => expect(toBlob).toHaveBeenCalledTimes(2));
      settle[1]!(drawing("a"));
      await expect(drawing1).resolves.toBeInstanceOf(Blob);
      expect(toBlob).toHaveBeenCalledTimes(2);
    });

    // A bound: a browser whose drawings never agree (an encoder that is not deterministic, a font that keeps changing) must not keep
    // the button of the panel waiting. The last drawing is the newest, and the image is the one the browser made.
    it("gives up after four drawings that never agree, and keeps the last", async () => {
      const drawings = ["a", "b", "c", "d", "e", "f"].map(drawing);
      const toBlob = capturing(...drawings);
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(drawings[3]);
      expect(toBlob).toHaveBeenCalledTimes(4);
    });

    it("stops at the first two that agree even when there are more drawings it could make", async () => {
      const toBlob = capturing(drawing("a"), drawing("b"), drawing("b"), drawing("c"));
      await expect(renderToPng(laidOutAt(360), size).then((blob) => blob.text())).resolves.toBe("b");
      expect(toBlob).toHaveBeenCalledTimes(3);
    });

    it("fails when a drawing fails, as the image does, and the panel offers to draw it again", async () => {
      const toBlob = vi.fn()
        .mockResolvedValueOnce(drawing("a"))
        .mockRejectedValueOnce(new Error("out of memory"));
      vi.mocked(snapdom).mockResolvedValue({ toBlob } as never);
      await expect(renderToPng(laidOutAt(360), size)).rejects.toThrow("out of memory");
      expect(toBlob).toHaveBeenCalledTimes(2);
    });
  });

  // The same race, one step earlier: the picture is a document of its own, and its fonts load in turns of the main thread. Drawing it is
  // main-thread work that crowds those turns out, and two drawings made one right after the other can both be made before the fonts come
  // (found with a main thread kept busy: two drawings agreed on a blank). An image of the picture that is only decoded, which is waiting
  // and no work, gives the fonts their turns first; the drawing then finds them in place. The decode is bounded, as every wait is.
  describe("decoding the picture before it is drawn", () => {
    const PICTURE = "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E";

    /** jsdom has no `decode` on its images: a test that needs one puts it in, and the afterEach takes it away again. */
    function stubDecode(decode: (image: HTMLImageElement) => Promise<void>) {
      Object.defineProperty(HTMLImageElement.prototype, "decode", {
        value: function decodeOf(this: HTMLImageElement) { return decode(this); },
        configurable: true,
        writable: true,
      });
    }
    afterEach(() => {
      Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
    });

    /** A capture with a picture, whose drawings are all the same PNG. */
    function capturePicture() {
      const toBlob = vi.fn(async () => png);
      vi.mocked(snapdom).mockResolvedValue({ url: PICTURE, toBlob } as never);
      return toBlob;
    }

    it("decodes an image of the capture's own picture, and draws only when that is done", async () => {
      const decoding: HTMLImageElement[] = [];
      let release!: () => void;
      stubDecode((image) => {
        decoding.push(image);
        return new Promise<void>((resolve) => { release = resolve; });
      });
      const toBlob = capturePicture();
      const drawing = renderToPng(laidOutAt(360), size);
      await vi.waitFor(() => expect(decoding).toHaveLength(1));
      expect(decoding[0]!.getAttribute("src")).toBe(PICTURE);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(toBlob).not.toHaveBeenCalled();
      release();
      await expect(drawing).resolves.toBe(png);
      expect(toBlob).toHaveBeenCalledTimes(2);
    });

    it("keeps the image while the drawings are made, and lets go of it after", async () => {
      const decoding: HTMLImageElement[] = [];
      stubDecode(async (image) => { decoding.push(image); });
      const toBlob = capturePicture();
      toBlob.mockImplementation(async () => {
        expect(decoding[0]!.getAttribute("src")).toBe(PICTURE);
        return png;
      });
      await renderToPng(laidOutAt(360), size);
      expect(toBlob).toHaveBeenCalledTimes(2);
      expect(decoding[0]!.hasAttribute("src")).toBe(false);
    });

    it("draws all the same when the picture cannot be decoded", async () => {
      stubDecode(() => Promise.reject(new DOMException("The source image cannot be decoded.", "EncodingError")));
      const toBlob = capturePicture();
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(png);
      expect(toBlob).toHaveBeenCalled();
    });

    it("does not wait for a decode that never settles for longer than a second", async () => {
      vi.useFakeTimers();
      stubDecode(() => new Promise<void>(() => {}));
      const toBlob = capturePicture();
      let outcome: Blob | undefined;
      void renderToPng(laidOutAt(360), size).then((blob) => {
        outcome = blob;
      });
      await vi.advanceTimersByTimeAsync(999);
      expect(toBlob).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(toBlob).toHaveBeenCalled();
      expect(outcome).toBe(png);
    });

    it("leaves no timer behind when the decode is done in time", async () => {
      vi.useFakeTimers();
      stubDecode(async () => {});
      capturePicture();
      let outcome: Blob | undefined;
      void renderToPng(laidOutAt(360), size).then((blob) => {
        outcome = blob;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome).toBe(png);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("draws without it when the browser cannot decode an image, or the capture has no picture", async () => {
      const toBlob = capturePicture();
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(png); // no `decode` on images
      const decode = vi.fn(async () => {});
      stubDecode(decode);
      vi.mocked(snapdom).mockResolvedValue({ toBlob } as never); // no `url`
      await expect(renderToPng(laidOutAt(360), size)).resolves.toBe(png);
      expect(decode).not.toHaveBeenCalled();
    });
  });

  it("waits for the page's fonts before it draws", async () => {
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    Object.defineProperty(document, "fonts", { value: { ready }, configurable: true });
    vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
    const drawing = renderToPng(laidOutAt(360), size);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(snapdom).not.toHaveBeenCalled();
    release();
    await drawing;
    expect(snapdom).toHaveBeenCalledOnce();
  });

  // Ruling R6 once more: loadShareFonts lets go of a font file that is still pending at its deadline, and the browser keeps that
  // request, so `document.fonts.ready` stays pending with it. A draw that waited for it without a bound would never start, and
  // 「分享圖片」 would stay disabled; the eight seconds are spent by then, so the draw waits a second and a half at most.
  describe("when the page's fonts never settle", () => {
    function neverReady() {
      Object.defineProperty(document, "fonts", { value: { ready: new Promise<void>(() => {}) }, configurable: true });
    }

    it("draws after a second and a half, with the fonts it has", async () => {
      vi.useFakeTimers();
      neverReady();
      vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
      let outcome: Blob | undefined;
      void renderToPng(laidOutAt(360), size).then((blob) => {
        outcome = blob;
      });
      await vi.advanceTimersByTimeAsync(1499);
      expect(snapdom).not.toHaveBeenCalled();
      expect(outcome).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(snapdom).toHaveBeenCalledOnce();
      expect(outcome).toBe(png);
    });

    it("draws at once when the fonts are ready, and leaves no timer behind", async () => {
      vi.useFakeTimers();
      Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
      vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
      let outcome: Blob | undefined;
      void renderToPng(laidOutAt(360), size).then((blob) => {
        outcome = blob;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome).toBe(png);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("draws at once, and sets no timer, when the page has no font set", async () => {
      vi.useFakeTimers();
      vi.mocked(snapdom).mockResolvedValue({ toBlob: async () => png } as never);
      let outcome: Blob | undefined;
      void renderToPng(laidOutAt(360), size).then((blob) => {
        outcome = blob;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome).toBe(png);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
