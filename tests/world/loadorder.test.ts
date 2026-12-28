// The rules files import each other in a circle (the world, its buildings, its shops), which is safe only while none of them reads another's
// value as it loads: whichever file is reached first, the other may not be there yet. So no such read may stand inside a circle; a constant
// that is needed at load goes into worldModel.ts, which is in none.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import type ts_ from "typescript";

// (required, not imported: in a checkout of its own the type check leaves a node_modules/typescript that holds only its cache, which an import stops at)
const ts: typeof ts_ = createRequire(import.meta.url)("typescript");

const DIR = "shared/logic/";

function readsAtLoad(sources: Record<string, string>): string[] {
  const deps: Record<string, Set<string>> = {};
  const reads: { file: string; name: string; from: string }[] = [];
  for (const [file, text] of Object.entries(sources)) {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const imported = new Map<string, string>();
    const functions = new Map<string, ts_.Node>();
    deps[file] = new Set();
    for (const s of source.statements) {
      if (ts.isFunctionDeclaration(s) && s.name) functions.set(s.name.text, s);
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer && ts.isFunctionLike(d.initializer)) functions.set(d.name.text, d.initializer);
      if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier) continue;
      const from = (s.moduleSpecifier as ts_.StringLiteral).text.replace(/^\.\//, "") + ".ts";
      if (!sources[from]) continue;
      if (ts.isExportDeclaration(s)) {
        if (!s.isTypeOnly) deps[file].add(from);
        continue;
      }
      const names = s.importClause?.namedBindings;
      if (s.importClause?.isTypeOnly || !names || !ts.isNamedImports(names)) continue;
      for (const e of names.elements) if (!e.isTypeOnly) {
        imported.set(e.name.text, from);
        deps[file].add(from);
      }
    }
    // What runs at load: the file's own statements, and the bodies of its functions that they call
    const entered = new Set<ts_.Node>();
    const walk = (n: ts_.Node): void => {
      if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
      if (ts.isFunctionLike(n) && !entered.has(n)) return;
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
        const called = functions.get(n.expression.text);
        if (called && !entered.has(called)) {
          entered.add(called);
          ts.forEachChild(called, walk);
        }
      }
      if (ts.isIdentifier(n) && imported.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n)) {
        reads.push({ file, name: n.text, from: imported.get(n.text)! });
      }
      ts.forEachChild(n, walk);
    };
    source.statements.forEach(walk);
  }
  const reaches = (a: string, b: string, seen = new Set<string>()): boolean =>
    [...deps[a]].some((d) => d === b || (!seen.has(d) && (seen.add(d), reaches(d, b, seen))));
  return [...new Set(reads.filter((r) => reaches(r.from, r.file)).map((r) => `${r.file} reads ${r.name} of ${r.from}`))];
}

test("no rules file reads another's value at load inside a circle of imports", () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith(".ts"));
  assert.ok(files.length > 40);
  assert.deepEqual(readsAtLoad(Object.fromEntries(files.map((f) => [f, readFileSync(DIR + f, "utf8")]))), []);
});

test("such a read is found, straight or through a function called at load; one inside a function that waits is not", () => {
  const b = 'import { a } from "./a"; export const B = 4; export const later = () => a;';
  assert.deepEqual(readsAtLoad({ "a.ts": 'import { B } from "./b"; export const a = { length: B };', "b.ts": b }), ["a.ts reads B of b.ts"]);
  assert.deepEqual(readsAtLoad({ "a.ts": 'import { B } from "./b"; function f() { return B; } export const a = f();', "b.ts": b }), ["a.ts reads B of b.ts"]);
  assert.deepEqual(readsAtLoad({ "a.ts": 'import { B } from "./b"; export const a = () => B;', "b.ts": b }), []);
});
