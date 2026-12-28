// Shots, flashes, strikes, blasts and engine exhaust (2026-12-06, the user: "Many of our SW5e weapons and their shots/laser/fire look exactly
// the same. Also our ships/speeders and pod racers look very basic (not just their aesthetic but ALSO their engine emissions/jets"). One
// shader draws them all as cards: a card facing the camera (a flash, a puff of smoke, a spark's glow), a card along a line turned to face the
// camera (a bolt's streak, a beam, a spark flying), a disc facing along a line (a sonic ring, a shock wave, a lit nozzle) and an engine's plume
// (its flame drawn by the shader, as long and bright as the engine's power). The pictures are in one atlas made here (no files), and every card
// of a scene is one draw for what glows (added light) and one for what is solid (smoke, dust, an arrow's shaft).
//   FxField: a scene's shots and what they leave (`bolt` each frame for each shot in flight; `flash`, `impact`, `explosion`, `tracer` when they
//   happen), drawn by FxLayer. The look of each weapon's shot is interiors/weapons.ts `shotLookOf`; sizes are in metres, drawn in the scene's
//   units (`unit`: metres to one; a square is 1.524).
//   Exhaust: an engine's plumes, its nozzles' glow and their lit discs, in the frame of the craft (`nozzlesOf` finds the nozzles of a model).
import * as THREE from "three";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { POWER_HEX, type PowerElement, type ShotLook } from "./interiors/weapons";

type V3 = [number, number, number];

// ---- The atlas: 4 by 4 pictures of 128 pixels, white (the card's colour tints them). Each pixel: red the heat (how far towards white the
// middle burns), green the shade (an arrow's lighter fletching), alpha how much of it there is.
export const CELL = { streak: 0, glow: 1, flare: 2, ring: 3, puff: 4, spark: 5, flame: 6, shard: 7, arcA: 8, arcB: 9, ragged: 10, dart: 11, smoke: 12, dot: 13, haze: 14, beam: 15 } as const;
const CELLS = 4;
const PX = 128;

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Smooth noise on a lattice (0 to 1)
function lattice(seed: number) {
  const r = prng(seed);
  const n = 64;
  const g = Array.from({ length: n * n }, () => r());
  const at = (i: number, j: number) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    const fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
    return a + (b - a) * sy;
  };
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// A jagged line from the bottom of the card to its top, with a branch or two (lightning)
function bolt(seed: number): [number, number, number, number][] {
  const r = prng(seed);
  const segs: [number, number, number, number][] = [];
  const walk = (x0: number, y0: number, x1: number, y1: number, depth: number, rough: number) => {
    if (depth === 0) return void segs.push([x0, y0, x1, y1]);
    const mx = (x0 + x1) / 2 + (r() - 0.5) * rough;
    const my = (y0 + y1) / 2 + (r() - 0.5) * rough * 0.3;
    walk(x0, y0, mx, my, depth - 1, rough * 0.55);
    walk(mx, my, x1, y1, depth - 1, rough * 0.55);
  };
  walk(0, -0.95, 0, 0.95, 5, 0.9);
  // (branches off the trunk)
  for (let b = 0; b < 2; b++) {
    const s = segs[4 + Math.floor(r() * (segs.length - 8))];
    const side = r() < 0.5 ? -1 : 1;
    walk(s[2], s[3], s[2] + side * (0.25 + r() * 0.3), s[3] + 0.2 + r() * 0.25, 3, 0.3);
  }
  return segs;
}
const segDist = (px: number, py: number, s: [number, number, number, number]) => {
  const [x0, y0, x1, y1] = s;
  const dx = x1 - x0, dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - x0 - dx * t, py - y0 - dy * t);
};
// Each picture: heat, shade and alpha at (u, v), each -1 to 1 across the card (v up the card: a streak's and a flame's length)
function painters(): ((u: number, v: number, out: number[]) => void)[] {
  const n1 = lattice(11), n2 = lattice(29), n3 = lattice(47);
  const fbm = (n: (x: number, y: number) => number, x: number, y: number) => n(x, y) * 0.55 + n(x * 2.1, y * 2.1) * 0.3 + n(x * 4.3, y * 4.3) * 0.15;
  const blobs = (seed: number, count: number) => {
    const r = prng(seed);
    return Array.from({ length: count }, () => {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.42;
      return [Math.cos(a) * d, Math.sin(a) * d, 0.22 + r() * 0.26] as V3;
    });
  };
  const puffBlobs = blobs(5, 9), smokeBlobs = blobs(17, 12);
  const arcA = bolt(3), arcB = bolt(8);
  const cloud = (u: number, v: number, bs: V3[], n: (x: number, y: number) => number, out: number[], dark: number) => {
    const r = Math.hypot(u, v);
    // (a dense middle and lumps round it: lumps alone left the middle thinner than the rim, and a small puff read as a ring)
    let a = 1.1 * Math.exp(-r * r * 5);
    for (const [x, y, s] of bs) a += Math.exp(-((u - x) ** 2 + (v - y) ** 2) / (s * s) * 1.6) * 0.5;
    const f = fbm(n, u * 3 + 7, v * 3 + 3);
    a = Math.min(1, a) * (0.6 + 0.5 * f) * (1 - smooth(0.55, 0.98, r));
    out[0] = Math.exp(-r * r * 6) * 0.8;
    out[1] = 1 - dark + dark * f;
    out[2] = Math.min(1, a);
  };
  return [
    // streak: a soft capsule, its middle burning white
    (u, v, o) => {
      const across = Math.exp(-((u / 0.34) ** 2) * 2.2);
      const along = 1 - smooth(0.55, 0.97, Math.abs(v));
      o[0] = Math.exp(-((u / 0.12) ** 2) * 2.5) * (1 - smooth(0.4, 0.95, Math.abs(v)));
      o[1] = 1;
      o[2] = across * along;
    },
    // glow: a soft round light
    (u, v, o) => {
      const r2 = u * u + v * v;
      o[0] = Math.exp(-r2 * 16);
      o[1] = 1;
      o[2] = Math.exp(-r2 * 4.5) * (1 - smooth(0.8, 0.99, Math.sqrt(r2)));
    },
    // flare: a star of light (a muzzle's flash): the middle, four long rays and four short
    (u, v, o) => {
      const r = Math.hypot(u, v);
      const fade = 1 - smooth(0.8, 0.99, r);
      const rays = Math.exp(-u * u * 500) * Math.exp(-Math.abs(v) * 2.4) + Math.exp(-v * v * 500) * Math.exp(-Math.abs(u) * 2.4);
      const p = (u + v) * Math.SQRT1_2, q = (u - v) * Math.SQRT1_2;
      const diag = Math.exp(-p * p * 300) * Math.exp(-Math.abs(q) * 5) + Math.exp(-q * q * 300) * Math.exp(-Math.abs(p) * 5);
      o[0] = Math.exp(-r * r * 30);
      o[1] = 1;
      o[2] = Math.min(1, Math.exp(-r * r * 22) + rays * 0.85 + diag * 0.4 + Math.exp(-r * r * 5) * 0.3) * fade;
    },
    // ring: a thin bright ring (a sonic shot's wave, a blast's shock)
    (u, v, o) => {
      const r = Math.hypot(u, v);
      o[0] = Math.exp(-(((r - 0.74) / 0.03) ** 2));
      o[1] = 1;
      o[2] = (Math.exp(-(((r - 0.74) / 0.08) ** 2)) + 0.08 * Math.exp(-r * r * 3)) * (1 - smooth(0.9, 0.99, r));
    },
    // puff: a soft cloud
    (u, v, o) => cloud(u, v, puffBlobs, n1, o, 0.25),
    // spark: a thin streak with a bright head at the top, its tail fading down
    (u, v, o) => {
      const across = Math.exp(-((u / 0.2) ** 2) * 3);
      const along = smooth(-1, 0.8, v) * (1 - smooth(0.8, 0.98, v));
      o[0] = across * along;
      o[1] = 1;
      o[2] = across * along;
    },
    // flame: a tongue of fire, wide and hot at the bottom, licking up ragged
    (u, v, o) => {
      const h = (v + 0.85) / 1.75;
      const wobble = (fbm(n2, h * 3, u * 2 + 4) - 0.5) * 0.35 * h;
      const w = 0.62 * Math.pow(Math.max(0, 1 - h), 0.65) * (0.75 + 0.5 * fbm(n3, h * 5, 1.5));
      const x = (u - wobble) / Math.max(0.02, w);
      const body = Math.exp(-x * x * 1.8) * smooth(-1, -0.7, v) * (1 - smooth(0.5, 0.97, v));
      o[0] = Math.exp(-x * x * 5) * Math.max(0, 1 - h * 1.4);
      o[1] = 1;
      o[2] = Math.min(1, body * (0.7 + 0.5 * fbm(n1, u * 4, v * 3 - 2)));
    },
    // shard: a crystal splinter (frost, a shatter round)
    (u, v, o) => {
      const d = Math.abs(u) / 0.26 + Math.abs(v) / 0.95;
      o[0] = Math.max(0, 1 - d * 1.6);
      o[1] = 0.75 + 0.25 * Math.sign(u + 0.02);
      o[2] = smooth(1, 0.82, d);
    },
    // lightning, two ways
    (u, v, o) => {
      let d = 9;
      for (const s of arcA) d = Math.min(d, segDist(u, v, s));
      o[0] = Math.exp(-((d / 0.022) ** 2));
      o[1] = 1;
      o[2] = Math.min(1, Math.exp(-((d / 0.035) ** 2)) + 0.35 * Math.exp(-((d / 0.12) ** 2)));
    },
    (u, v, o) => {
      let d = 9;
      for (const s of arcB) d = Math.min(d, segDist(u, v, s));
      o[0] = Math.exp(-((d / 0.022) ** 2));
      o[1] = 1;
      o[2] = Math.min(1, Math.exp(-((d / 0.035) ** 2)) + 0.35 * Math.exp(-((d / 0.12) ** 2)));
    },
    // ragged: a streak that comes and goes along its length (a disruptor's)
    (u, v, o) => {
      const shift = (n2(v * 5 + 3, 1.7) - 0.5) * 0.35;
      const x = u - shift;
      const across = Math.exp(-((x / 0.28) ** 2) * 2.2);
      const along = (1 - smooth(0.5, 0.97, Math.abs(v))) * (0.35 + 0.75 * fbm(n3, v * 6, 2.3));
      o[0] = Math.exp(-((x / 0.1) ** 2) * 2.5) * along;
      o[1] = 1;
      o[2] = Math.min(1, across * along);
    },
    // dart: an arrow (shaft, head at the top, fletching at the bottom), solid
    (u, v, o) => {
      const shaft = Math.abs(u) < 0.055 && v > -0.9 && v < 0.6 ? 1 : 0;
      const head = v >= 0.5 && v < 0.97 && Math.abs(u) < 0.17 * (0.97 - v) / 0.47 ? 1 : 0;
      const fletch = v > -0.97 && v < -0.5 && Math.abs(u) < 0.06 + 0.2 * smooth(-0.5, -0.9, v) ? 1 : 0;
      o[0] = 0;
      o[1] = head ? 1 : fletch ? 1.6 : 0.85 - 0.4 * Math.abs(u) / 0.055;
      o[2] = Math.max(shaft, head, fletch * 0.9);
    },
    // smoke: a denser, darker cloud
    (u, v, o) => cloud(u, v, smokeBlobs, n2, o, 0.5),
    // dot: a small hot point (an ember, a mote)
    (u, v, o) => {
      const r2 = u * u + v * v;
      o[0] = Math.exp(-r2 * 30);
      o[1] = 1;
      o[2] = Math.exp(-r2 * 9) * (1 - smooth(0.85, 0.99, Math.sqrt(r2)));
    },
    // haze: a very soft wide light
    (u, v, o) => {
      const r2 = u * u + v * v;
      o[0] = 0;
      o[1] = 1;
      o[2] = Math.exp(-r2 * 2.2) * (1 - smooth(0.75, 0.99, Math.sqrt(r2)));
    },
    // beam: a soft line, the same all along (a beam, a trail)
    (u, v, o) => {
      o[0] = Math.exp(-((u / 0.1) ** 2) * 2.5);
      o[1] = 1;
      o[2] = Math.exp(-((u / 0.34) ** 2) * 2.2) * (1 - smooth(0.9, 0.995, Math.abs(v)));
    },
  ];
}
let ATLAS: THREE.DataTexture | null = null;
export function fxAtlas(): THREE.DataTexture {
  if (ATLAS) return ATLAS;
  const size = CELLS * PX;
  const data = new Uint8Array(size * size * 4);
  const out = [0, 0, 0];
  painters().forEach((paint, cell) => {
    const cx = cell % CELLS, cy = Math.floor(cell / CELLS);
    for (let j = 0; j < PX; j++) {
      for (let i = 0; i < PX; i++) {
        // (a pixel's middle, -1 to 1, a little inside the cell so that its neighbours do not bleed in)
        const u = ((i + 0.5) / PX) * 2.08 - 1.04, v = ((j + 0.5) / PX) * 2.08 - 1.04;
        paint(u, v, out);
        const k = ((cy * PX + j) * size + cx * PX + i) * 4;
        data[k] = Math.round(Math.min(1, Math.max(0, out[0])) * 255);
        data[k + 1] = Math.round(Math.min(1, Math.max(0, out[1] / 1.6)) * 255);
        data[k + 2] = 0;
        data[k + 3] = Math.round(Math.min(1, Math.max(0, out[2])) * 255);
      }
    }
  });
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  ATLAS = t;
  return t;
}

// ---- The shader. A card's vertex: its middle (`position`), its corner (-1 to 1), the line it lies along or faces (`axis`, and in w how it is
// laid: 0 facing the camera, 1 along the line, 2 a disc facing along it, 3 an engine's plume from the nozzle, 4 a nozzle's glow), its half
// width and half length, its turn (or a plume's seed), its picture (and, after the point, how white its middle burns), and its colour.
const VERT = `
attribute vec2 corner;
attribute vec4 axis;
attribute vec4 dims;
attribute vec4 rgba;
uniform float uPower;
varying vec2 vUv;
varying vec2 vLocal;
varying vec4 vColor;
varying float vWhite;
varying float vMode;
varying float vStyle;
varying float vSeed;
void main() {
  // (not called world: the renderer's bridge names the model matrix so)
  vec4 wpos = modelMatrix * vec4( position, 1.0 );
  float scale = length( modelMatrix[ 0 ].xyz );
  vec3 toCam = cameraPosition - wpos.xyz;
  toCam /= max( length( toCam ), 1e-4 );
  vec3 camRight = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
  vec3 camUp = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
  float mode = axis.w;
  vec3 dir = ( modelMatrix * vec4( axis.xyz, 0.0 ) ).xyz;
  float dl = length( dir );
  dir = dl > 1e-6 ? dir / dl : vec3( 0.0, 1.0, 0.0 );
  vec2 size = dims.xy * scale;
  vec3 right = camRight;
  vec3 up = camUp;
  vec3 centre = wpos.xyz;
  vec4 color = rgba;
  float cell = floor( dims.w + 0.001 );
  vWhite = dims.w - cell;
  vStyle = cell;
  vSeed = dims.z;
  float power = clamp( uPower, 0.0, 1.8 );
  if ( mode < 0.5 ) {
    float c = cos( dims.z ), s = sin( dims.z );
    right = camRight * c + camUp * s;
    up = camUp * c - camRight * s;
  } else if ( mode < 1.5 || ( mode > 2.5 && mode < 3.5 ) ) {
    up = dir;
    vec3 r = cross( dir, toCam );
    float rl = length( r );
    right = rl > 1e-4 ? r / rl : camRight;
    if ( mode > 2.5 ) {
      // a plume: from the nozzle back along its axis, as long as the engine's power makes it; seen end on it would be a line, so it fades
      // as the axis turns to the camera (the nozzle's glow and disc are what is seen then)
      float len = size.y * ( 0.22 + 0.78 * power );
      centre = wpos.xyz + dir * len * 0.5;
      size.y = len * 0.5;
      size.x *= 0.85 + 0.25 * power;
      float side = sqrt( max( 0.0, 1.0 - pow( dot( dir, toCam ), 2.0 ) ) );
      color.a *= smoothstep( 0.04, 0.4, side );
    }
  } else if ( mode < 2.5 ) {
    vec3 t = abs( dir.y ) < 0.95 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
    vec3 r = normalize( cross( t, dir ) );
    vec3 u2 = cross( dir, r );
    float c = cos( dims.z ), s = sin( dims.z );
    right = r * c + u2 * s;
    up = u2 * c - r * s;
  } else {
    // a nozzle's glow: bigger and brighter seen from behind, looking into the exhaust
    float align = abs( dot( dir, toCam ) );
    size *= ( 0.55 + 0.95 * align * align ) * ( 0.4 + 0.6 * power );
    color.a *= 0.45 + 0.55 * align;
  }
  if ( mode > 1.5 ) color.rgb *= 0.35 + 0.65 * power;
  vec3 p = centre + right * corner.x * size.x + up * corner.y * size.y;
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  vec2 uv = corner * 0.5 + 0.5;
  vUv = ( vec2( mod( cell, 4.0 ), floor( cell / 4.0 ) ) + uv ) / 4.0;
  vLocal = corner;
  vColor = color;
  vMode = mode;
}`;
const FRAG = `
uniform sampler2D atlas;
uniform float uTime;
uniform float uPower;
varying vec2 vUv;
varying vec2 vLocal;
varying vec4 vColor;
varying float vWhite;
varying float vMode;
varying float vStyle;
varying float vSeed;
float fxHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float fxNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( fxHash( i ), fxHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( fxHash( i + vec2( 0.0, 1.0 ) ), fxHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  vec3 hot = vec3( max( vColor.r, max( vColor.g, vColor.b ) ) );
  if ( vMode > 2.5 && vMode < 3.5 ) {
    // The plume, by the engine's style: 0 an ion drive's (long, smooth, pulsing), 1 a podracer's afterburner (shock diamonds, ragged),
    // 2 a repulsor craft's (short and soft), 3 a turbine's (licking, flickering), 4 a burning engine's (wide flame), 5 a band's (broad and
    // soft with no hot thread down its middle, so that the plumes side by side along a lit band are one sheet)
    float v = vLocal.y * 0.5 + 0.5;
    float u = vLocal.x;
    bool sheet = vStyle > 4.5;
    float rough = sheet ? 0.12 : vStyle < 0.5 ? 0.2 : vStyle < 1.5 ? 0.55 : vStyle < 2.5 ? 0.3 : 0.75;
    float speed = vStyle < 0.5 || sheet ? 7.0 : vStyle > 3.5 ? 9.0 : 26.0;
    float n1 = fxNoise( vec2( v * 5.0 - uTime * speed, u * 1.4 + vSeed ) );
    float n2 = fxNoise( vec2( v * 13.0 - uTime * speed * 1.7, u * 2.8 - vSeed * 1.3 ) );
    float w = mix( 1.0, sheet ? 0.85 : vStyle > 3.5 ? 1.3 : 0.36, v ) * ( 1.0 - rough * 0.3 + rough * 0.6 * n1 );
    float across = exp( - ( u * u ) / ( w * w ) * ( sheet ? 1.1 : 2.4 ) );
    float along = pow( clamp( 1.0 - v, 0.0, 1.0 ), sheet ? 1.7 : vStyle > 1.5 && vStyle < 2.5 ? 2.0 : 1.15 );
    float body = across * along * ( 1.0 - rough * 0.55 + rough * 1.1 * n2 );
    float core = sheet ? 0.0 : exp( - ( u * u ) / ( w * w * 0.07 ) * 2.0 ) * pow( clamp( 1.0 - v * 1.5, 0.0, 1.0 ), 2.0 );
    float shock = 0.0;
    if ( vStyle > 0.5 && vStyle < 1.5 ) shock = pow( 0.5 + 0.5 * cos( v * 32.0 - uTime * 3.0 ), 10.0 ) * exp( - u * u * 9.0 ) * clamp( 1.0 - v * 1.25, 0.0, 1.0 ) * clamp( uPower, 0.0, 1.5 );
    if ( vStyle < 0.5 || sheet ) body *= 0.85 + 0.15 * sin( uTime * 14.0 + vSeed * 3.0 - v * 9.0 );
    vec3 col = vColor.rgb * body + hot * ( core * 1.35 + shock * 1.8 );
    float a = clamp( body + core + shock, 0.0, 1.0 ) * vColor.a * clamp( 0.25 + 0.75 * uPower, 0.0, 1.6 );
    gl_FragColor = vec4( col, a );
  } else {
    vec4 t = texture2D( atlas, vUv );
    vec3 col = mix( vColor.rgb, hot, t.r * vWhite ) * t.g * 1.6;
    gl_FragColor = vec4( col, t.a * vColor.a );
  }
  #include <colorspace_fragment>
}`;
function fxMaterial(blend: "add" | "alpha", power = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { atlas: { value: fxAtlas() }, uTime: { value: 0 }, uPower: { value: power } },
    transparent: true,
    depthWrite: false,
    blending: blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

// ---- A buffer of cards, refilled each frame (six corners a card, no index)
const CORNERS = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
const MAX_CARDS = 4096;
class Cards {
  readonly geo = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  private cap = 0;
  n = 0;
  private pos = new Float32Array(0);
  private corner = new Float32Array(0);
  private axis = new Float32Array(0);
  private dims = new Float32Array(0);
  private rgba = new Float32Array(0);
  constructor(material: THREE.Material, order: number) {
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
    this.grow(64);
  }
  private grow(cap: number) {
    const v = cap * 6;
    const copy = (old: Float32Array, k: number) => {
      const a = new Float32Array(v * k);
      a.set(old.subarray(0, Math.min(old.length, a.length)));
      return a;
    };
    this.pos = copy(this.pos, 3);
    this.corner = copy(this.corner, 2);
    this.axis = copy(this.axis, 4);
    this.dims = copy(this.dims, 4);
    this.rgba = copy(this.rgba, 4);
    for (let i = this.cap * 6; i < v; i++) {
      this.corner[i * 2] = CORNERS[(i % 6) * 2];
      this.corner[i * 2 + 1] = CORNERS[(i % 6) * 2 + 1];
    }
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("corner", new THREE.BufferAttribute(this.corner, 2));
    this.geo.setAttribute("axis", new THREE.BufferAttribute(this.axis, 4));
    this.geo.setAttribute("dims", new THREE.BufferAttribute(this.dims, 4));
    this.geo.setAttribute("rgba", new THREE.BufferAttribute(this.rgba, 4));
    this.cap = cap;
  }
  // A card: its middle, how it is laid (`mode`) and along what, half its width and length, its turn, picture and whiteness, colour and alpha
  push(x: number, y: number, z: number, mode: number, ax: number, ay: number, az: number, w: number, l: number, rot: number, cell: number, white: number, r: number, g: number, b: number, a: number) {
    if (a <= 0.002 || w <= 0 || l <= 0) return;
    if (this.n >= this.cap) {
      if (this.cap >= MAX_CARDS) return;
      this.grow(Math.min(MAX_CARDS, this.cap * 2));
    }
    const i = this.n++;
    const d = cell + Math.min(0.99, Math.max(0, white));
    for (let k = 0; k < 6; k++) {
      const v = i * 6 + k;
      this.pos[v * 3] = x;
      this.pos[v * 3 + 1] = y;
      this.pos[v * 3 + 2] = z;
      this.axis[v * 4] = ax;
      this.axis[v * 4 + 1] = ay;
      this.axis[v * 4 + 2] = az;
      this.axis[v * 4 + 3] = mode;
      this.dims[v * 4] = w;
      this.dims[v * 4 + 1] = l;
      this.dims[v * 4 + 2] = rot;
      this.dims[v * 4 + 3] = d;
      this.rgba[v * 4] = r;
      this.rgba[v * 4 + 1] = g;
      this.rgba[v * 4 + 2] = b;
      this.rgba[v * 4 + 3] = a;
    }
  }
  flush() {
    this.mesh.visible = this.n > 0;
    if (this.n > 0) {
      this.geo.setDrawRange(0, this.n * 6);
      for (const k of ["position", "axis", "dims", "rgba"]) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
    }
    this.n = 0;
  }
  dispose() {
    this.geo.dispose();
  }
}

// ---- Colours, in linear light (as three draws them), kept once each
const LINEAR = new Map<string, V3>();
export function rgbOf(hex: string): V3 {
  let c = LINEAR.get(hex);
  if (!c) {
    const k = new THREE.Color(hex);
    c = [k.r, k.g, k.b];
    LINEAR.set(hex, c);
  }
  return c;
}

// ---- A particle: what a shot leaves (a spark, an ember, a puff of smoke, a ring, a trail fading)
interface Particle {
  on: boolean;
  solid: boolean;
  mode: number;
  cell: number;
  white: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  ax: number; ay: number; az: number;
  // a trail: from (x, y, z) to here
  x2: number; y2: number; z2: number;
  beam: boolean;
  w0: number; w1: number; l0: number; l1: number;
  rot: number; spin: number;
  r: number; g: number; b: number; a: number;
  age: number; life: number;
  drag: number; grav: number; stretch: number; fade: number; flick: number;
}
const blank = (): Particle => ({ on: false, solid: false, mode: 0, cell: 1, white: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, x2: 0, y2: 0, z2: 0, beam: false, w0: 0.1, w1: 0.1, l0: 0.1, l1: 0.1, rot: 0, spin: 0, r: 1, g: 1, b: 1, a: 1, age: 0, life: 1, drag: 0, grav: 0, stretch: 0, fade: 1, flick: 0 });

// A shot followed from frame to frame: where it was first seen (a trail's start, a scatter's spread) and last, and when it last let out smoke
interface Track { look: ShotLook; r: number; g: number; b: number; x0: number; y0: number; z0: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; m: number; seen: number; emitted: number; seed: number }
// A shot drawn from where it was fired to where it went, over its flight (a chase's and a dogfight's: the rules settle the hit at once);
// `follow`: where the end is now, each frame (a hit on something that moves lands on it where it has got to)
interface Flight { look: ShotLook; hex: string; from: V3; to: V3; t: number; dur: number; hit: boolean; scale: number; id: number; follow?: () => V3 }

// A power being cast (FxField.power): `next` when it next lets something go, `self` cast on the caster
interface Cast { el: PowerElement; from: V3; to: V3; radius: number; gadget?: "drone" | "projector"; t: number; dur: number; next: number; self: boolean; seed: number }

const rand = Math.random;
const TAU = Math.PI * 2;

export class FxField {
  readonly root = new THREE.Group();
  private add: Cards;
  private solid: Cards;
  private ps: Particle[] = [];
  private free: number[] = [];
  private tracks = new Map<number, Track>();
  private flights: Flight[] = [];
  private casts: Cast[] = [];
  private frame = 0;
  private clock = 0;
  private flightId = -1;
  // `unit`: metres to one unit of the scene
  constructor(readonly unit = 1) {
    this.add = new Cards(fxMaterial("add"), 9);
    this.solid = new Cards(fxMaterial("alpha"), 8);
    this.root.add(this.solid.mesh, this.add.mesh);
    this.root.name = "fx";
  }
  dispose() {
    this.add.dispose();
    this.solid.dispose();
    (this.add.mesh.material as THREE.Material).dispose();
    (this.solid.mesh.material as THREE.Material).dispose();
  }
  // Metres to the scene's units
  private u(m: number) {
    return m / this.unit;
  }
  private spawn(): Particle {
    const i = this.free.pop();
    const p = i !== undefined ? this.ps[i] : this.ps.length < 3000 ? (this.ps.push(blank()), this.ps[this.ps.length - 1]) : this.ps[Math.floor(rand() * this.ps.length)];
    Object.assign(p, blank());
    p.on = true;
    return p;
  }
  // A puff of something at a point: `c` its colour (linear, may be brighter than white), sizes in metres
  private puff(x: number, y: number, z: number, cell: number, c: V3, k: number, a: number, w0: number, w1: number, life: number, o: Partial<Particle> = {}) {
    const p = this.spawn();
    Object.assign(p, { x, y, z, cell, r: c[0] * k, g: c[1] * k, b: c[2] * k, a, w0: this.u(w0), w1: this.u(w1), l0: this.u(w0), l1: this.u(w1), life, rot: rand() * TAU }, o);
    return p;
  }
  // Sparks thrown from a point: `dx, dy, dz` the way they mostly go (none: every way), `speed` in metres a second
  private sparks(x: number, y: number, z: number, n: number, c: V3, k: number, speed: number, o: { dx?: number; dy?: number; dz?: number; spread?: number; life?: number; width?: number; grav?: number; cell?: number; solid?: boolean } = {}) {
    const spread = o.spread ?? 1;
    for (let i = 0; i < n; i++) {
      let vx = (rand() * 2 - 1) * spread, vy = (rand() * 2 - 1) * spread, vz = (rand() * 2 - 1) * spread;
      if (o.dx !== undefined) {
        vx += o.dx!;
        vy += o.dy!;
        vz += o.dz!;
      }
      const len = Math.hypot(vx, vy, vz) || 1;
      const s = this.u(speed * (0.4 + 0.8 * rand()));
      const p = this.spawn();
      Object.assign(p, {
        x, y, z, vx: (vx / len) * s, vy: (vy / len) * s + this.u(1.2), vz: (vz / len) * s, mode: 1, cell: o.cell ?? CELL.spark, white: 0.6, solid: !!o.solid,
        r: c[0] * k, g: c[1] * k, b: c[2] * k, a: 1, w0: this.u(o.width ?? 0.014), w1: this.u((o.width ?? 0.014) * 0.6), l0: this.u(0.02), l1: this.u(0.01),
        stretch: 0.03, life: (o.life ?? 0.4) * (0.5 + rand()), drag: 1.5, grav: this.u(o.grav ?? 9.8), fade: 1.2,
      });
    }
  }
  // A trail left in the air from a to b, fading over `life`
  private trail(a: V3, b: V3, width: number, cell: number, c: V3, k: number, alpha: number, life: number, white = 0.3) {
    const p = this.spawn();
    Object.assign(p, { beam: true, x: a[0], y: a[1], z: a[2], x2: b[0], y2: b[1], z2: b[2], mode: 1, cell, white, r: c[0] * k, g: c[1] * k, b: c[2] * k, a: alpha, w0: this.u(width), w1: this.u(width * 2.2), l0: 1, l1: 1, life, fade: 1.6 });
  }

  // ---- What the scene says happened

  // A muzzle's flash: at (x, y, z), the shot going along (dx, dy, dz) (a unit vector, or 0 when not known); `hex` the shot's colour; `scale` over its size
  flash(look: ShotLook, x: number, y: number, z: number, dx: number, dy: number, dz: number, hex: string, scale = 1) {
    if (look.flash === "none") return;
    const c = rgbOf(hex);
    const s = look.size * scale;
    const dir = Math.hypot(dx, dy, dz) > 0.5;
    switch (look.flash) {
      case "star":
        this.puff(x, y, z, CELL.flare, c, 3.2, 1, s * 0.45, s * 0.6, 0.07, { white: 0.85 });
        this.puff(x, y, z, CELL.glow, c, 1.6, 0.6, s * 0.5, s * 0.9, 0.1);
        if (dir) this.puff(x + dx * this.u(s * 0.25), y + dy * this.u(s * 0.25), z + dz * this.u(s * 0.25), CELL.streak, c, 2.4, 0.9, s * 0.12, s * 0.06, 0.05, { mode: 1, ax: dx, ay: dy, az: dz, l0: this.u(s * 0.35), l1: this.u(s * 0.5), white: 0.7 });
        break;
      case "puff": {
        const fire = rgbOf("#ffc35a");
        this.puff(x, y, z, CELL.flare, fire, 3.2, 1, s * 0.4, s * 0.5, 0.05, { white: 0.8 });
        if (dir) this.puff(x + dx * this.u(s * 0.3), y + dy * this.u(s * 0.3), z + dz * this.u(s * 0.3), CELL.flame, fire, 2.6, 1, s * 0.16, s * 0.12, 0.05, { mode: 1, ax: dx, ay: dy, az: dz, l0: this.u(s * 0.35), l1: this.u(s * 0.4), white: 0.7 });
        this.puff(x, y, z, CELL.smoke, rgbOf("#8f8a84"), 1, 0.35, s * 0.25, s * 1.3, 0.9, { solid: true, vx: dx * this.u(0.8), vy: this.u(0.5), vz: dz * this.u(0.8), drag: 2.5, spin: (rand() - 0.5) * 2 });
        this.sparks(x, y, z, 2, fire, 3, 5, { dx, dy, dz, spread: 0.4, life: 0.15 });
        break;
      }
      case "ring":
        this.puff(x, y, z, CELL.ring, c, 1.6, 0.8, s * 0.15, s * 0.6, 0.18, { mode: dir ? 2 : 0, ax: dx, ay: dy, az: dz });
        this.puff(x, y, z, CELL.haze, c, 0.8, 0.5, s * 0.3, s * 0.6, 0.2);
        break;
      case "arc":
        this.puff(x, y, z, CELL.flare, c, 2.8, 1, s * 0.35, s * 0.5, 0.07, { white: 0.85 });
        for (let i = 0; i < 2; i++) this.puff(x, y, z, i ? CELL.arcA : CELL.arcB, c, 2.4, 1, s * 0.3, s * 0.38, 0.09, { white: 0.8, spin: (rand() - 0.5) * 30 });
        break;
      case "fire": {
        const fire = rgbOf(look.family === "rocket" ? "#ffb35a" : look.glow);
        if (dir) this.puff(x + dx * this.u(s * 0.35), y + dy * this.u(s * 0.35), z + dz * this.u(s * 0.35), CELL.flame, fire, 2.6, 1, s * 0.3, s * 0.4, 0.12, { mode: 1, ax: dx, ay: dy, az: dz, l0: this.u(s * 0.5), l1: this.u(s * 0.7), white: 0.7 });
        this.puff(x, y, z, CELL.glow, fire, 2, 0.8, s * 0.4, s * 0.7, 0.12);
        this.sparks(x, y, z, 4, fire, 3, 4, { dx, dy, dz, spread: 0.6, life: 0.3, grav: -1 });
        this.puff(x, y, z, CELL.smoke, rgbOf("#6b6560"), 1, 0.4, s * 0.3, s * 1.4, 1.1, { solid: true, vy: this.u(0.6), drag: 2, spin: (rand() - 0.5) * 2 });
        if (look.family === "rocket" && dir) this.puff(x - dx * this.u(0.6), y - dy * this.u(0.6), z - dz * this.u(0.6), CELL.smoke, rgbOf("#9a958f"), 1, 0.5, s * 0.4, s * 2.2, 1.4, { solid: true, vx: -dx * this.u(3), vy: this.u(0.4), vz: -dz * this.u(3), drag: 2.5 });
        break;
      }
      case "frost":
        this.puff(x, y, z, CELL.glow, c, 2, 0.8, s * 0.35, s * 0.6, 0.1, { white: 0.6 });
        this.sparks(x, y, z, 5, rgbOf("#e6f8ff"), 2, 3, { dx, dy, dz, spread: 0.5, life: 0.35, grav: 1, cell: CELL.shard, width: 0.03 });
        this.puff(x, y, z, CELL.puff, rgbOf("#eaf6ff"), 1, 0.3, s * 0.2, s * 0.9, 0.6, { solid: true, vx: dx * this.u(1), vy: this.u(0.2), vz: dz * this.u(1), drag: 3 });
        break;
    }
  }

  // Where a shot struck: at (x, y, z), coming along (dx, dy, dz); `hex` its colour; `scale` over its size
  impact(look: ShotLook, x: number, y: number, z: number, dx: number, dy: number, dz: number, hex: string, scale = 1) {
    const c = rgbOf(hex);
    const s = look.size * scale;
    // (sparks fly back off what was struck)
    const back = { dx: -dx * 0.8, dy: -dy * 0.8 + 0.3, dz: -dz * 0.8 };
    const hotSpark = rgbOf("#ffc070");
    switch (look.impact) {
      case "sparks":
        this.puff(x, y, z, CELL.glow, c, 2.6, 0.9, s * 0.35, s * 0.7, 0.12, { white: 0.6 });
        this.puff(x, y, z, CELL.flare, c, 2.4, 0.9, s * 0.3, s * 0.45, 0.06, { white: 0.9 });
        this.sparks(x, y, z, 7, hotSpark, 3, 6, { ...back, spread: 0.9 });
        this.puff(x, y, z, CELL.smoke, rgbOf("#5b5650"), 1, 0.3, s * 0.15, s * 0.7, 0.6, { solid: true, vy: this.u(0.4), drag: 2 });
        break;
      case "blast":
        this.puff(x, y, z, CELL.glow, c, 3, 1, s * 0.4, s * 0.9, 0.16, { white: 0.7 });
        this.puff(x, y, z, CELL.flare, c, 2.6, 1, s * 0.4, s * 0.6, 0.08, { white: 0.9 });
        this.puff(x, y, z, CELL.ring, c, 1.6, 0.7, s * 0.1, s * 0.8, 0.2);
        this.sparks(x, y, z, 12, hotSpark, 3, 8, { ...back, spread: 1 });
        for (let i = 0; i < 2; i++) this.puff(x, y, z, CELL.smoke, rgbOf("#4a4541"), 1, 0.4, s * 0.2, s * 1.0, 0.9 + rand() * 0.4, { solid: true, vx: this.u((rand() - 0.5) * 0.6), vy: this.u(0.6), vz: this.u((rand() - 0.5) * 0.6), drag: 1.5, spin: (rand() - 0.5) * 2 });
        break;
      case "ion":
        this.puff(x, y, z, CELL.glow, c, 2.8, 1, s * 0.35, s * 0.8, 0.18, { white: 0.7 });
        this.puff(x, y, z, CELL.ring, c, 2, 0.8, s * 0.1, s * 0.75, 0.25);
        for (let i = 0; i < 3; i++) this.puff(x, y, z, i % 2 ? CELL.arcA : CELL.arcB, c, 2.6, 1, s * 0.35, s * 0.5, 0.12 + i * 0.05, { white: 0.8, spin: (rand() - 0.5) * 40 });
        this.sparks(x, y, z, 5, rgbOf("#cfe6ff"), 3, 5, { ...back, spread: 1 });
        break;
      case "acid":
        this.puff(x, y, z, CELL.glow, c, 2.4, 0.9, s * 0.3, s * 0.7, 0.16, { white: 0.5 });
        for (let i = 0; i < 14; i++) {
          const p = this.puff(x + this.u((rand() - 0.5) * s * 0.5), y + this.u((rand() - 0.5) * s * 0.5), z + this.u((rand() - 0.5) * s * 0.5), CELL.dot, c, 2.4, 1, s * 0.04, s * 0.015, 0.5 + rand() * 0.6, { white: 0.4 });
          p.vx = this.u((rand() - 0.5) * 0.8);
          p.vy = this.u(0.3 + rand() * 0.8);
          p.vz = this.u((rand() - 0.5) * 0.8);
          p.drag = 1.2;
          p.flick = 0.5;
        }
        this.puff(x, y, z, CELL.puff, rgbOf("#6f8f4a"), 1, 0.35, s * 0.15, s * 0.8, 0.8, { solid: true, vy: this.u(0.3), drag: 2 });
        break;
      case "fire":
        for (let i = 0; i < 3; i++) this.puff(x + this.u((rand() - 0.5) * s * 0.3), y + this.u(rand() * s * 0.2), z + this.u((rand() - 0.5) * s * 0.3), CELL.flame, c, 2.4, 1, s * 0.2, s * 0.6, 0.3 + rand() * 0.2, { white: 0.7, rot: (rand() - 0.5) * 0.6, vy: this.u(0.8) });
        this.puff(x, y, z, CELL.glow, c, 2.2, 0.8, s * 0.4, s * 0.8, 0.2);
        this.sparks(x, y, z, 8, rgbOf("#ffb347"), 3, 3, { dx: 0, dy: 1, dz: 0, spread: 0.8, life: 0.6, grav: -1.5, cell: CELL.dot, width: 0.03 });
        for (let i = 0; i < 2; i++) this.puff(x, y + this.u(0.2), z, CELL.smoke, rgbOf("#3f3a36"), 1, 0.45, s * 0.25, s * 1.2, 1.1 + rand() * 0.5, { solid: true, vy: this.u(0.8), drag: 1, spin: (rand() - 0.5) * 2 });
        break;
      case "frost":
        this.puff(x, y, z, CELL.glow, c, 2.2, 0.9, s * 0.35, s * 0.7, 0.16, { white: 0.8 });
        this.sparks(x, y, z, 10, rgbOf("#e6f8ff"), 2.2, 4, { ...back, spread: 1, life: 0.5, grav: 3, cell: CELL.shard, width: 0.035 });
        this.puff(x, y, z, CELL.puff, rgbOf("#f0f8ff"), 1, 0.45, s * 0.2, s * 1.0, 0.8, { solid: true, vy: this.u(0.1), drag: 2 });
        break;
      case "arc":
        this.puff(x, y, z, CELL.flare, c, 2.8, 1, s * 0.4, s * 0.55, 0.08, { white: 0.9 });
        this.puff(x, y, z, CELL.glow, c, 2.2, 0.8, s * 0.35, s * 0.7, 0.14);
        for (let i = 0; i < 4; i++) this.puff(x, y, z, i % 2 ? CELL.arcA : CELL.arcB, c, 2.6, 1, s * 0.4, s * 0.55, 0.08 + i * 0.04, { white: 0.9, spin: (rand() - 0.5) * 50 });
        this.sparks(x, y, z, 4, rgbOf("#e9e2ff"), 3, 5, { ...back, spread: 1 });
        break;
      case "ring":
        this.puff(x, y, z, CELL.ring, c, 1.8, 0.9, s * 0.1, s * 0.9, 0.25);
        this.puff(x, y, z, CELL.ring, c, 1.4, 0.6, s * 0.1, s * 1.3, 0.36);
        this.puff(x, y, z, CELL.puff, rgbOf("#a8a29e"), 1, 0.35, s * 0.15, s * 0.7, 0.5, { solid: true, drag: 2 });
        break;
      case "glow":
        this.puff(x, y, z, CELL.glow, c, 2.6, 1, s * 0.4, s * 0.8, 0.16, { white: 0.7 });
        this.puff(x, y, z, CELL.flare, c, 2.2, 0.8, s * 0.3, s * 0.45, 0.07, { white: 0.9 });
        this.sparks(x, y, z, 4, c, 3, 4, { ...back, spread: 1 });
        break;
      case "dust":
        this.puff(x, y, z, CELL.puff, rgbOf("#a39a8e"), 1, 0.5, s * 0.15, s * 0.9, 0.55, { solid: true, vx: -dx * this.u(0.5), vy: this.u(0.3), vz: -dz * this.u(0.5), drag: 2.5 });
        if (look.bright > 1) {
          this.puff(x, y, z, CELL.flare, rgbOf("#ffd9a0"), 2.2, 0.8, s * 0.2, s * 0.25, 0.05, { white: 0.9 });
          this.sparks(x, y, z, 3, hotSpark, 3, 5, { ...back, spread: 0.8, life: 0.25 });
        }
        break;
      case "shards":
        this.sparks(x, y, z, 8, rgbOf("#d8dde3"), 1.2, 4, { ...back, spread: 1, life: 0.5, cell: CELL.shard, width: 0.03, solid: true });
        this.puff(x, y, z, CELL.puff, rgbOf("#a39a8e"), 1, 0.4, s * 0.15, s * 0.8, 0.5, { solid: true, drag: 2.5 });
        break;
    }
  }

  // A blast (a grenade's, a rocket's): `radius` in the scene's units, `type` its damage
  explosion(x: number, y: number, z: number, radius: number, type = "kinetic") {
    const r = radius * this.unit;
    const t = type.toLowerCase();
    const cold = t === "cold", shock = t === "lightning" || t === "ion", gas = t === "acid" || t === "poison", sonic = t === "sonic";
    const fire = rgbOf(cold ? "#bfeaff" : shock ? "#b9a8ff" : gas ? "#9be22d" : sonic ? "#f2e6c8" : "#ff8a2a");
    this.puff(x, y, z, CELL.glow, rgbOf(cold ? "#eaf8ff" : "#ffd9a0"), 4, 1, r * 0.6, r * 1.6, 0.14, { white: 0.9 });
    this.puff(x, y + this.u(0.05), z, CELL.ring, fire, 2, 0.7, r * 0.2, r * 2.1, 0.32, { mode: 2, ax: 0, ay: 1, az: 0 });
    this.puff(x, y, z, CELL.ring, fire, 1.6, 0.5, r * 0.2, r * 1.6, 0.24);
    if (!sonic) for (let i = 0; i < 6; i++) {
      const a = rand() * TAU, d = rand() * r * 0.35;
      this.puff(x + this.u(Math.cos(a) * d), y + this.u(rand() * r * 0.3), z + this.u(Math.sin(a) * d), gas ? CELL.puff : CELL.flame, fire, gas ? 1.6 : 2.6, 1, r * 0.35, r * (0.8 + rand() * 0.4), 0.35 + rand() * 0.3, { white: gas ? 0.2 : 0.75, vy: this.u(1.5), rot: (rand() - 0.5) * 0.8 });
    }
    if (shock) for (let i = 0; i < 5; i++) this.puff(x, y, z, i % 2 ? CELL.arcA : CELL.arcB, fire, 2.8, 1, r * 0.5, r * 0.9, 0.1 + i * 0.05, { white: 0.9, spin: (rand() - 0.5) * 30 });
    if (sonic) for (let i = 0; i < 3; i++) this.puff(x, y, z, CELL.ring, fire, 1.6, 0.8, r * 0.1, r * (1.2 + i * 0.5), 0.3 + i * 0.12);
    this.sparks(x, y, z, cold ? 14 : 18, cold ? rgbOf("#e6f8ff") : rgbOf("#ffc070"), cold ? 2 : 3, 9 + r * 2, { dx: 0, dy: 0.8, dz: 0, spread: 1, life: 0.7, width: 0.02, cell: cold ? CELL.shard : CELL.spark });
    // (pieces flung out, dark against the fire)
    if (!gas && !sonic) this.sparks(x, y, z, 6, rgbOf("#2f2a26"), 1, 7 + r, { dx: 0, dy: 1, dz: 0, spread: 1, life: 1.1, width: 0.05, cell: CELL.dot, solid: true });
    const smoke = rgbOf(gas ? "#6f8f4a" : cold ? "#e8f2f8" : "#3d3833");
    for (let i = 0; i < (gas ? 7 : 5); i++) {
      const a = rand() * TAU, d = rand() * r * 0.4;
      this.puff(x + this.u(Math.cos(a) * d), y + this.u(r * 0.2), z + this.u(Math.sin(a) * d), CELL.smoke, smoke, 1, gas ? 0.4 : 0.55, r * 0.5, r * (1.6 + rand() * 0.8), (gas ? 2.6 : 1.7) + rand() * 0.8, { solid: true, vy: this.u(gas ? 0.3 : 1.2), vx: this.u(Math.cos(a) * 0.6), vz: this.u(Math.sin(a) * 0.6), drag: 0.8, spin: (rand() - 0.5) * 1.5 });
    }
  }

  // A power cast (interiors/weapons.ts powerElementOf): arcs, a jet of flame or frost, waves, a drain, a glow that mends, a shield, a scan or a
  // hologram, from the caster's hand to what it is cast on; `radius` (scene units) the ground it takes in; a tech power comes out of a projector
  // on the wrist, or a drone that flies there
  power(el: PowerElement, from: V3, to: V3, o: { radius?: number; gadget?: "drone" | "projector" } = {}) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const self = len < 0.3;
    const seconds = el === "lightning" || el === "ion" ? 0.55 : el === "energy" ? 0.4 : 0.8;
    this.casts.push({ el, from, to, radius: (o.radius ?? 0) * this.unit, gadget: o.gadget, t: 0, dur: seconds, next: 0, self, seed: rand() * 100 });
    if (this.casts.length > 12) this.casts.shift();
    // (what has a ground of its own strikes it as a blast does)
    if (!self && o.radius && (el === "fire" || el === "cold" || el === "acid" || el === "sonic")) this.explosion(to[0], to[1], to[2], o.radius * 0.7, el);
  }
  // One frame of a cast: what is drawn while it lasts, and what it lets go
  private casting(s: Cast, dt: number) {
    s.t += dt;
    const k = Math.min(1, s.t / s.dur);
    const c = rgbOf(POWER_HEX[s.el]);
    const [fx, fy, fz] = s.from, [tx, ty, tz] = s.to;
    const d = Math.hypot(tx - fx, ty - fy, tz - fz) || 1e-6;
    const [dx, dy, dz] = s.self ? [0, 1, 0] : [(tx - fx) / d, (ty - fy) / d, (tz - fz) / d];
    const far = d * this.unit;
    const wide = Math.max(0.5, s.radius);
    const at = (q: number): V3 => [fx + (tx - fx) * q, fy + (ty - fy) * q, fz + (tz - fz) * q];
    const disc = (p: V3, w0: number, w1: number, life: number, a: number, axis: V3 = [0, 1, 0], o: Partial<Particle> = {}) =>
      this.puff(p[0], p[1], p[2], CELL.ring, c, 2, a, w0, w1, life, { mode: 2, ax: axis[0], ay: axis[1], az: axis[2], white: 0.3, ...o });
    if (s.gadget) this.gadget(s, k, at, c);
    // (every so often, not every frame: the same at any frame rate)
    const beats = (every: number) => { let n = 0; while (s.next <= s.t && n < 6) { s.next += every; n++; } return n; };
    if (s.el === "lightning" || s.el === "ion") {
      if (s.self) { for (let n = beats(0.05); n > 0; n--) this.puff(tx, ty, tz, rand() < 0.5 ? CELL.arcA : CELL.arcB, c, 2.6, 0.9, 0.5, 0.8, 0.1, { white: 0.8 }); return; }
      this.arc(s.from, s.to, POWER_HEX[s.el], s.el === "ion" ? 0.03 : 0.045, s.seed, s.el === "ion" ? 2 : 3);
      for (let n = beats(0.07); n > 0; n--) this.sparks(tx, ty, tz, 4, c, 3, 4, { spread: 1, life: 0.3 });
      return;
    }
    for (let n = beats(s.el === "energy" ? 0.2 : s.el === "fire" || s.el === "cold" || s.el === "acid" || s.el === "dark" ? 0.025 : 0.13); n > 0; n--) {
      switch (s.el) {
        case "energy":
          if (s.self) disc(s.to, 0.2, 0.9, 0.35, 0.7);
          else { this.trail(s.from, s.to, 0.05, CELL.beam, c, 3, 1, 0.22, 0.8); this.trail(s.from, s.to, 0.16, CELL.beam, c, 1.2, 0.5, 0.3, 0.1); this.sparks(tx, ty, tz, 6, c, 3, 5, { life: 0.35 }); }
          break;
        case "fire": case "cold": case "acid": {
          if (k > 0.75) break;
          const life = s.self ? 0.5 : Math.max(0.2, Math.min(0.6, far / 12));
          const speed = s.self ? 0.5 : d / life;
          const spread = (s.self ? 0.4 : 0.14) * speed;
          const j = () => (rand() - 0.5) * 2 * spread;
          const flame = s.el === "fire", frost = s.el === "cold";
          this.puff(fx, fy, fz, flame ? CELL.flame : frost ? CELL.shard : CELL.puff, c, flame ? 2.4 : 1.5, 0.9, 0.07, frost ? 0.16 : 0.42, life, { vx: dx * speed + j(), vy: dy * speed + j() * 0.6, vz: dz * speed + j(), white: flame ? 0.4 : 0.2, spin: j() });
          if (rand() < 0.35) this.puff(fx, fy, fz, CELL.smoke, rgbOf(flame ? "#3d3833" : frost ? "#e8f2f8" : "#6f8f4a"), 1, 0.3, 0.1, 0.6, life * 1.6, { solid: true, vx: dx * speed * 0.8 + j(), vy: dy * speed * 0.8 + this.u(0.4), vz: dz * speed * 0.8 + j() });
          break;
        }
        case "dark": {
          // (drawn out of the one it is cast on, back to the hand)
          const p = at(s.self ? 1 : 0.95), life = 0.55;
          const j = () => (rand() - 0.5) * this.u(0.8);
          this.puff(p[0] + j(), p[1] + j(), p[2] + j(), rand() < 0.4 ? CELL.ragged : CELL.haze, c, 1.6, 0.8, 0.22, 0.06, life, s.self ? { vy: this.u(0.8) } : { vx: -dx * d / life, vy: -dy * d / life, vz: -dz * d / life });
          break;
        }
        case "sonic": case "push": case "force": case "pull": case "kinetic": {
          if (k > 0.6) break;
          const life = Math.max(0.25, Math.min(0.5, far / 14));
          if (s.self) disc(s.to, 0.2, wide * 2, 0.5, 0.7);
          else if (s.el === "pull") disc(s.to, 0.9, 0.2, life, 0.8, [dx, dy, dz], { vx: (-dx * d) / life, vy: (-dy * d) / life, vz: (-dz * d) / life });
          else { this.puff(fx, fy, fz, CELL.haze, c, 0.8, 0.45, 0.2, 0.9, life, { vx: (dx * d) / life, vy: (dy * d) / life, vz: (dz * d) / life }); disc(s.from, 0.15, s.el === "force" ? 0.5 : 1, life, 0.8, [dx, dy, dz], { vx: (dx * d) / life, vy: (dy * d) / life, vz: (dz * d) / life }); }
          if (s.el === "kinetic") this.sparks(fx, fy, fz, 4, rgbOf("#8b8378"), 1, far * 2, { dx: dx * 5, dy: dy * 5, dz: dz * 5, spread: 0.6, life: 0.5, width: 0.04, cell: CELL.shard, solid: true });
          break;
        }
        case "mind":
          disc([tx, ty + this.u(0.75), tz], 0.55, 0.12, 0.45, 0.8);
          this.puff(tx, ty + this.u(0.7), tz, CELL.haze, c, 1, 0.4, 0.3, 0.6, 0.5);
          break;
        case "heal":
          disc([tx, ty - this.u(1), tz], 0.3, wide * 1.1, 0.7, 0.6, [0, 1, 0], { vy: this.u(1.6) });
          for (let i = 0; i < 4; i++) { const a = rand() * TAU, r = this.u(0.35 + rand() * 0.25); this.puff(tx + Math.cos(a) * r, ty - this.u(0.9), tz + Math.sin(a) * r, CELL.dot, c, 2.4, 1, 0.05, 0.02, 0.9, { vy: this.u(1.4 + rand() * 0.8), white: 0.5 }); }
          break;
        case "shield":
          this.puff(tx, ty, tz, CELL.ring, c, 1.8, 0.55, 1.0, 1.15, 0.4, { white: 0.2 });
          disc([tx, ty - this.u(1) + this.u(2) * k, tz], 0.75, 0.8, 0.35, 0.7);
          break;
        case "scan":
          disc([tx, ty + this.u(Math.cos(k * TAU)), tz], 0.6, 0.62, 0.22, 0.9);
          break;
        case "holo":
          disc([tx, ty - this.u(1), tz], 0.5, 0.55, 0.3, 0.8, [0, 1, 0], { flick: 0.5 });
          this.puff(tx, ty, tz, CELL.beam, c, 1.1, 0.45, 0.5, 0.5, 0.2, { mode: 1, ax: 0, ay: 1, az: 0, l0: this.u(1), l1: this.u(1), rot: 0, flick: 0.6 });
          break;
      }
    }
  }
  // The gadget of a tech power: the wrist's projector (a small turning hologram over the hand, its light down to it), or a drone (its lamp, its
  // rotor's shimmer) on its way to the one it is sent to
  private gadget(s: Cast, k: number, at: (q: number) => V3, c: V3) {
    const A = this.add, u = (m: number) => this.u(m);
    const lamp = rgbOf("#ffc46b");
    if (s.gadget === "drone") {
      const q = s.self ? 1 : Math.min(1, k * 1.6);
      const [x, y0, z] = at(q);
      const y = y0 + u(0.9 * Math.sin(q * Math.PI * 0.5) + 0.05 * Math.sin(this.clock * 9));
      for (let i = 0; i < 4; i++) { const a = i * (TAU / 4) + this.clock * 2; A.push(x + Math.cos(a) * u(0.15), y + u(0.03), z + Math.sin(a) * u(0.15), 2, 0, 1, 0, u(0.08), u(0.08), this.clock * 30, CELL.ring, 0.2, 0.7, 0.85, 1, 0.7); }
      this.solid.push(x, y, z, 0, 0, 0, 0, u(0.11), u(0.11), 0, CELL.dot, 0, 0.16, 0.18, 0.21, 1);
      A.push(x, y - u(0.03), z, 0, 0, 0, 0, u(0.05), u(0.05), 0, CELL.glow, 0.7, c[0] * 3, c[1] * 3, c[2] * 3, 1);
      if (q >= 1) { const [tx, ty, tz] = s.to; const dl = Math.hypot(tx - x, ty - y, tz - z) || 1e-6; A.push((x + tx) / 2, (y + ty) / 2, (z + tz) / 2, 1, (tx - x) / dl, (ty - y) / dl, (tz - z) / dl, u(0.1), dl / 2, 0, CELL.beam, 0.2, c[0], c[1], c[2], 0.6); }
      return;
    }
    const [x, y0, z] = s.from;
    const y = y0 + u(0.22), a = 0.8 * Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.4 * (0.85 + 0.15 * rand());
    A.push(x, y, z, 2, 0, 1, 0, u(0.16), u(0.16), this.clock * 2, CELL.ring, 0.2, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, a);
    A.push(x, y + u(0.06), z, 2, Math.sin(this.clock * 3), 0.4, Math.cos(this.clock * 3), u(0.1), u(0.1), 0, CELL.ring, 0.2, lamp[0] * 1.6, lamp[1] * 1.6, lamp[2] * 1.6, a);
    A.push(x, y - u(0.09), z, 1, 0, 1, 0, u(0.07), u(0.1), 0, CELL.beam, 0.1, c[0], c[1], c[2], a * 0.5);
  }

  // A shot drawn over its flight from `from` to `to` (scene units), at `speed` metres a second (at most `most` seconds), striking at the end if
  // it hit; a muzzle flash where it left. `follow`: where the end has got to, asked each frame (the thing struck moving on)
  tracer(look: ShotLook, from: V3, to: V3, hex: string, o: { hit?: boolean; speed?: number; most?: number; scale?: number; flash?: boolean; follow?: () => V3 } = {}) {
    const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * this.unit;
    const dur = Math.min(o.most ?? 0.3, Math.max(0.04, d / (o.speed ?? 400)));
    this.flights.push({ look, hex, from, to, t: 0, dur, hit: !!o.hit, scale: o.scale ?? 1, id: this.flightId--, follow: o.follow });
    if (o.flash !== false && d > 0) this.flash(look, from[0], from[1], from[2], (to[0] - from[0]) / (d / this.unit), (to[1] - from[1]) / (d / this.unit), (to[2] - from[2]) / (d / this.unit), hex, o.scale ?? 1);
    if (this.flights.length > 160) this.flights.shift();
  }

  // ---- An arc of energy between two points, drawn this frame (a podracer's binder between its engines): `strands` jagged lines held at
  // both ends, widest in the middle, a new shape every few frames, each a white core in its glow, and a glow at each end; `width` in metres
  arc(a: V3, b: V3, hex: string, width: number, seed = 0, strands = 2) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
    const len = Math.hypot(ex, ey, ez);
    if (len < 1e-4) return;
    const dx = ex / len, dy = ey / len, dz = ez / len;
    let px = -dz, py = 0, pz = dx;
    const pl = Math.hypot(px, pz);
    if (pl < 1e-3) { px = 1; pz = 0; } else { px /= pl; pz /= pl; }
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
    const c = rgbOf(hex);
    const W = this.u(width);
    const n = Math.max(4, Math.min(18, Math.round((len * this.unit) / 0.5)));
    const A = this.add;
    for (let s = 0; s < strands; s++) {
      const r = prngFor(seed + s * 7.31 + Math.floor(this.clock * 20 + s * 0.5));
      const k0 = s ? 0.6 : 1;
      let ax = a[0], ay = a[1], az = a[2];
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        const sway = Math.sin(k * Math.PI) * W * 2.6;
        const j = i === n ? 0 : sway * (r() - 0.5) * 2, j2 = i === n ? 0 : sway * (r() - 0.5) * 2;
        const bx = a[0] + ex * k + px * j + qx * j2, by = a[1] + ey * k + py * j + qy * j2, bz = a[2] + ez * k + pz * j + qz * j2;
        const sx = bx - ax, sy = by - ay, sz = bz - az;
        const sl = Math.hypot(sx, sy, sz) || 1e-6;
        A.push((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1, sx / sl, sy / sl, sz / sl, W * 3.2 * k0, sl / 2 + W, 0, CELL.beam, 0.15, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0.55 * k0);
        A.push((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1, sx / sl, sy / sl, sz / sl, W * k0, sl / 2 + W * 0.5, 0, CELL.beam, 0.9, c[0] * 2, c[1] * 2, c[2] * 2, k0);
        ax = bx;
        ay = by;
        az = bz;
      }
    }
    for (const e of [a, b]) A.push(e[0], e[1], e[2], 0, 0, 0, 0, W * 7, W * 7, 0, CELL.glow, 0.6, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 0.8 + 0.2 * rand());
  }

  // ---- A shot in flight, drawn this frame: at (x, y, z) going along (vx, vy, vz) (scene units a second); `id` follows it from frame to frame
  // (its trail, the spread of its pellets, the smoke it lets out), `hex` its colour, `scale` over its size
  bolt(look: ShotLook, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: string, scale = 1) {
    const speed = Math.hypot(vx, vy, vz) || 1;
    const dx = vx / speed, dy = vy / speed, dz = vz / speed;
    const c = rgbOf(hex);
    let tr = this.tracks.get(id);
    if (!tr) {
      tr = { look, r: c[0], g: c[1], b: c[2], x0: x, y0: y, z0: z, x, y, z, dx, dy, dz, m: scale, seen: this.frame, emitted: 0, seed: rand() * 100 };
      this.tracks.set(id, tr);
    }
    Object.assign(tr, { look, r: c[0], g: c[1], b: c[2], x, y, z, dx, dy, dz, m: scale, seen: this.frame });
    this.drawBolt(tr, c);
  }

  private drawBolt(tr: Track, c: V3) {
    const { look, x, y, z, dx, dy, dz, m } = tr;
    const A = this.add;
    const L = this.u(look.length * m);
    const W = this.u(look.width * m);
    const br = look.bright;
    const core = rgbOf(look.core);
    const t = this.clock;
    // the streak and its glow, the head at (x, y, z)
    const streak = (cell: number, length: number, width: number, halo: number, alpha: number, white = 0.7) => {
      const mx = x - dx * length * 0.45, my = y - dy * length * 0.45, mz = z - dz * length * 0.45;
      A.push(mx, my, mz, 1, dx, dy, dz, width * halo, length * 0.62, 0, cell === CELL.ragged ? CELL.ragged : CELL.streak, 0.2, c[0] * br * 0.45, c[1] * br * 0.45, c[2] * br * 0.45, 0.85 * alpha);
      A.push(mx, my, mz, 1, dx, dy, dz, width, length * 0.5, 0, cell, white, core[0] * 0.3 + c[0] * 0.7 * br, core[1] * 0.3 + c[1] * 0.7 * br, core[2] * 0.3 + c[2] * 0.7 * br, alpha);
    };
    const head = (size: number, k: number, alpha: number) => A.push(x, y, z, 0, 0, 0, 0, size, size, 0, CELL.glow, 0.5, c[0] * k, c[1] * k, c[2] * k, alpha);
    // the way across the shot, for what spins round it or is spread about it
    let px = -dz, py = 0, pz = dx;
    const pl = Math.hypot(px, pz);
    if (pl < 1e-3) { px = 1; py = 0; pz = 0; } else { px /= pl; pz /= pl; }
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
    switch (look.family) {
      case "blaster":
      case "heavy":
      case "repeater":
      case "quarrel":
      case "energyArrow":
      case "blade":
      case "stealth":
      case "disruptor":
      case "sniper":
      case "rail": {
        const stealth = look.family === "stealth" ? 0.3 : 1;
        if (look.family === "blade") {
          // a thrown blade: its length turning end over end about the line it flies
          const a = t * 26;
          const bx = dx * Math.cos(a) + qx * Math.sin(a), by = dy * Math.cos(a) + qy * Math.sin(a), bz = dz * Math.cos(a) + qz * Math.sin(a);
          A.push(x, y, z, 1, bx, by, bz, W * look.halo, L * 0.55, 0, CELL.streak, 0.2, c[0] * br * 0.5, c[1] * br * 0.5, c[2] * br * 0.5, 0.9);
          A.push(x, y, z, 1, bx, by, bz, W, L * 0.5, 0, CELL.streak, 0.9, c[0] * br, c[1] * br, c[2] * br, 1);
          break;
        }
        streak(look.family === "disruptor" ? CELL.ragged : look.family === "energyArrow" ? CELL.dart : CELL.streak, L, W, look.halo, stealth, look.family === "energyArrow" ? 0.8 : 0.7);
        if (look.family !== "stealth") head(W * look.halo * 0.9, br * 0.4, 0.55);
        if (look.family === "heavy") {
          const hx = x - dx * L * 1.2, hy = y - dy * L * 1.2, hz = z - dz * L * 1.2;
          A.push(hx, hy, hz, 1, dx, dy, dz, W * look.halo * 1.5, L * 1.1, 0, CELL.streak, 0, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.3);
        }
        if (look.family === "quarrel") {
          // a bowcaster's quarrel: two sparks winding round it
          for (let i = 0; i < 2; i++) {
            const a = t * 34 + i * Math.PI;
            const r = W * 1.8;
            const ox = (px * Math.cos(a) + qx * Math.sin(a)) * r, oy = (py * Math.cos(a) + qy * Math.sin(a)) * r, oz = (pz * Math.cos(a) + qz * Math.sin(a)) * r;
            A.push(x - dx * L * 0.3 + ox, y - dy * L * 0.3 + oy, z - dz * L * 0.3 + oz, 0, 0, 0, 0, W * 1.6, W * 1.6, 0, CELL.dot, 0.8, 3, 2.4, 1.2, 1);
          }
        }
        if (look.family === "disruptor" && this.clock - tr.emitted > 0.02) this.mote(tr, c, 0.3);
        if (look.family === "sniper" || look.family === "rail" || look.family === "energyArrow") {
          // the air it went through, ionised: a faint line back to where it was fired from
          const ex = x - dx * L, ey = y - dy * L, ez = z - dz * L;
          const len = Math.hypot(ex - tr.x0, ey - tr.y0, ez - tr.z0);
          if (len > W) A.push((ex + tr.x0) / 2, (ey + tr.y0) / 2, (ez + tr.z0) / 2, 1, dx, dy, dz, W * 1.6, len / 2, 0, CELL.beam, 0.2, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, look.family === "rail" ? 0.5 : 0.3);
          if (look.family === "rail") this.helix(tr, c, x, y, z, px, py, pz, qx, qy, qz, false);
        }
        break;
      }
      case "ion": {
        streak(CELL.streak, L, W, look.halo, 1, 0.8);
        head(W * look.halo, br * 0.5, 0.7);
        // the crackle round its head, a new shape each frame
        for (let i = 0; i < 2; i++) A.push(x - dx * L * 0.3 * i, y - dy * L * 0.3 * i, z - dz * L * 0.3 * i, 0, 0, 0, 0, W * 4, W * 4, rand() * TAU, rand() < 0.5 ? CELL.arcA : CELL.arcB, 0.8, c[0] * 2.4, c[1] * 2.4, c[2] * 2.4, 0.8 + 0.2 * rand());
        break;
      }
      case "beam": {
        // a beam from the muzzle to the head, the head a bright point
        const len = Math.hypot(x - tr.x0, y - tr.y0, z - tr.z0);
        if (len > 1e-3) {
          A.push((x + tr.x0) / 2, (y + tr.y0) / 2, (z + tr.z0) / 2, 1, dx, dy, dz, W * look.halo, len / 2, 0, CELL.beam, 0.2, c[0] * br * 0.4, c[1] * br * 0.4, c[2] * br * 0.4, 0.8);
          A.push((x + tr.x0) / 2, (y + tr.y0) / 2, (z + tr.z0) / 2, 1, dx, dy, dz, W, len / 2, 0, CELL.beam, 0.85, c[0] * br, c[1] * br, c[2] * br, 1);
        }
        head(W * look.halo * 1.4, br * 0.6, 0.9);
        break;
      }
      case "scatter":
      case "pellets": {
        // pellets in a cone that opens as they go
        const gone = Math.hypot(x - tr.x0, y - tr.y0, z - tr.z0);
        for (let i = 0; i < look.count; i++) {
          const a = i * 2.39996 + tr.seed;
          const r = look.spread * gone * Math.sqrt((i + 0.5) / look.count);
          const ox = (px * Math.cos(a) + qx * Math.sin(a)) * r, oy = (py * Math.cos(a) + qy * Math.sin(a)) * r, oz = (pz * Math.cos(a) + qz * Math.sin(a)) * r;
          const k = look.family === "pellets" ? core : c;
          A.push(x + ox - dx * L * 0.45, y + oy - dy * L * 0.45, z + oz - dz * L * 0.45, 1, dx, dy, dz, W * look.halo, L * 0.55, 0, CELL.streak, 0.2, c[0] * br * 0.4, c[1] * br * 0.4, c[2] * br * 0.4, 0.7);
          A.push(x + ox - dx * L * 0.45, y + oy - dy * L * 0.45, z + oz - dz * L * 0.45, 1, dx, dy, dz, W, L * 0.5, 0, CELL.streak, 0.8, k[0] * br, k[1] * br, k[2] * br, 1);
        }
        break;
      }
      case "slug":
      case "shatter":
      case "needle": {
        // a tracer: thin and short, little glow
        const k = look.family === "slug" ? br : 1;
        A.push(x - dx * L * 0.45, y - dy * L * 0.45, z - dz * L * 0.45, 1, dx, dy, dz, W * look.halo, L * 0.55, 0, CELL.streak, 0.2, c[0] * k * 0.5, c[1] * k * 0.5, c[2] * k * 0.5, look.family === "slug" ? 0.6 : 0.35);
        A.push(x - dx * L * 0.45, y - dy * L * 0.45, z - dz * L * 0.45, 1, dx, dy, dz, W, L * 0.5, 0, CELL.streak, 0.9, core[0] * k, core[1] * k, core[2] * k, look.family === "shatter" ? 0.45 : 0.95);
        break;
      }
      case "arrow":
      case "spine":
      case "harpoon": {
        // a solid thing, drawn without light
        this.solid.push(x - dx * L * 0.5, y - dy * L * 0.5, z - dz * L * 0.5, 1, dx, dy, dz, W * 2.8, L * 0.5, 0, CELL.dart, 0, core[0], core[1], core[2], 1);
        break;
      }
      case "bomb": {
        // a dark round body, its light blinking
        this.solid.push(x, y, z, 0, 0, 0, 0, W * 1.1, W * 1.1, 0, CELL.dot, 0, core[0], core[1], core[2], 1);
        A.push(x + px * W * 0.25, y + W * 0.3, z + pz * W * 0.25, 0, 0, 0, 0, W * 0.5, W * 0.5, 0, CELL.dot, 0.8, c[0] * 3, c[1] * 3, c[2] * 3, Math.sin(t * 18) > 0 ? 1 : 0.15);
        break;
      }
      case "rocket":
      case "torpedo": {
        if (look.family === "rocket") {
          // the body, and the flame from its tail
          this.solid.push(x - dx * L * 0.5, y - dy * L * 0.5, z - dz * L * 0.5, 1, dx, dy, dz, W * 2.2, L * 0.5, 0, CELL.dart, 0, 0.32, 0.33, 0.35, 1);
          const fx = x - dx * L * 1.25, fy = y - dy * L * 1.25, fz = z - dz * L * 1.25;
          A.push(fx, fy, fz, 1, -dx, -dy, -dz, W * 2.2, L * 0.75 * (0.8 + 0.4 * rand()), 0, CELL.flame, 0.75, c[0] * 2.8, c[1] * 2.8, c[2] * 2.8, 1);
          A.push(x - dx * L, y - dy * L, z - dz * L, 0, 0, 0, 0, W * 3, W * 3, 0, CELL.glow, 0.6, c[0] * 2, c[1] * 2, c[2] * 2, 0.8);
        } else {
          // a torpedo: a ball of light, its flare turning
          head(W * 2.2, br * 0.8, 1);
          A.push(x, y, z, 0, 0, 0, 0, W * 1.1, W * 1.1, t * 3, CELL.flare, 0.9, c[0] * br, c[1] * br, c[2] * br, 1);
          A.push(x, y, z, 0, 0, 0, 0, W * 0.6, W * 0.6, 0, CELL.glow, 0.95, core[0] * br, core[1] * br, core[2] * br, 1);
        }
        this.smokeTrail(tr, look.family === "rocket" ? 0.22 : 0.4);
        break;
      }
      case "fire": {
        // a ball of fire, turning, embers and smoke behind
        A.push(x, y, z, 0, 0, 0, 0, W * 2.4, W * 2.4, 0, CELL.glow, 0.4, c[0] * br * 0.6, c[1] * br * 0.6, c[2] * br * 0.6, 0.8);
        for (let i = 0; i < 2; i++) A.push(x, y, z, 0, 0, 0, 0, W * 1.5, W * 1.5, t * (i ? 5 : -7) + tr.seed, i ? CELL.puff : CELL.flame, 0.75, c[0] * br, c[1] * br, c[2] * br, 1);
        A.push(x, y, z, 0, 0, 0, 0, W * 0.7, W * 0.7, 0, CELL.glow, 0.95, core[0] * br, core[1] * br, core[2] * br, 1);
        this.smokeTrail(tr, 0.12);
        break;
      }
      case "cryo": {
        streak(CELL.streak, L, W, look.halo, 1, 0.85);
        head(W * look.halo, br * 0.5, 0.7);
        if (this.clock - tr.emitted > 0.025) {
          tr.emitted = this.clock;
          const p = this.puff(x - dx * L * 0.5, y - dy * L * 0.5, z - dz * L * 0.5, CELL.shard, rgbOf("#e6f8ff"), 1.8, 1, look.width * m * 1.2, look.width * m * 0.4, 0.4, { white: 0.6, spin: (rand() - 0.5) * 10 });
          p.vx = this.u((rand() - 0.5) * 0.8);
          p.vy = this.u((rand() - 0.5) * 0.8);
          p.vz = this.u((rand() - 0.5) * 0.8);
        }
        break;
      }
      case "lightning": {
        // a jagged arc from behind the head (no more than five metres of it) to the head, a new shape every few frames
        const back = Math.min(Math.hypot(x - tr.x0, y - tr.y0, z - tr.z0), this.u(5 * m));
        const n = Math.max(3, Math.min(12, Math.round((back * this.unit) / 0.45)));
        const r = prngFor(tr.seed + Math.floor(t * 30));
        let ax = x - dx * back, ay = y - dy * back, az = z - dz * back;
        for (let i = 1; i <= n; i++) {
          const k = i / n;
          const j = i === n ? 0 : this.u(0.18 * m) * (r() - 0.5) * 2;
          const j2 = i === n ? 0 : this.u(0.18 * m) * (r() - 0.5) * 2;
          const bx = x - dx * back * (1 - k) + px * j + qx * j2, by = y - dy * back * (1 - k) + py * j + qy * j2, bz = z - dz * back * (1 - k) + pz * j + qz * j2;
          const sx = bx - ax, sy = by - ay, sz = bz - az;
          const sl = Math.hypot(sx, sy, sz) || 1e-6;
          A.push((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1, sx / sl, sy / sl, sz / sl, W * look.halo, sl / 2 + W, 0, CELL.beam, 0.2, c[0] * br * 0.4, c[1] * br * 0.4, c[2] * br * 0.4, 0.7);
          A.push((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1, sx / sl, sy / sl, sz / sl, W, sl / 2 + W * 0.5, 0, CELL.beam, 0.9, c[0] * br, c[1] * br, c[2] * br, 1);
          ax = bx;
          ay = by;
          az = bz;
        }
        head(W * look.halo * 1.5, br * 0.6, 0.9);
        break;
      }
      case "sonic": {
        // rings going out along it, wider behind
        for (let i = 0; i < 3; i++) {
          const back = this.u(0.35 * m) * i;
          const k = 1 + i * 0.45;
          A.push(x - dx * back, y - dy * back, z - dz * back, 2, dx, dy, dz, W * k, W * k, 0, CELL.ring, 0.4, c[0] * br, c[1] * br, c[2] * br, 0.9 - i * 0.25);
        }
        A.push(x, y, z, 0, 0, 0, 0, W * 1.4, W * 1.4, 0, CELL.haze, 0, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 0.4);
        break;
      }
      case "radiation": {
        // a pulsing orb, motes falling from it
        const pulse = 0.8 + 0.3 * Math.sin(t * 22 + tr.seed);
        A.push(x, y, z, 0, 0, 0, 0, W * 2.4 * pulse, W * 2.4 * pulse, 0, CELL.glow, 0.3, c[0] * br * 0.6, c[1] * br * 0.6, c[2] * br * 0.6, 0.85);
        A.push(x, y, z, 0, 0, 0, 0, W * 0.9, W * 0.9, t * 4, CELL.flare, 0.8, c[0] * br, c[1] * br, c[2] * br, 1);
        if (this.clock - tr.emitted > 0.03) this.mote(tr, c, 0.5);
        break;
      }
      case "glob": {
        // a glob of something: a lump, shining wet, dripping
        A.push(x, y, z, 0, 0, 0, 0, W * 1.6, W * 1.6, tr.seed, CELL.puff, 0.5, c[0] * br, c[1] * br, c[2] * br, 1);
        A.push(x, y, z, 0, 0, 0, 0, W * 0.6, W * 0.6, 0, CELL.glow, 0.8, core[0] * br, core[1] * br, core[2] * br, 0.8);
        if (this.clock - tr.emitted > 0.05) {
          tr.emitted = this.clock;
          const p = this.puff(x, y, z, CELL.dot, c, br, 1, look.width * m * 0.3, look.width * m * 0.15, 0.35);
          p.grav = this.u(9.8);
          p.vx = this.u((rand() - 0.5) * 0.4);
          p.vz = this.u((rand() - 0.5) * 0.4);
        }
        break;
      }
    }
  }
  // A mote let out by a shot (a disruptor's, a radiation weapon's), drifting
  private mote(tr: Track, c: V3, life: number) {
    tr.emitted = this.clock;
    const p = this.puff(tr.x + this.u((rand() - 0.5) * 0.1), tr.y + this.u((rand() - 0.5) * 0.1), tr.z + this.u((rand() - 0.5) * 0.1), CELL.dot, c, 2.4, 1, tr.look.width * tr.m * 0.6, tr.look.width * tr.m * 0.2, life * (0.6 + rand() * 0.8), { white: 0.5, flick: 0.4 });
    p.vx = this.u((rand() - 0.5) * 0.6);
    p.vy = this.u((rand() - 0.5) * 0.6 + (tr.look.family === "radiation" ? -0.4 : 0.3));
    p.vz = this.u((rand() - 0.5) * 0.6);
    p.drag = 2;
  }
  // Smoke let out behind a rocket or a fireball every `step` metres it flies (at its size: a ship's missile, drawn many times a hand rocket's,
  // puffs as many times further apart)
  private smokeTrail(tr: Track, step: number) {
    const gone = Math.hypot(tr.x - tr.x0, tr.y - tr.y0, tr.z - tr.z0) * this.unit;
    if (gone - tr.emitted < step * Math.max(1, tr.m)) return;
    tr.emitted = gone;
    const fire = tr.look.family === "fire";
    const life = Math.max(0.3, tr.look.trail) * (0.8 + rand() * 0.4);
    const L = this.u(tr.look.length * tr.m);
    const sx = tr.x - tr.dx * L * 1.6, sy = tr.y - tr.dy * L * 1.6, sz = tr.z - tr.dz * L * 1.6;
    this.puff(sx, sy, sz, CELL.smoke, rgbOf(fire ? "#4a4440" : "#b8b2aa"), 1, fire ? 0.35 : 0.5, 0.08 * tr.m, (fire ? 0.5 : 0.7) * tr.m, life, { solid: true, vy: this.u(0.25), drag: 1.5, spin: (rand() - 0.5) * 1.5 });
    if (fire || tr.look.family === "torpedo") {
      const c = rgbOf(tr.look.glow);
      const p = this.puff(sx, sy, sz, CELL.dot, c, 2.6, 1, 0.04 * tr.m, 0.01 * tr.m, 0.35 + rand() * 0.3, { white: 0.6 });
      p.vx = this.u((rand() - 0.5) * 1.2);
      p.vy = this.u(rand() * 1.2);
      p.vz = this.u((rand() - 0.5) * 1.2);
      p.grav = this.u(-1);
    }
  }
  // A railgun's trail: dots wound round the line it flew, while it flies (`linger`: left to fade when it is gone)
  private helix(tr: Track, c: V3, x: number, y: number, z: number, px: number, py: number, pz: number, qx: number, qy: number, qz: number, linger: boolean) {
    const len = Math.hypot(x - tr.x0, y - tr.y0, z - tr.z0);
    const step = this.u(0.22 * tr.m);
    const n = Math.min(60, Math.floor(len / step));
    const r = this.u(0.07 * tr.m);
    for (let i = 0; i < n; i++) {
      const d = len - i * step;
      const a = d / step * 0.9 + tr.seed;
      const ox = (px * Math.cos(a) + qx * Math.sin(a)) * r, oy = (py * Math.cos(a) + qy * Math.sin(a)) * r, oz = (pz * Math.cos(a) + qz * Math.sin(a)) * r;
      const hx = x - tr.dx * d + ox, hy = y - tr.dy * d + oy, hz = z - tr.dz * d + oz;
      const fade = 1 - i / (n + 1);
      if (linger) this.puff(hx, hy, hz, CELL.dot, c, 1.6, 0.7 * fade, 0.035 * tr.m, 0.08 * tr.m, tr.look.trail * (0.6 + 0.4 * fade), { white: 0.3 });
      else this.add.push(hx, hy, hz, 0, 0, 0, 0, this.u(0.03 * tr.m), this.u(0.03 * tr.m), 0, CELL.dot, 0.3, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 0.6 * fade);
    }
  }
  // A shot that was in flight last frame and is gone: what it leaves in the air (a sniper's or a railgun's trail, a beam fading)
  private gone(tr: Track) {
    const { look } = tr;
    const c: V3 = [tr.r, tr.g, tr.b];
    if (look.family === "sniper" || look.family === "rail" || look.family === "beam" || look.family === "energyArrow") {
      const w = look.width * tr.m * (look.family === "beam" ? look.halo * 0.5 : 1.6);
      this.trail([tr.x0, tr.y0, tr.z0], [tr.x, tr.y, tr.z], w, CELL.beam, c, look.family === "beam" ? look.bright * 0.6 : 0.7, look.family === "rail" ? 0.6 : 0.4, look.trail);
      if (look.family === "rail") {
        let px = -tr.dz, pz = tr.dx;
        const pl = Math.hypot(px, pz) || 1;
        px /= pl;
        pz /= pl;
        const qx = tr.dy * pz, qy = tr.dz * px - tr.dx * pz, qz = -tr.dy * px;
        this.helix(tr, c, tr.x, tr.y, tr.z, px, 0, pz, qx, qy, qz, true);
      }
    }
  }

  // ---- Each frame: the particles moved on and everything written into the two buffers
  flush(dt: number, camera?: THREE.Camera) {
    this.frame++;
    this.clock = (this.clock + dt) % 1000;
    for (const m of [this.add.mesh, this.solid.mesh]) (m.material as THREE.ShaderMaterial).uniforms.uTime.value = this.clock;
    // shots followed from frame to frame that were not drawn this frame are gone
    for (const [id, tr] of this.tracks) {
      if (tr.seen >= this.frame - 1) continue;
      this.gone(tr);
      this.tracks.delete(id);
    }
    // the shots over their flight
    for (const f of this.flights) {
      f.t += dt;
      if (f.follow) f.to = f.follow();
      const k = Math.min(1, f.t / f.dur);
      const x = f.from[0] + (f.to[0] - f.from[0]) * k, y = f.from[1] + (f.to[1] - f.from[1]) * k, z = f.from[2] + (f.to[2] - f.from[2]) * k;
      const vx = (f.to[0] - f.from[0]) / f.dur, vy = (f.to[1] - f.from[1]) / f.dur, vz = (f.to[2] - f.from[2]) / f.dur;
      if (k < 1) this.bolt(f.look, f.id, x, y, z, vx, vy, vz, f.hex, f.scale);
      else if (f.hit) {
        const sp = Math.hypot(vx, vy, vz) || 1;
        this.impact(f.look, x, y, z, vx / sp, vy / sp, vz / sp, f.hex, f.scale);
      }
    }
    this.flights = this.flights.filter((f) => f.t < f.dur);
    // the powers being cast
    for (const s of this.casts) this.casting(s, dt);
    this.casts = this.casts.filter((s) => s.t < s.dur);
    // the particles
    const smoke: Particle[] = [];
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i];
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.on = false;
        this.free.push(i);
        continue;
      }
      if (p.age < 0) continue;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp - p.grav * dt;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.solid) smoke.push(p);
      else this.draw(p, this.add);
    }
    // (what is solid is drawn back to front, so that nearer smoke covers farther)
    if (camera && smoke.length > 1) {
      const c = camera.position;
      smoke.sort((a, b) => (b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (b.z - c.z) ** 2 - ((a.x - c.x) ** 2 + (a.y - c.y) ** 2 + (a.z - c.z) ** 2));
    }
    for (const p of smoke) this.draw(p, this.solid);
    this.add.flush();
    this.solid.flush();
  }
  private draw(p: Particle, to: Cards) {
    const k = p.age / p.life;
    const ease = 1 - (1 - k) * (1 - k);
    const w = p.w0 + (p.w1 - p.w0) * ease;
    let l = p.l0 + (p.l1 - p.l0) * ease;
    let a = p.a * Math.pow(1 - k, p.fade) * (k < 0.08 && p.solid ? k / 0.08 : 1);
    if (p.flick) a *= 1 - p.flick * rand();
    if (p.beam) {
      const dx = p.x2 - p.x, dy = p.y2 - p.y, dz = p.z2 - p.z;
      const len = Math.hypot(dx, dy, dz) || 1e-6;
      to.push((p.x + p.x2) / 2, (p.y + p.y2) / 2, (p.z + p.z2) / 2, 1, dx / len, dy / len, dz / len, w, len / 2, 0, p.cell, p.white, p.r, p.g, p.b, a);
      return;
    }
    if (p.stretch > 0) {
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      if (sp > 1e-4) {
        l += sp * p.stretch * 0.5;
        to.push(p.x, p.y, p.z, 1, p.vx / sp, p.vy / sp, p.vz / sp, w, l, 0, p.cell, p.white, p.r, p.g, p.b, a);
        return;
      }
    }
    to.push(p.x, p.y, p.z, p.mode, p.ax, p.ay, p.az, w, p.mode === 0 ? w : l, p.rot, p.cell, p.white, p.r, p.g, p.b, a);
  }
}
const prngFor = (seed: number) => prng(Math.floor(seed * 9973) >>> 0);

// A scene's field, made once (and let go with the scene)
export function useFx(unit = 1): FxField {
  const field = useMemo(() => new FxField(unit), [unit]);
  useEffect(() => () => field.dispose(), [field]);
  return field;
}
// Draws a field: its particles moved on and its cards written each frame
export function FxLayer({ field }: { field: FxField }) {
  useFrame((state, delta) => field.flush(Math.min(delta, 0.1), state.camera));
  return <primitive object={field.root} />;
}

// ---- Engine exhaust ------------------------------------------------------------------------------------------------------------------
// A nozzle in the frame of its craft: where its mouth is, the way the exhaust leaves it (a unit vector; aft is -x for a ship and a pod, -z
// for a speeder), its radius and how long its plume is at full power (both in the craft's own units)
export interface Nozzle { at: V3; dir: V3; r: number; len?: number }
// ion: a ship's drive (long, smooth, pulsing); pod: a podracer's afterburner (shock diamonds); repulsor: a speeder's (short, soft); turbine: a
// jet's (licking, flickering); fire: an engine that burns; band: a lit engine band's (its nozzles side by side, their plumes one broad sheet)
export type ExhaustStyle = "ion" | "pod" | "repulsor" | "turbine" | "fire" | "band";
const STYLE_INDEX: Record<ExhaustStyle, number> = { ion: 0, pod: 1, repulsor: 2, turbine: 3, fire: 4, band: 5 };
const STYLE_LENGTH: Record<ExhaustStyle, number> = { ion: 8, pod: 9, repulsor: 3.2, turbine: 5, fire: 3.5, band: 6 };

// The plumes, glows and lit discs of a craft's nozzles. `power` (0 idle, 1 full, more on a boost) is a number or read each frame from a ref;
// `color` the exhaust's (a faction's engine glow)
export function Exhaust({ nozzles, color, style = "ion", power, flicker = 0 }: { nozzles: Nozzle[]; color: string; style?: ExhaustStyle; power: number | { current: number }; flicker?: number }) {
  const key = JSON.stringify(nozzles);
  const geo = useMemo(() => {
    const cards = new Cards(new THREE.MeshBasicMaterial(), 0);
    const c = rgbOf(color);
    const s = STYLE_INDEX[style];
    nozzles.forEach((n, i) => {
      const [x, y, z] = n.at;
      const [dx, dy, dz] = n.dir;
      const len = n.len ?? n.r * STYLE_LENGTH[style];
      // the plume, its glow seen from behind, and the lit disc of its mouth
      cards.push(x, y, z, 3, dx, dy, dz, n.r * 1.05, len, i * 1.7 + 0.3, s, 0, c[0] * 2.2, c[1] * 2.2, c[2] * 2.2, 0.95);
      cards.push(x + dx * n.r * 0.15, y + dy * n.r * 0.15, z + dz * n.r * 0.15, 4, dx, dy, dz, n.r * 2.4, n.r * 2.4, 0, CELL.glow, 0.5, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 0.8);
      cards.push(x + dx * n.r * 0.02, y + dy * n.r * 0.02, z + dz * n.r * 0.02, 2, dx, dy, dz, n.r * 1.25, n.r * 1.25, 0, CELL.glow, 0.85, c[0] * 2.8, c[1] * 2.8, c[2] * 2.8, 1);
    });
    const n = cards.n;
    cards.flush();
    const g = cards.geo;
    g.setDrawRange(0, n * 6);
    (cards.mesh.material as THREE.Material).dispose();
    return g;
  }, [key, color, style]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = useMemo(() => fxMaterial("add", 0), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((state, delta) => {
    const want = typeof power === "number" ? power : power.current;
    const u = mat.uniforms;
    // (an engine's power eases to what is asked of it, a little faster up than down)
    const k = Math.min(1, delta * (want > u.uPower.value ? 7 : 3));
    u.uPower.value += (want - u.uPower.value) * k;
    if (flicker) u.uPower.value *= 1 - flicker * 0.5 + flicker * Math.random();
    u.uTime.value = state.clock.elapsedTime % 1000;
  });
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={9} raycast={() => {}} />;
}

// A lit face of a model: how far along the axis aft and across it (p, q) its middle is, its area, corners and normal
type LitFace = { c: number; p: number; q: number; area: number; pts: V3[]; n: V3 };
// The nozzles of a model from the faces of its lit parts that face aft (`aft`: the axis, 0 x or 2 z, the exhaust leaves towards its minus end;
// 1 y, jets that face down): flat lit faces close together are one nozzle (its middle and radius); a wide strip is several side by side.
// `rear`: how far forward from the stern a nozzle may be (a share of the length: 1 anywhere), `widest`: the most a nozzle's width may be over
// its height before it is a strip.
// `bent`: an engine that is not a flat mouth, a lit strip bent round the stern or a lit dome, takes its faces that face aft at all, and its
// exhaust leaves aft, splayed a little the way they face.
// `discs`: each round lit disc facing aft is a nozzle of its own (a fan of four faces or more, about as wide as it is high), however near the
// next and however small against the hull: the engine mouths of a ring ship among the windows of its rim (a window is a quad, no disc)
export function nozzlesOf(geos: THREE.BufferGeometry[], aft: 0 | 1 | 2, o: { rear?: number; widest?: number; most?: number; least?: number; bent?: boolean; discs?: boolean } = {}): Nozzle[] {
  const [a1, a2] = aft === 0 ? [1, 2] : aft === 1 ? [0, 2] : [0, 1];
  let lo = Infinity, hi = -Infinity, span = 0;
  const faces: LitFace[] = [];
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const lat = [Infinity, -Infinity, Infinity, -Infinity];
  for (const g of geos) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const index = g.index;
    const count = index ? index.count : pos.count;
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getComponent(i, aft);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
      lat[0] = Math.min(lat[0], pos.getComponent(i, a1));
      lat[1] = Math.max(lat[1], pos.getComponent(i, a1));
      lat[2] = Math.min(lat[2], pos.getComponent(i, a2));
      lat[3] = Math.max(lat[3], pos.getComponent(i, a2));
    }
    for (let t = 0; t + 2 < count; t += 3) {
      const [i0, i1, i2] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
      va.fromBufferAttribute(pos, i0);
      vb.fromBufferAttribute(pos, i1);
      vc.fromBufferAttribute(pos, i2);
      n.crossVectors(e1.subVectors(vb, va), e2.subVectors(vc, va));
      const area = n.length() / 2;
      if (area < 1e-7) continue;
      n.normalize();
      if (n.getComponent(aft) > (o.bent ? -0.3 : -0.8)) continue;
      const pts: V3[] = [va, vb, vc].map((v) => [v.x, v.y, v.z] as V3);
      faces.push({ c: (va.getComponent(aft) + vb.getComponent(aft) + vc.getComponent(aft)) / 3, p: (va.getComponent(a1) + vb.getComponent(a1) + vc.getComponent(a1)) / 3, q: (va.getComponent(a2) + vb.getComponent(a2) + vc.getComponent(a2)) / 3, area, pts, n: [n.x, n.y, n.z] });
    }
  }
  span = Math.max(lat[1] - lat[0], lat[3] - lat[2], 1e-6);
  const limit = lo + (hi - lo) * (o.rear ?? 1);
  if (o.bent) return bentNozzles(faces.filter((f) => f.c <= limit), aft, span, o.most ?? 8);
  // (discs are told apart by their shape, not by how far apart they are: only faces that touch are one)
  const gap = span * (o.discs ? 1e-4 : 0.035);
  // Faces joined into clusters: a face joins the cluster whose box (grown by the gap) holds its middle and whose depth along the axis is its own
  type Cluster = { p0: number; p1: number; q0: number; q1: number; c0: number; c1: number; area: number; faces: number };
  const clusters: Cluster[] = [];
  for (const f of faces) {
    if (f.c > limit) continue;
    let home = clusters.find((k) => f.p >= k.p0 - gap && f.p <= k.p1 + gap && f.q >= k.q0 - gap && f.q <= k.q1 + gap && Math.abs(f.c - (k.c0 + k.c1) / 2) < gap * 2);
    if (!home) {
      home = { p0: Infinity, p1: -Infinity, q0: Infinity, q1: -Infinity, c0: Infinity, c1: -Infinity, area: 0, faces: 0 };
      clusters.push(home);
    }
    for (const pt of f.pts) {
      home.p0 = Math.min(home.p0, pt[a1]);
      home.p1 = Math.max(home.p1, pt[a1]);
      home.q0 = Math.min(home.q0, pt[a2]);
      home.q1 = Math.max(home.q1, pt[a2]);
      home.c0 = Math.min(home.c0, pt[aft]);
      home.c1 = Math.max(home.c1, pt[aft]);
    }
    home.area += f.area;
    home.faces++;
  }
  // (clusters that came to overlap as they grew are one)
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i], b = clusters[j];
      if (a.p0 <= b.p1 + gap && b.p0 <= a.p1 + gap && a.q0 <= b.q1 + gap && b.q0 <= a.q1 + gap && Math.abs((a.c0 + a.c1) / 2 - (b.c0 + b.c1) / 2) < gap * 2) {
        Object.assign(a, { p0: Math.min(a.p0, b.p0), p1: Math.max(a.p1, b.p1), q0: Math.min(a.q0, b.q0), q1: Math.max(a.q1, b.q1), c0: Math.min(a.c0, b.c0), c1: Math.max(a.c1, b.c1), area: a.area + b.area, faces: a.faces + b.faces });
        clusters.splice(j, 1);
        j = i;
      }
    }
  }
  const out: (Nozzle & { area: number })[] = [];
  const least = o.least ?? (o.discs ? 0 : span * 0.025);
  for (const k of clusters) {
    const wp = k.p1 - k.p0, wq = k.q1 - k.q0;
    const small = Math.min(wp, wq), big = Math.max(wp, wq);
    if (o.discs && (k.faces < 4 || big > small * 1.4)) continue;
    // (not a flat mouth but a lump's back: a lit ball seen from behind)
    if (k.c1 - k.c0 > small * 0.25 + 1e-4) continue;
    if (small / 2 < least) continue;
    const split = big / Math.max(small, 1e-6) > (o.widest ?? 1.8) ? Math.round(big / small) : 1;
    if (split > 1 && o.widest !== undefined && big / small > o.widest * 2.5) continue;
    for (let s = 0; s < split; s++) {
      const along = (s + 0.5) / split;
      const p = wp >= wq ? k.p0 + wp * along : (k.p0 + k.p1) / 2;
      const q = wp >= wq ? (k.q0 + k.q1) / 2 : k.q0 + wq * along;
      const at: V3 = [0, 0, 0];
      at[aft] = k.c0;
      at[a1] = p;
      at[a2] = q;
      const dir: V3 = [0, 0, 0];
      dir[aft] = -1;
      out.push({ at, dir, r: (split > 1 ? Math.min(small, big / split) : (wp + wq) / 2) * 0.46, area: k.area / split });
    }
  }
  return out.sort((a, b) => b.area - a.area).slice(0, o.most ?? 8).map(({ at, dir, r }) => ({ at, dir, r }));
}
// A lit strip bent round the stern (a freighter's engine band): its faces that face aft at all, in as many bins along it as it is long over
// its height (at most `most`), each bin a nozzle at its faces' middle, wide enough to meet the next, its exhaust leaving aft and splayed a
// little the way the faces turn (the band's plumes are one sheet behind it, not a fan). Lit faces spread over the hull (its windows) are not
// a strip and no engine, nor is the thin edge of a lit ring that faces down (a repulsor's).
function bentNozzles(faces: LitFace[], aft: 0 | 1 | 2, span: number, most: number): Nozzle[] {
  const [a1, a2] = aft === 0 ? [1, 2] : aft === 1 ? [0, 2] : [0, 1];
  let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
  for (const f of faces) {
    for (const pt of f.pts) {
      p0 = Math.min(p0, pt[a1]);
      p1 = Math.max(p1, pt[a1]);
      q0 = Math.min(q0, pt[a2]);
      q1 = Math.max(q1, pt[a2]);
    }
  }
  const wp = p1 - p0, wq = q1 - q0;
  const high = Math.min(wp, wq), long = Math.max(wp, wq);
  if (!faces.length || !(high >= span * 0.02) || high > span * 0.1) return [];
  const n = Math.max(1, Math.min(most, Math.round(long / high)));
  const bins = Array.from({ length: n }, () => ({ area: 0, at: [0, 0, 0] as V3, dir: [0, 0, 0] as V3 }));
  for (const f of faces) {
    const t = wp >= wq ? (f.p - p0) / long : (f.q - q0) / long;
    const b = bins[Math.min(n - 1, Math.max(0, Math.floor(t * n)))];
    b.area += f.area;
    for (let i = 0; i < 3; i++) {
      b.at[i] += ((f.pts[0][i] + f.pts[1][i] + f.pts[2][i]) / 3) * f.area;
      b.dir[i] += f.n[i] * f.area;
    }
  }
  const r = Math.max(high * 0.6, (long / n) * 0.55);
  return bins.filter((b) => b.area > 0).map((b) => {
    const l = Math.hypot(b.dir[0], b.dir[1], b.dir[2]) || 1;
    const d: V3 = [(b.dir[0] / l) * 0.3, (b.dir[1] / l) * 0.3, (b.dir[2] / l) * 0.3];
    d[aft] = -1;
    const dl = Math.hypot(d[0], d[1], d[2]);
    return { at: [b.at[0] / b.area, b.at[1] / b.area, b.at[2] / b.area], dir: [d[0] / dl, d[1] / dl, d[2] / dl], r };
  });
}
