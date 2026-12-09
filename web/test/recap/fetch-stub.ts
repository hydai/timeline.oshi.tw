// What the tests of the recap pages answer `fetch` with: by URL, the way the data host does. The tests of the hub, the viewer and the
// methodology page each carry the same four helpers inline; a cleanup can move them onto this file.
import { vi } from "vitest";

export type Answer = Response | Promise<Response>;
export type Answers = Record<string, () => Answer>;

/** `fetch` answering by URL; whatever is not listed is a 404, as it is on the data host. */
export function stubFetch(answers: Answers) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const answer = answers[String(input)];
    return answer ? answer() : new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const json = (body: unknown) => () => new Response(JSON.stringify(body));
export const status = (code: number) => () => new Response("no", { status: code });

export const requestsFor = (fetchMock: ReturnType<typeof stubFetch>, url: string) =>
  fetchMock.mock.calls.filter(([input]) => String(input) === url).length;
