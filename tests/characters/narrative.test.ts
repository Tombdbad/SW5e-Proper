// The character's story read for themes and motives (characterLanguageProcessor.ts). A story that names no motive falls back on the profile parser's reading of the
// character's class and background; that path called `require`, which an ES module (the game's client, its build and its tests) does not have, so it threw for any
// character whose words held no motive (T-033, found and fixed 2026-12-11).
import test from "node:test";
import assert from "node:assert/strict";
import { CharacterLanguageProcessor, processCharacterNarrative } from "../../client/src/lib/sw5e/characterLanguageProcessor";

const character = (over: Record<string, unknown> = {}): any => ({
  id: 1, name: "Rook", species: "Human", class: "Scout", level: 1, background: "Spacer", alignment: "Neutral Good",
  abilityScores: { strength: 10, dexterity: 14, constitution: 12, intelligence: 10, wisdom: 12, charisma: 10 },
  backstory: "", notes: "", ...over,
});

test("words that name no motive give the motives of the class and background, and do not throw", () => {
  const processor: any = new CharacterLanguageProcessor();
  for (const text of ["", "plain words about nothing", "Rook Human Scout Spacer Neutral Good"]) {
    const motives = processor.extractMotivations(text, character());
    assert.ok(Array.isArray(motives), `a list for ${JSON.stringify(text)}`);
  }
});

test("a story that names a motive keeps it, and the whole reading comes back", () => {
  const read = processCharacterNarrative(character({ backstory: "I swore revenge on the pirates who burned my home." }));
  assert.ok(read.motivations.includes("revenge"), read.motivations.join(", "));
  assert.ok(Array.isArray(read.mainThemes) && read.plotHooks.length > 0);
  assert.ok(Array.isArray(processCharacterNarrative(character()).motivations));
});

test("the client's source has no `require` (an ES module has none; a build keeps the call and it throws in the browser)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const found: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name) && /(^|[^.\w])require\(/.test(fs.readFileSync(p, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""))) found.push(path.relative(process.cwd(), p));
    }
  };
  walk(path.resolve("client/src"));
  assert.deepEqual(found, []);
});
