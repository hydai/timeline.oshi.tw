import { afterEach, describe, expect, it, vi } from "vitest";

// The engine that draws a share image (snapdom) is 117 KB gzipped, over a third of the 330 that the recap page's script came to with it
// in, and only the share panel uses it. It is a chunk of its own, fetched when the panel opens or when an image is first drawn, and not
// with the page. These tests read the module afresh each time, with the engine mocked, to see when it is asked for; the draws
// themselves are share-image.test.ts's.

const SIZE = { width: 1080, height: 1920 };
const PNG = new Blob(["png"], { type: "image/png" });

afterEach(() => {
  vi.doUnmock("@zumer/snapdom");
  vi.resetModules();
});

/** The module as a page that has just loaded it has it, and the factory that the engine's module is made by. */
async function freshModule(factory: () => Record<string, unknown>) {
  vi.resetModules();
  vi.doMock("@zumer/snapdom", factory);
  return import("@/lib/recap/share-image");
}

describe("the share engine", () => {
  it("is not loaded with the module", async () => {
    const factory = vi.fn(() => ({ snapdom: vi.fn() }));
    await freshModule(factory);
    expect(factory).not.toHaveBeenCalled();
  });

  it("is loaded when an image is first drawn, once for as many as are drawn", async () => {
    const snapdom = vi.fn().mockResolvedValue({ toBlob: async () => PNG });
    const factory = vi.fn(() => ({ snapdom }));
    const { renderToPng } = await freshModule(factory);
    await expect(renderToPng(document.createElement("div"), SIZE)).resolves.toBe(PNG);
    await renderToPng(document.createElement("div"), SIZE);
    expect(factory).toHaveBeenCalledOnce();
    expect(snapdom).toHaveBeenCalledTimes(2);
  });

  it("is loaded ahead of the first image by warmShareEngine, which has nothing to wait for it", async () => {
    const snapdom = vi.fn().mockResolvedValue({ toBlob: async () => PNG });
    const factory = vi.fn(() => ({ snapdom }));
    const { renderToPng, warmShareEngine } = await freshModule(factory);
    await expect(warmShareEngine()).resolves.toBeUndefined();
    expect(factory).toHaveBeenCalledOnce();
    expect(snapdom).not.toHaveBeenCalled();
    await renderToPng(document.createElement("div"), SIZE);
    expect(factory).toHaveBeenCalledOnce();
    expect(snapdom).toHaveBeenCalledOnce();
  });

  it("does not make warmShareEngine reject when it cannot be loaded, and fails the draw that needs it instead", async () => {
    const factory = vi.fn(() => {
      throw new Error("the chunk did not load");
    });
    const { renderToPng, warmShareEngine } = await freshModule(factory);
    await expect(warmShareEngine()).resolves.toBeUndefined();
    await expect(renderToPng(document.createElement("div"), SIZE)).rejects.toThrow();
  });
});
