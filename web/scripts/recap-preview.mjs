import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
// Node 24 strips the types of this file (it imports only types), so the rules are read from the Worker's own config.
import { rulesSnapshot } from "../../worker/src/recap/config.ts";
import {
  DEFAULT_PORT, DEFAULT_SNAPSHOT_URL, PreviewError, checkWorkerUrl, parsePeriodList, previewLines, readToken, redactToken, startPreview,
  tokenFilePath,
} from "./lib/recap-preview.mjs";

// The pre-publish check (data §6.11): reads the recaps that are computed but not published from the Worker's operator
// endpoint, and serves them from a mirror of the data host on 127.0.0.1, so that `next dev` shows them in the real page.
//
//   TIMELINE_WORKER_URL=<worker> npm --prefix web run recap:preview -- --periods 2026,2026-10,2026-11,2026-12 [--port 8788]
//
// It then prints the command that starts the site against the mirror, and a URL for each recap. Ctrl-C stops it.
//
// - TIMELINE_WORKER_URL is the Worker's address. It holds the account's subdomain, so it is never in the repository,
//   and this script never prints it.
// - The trigger token is read from the file TIMELINE_TRIGGER_TOKEN_FILE names, or else from .timeline-trigger-token in the
//   repository root. It goes in the X-Trigger-Token header of the requests to the Worker, and nowhere else: not in a
//   message, not in the mirror.
// - TIMELINE_SNAPSHOT_URL changes the snapshot that is mirrored (the production one). The tests point it at a local server.
// - The mirror is a directory in the operating system's temporary directory, which is never the repository. It is
//   deleted on SIGINT, SIGTERM and SIGHUP, when anything fails, and whenever the process ends.
//
// A failure sets exit code 1, and says why on stderr. Stopping it with a signal ends with 0.

const USAGE = `usage: TIMELINE_WORKER_URL=<worker> npm --prefix web run recap:preview -- --periods 2026,2026-10,2026-11,2026-12 [--port ${DEFAULT_PORT}]`;

/** A mistake in what the script was given, which the usage line helps with. */
class UsageError extends PreviewError {}

function parsePort(text) {
  if (text === undefined) return DEFAULT_PORT;
  if (!/^\d{1,5}$/.test(text) || Number(text) > 65535) throw new UsageError(`--port must be a port number, 0 to 65535, not ${JSON.stringify(text)}`);
  return Number(text);
}

/** Runs `fn`, and says that anything it throws is a mistake in what the script was given. */
function asUsage(fn) {
  try {
    return fn();
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

/** What the command line and the environment ask for. Everything wrong with them is a UsageError, found before anything is read or asked. */
function readCommandLine() {
  const { values } = asUsage(() => parseArgs({
    options: { periods: { type: "string" }, port: { type: "string" }, help: { type: "boolean", short: "h" } },
    allowPositionals: false,
  }));
  if (values.help) return { help: true };
  const workerUrl = (process.env.TIMELINE_WORKER_URL ?? "").trim();
  if (workerUrl === "") {
    throw new UsageError("TIMELINE_WORKER_URL is not set: it is the Worker's address, and belongs in your environment, not in the repository");
  }
  asUsage(() => checkWorkerUrl(workerUrl));
  if (values.periods === undefined) throw new UsageError("--periods is required: the periods to preview, such as 2026,2026-11");
  return { help: false, workerUrl, periods: asUsage(() => parsePeriodList(values.periods)), port: asUsage(() => parsePort(values.port)) };
}

let token = "";
let stopping = false;
const controller = new AbortController();
/** @type {Awaited<ReturnType<typeof startPreview>> | null} */
let preview = null;

/**
 * A signal stops the script. What is still being built is told to stop and removes itself (startPreview sees the abort,
 * and the code below ends the run); what is running is closed. Either way the mirror is deleted before the script ends,
 * and it ends with exit code 0.
 */
async function stop() {
  if (stopping) return;
  stopping = true;
  controller.abort();
  if (preview === null) return;
  try {
    await preview.close();
    console.log("recap preview: stopped, the mirror is deleted");
  } catch (error) {
    console.error(`recap preview: could not delete the mirror in ${preview.dir}: ${redactToken(String(error?.message ?? error), token)}`);
    process.exitCode = 1;
  }
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

try {
  const options = readCommandLine();
  if (options.help) {
    console.log(USAGE);
  } else {
    token = await readToken(tokenFilePath(process.env, import.meta.url));
    const aliases = JSON.parse(await readFile(new URL("../data/channel-aliases.json", import.meta.url), "utf8"));
    preview = await startPreview({
      workerUrl: options.workerUrl,
      token,
      periods: options.periods,
      port: options.port,
      // The Worker's current rules. Frozen periods were computed under the rules stored when they froze, which are
      // equal to these unless the config has changed since.
      rules: rulesSnapshot(),
      snapshotUrl: process.env.TIMELINE_SNAPSHOT_URL || DEFAULT_SNAPSHOT_URL,
      signal: controller.signal,
    });
    if (stopping) {
      await preview.close(); // a signal came as the last step finished
    } else {
      for (const line of previewLines({ dir: preview.dir, port: preview.port, periods: preview.periods, aliases })) console.log(line);
    }
  }
} catch (error) {
  if (!stopping) {
    // A PreviewError's message is the whole of what it says; anything else is a bug, and gets its stack. Neither may hold the token.
    console.error(`recap preview: ${redactToken(error instanceof PreviewError ? error.message : String(error?.stack ?? error), token)}`);
    if (error instanceof UsageError) console.error(USAGE);
    process.exitCode = 1;
  }
}
