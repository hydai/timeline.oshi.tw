// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseSync } from "rolldown/utils";
import { describe, expect, it } from "vitest";

// Tailwind reads the classes of a project as text and does not run the code: it finds a class where it stands in the source, set off from what is round it by a space, a quote or a bracket. A class that is
// written against a placeholder of a template, `scroll-mt-20${open ? " mt-7" : ""}` or `${tone}px-4`, is not set off, so it is not found, and the page has no such class and no error to say so. This
// looks for it in every template that a `className` holds in the code of the app, outside the recap's folders, which are held to their own spec. What a template builds elsewhere, an id or a text or a
// URL, is not a class and is not read: a placeholder in them is glued to words on purpose.
const WEB = join(import.meta.dirname, "..");
const APP = join(WEB, "app");
/** The folders of the recap, which are not read here. */
const RECAP = [join("app", "recap"), join("app", "components", "recap")];

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

interface AstNode {
  type: string;
  start: number;
  [key: string]: unknown;
}

/** Calls `visit` for each node of the tree below `node`, `node` too, in the order of the text. */
function walk(node: unknown, visit: (node: AstNode) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
  } else if (node !== null && typeof node === "object") {
    if (typeof (node as AstNode).type === "string") visit(node as AstNode);
    for (const child of Object.values(node)) walk(child, visit);
  }
}

/** The templates that a `className` of the file holds, in its own expression or in one that it holds: the branches of a condition, and a template that is in the placeholder of another. */
function classTemplates(file: string, text: string): AstNode[] {
  const { program, errors } = parseSync(file, text);
  const [error] = errors;
  if (error) throw new Error(`${file}: ${error.message}`);
  const templates: AstNode[] = [];
  walk(program, (attribute) => {
    const name = attribute.name as AstNode | undefined;
    const value = attribute.value as AstNode | null | undefined;
    if (attribute.type !== "JSXAttribute" || name?.name !== "className" || value?.type !== "JSXExpressionContainer") return;
    walk(value.expression, (inner) => {
      if (inner.type === "TemplateLiteral") templates.push(inner);
    });
  });
  return templates;
}

/**
 * `file:line` and the words that a class is glued to a placeholder by, for each place in the templates of the file's classes. A template is the text before the first placeholder, between two, and after
 * the last: the text is glued to a placeholder when it has no space between it and `${` or `}`, which is when its first or its last character is not a space, a tab or a line's end. The text between two
 * placeholders that is nothing at all glues the one to the other, and a template that starts or ends with a placeholder has nothing to be glued to there. The line is the one that the glue is on.
 */
function gluedClasses(file: string, text: string): string[] {
  const lineAt = (offset: number) => text.slice(0, offset).split("\n").length;
  return classTemplates(file, text).flatMap((template) => {
    const quasis = template.quasis as (AstNode & { value: { raw: string } })[];
    return quasis.flatMap((quasi, at) => {
      const raw = quasi.value.raw;
      // The node of a piece of text spans its delimiters too: the backtick or the `}` before it, and the backtick or the `${` after it.
      const from = quasi.start + 1;
      const found: [number, string][] = [];
      const first = at === 0;
      const last = at === quasis.length - 1;
      if (!first && /^\S/.test(raw)) found.push([lineAt(from), `\${…}${raw.match(/^\S+/)![0]}`]);
      if (!first && !last && raw === "") found.push([lineAt(quasi.start), "${…}${…}"]);
      if (!last && /\S$/.test(raw)) found.push([lineAt(from + raw.length - 1), `${raw.match(/\S+$/)![0]}\${…}`]);
      return found.map(([line, glued]) => `${file}:${line} ${glued}`);
    });
  });
}

describe("the classes of a template", () => {
  it("find a class that is glued to a placeholder, before it or after it, in every kind of className expression", () => {
    const text = [
      "const a = <p className={`scroll-mt-20${open ? \" mt-7\" : \"\"}`} />;",
      "const b = <p className={`${tone}px-4 text-sm`} />;",
      "const c = <p className={`${base}${extra}`} />;",
      "const d = <p className={cond ? `flex${gap}` : \"block\"} />;",
      "const e = <p className={`flex ${cond ? `gap-2${size}` : \"\"}`} />;",
      "const f = <Row className={`w-full\n  ${tail}`} />;",
      "const g = <p className={[`pb-2${x}`, \"mt-3\"].join(\" \")} />;",
      "const h = <p className={`flex",
      "  gap-2 ${size}",
      "  p-4${pad}`} />;",
    ].join("\n");
    expect(gluedClasses("x.tsx", text)).toEqual([
      "x.tsx:1 scroll-mt-20${…}",
      "x.tsx:2 ${…}px-4",
      "x.tsx:3 ${…}${…}",
      "x.tsx:4 flex${…}",
      "x.tsx:5 gap-2${…}",
      "x.tsx:8 pb-2${…}",
      "x.tsx:11 p-4${…}",
    ]);
  });

  it("find nothing in a template that sets each placeholder off with a space, or that begins or ends with one, and nothing outside a className", () => {
    const text = [
      "const a = <p className={`${NOTE} p-6`} />;",
      "const b = <p className={`tl-card ${kind} tl-card-lift flex gap-2.5`} />;",
      "const c = <p className={`mt-1.5 grid gap-2 ${career === null ? \"grid-cols-2\" : \"grid-cols-3\"}`} />;",
      "const d = <p className={`flex\n  ${tone}\n  p-2`} />;",
      "const e = <p className={`${a} ${b}`} />;",
      "const f = <p className=\"flex\" id={`${prefix}-label`} title={`x${y}`} />;",
      "const g = <p className={cond ? \"a\" : `b ${c}`}>{`n${count}場`}</p>;",
      "const url = `https://example.test/${id}/page`; const key = `${year}-${month}`;",
    ].join("\n");
    expect(gluedClasses("x.tsx", text)).toEqual([]);
  });

  it("fail on a file that does not parse, naming it", () => {
    expect(() => gluedClasses("broken.tsx", "const page = <p>;")).toThrow("broken.tsx");
  });

  it("have no class glued to a placeholder in the app, outside the recap's folders", () => {
    const files = sourceFiles(APP).map((path) => relative(WEB, path)).filter((file) => !RECAP.some((folder) => file.startsWith(folder + sep)));
    // The scan reads the folders of the app that are not the recap's, and not an empty set of files; the recap's are left out.
    expect(files).toEqual(expect.arrayContaining(["app/layout.tsx", "app/components/TimelinePage.tsx", "app/components/VTuberPicker.tsx", "app/components/StreamCard.tsx"]));
    expect(files.filter((file) => RECAP.some((folder) => file.startsWith(folder + sep)))).toEqual([]);
    const templates = files.flatMap((file) => classTemplates(file, readFileSync(join(WEB, file), "utf8")));
    expect(templates.length).toBeGreaterThan(20);
    expect(files.flatMap((file) => gluedClasses(file, readFileSync(join(WEB, file), "utf8")))).toEqual([]);
  });
});
