import "@testing-library/jest-dom/vitest";

// jsdom implements no layout, so it ships no scrollIntoView at all. Stubbing it here
// keeps the shim in the test environment, where it belongs, rather than guarding for
// jsdom in code that only ever runs in a browser. A test file that declares
// `@vitest-environment node` (next/og's wasm needs Node's own typed arrays) has no Element.
if (typeof Element !== "undefined" && typeof Element.prototype.scrollIntoView !== "function") {
  Element.prototype.scrollIntoView = () => {};
}
