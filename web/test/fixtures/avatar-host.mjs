// Preloaded with `node --import` into the build scripts that a test runs as a child process. The avatars of the channel registry are
// on a public host, which a test must not reach, so a request to any host but this machine gets one small picture (a single #6A58E0
// pixel, as a PNG), and a request to this machine goes where it was sent: to the test's own server.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWPIingAAALSAaO4maybAAAAAElFTkSuQmCC",
  "base64",
);
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input);
  return hostname === "127.0.0.1"
    ? realFetch(input, init)
    : Promise.resolve(new Response(PIXEL, { headers: { "content-type": "image/png" } }));
};
