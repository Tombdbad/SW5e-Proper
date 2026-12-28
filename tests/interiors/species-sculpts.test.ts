import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { piecesOf, setBodyParts, setFaceParts, setHairParts, setSpeciesParts, type CreatureParts } from "../../client/src/components/Map/interiors/body";
import { Kit, figureSpec, lookOf, SPECIES_HEADS } from "../../client/src/components/Map/models";

// The species' own heads and the sculpted horns and head-tails (2026-11-05, tools/blender/build-species.py, figures/species.glb; the user: "use these
// images as inspiration to update the head meshes and textures, normal maps")
const buf = fs.readFileSync(path.resolve(import.meta.dirname, "../../client/public/figures/species.glb"));
const parts = await new Promise<CreatureParts>((resolve, reject) =>
  new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "", (g) => resolve(piecesOf(g.scene)), reject));
const tris = (p: Record<number, THREE.BufferGeometry>) => Object.values(p).reduce((n, g) => n + g.index!.count / 3, 0);
const look = (name: string, distinctions: string, extra: Record<string, string> = {}) => lookOf({ name, distinctions, heightAverage: "5'6\"", ...extra } as never);

test("species.glb has each species' head in its own cell of the atlas, and the horns and head-tails, within budget", () => {
  for (const [key, spec] of Object.entries(SPECIES_HEADS)) {
    const head = parts[`sphead_${key}`];
    assert.ok(head, `sphead_${key}`);
    const g = head.part[0];
    assert.ok(g.attributes.uv && g.attributes.ao, `${key}: coordinates and occlusion`);
    const [u0, v0, du, dv] = spec.cell;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 5) assert.ok(uv.getX(i) >= u0 - 1e-3 && uv.getX(i) <= u0 + du + 1e-3 && uv.getY(i) >= v0 - 1e-3 && uv.getY(i) <= v0 + dv + 1e-3, `${key}: in its cell`);
    assert.ok(tris(head.part) < 3500, `${key}: ${tris(head.part)} triangles`);
    assert.ok(spec.eyes.length === 4 || spec.eyes.length === 8, `${key}: where its eyes are (a pair, and a third for a Gran or a second pair for a Talz)`);
  }
  for (const n of ["horns_crown", "horns_curl", "horns_sweep", "head_tentacles"]) {
    assert.ok(parts[n], n);
    assert.ok(tris(parts[n].part) < 3200, `${n}: ${tris(parts[n].part)} triangles`);
  }
  // (a Mon Calamari's dome is taller than a person's head, a Rodian's snout stands well out in front)
  const box = (n: string) => { const b = new THREE.Box3(); for (const g of Object.values(parts[n].part)) { g.computeBoundingBox(); b.union(g.boundingBox!); } return b; };
  assert.ok(box("sphead_moncal").max.y > 0.14, "a high dome");
  assert.ok(box("sphead_rodian").max.z > 0.15, "a snout");
});

test("a species is given its own head and horns by its name and what the rules data says of it", () => {
  assert.equal(look("Mon Calamari", "Large, goggle-like eyes, high-domed heads, webbed hands").speciesHead, "moncal");
  assert.equal(look("Rodian", "Large and round pupil-less eyes, snouts, pointed ears, antennae").speciesHead, "rodian");
  assert.equal(look("Human", "").speciesHead, undefined);
  assert.equal(look("Zabrak", "Horns, two hearts, facial tattoos").hornStyle, "crown");
  assert.equal(look("Devaronian", "Horns or horn spots, long pointed ears").hornStyle, "curl");
  assert.equal(look("Iktotchi", "Horns, precognition, telepathy, thick pink skin").hornStyle, "sweep");
  assert.equal(look("Twi'lek", "Lekku, sharp claw-like nails").hornStyle, undefined);
});

test("a figure of such a species is drawn with its own head in the species finish once the file is in, and as before until then", () => {
  setBodyParts(null);
  setFaceParts(null);
  setHairParts(null);
  setSpeciesParts(null);
  const draw = (l: ReturnType<typeof look>) => { const spec = figureSpec("person", "Kel Dax", { role: "patron", looks: { human: l } }); const k = new Kit(); k.animated = true; spec.build(k); return k; };
  const moncal = look("Mon Calamari", "Large, goggle-like eyes, high-domed heads, webbed hands");
  const zabrak = look("Zabrak", "Horns, two hearts, facial tattoos");
  const nautolan = look("Nautolan", "Extrasensory head tentacles capable of detecting chemicals");
  assert.ok(!draw(moncal).parts.some((p) => p.finish === "species"), "no species head before the file");
  const before = [zabrak, nautolan].map((l) => draw(l).parts.reduce((n, p) => n + p.geo.index!.count, 0));
  setSpeciesParts(parts);
  const k = draw(moncal);
  const own = k.parts.filter((p) => p.finish === "species");
  assert.ok(own.length && own.every((p) => p.geo.attributes.uv), "the Mon Calamari's own head, with its coordinates");
  [zabrak, nautolan].forEach((l, i) => assert.notEqual(draw(l).parts.reduce((n, p) => n + p.geo.index!.count, 0), before[i], "drawn with the sculpted horns and head-tails"));
  setSpeciesParts(null);
});

import { coneSkull } from "../../client/src/components/Map/models";
test("the nineteen heads of 2026-11-29 are given by the species' name, each in a cell of its own; an Ithorian is drawn on its own head, not the old capsule; a Cerean's skull is the person's face drawn up into a cone", async () => {
  const named: [string, string][] = [["Duros", "duros"], ["Bith", "bith"], ["Ithorian", "ithorian"], ["Quarren", "quarren"], ["Kaminoan", "kaminoan"], ["Neimoidian", "neimoidian"], ["Geonosian", "geonosian"], ["Gungan", "gungan"], ["Aqualish", "aqualish"], ["Nautolan", "nautolan"], ["Weequay", "weequay"], ["Pau'an", "pauan"], ["Nikto", "nikto"], ["Dug", "dug"], ["Abyssin", "abyssin"], ["Karkarodon", "karkarodon"], ["Pyke", "pyke"], ["Muun", "muun"], ["Gran", "gran"]];
  for (const [name, key] of named) assert.equal(look(name, "").speciesHead, key, name);
  // (36 with the Kel Dor of 2026-12-28: the atlas of 6 by 6 is full)
  assert.equal(Object.keys(SPECIES_HEADS).length, 36);
  assert.equal(new Set(Object.values(SPECIES_HEADS).map((h) => h.cell.join(","))).size, 36, "a cell each");
  assert.equal(SPECIES_HEADS.gran.eyes.length, 8, "a Gran's three eyes");
  assert.equal(SPECIES_HEADS.abyssin.eyes[0], 0, "an Abyssin's one eye, in the middle");
  assert.ok((SPECIES_HEADS.aqualish.tusks?.[3] ?? 0) > 0.04, "an Aqualish's tusks hang from its head");
  // (a hammer of a head wider than it is tall; a Quarren's tentacles hang below its chin; a Gungan's eyes are on stalks above its crown)
  const box = (n: string) => { const b = new THREE.Box3(); for (const g of Object.values(parts[n].part)) { g.computeBoundingBox(); b.union(g.boundingBox!); } return b; };
  assert.ok(box("sphead_ithorian").max.x > 0.15, "the hammer");
  assert.ok(box("sphead_quarren").min.y < -0.2, "the tentacles");
  assert.ok(SPECIES_HEADS.gungan.eyes[1] > 0.12, "eyes on stalks");
  setBodyParts(null);
  setFaceParts(null);
  setHairParts(null);
  const draw = (l: ReturnType<typeof look>) => { const spec = figureSpec("person", "Kel Dax", { role: "patron", looks: { human: l } }); const k = new Kit(); k.animated = true; spec.build(k); return k; };
  const ithorian = look("Ithorian", "Curved neck, two mouths, aural flaps, locomotion tubes, throat sack");
  assert.equal(ithorian.head, "hammer");
  setSpeciesParts(parts);
  assert.ok(draw(ithorian).parts.some((p) => p.finish === "species"), "the Ithorian's own head");
  setSpeciesParts(null);
  // A Cerean: the person's head with its texture coordinates and baked maps, the crown drawn up into a cone and leaning back; the face below the brow as it was
  const cerean = look("Cerean", "Cone-like skull, binary brain", { skinColorOptions: "Light tones" });
  assert.equal(cerean.head, "cone");
  assert.equal(look("Gotal", "Full body fur, flat noses, head cones").horns, 2, "a Gotal's head cones are a pair");
  const g = new THREE.SphereGeometry(1, 24, 16);
  g.scale(0.100, 0.118, 0.112);
  const drawn = coneSkull(g.clone());
  drawn.computeBoundingBox();
  assert.ok(drawn.boundingBox!.max.y > 0.2, `the cone rises to ${drawn.boundingBox!.max.y.toFixed(3)}`);
  const pos = drawn.attributes.position as THREE.BufferAttribute, was = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (was.getY(i) < 0.04) assert.ok(Math.abs(pos.getY(i) - was.getY(i)) < 1e-9 && Math.abs(pos.getZ(i) - was.getZ(i)) < 1e-9, "below the brow the face is as it was");
});

test("the ten heads of 2026-11-30: furred heads carry their fur as a region drawn in the fur finish, what grows out of a head is drawn with it, a Chagrian's horns only on a male", () => {
  const named: [string, string][] = [["Talz", "talz"], ["Ortolan", "ortolan"], ["Gotal", "gotal"], ["Selkath", "selkath"], ["Kubaz", "kubaz"], ["Kel Dor", "keldor"], ["Chagrian", "chagrian"], ["Arcona", "arcona"], ["Sith Pureblood", "sith"], ["Rakata", "rakata"], ["Kaleesh", "kaleesh"]];
  for (const [name, key] of named) assert.equal(look(name, "").speciesHead, key, name);
  assert.equal(SPECIES_HEADS.talz.eyes.length, 8);
  assert.notEqual(SPECIES_HEADS.talz.eyes[4], 0, "a Talz's second pair of eyes");
  // (the furred heads have bare skin (round the eyes, the mouth, a Gotal's face) and fur; the others none)
  for (const key of ["talz", "ortolan", "gotal"]) assert.ok(parts[`sphead_${key}`].part[0] && parts[`sphead_${key}`].part[3], `${key}: bare skin and fur`);
  for (const key of ["moncal", "chagrian", "selkath"]) assert.ok(!parts[`sphead_${key}`].part[3], `${key}: no fur`);
  for (const n of ["head_cones", "lethorns", "horns_tall", "ears_floppy", "face_tentacles", "tusks_jaw", "cephalic_lobes", "eye_stalks"]) {
    assert.ok(parts[n], n);
    assert.ok(tris(parts[n].part) < 3200, `${n}: ${tris(parts[n].part)} triangles`);
  }
  for (const [key, spec] of Object.entries(SPECIES_HEADS)) for (const x of spec.parts ?? []) assert.ok(parts[x.name], `${key}: its ${x.name}`);
  // (the rules text read: a Chagrian's horns are a male's, its skin "Light to dark blue" blues, not a person's tones; an Ortolan's "Light colors" give it a skin and a fur)
  const chagrian = look("Chagrian", "Horns (male), lethorns, black forked tongues", { skinColorOptions: "Light to dark blue" });
  assert.equal(chagrian.hornSex, "male");
  assert.deepEqual(chagrian.skin, ["#8fb6e8", "#4a78c2", "#2f4f8f"]);
  assert.equal(look("Human", "", { skinColorOptions: "Light to dark tones" }).skin.length, 6, "a person's tones as before");
  const ortolan = look("Ortolan", "Stocky builds, trunklike noses, floppy ears, small mouths, brightly dyed fur", { skinColorOptions: "Light colors", hairColorOptions: "Light colors" });
  assert.ok(ortolan.fur && ortolan.hair.length > 0 && ortolan.skin[0] === "#8fb6e8", "a pale blue Ortolan, in fur");
  setBodyParts(null);
  setFaceParts(null);
  setHairParts(null);
  setSpeciesParts(parts);
  const draw = (l: ReturnType<typeof look>, name = "Dax Vos") => { const spec = figureSpec("person", name, { role: "patron", looks: { human: l } }); const k = new Kit(); k.animated = true; spec.build(k); return k; };
  const drawnOf = (k: Kit, g: THREE.BufferGeometry, finish?: string) => k.parts.filter((p) => p.geo.attributes.position.count === g.attributes.position.count && (!finish || p.finish === finish)).length;
  const talz = draw(look("Talz", "Covered in fur, four eyes, unable to speak Galactic Basic", { skinColorOptions: "Black or grey", hairColorOptions: "Grey, pink, or white" }));
  assert.equal(drawnOf(talz, parts.sphead_talz.part[3], "fur"), 1, "the Talz's fur, in the fur finish");
  assert.equal(drawnOf(talz, parts.sphead_talz.part[0], "species"), 1, "its bare skin in the species finish");
  const horn = parts.horns_tall.part[1];
  assert.equal(drawnOf(draw(chagrian, "Dax Vos"), horn), 2, "a Chagrian man's two horns");
  assert.equal(drawnOf(draw(chagrian, "Mara Vos"), horn), 0, "none on a woman");
  assert.equal(drawnOf(draw(chagrian, "Mara Vos"), parts.lethorns.part[0]), 2, "her lethorns");
  const gotal = draw(look("Gotal", "Full body fur, flat noses, head cones", { skinColorOptions: "Grey, brown, or black", hairColorOptions: "White, grey, or brown" }));
  assert.equal(drawnOf(gotal, parts.head_cones.part[1]), 2, "a Gotal's own cones");
  assert.equal(drawnOf(draw(ortolan), parts.ears_floppy.part[3], "fur"), 2, "an Ortolan's ears, in fur");
  // (an own head under a mask: a Kubaz under its goggles, a Kaleesh under its bone mask)
  for (const [name, d] of [["Kubaz", "Prehensile snouts, protective eyewear"], ["Kaleesh", "Bone masks, elongated ears, flat nose, tusks"]]) assert.ok(draw(look(name, d)).parts.some((p) => p.finish === "species"), `${name}: its own head under the mask`);
  setSpeciesParts(null);
});
