import { afterEach, describe, expect, it, vi } from "vitest";
import { snapdom } from "@zumer/snapdom";
import { cjkSubsetCssUrl, loadShareFonts, renderToPng, SHARE_FONT_STACK } from "@/lib/recap/share-image";

vi.mock("@zumer/snapdom", () => ({ snapdom: vi.fn() }));

const FONT_CSS = "@font-face { font-family: 'Noto Sans TC'; font-weight: 700; src: url(https://fonts.gstatic.com/x.woff2) format('woff2'); }";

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

describe("cjkSubsetCssUrl", () => {
  it("asks Google Fonts for each distinct character once, in three weights", () => {
    const url = new URL(cjkSubsetCssUrl("直播直播 512"));
    expect(url.origin + url.pathname).toBe("https://fonts.googleapis.com/css2");
    expect(url.searchParams.get("family")).toBe("Noto Sans TC:wght@400;700;900");
    expect(url.searchParams.get("text")).toBe("直播 512");
    expect(url.searchParams.get("display")).toBe("block");
  });
});

describe("loadShareFonts", () => {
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

  it("injects the subset under its own family name", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(FONT_CSS));
    await expect(loadShareFonts("直播")).resolves.toBe(true);
    const style = document.querySelector("style[data-recap-fonts]")!;
    expect(style.textContent).toContain("'Recap Noto Sans TC'");
    expect(style.textContent).not.toContain("'Noto Sans TC'");
  });

  it("keeps one style element, the newest", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementationOnce(async () => new Response(FONT_CSS.replace("x.woff2", "first.woff2")));
    fetchMock.mockImplementationOnce(async () => new Response(FONT_CSS.replace("x.woff2", "second.woff2")));
    await loadShareFonts("直播");
    await loadShareFonts("回顧");
    const styles = document.querySelectorAll("style[data-recap-fonts]");
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toContain("second.woff2");
  });

  it("waits for the three weights of the subset to load", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(FONT_CSS));
    const load = vi.fn(async () => [{}]);
    stubFontFaceSet(load);
    await expect(loadShareFonts("直播")).resolves.toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
    expect(load).toHaveBeenCalledWith('400 16px "Recap Noto Sans TC"', "直播");
    expect(load).toHaveBeenCalledWith('700 16px "Recap Noto Sans TC"', "直播");
    expect(load).toHaveBeenCalledWith('900 16px "Recap Noto Sans TC"', "直播");
  });

  it("resolves false when a font file cannot be loaded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(FONT_CSS));
    stubFontFaceSet(async () => { throw new DOMException("font failed", "NetworkError"); });
    await expect(loadShareFonts("直播")).resolves.toBe(false);
  });

  it("resolves false when the injected CSS defines no face for the family", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("/* nothing */"));
    stubFontFaceSet(async () => []);
    await expect(loadShareFonts("直播")).resolves.toBe(false);
  });

  // Ruling R6: the share panel waits for this before it draws, so it has to come back, and it has to be true only when the image
  // will really be set in the subset: the three weights the cards use are 400, 700 and 900.
  it("resolves false when only some of the three weights load", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(FONT_CSS));
    stubFontFaceSet(async (font) => (font.startsWith("700") ? [] : [{}]));
    await expect(loadShareFonts("直播")).resolves.toBe(false);
  });

  it("gives the font CSS request an eight second timeout and resolves false when that runs out", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    // A request that never answers, and rejects the way fetch does when its signal aborts.
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
    );
    const loading = loadShareFonts("直播");
    expect(timeoutSpy).toHaveBeenCalledWith(8000);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("fonts.googleapis.com"), { signal: timeout.signal });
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

    /** A response that is there when it is asked for: a real Response reads its body through timers that these tests have stopped. */
    const stylesheet = () => ({ ok: true, text: async () => FONT_CSS }) as Response;

    it("resolves false at eight seconds when the stylesheet came and a font load never settles", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockResolvedValue(stylesheet());
      const load = vi.fn(() => new Promise<unknown[]>(() => {}));
      stubFontFaceSet(load);
      const outcome = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(7999);
      // It got as far as asking for the three weights, and has been waiting for them since.
      expect(load).toHaveBeenCalledTimes(3);
      expect(document.querySelector("style[data-recap-fonts]")).not.toBeNull();
      expect(outcome.value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
    });

    // Fix round 1, finding A, drawn through the real panel with font files that never came: a face of the subset that is still loading
    // when the deadline passes makes snapdom fetch the file that is not coming, to embed it, and wait for it (3 s in Chromium), and keeps
    // WebKit's font set "loading" (1.5 s more). Taking the style out of the page at the deadline spares the draw both, and sets the
    // image in the system fonts, as the false says it will be: 13.0 s to 9.9 s in Chromium, 9.9 s to 8.4 s in WebKit.
    it("takes the subset out of the page at the deadline, so that no face that is still loading is left in it", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockResolvedValue(stylesheet());
      stubFontFaceSet(() => new Promise<unknown[]>(() => {}));
      const outcome = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(7999);
      expect(document.querySelector("style[data-recap-fonts]")).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("takes out only its own style: a later load's stays", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockResolvedValue(stylesheet());
      const stalled = new Promise<unknown[]>(() => {});
      stubFontFaceSet(() => stalled);
      const first = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(5000);
      // A second load, begun at five seconds, puts its own style in, in place of the first's.
      const second = watch(loadShareFonts("回顧"));
      await vi.advanceTimersByTimeAsync(3000);
      expect(first.value).toBe(false);
      expect(second.value).toBeUndefined();
      const style = document.querySelector("style[data-recap-fonts]");
      expect(style).not.toBeNull();
      await vi.advanceTimersByTimeAsync(5000);
      expect(second.value).toBe(false);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("counts the eight seconds from the start, not from when the stylesheet came", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockImplementation(
        () => new Promise<Response>((resolve) => setTimeout(() => resolve(stylesheet()), 5000)),
      );
      stubFontFaceSet(() => new Promise<unknown[]>(() => {}));
      const outcome = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(7999);
      expect(outcome.value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome.value).toBe(false);
    });

    it("does not put the subset into the page when the stylesheet comes after the deadline", async () => {
      vi.useFakeTimers();
      // A request that ignores its signal and answers at nine seconds.
      vi.spyOn(globalThis, "fetch").mockImplementation(
        () => new Promise<Response>((resolve) => setTimeout(() => resolve(stylesheet()), 9000)),
      );
      stubFontFaceSet(async () => [{}]);
      const outcome = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(8000);
      expect(outcome.value).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      expect(document.querySelector("style[data-recap-fonts]")).toBeNull();
    });

    it("leaves no timer behind when the fonts come in time", async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, "fetch").mockResolvedValue(stylesheet());
      stubFontFaceSet(async () => [{}]);
      const outcome = watch(loadShareFonts("直播"));
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome.value).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("SHARE_FONT_STACK", () => {
  it("lists DM Sans, then the subset, then the system fonts", () => {
    expect(SHARE_FONT_STACK).toBe(
      'var(--font-dm-sans), "DM Sans", "Recap Noto Sans TC", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif',
    );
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
