// The camera of the over-the-shoulder and first-person views (2026-10-19), in place of the overhead Rig and its OrbitControls: it follows
// the character, turns by dragging (or the arrow keys), walks by W A S D or the stick through the map's own walk (`step`, which queues
// squares into the party's path so that traps, secret ways and arrivals all still happen), and aims with a crosshair at the middle of the
// canvas. What is under it comes from `aimAt` (aim.ts); the action key, button and Enter call the target's own tap handler.
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DEAD, groundPush, paceOf, STICK, stickOf, useRun } from "./stick";
import { partyMotion, AIM, aimAt, cutPlane, EYE, FADE, fadeBetween, FEET_PER_SQUARE, PITCH, poseOf, recoil, tooBig, useReticle, useView, type Aimed, type ViewMode } from "./aim";
import { AirButtons } from "./AirButtons";
import { NoticeEye, ShootButtons, ShooterHud } from "./ShooterHud";
import { ADS, useShoot } from "./shoot";
import { MATERIALS } from "../kit";
import { PARTY_GUN } from "../models";
import { splitByFinish } from "./assets";
import { nowSeconds } from "./limbs";
import { SHOOT } from "@shared/logic/shooter";

type V3 = [number, number, number];

// Stick and action button over the canvas, and the crosshair at its middle (a separate DOM root: the canvas has no DOM children)
function Overlay({ stick, use }: { stick: { current: [number, number] }; use: () => void }) {
  const r = useReticle();
  const run = useRun((x) => x.run);
  const crouch = useRun((x) => x.crouch);
  const prone = useRun((x) => x.prone);
  const fighting = useShoot((x) => !!x.session);
  const pad = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const box = pad.current!.getBoundingClientRect();
    const [dx, dy] = [e.clientX - (box.left + box.width / 2), e.clientY - (box.top + box.height / 2)];
    stick.current = stickOf(dx, dy);
    const [sx, sy] = [stick.current[0] * STICK.travel, -stick.current[1] * STICK.travel];
    thumb.current!.style.transform = `translate(${sx}px, ${sy}px)`;
  };
  const release = () => {
    stick.current = [0, 0];
    if (thumb.current) thumb.current.style.transform = "translate(0,0)";
  };
  const colour = r.blocked ? "#f87171" : r.kind === "target" ? "#4ade80" : "#ffffff";
  const tick = (style: React.CSSProperties) => <div style={{ position: "absolute", background: colour, opacity: 0.9, boxShadow: "0 0 2px #000", ...style }} />;
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", userSelect: "none" }} data-testid="aim-overlay">
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 0, height: 0 }} data-testid="reticle" data-kind={r.kind} data-blocked={r.blocked ? "1" : "0"}>
        {tick({ left: -1, top: -1, width: 3, height: 3, borderRadius: 2 })}
        {tick({ left: -14, top: -1, width: 8, height: 2 })}
        {tick({ left: 6, top: -1, width: 8, height: 2 })}
        {tick({ left: -1, top: -14, width: 2, height: 8 })}
        {tick({ left: -1, top: 6, width: 2, height: 8 })}

        {r.blocked && <div style={{ position: "absolute", left: -10, top: -10, width: 20, height: 20, color: colour, font: "bold 22px/20px sans-serif", textAlign: "center", textShadow: "0 0 3px #000" }}>×</div>}
        {(r.label || r.feet !== undefined) && (
          <div style={{ position: "absolute", left: -90, top: 18, width: 180, textAlign: "center", color: colour, font: "600 12px/1.2 sans-serif", textShadow: "0 0 3px #000, 0 0 3px #000" }}>
            {r.label}{r.label && r.feet !== undefined ? " · " : ""}{r.feet !== undefined ? `${r.feet} ft` : ""}{r.note ? ` · ${r.note}` : r.blocked ? " · blocked" : ""}
          </div>
        )}
      </div>
      <div
        ref={pad} data-testid="stick"
        style={{ position: "absolute", left: 14, bottom: 14, width: STICK.size, height: STICK.size, borderRadius: STICK.size / 2, background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.35)", pointerEvents: "auto", touchAction: "none" }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={(e) => e.buttons && move(e)}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div ref={thumb} style={{ position: "absolute", left: (STICK.size - STICK.knob) / 2, top: (STICK.size - STICK.knob) / 2, width: STICK.knob, height: STICK.knob, borderRadius: STICK.knob / 2, background: "rgba(255,255,255,0.45)" }} />
      </div>
      <button
        data-testid="use-button" onPointerDown={(e) => { e.preventDefault(); use(); }}
        style={{ position: "absolute", right: 14, bottom: 22, width: 88, height: 88, borderRadius: 44, background: r.kind === "target" && !r.blocked ? "rgba(74,222,128,0.55)" : "rgba(255,255,255,0.18)", border: "1px solid rgba(255,255,255,0.5)", color: "#fff", font: "600 13px sans-serif", pointerEvents: "auto", touchAction: "none" }}
      >
        Use
      </button>
      <AirButtons right={112} bottom={22} />
      <ShooterHud />
      <NoticeEye />
      <ShootButtons />
      <button
        data-testid="run-toggle" onPointerDown={(e) => { e.preventDefault(); useRun.getState().toggle(); }}
        style={{ position: "absolute", right: 24, bottom: 124, width: 68, height: 44, borderRadius: 22, background: run ? "rgba(250,204,21,0.55)" : "rgba(255,255,255,0.18)", border: "1px solid rgba(255,255,255,0.5)", color: "#fff", font: "600 13px sans-serif", pointerEvents: "auto", touchAction: "none" }}
      >
        {run ? "Run" : "Walk"}
      </button>
      {!fighting && <button
        data-testid="crouch-toggle" onPointerDown={(e) => { e.preventDefault(); useRun.getState().toggleCrouch(); }}
        style={{ position: "absolute", right: 24, bottom: 176, width: 68, height: 44, borderRadius: 22, background: crouch ? "rgba(250,204,21,0.55)" : "rgba(255,255,255,0.18)", border: "1px solid rgba(255,255,255,0.5)", color: "#fff", font: "600 13px sans-serif", pointerEvents: "auto", touchAction: "none" }}
      >
        Crouch
      </button>}
      {!fighting && <button
        data-testid="prone-toggle" onPointerDown={(e) => { e.preventDefault(); useRun.getState().toggleProne(); }}
        style={{ position: "absolute", right: 24, bottom: 228, width: 68, height: 44, borderRadius: 22, background: prone ? "rgba(250,204,21,0.55)" : "rgba(255,255,255,0.18)", border: "1px solid rgba(255,255,255,0.5)", color: "#fff", font: "600 13px sans-serif", pointerEvents: "auto", touchAction: "none" }}
      >
        Prone
      </button>}
    </div>
  );
}

export function ViewRig({ mode, feet, facing, step, start = 0, fov }: {
  mode: Exclude<ViewMode, "overhead">;
  // Where the character's feet are, in the scene's frame (their height is the floor's)
  feet: () => V3;
  // The yaw the figure is turned to (the camera's), for the figure to take
  facing: { current: number | null };
  // Asks the walk for a step in a direction on the ground (x, z), which it queues or declines
  // (the third is the pace, a fraction of the top speed: the stick's deflection through its curve, less thirty per cent when walking)
  step: (dx: number, dz: number, pace: number) => void;
  // The yaw to begin looking along (the way the figure was facing)
  start?: number;
  fov?: number;
}) {
  const { camera, gl, scene } = useThree();
  const yaw = useRef(facing.current ?? start);
  const pitch = useRef(0);
  const keys = useRef(new Set<string>());
  const pushing = useRef(false);
  const stepNow = useRef(step);
  stepNow.current = step;
  const stick = useRef<[number, number]>([0, 0]);
  const aimed = useRef<Aimed | null>(null);
  const since = useRef(1);
  // (what is seen through now, and how far faded; what the last look found in the way)
  const faded = useRef(new Map<THREE.Mesh, number>());
  const fadeWant = useRef(new Set<THREE.Mesh>());
  const fadeT = useRef(0);
  const cut = useRef(new Set<THREE.Mesh>());
  useEffect(() => {
    // (test hook: what is seen through now)
    if (typeof window !== "undefined") { (window as any).__faded = faded.current; (window as any).__cut = cut.current; }
    return () => {
      for (const m of faded.current.keys()) delete m.userData.fade;
      for (const m of cut.current) delete m.userData.cut;
      faded.current.clear();
      cut.current.clear();
    };
  }, []);
  const marker = useRef<THREE.Mesh>(null);
  const shown = useRef({ kind: "none", label: "", feet: -1, blocked: false, note: "" });

  // The camera's lens, and giving the overhead one back
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const was = { fov: cam.fov, near: cam.near };
    cam.fov = fov ?? (mode === "first" ? 72 : 62);
    cam.near = 0.05;
    cam.updateProjectionMatrix();
    useView.setState({ eyes: true });
    return () => {
      useView.setState({ eyes: false });
      cam.fov = was.fov;
      cam.near = was.near;
      cam.updateProjectionMatrix();
      facing.current = null;
      useReticle.setState({ kind: "none", label: undefined, feet: undefined, blocked: false, note: undefined });
    };
  }, [mode, camera]);

  // The action picks out what the crosshair is on, as a tap on it does (the game says whether it can be done)
  const use = () => {
    const a = aimed.current;
    if (a?.kind === "target") a.onTap?.();
  };
  const useNow = useRef(use);
  useNow.current = use;
  // (test hook: turn the view to a yaw and pitch, as a mouse would)
  useEffect(() => {
    (window as any).__look = (y: number, p = 0) => { yaw.current = y; pitch.current = p; };
    return () => { delete (window as any).__look; };
  }, []);

  // Drag to look; a short touch is a tap and goes to what is under the finger as before
  useEffect(() => {
    const el = gl.domElement;
    const oldTouch = el.style.touchAction;
    el.style.touchAction = "none";
    let drag: { id: number; x: number; y: number; looking: boolean } | null = null;
    const down = (e: PointerEvent) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, looking: false }; };
    const moved = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.looking && Math.hypot(dx, dy) < 8) return;
      drag.looking = true;
      [drag.x, drag.y] = [e.clientX, e.clientY];
      yaw.current -= (dx * 0.006) / ADS.zoom;
      const [lo, hi] = PITCH[mode];
      pitch.current = Math.max(lo, Math.min(hi, pitch.current - (dy * 0.005) / ADS.zoom));
    };
    const up = () => { drag = null; };
    // In a shooter fight (shared/logic/shooter.ts) a mouse looks by pointer lock (the first click takes the pointer; Esc gives it back), the
    // left button fires and the right holds the saber up; neither reaches the map as a tap (no walking to where the pointer was, no using
    // what it was on: E and Enter still do). A touch keeps the drag to look, and the buttons.
    const fighting = () => !!useShoot.getState().session;
    const mouse = (e: PointerEvent) => e.pointerType === "mouse";
    const shooterDown = (e: PointerEvent) => {
      if (!fighting() || !mouse(e)) return;
      e.stopPropagation();
      if (document.pointerLockElement !== el) return void el.requestPointerLock?.();
      if (e.button === 0) useShoot.getState().down("fire");
      else if (e.button === 2) { const h = useShoot.getState().hud; useShoot.getState().down(h.hasGun && h.weapon === "gun" ? "sights" : "block"); }
    };
    const shooterUp = (e: PointerEvent) => {
      if (!fighting() || !mouse(e)) return;
      e.stopPropagation();
      if (e.button === 0) useShoot.getState().up("fire");
      else if (e.button === 2) { useShoot.getState().up("sights"); useShoot.getState().up("block"); }
    };
    const shooterLook = (e: PointerEvent) => {
      if (!fighting() || document.pointerLockElement !== el) return;
      yaw.current -= (e.movementX * 0.0024) / ADS.zoom;
      const [lo, hi] = PITCH[mode];
      pitch.current = Math.max(lo, Math.min(hi, pitch.current - (e.movementY * 0.002) / ADS.zoom));
    };
    const swallow = (e: Event) => { if (fighting() && (e as PointerEvent).pointerType !== "touch") e.stopPropagation(); };
    const unlocked = () => { if (document.pointerLockElement !== el) { useShoot.getState().up("fire"); useShoot.getState().up("block"); useShoot.getState().up("sights"); } };
    const stopped = ["click", "dblclick", "contextmenu"];
    el.addEventListener("pointerdown", shooterDown, true);
    el.addEventListener("pointerup", shooterUp, true);
    for (const kind of stopped) el.addEventListener(kind, swallow, true);
    el.addEventListener("pointermove", shooterLook);
    document.addEventListener("pointerlockchange", unlocked);
    const unsubscribe = useShoot.subscribe((s) => { if (!s.session && document.pointerLockElement === el) document.exitPointerLock?.(); });
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", moved);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.style.touchAction = oldTouch;
      el.removeEventListener("pointerdown", shooterDown, true);
      el.removeEventListener("pointerup", shooterUp, true);
      for (const kind of stopped) el.removeEventListener(kind, swallow, true);
      el.removeEventListener("pointermove", shooterLook);
      document.removeEventListener("pointerlockchange", unlocked);
      unsubscribe();
      if (document.pointerLockElement === el) document.exitPointerLock?.();
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [gl, mode]);

  // Keys: W A S D and up and down walk, left and right turn, E and Enter activate (Space jumps: interiors/air.ts)
  useEffect(() => {
    const typing = (e: KeyboardEvent) => /^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "");
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (["KeyE", "Enter"].includes(e.code)) { if (!e.repeat) useNow.current(); e.preventDefault(); return; }
      // (R is the run toggle, and in a shooter fight the reload: interiors/shoot.ts)
      if (e.code === "KeyR" && !e.repeat && !useShoot.getState().session) { useRun.getState().toggle(); return; }
      // (C is the crouch toggle; in a shooter fight it is the fight's own, behind cover)
      if (e.code === "KeyC" && !e.repeat && !useShoot.getState().session) { useRun.getState().toggleCrouch(); return; }
      if (e.code === "KeyZ" && !e.repeat && !useShoot.getState().session) { useRun.getState().toggleProne(); return; }
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) { keys.current.add(e.code); e.preventDefault(); }
    };
    // Letting go of the last key stops the walk there and then, not a frame on (the map walks before this rig's frame)
    const halt = () => {
      if (pushing.current && !["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown"].some((c) => keys.current.has(c)) && Math.hypot(stick.current[0], stick.current[1]) <= DEAD) {
        pushing.current = false;
        stepNow.current(0, 0, 0);
      }
    };
    const up = (e: KeyboardEvent) => { keys.current.delete(e.code); halt(); };
    const blur = () => { keys.current.clear(); halt(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // The overlay
  useEffect(() => {
    const parent = gl.domElement.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:40";
    parent.appendChild(host);
    const root = createRoot(host);
    root.render(<Overlay stick={stick} use={() => useNow.current()} />);
    // The canvas's events (a tap on the map) are heard on the element this one is inside, so a touch of the stick or of a button would
    // arrive there as a tap on the map, aimed from the pad's own corner: the party walked off to wherever that landed, and a walk begun by
    // a tap kept the stick out. The stick's own drag (pointermove) is not stopped, nor is the canvas's look-drag, which is on the canvas
    const stop = (e: Event) => e.stopPropagation();
    const kinds = ["pointerdown", "pointerup", "pointercancel", "click", "dblclick", "contextmenu"];
    for (const kind of kinds) host.addEventListener(kind, stop);
    return () => {
      for (const kind of kinds) host.removeEventListener(kind, stop);
      root.unmount();
      host.remove();
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const k = keys.current;
    const turn = (k.has("ArrowLeft") ? 1 : 0) - (k.has("ArrowRight") ? 1 : 0);
    yaw.current += turn * 2 * dt;
    // (a shot climbs the view, taken in over a few frames)
    if (recoil.up > 1e-4) { const take = recoil.up * Math.min(1, dt * 30); recoil.up -= take; const [lo, hi] = PITCH[mode]; pitch.current = Math.max(lo, Math.min(hi, pitch.current + take)); }
    const forward = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) + stick.current[1];
    const strafe = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0) + stick.current[0];
    facing.current = yaw.current;
    const deflection = Math.min(1, Math.hypot(forward, strafe));
    // (aiming slows the party: shared/logic/shooter.ts SHOOT.ads.pace)
    const pace = paceOf(deflection, useRun.getState().run) * (1 - (1 - SHOOT.ads.pace) * ADS.k);
    if (pace > 0) {
      const [px, pz] = groundPush(forward, strafe, yaw.current);
      step(px, pz, pace);
      pushing.current = true;
    } else if (pushing.current) {
      // Let go: the party stops at once, not at the end of the square it was heading for
      pushing.current = false;
      step(0, 0, 0);
    }
    const at = feet();
    // (over the shoulder the camera keeps its distance behind a wall: what is between is seen through, below; it no longer jumps in to the head)
    const pose = poseOf(mode, new THREE.Vector3(...at), yaw.current, pitch.current, mode === "shoulder" ? [] : AIM.solids);
    camera.position.copy(pose.position);
    camera.lookAt(pose.look);
    // (over the shoulder: what stands between the camera and the character is seen through, eased in and out; aim.ts fadeBetween)
    fadeT.current -= dt;
    if (mode === "shoulder" && fadeT.current <= 0) {
      fadeT.current = FADE.every;
      camera.updateMatrixWorld();
      fadeWant.current = fadeBetween(scene, camera.position, new THREE.Vector3(...at), EYE);
      // (test hook: where the camera and the feet were at the last look)
      if (typeof window !== "undefined") (window as any).__rig = { camera: camera.position.toArray(), feet: at };
    } else if (mode !== "shoulder") fadeWant.current.clear();
    // (a big piece is cut away, not faded; the cut follows the camera)
    const plane = cutPlane(camera.position, new THREE.Vector3(...at));
    for (const m of cut.current) if (!fadeWant.current.has(m)) { delete m.userData.cut; cut.current.delete(m); }
    for (const m of fadeWant.current) {
      if (cut.current.has(m) || (!faded.current.has(m) && tooBig(m))) { m.userData.cut = plane; cut.current.add(m); continue; }
      if (!faded.current.has(m)) faded.current.set(m, 1);
    }
    for (const [m, was] of faded.current) {
      const want = fadeWant.current.has(m) ? FADE.see : 1;
      const now = was + (want - was) * Math.min(1, dt * FADE.rate);
      if (want === 1 && now > 0.98) { delete m.userData.fade; faded.current.delete(m); continue; }
      m.userData.fade = now;
      faded.current.set(m, now);
    }
    since.current += dt;
    if (since.current < 0.1) return;
    since.current = 0;
    const a = aimAt(camera, at[1], mode === "shoulder" ? pose.muzzle : undefined);
    aimed.current = a;
    const label = a.kind === "target" ? a.label ?? "" : "";
    // The game's own word on the target, where it has one (reach, range and cover in a fight)
    const plan = a.kind === "target" ? a.plan?.() : undefined;
    const ft = plan?.feet ?? (a.kind === "none" ? -1 : Math.round(a.point.distanceTo(new THREE.Vector3(at[0], at[1], at[2])) * FEET_PER_SQUARE));
    const blocked = !!a.blocked || (plan ? !plan.ok : false);
    const note = plan?.text ?? "";
    const now = { kind: a.kind, label, feet: ft, blocked, note };
    const was = shown.current;
    if (now.kind !== was.kind || now.label !== was.label || now.feet !== was.feet || now.blocked !== was.blocked || now.note !== was.note) {
      shown.current = now;
      useReticle.setState({ kind: a.kind, label: label || undefined, feet: ft >= 0 ? ft : undefined, blocked, note: note || undefined });
    }
    // Where the shot would land, seen from over the shoulder (the crosshair is the same point, so the two agree)
    if (marker.current) {
      marker.current.visible = mode === "shoulder" && a.kind !== "none";
      marker.current.position.copy(a.blocked ?? a.point);
      marker.current.quaternion.copy(camera.quaternion);
      marker.current.scale.setScalar(Math.max(0.05, (a.distance * 0.018) / Math.max(1, ADS.zoom)));
      (marker.current.material as THREE.MeshBasicMaterial).color.set(shown.current.blocked ? "#f87171" : a.kind === "target" ? "#4ade80" : "#ffffff");
    }
  });
  return (
    <>
      <mesh ref={marker} visible={false} renderOrder={10} raycast={() => null}>
        <ringGeometry args={[0.6, 1, 20]} />
        <meshBasicMaterial transparent opacity={0.85} depthTest={false} />
      </mesh>
      {mode === "first" && <ViewModel />}
    </>
  );
}

// ---- The party's gun seen from the eyes (2026-12-03, the user: "First person view should also draw weapons (when entering \"sniper view\")") ----
// In the first-person view the figure is not drawn; while the sights are up (shoot.ts ADS.k) its own gun (models.tsx PARTY_GUN) is drawn before the eye,
// lifted into view from low on the right as the sights come up, until its sight line (its `eye` socket, along the gun) runs from the eye through the middle
// of the view, where the crosshair is: a long gun with its rear sight a hand's breadth before the eye, a pistol at arm's length. It kicks with each shot.
const VIEW_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
export function ViewModel() {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const shown = useRef<THREE.BufferGeometry | null>(null);
  const parts = useRef<THREE.Mesh[]>([]);
  const v = useRef({ off: new THREE.Vector3(), q: new THREE.Quaternion(), tilt: new THREE.Quaternion() });
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const gun = PARTY_GUN.current;
    const k = ADS.k;
    // (a scope up to the eye is looked through: the zoom's own picture takes over then, ShooterHud)
    g.visible = !!gun && k > 0.02 && !(ADS.zoom > 1.5 && k > 0.92);
    if (!gun || !g.visible) return;
    // (the model, split by its finishes, made again only when the gun changes)
    if (shown.current !== gun.geometry) {
      shown.current = gun.geometry;
      for (const m of parts.current) g.remove(m);
      parts.current = splitByFinish(gun.geometry).map((p) => {
        const m = new THREE.Mesh(p.geo, MATERIALS[p.finish]);
        m.raycast = () => null;
        m.renderOrder = 20;
        return m;
      });
      for (const m of parts.current) g.add(m);
    }
    gun.geometry.boundingBox ?? gun.geometry.computeBoundingBox();
    const box = gun.geometry.boundingBox!;
    const eye = gun.eye ?? [(box.min.x + box.max.x) / 2, box.max.y + 0.01, box.min.z + (box.max.z - box.min.z) * 0.28];
    const relief = gun.pistol ? 0.36 : 0.13;
    const s = gun.scale;
    // (the eye socket on the line of sight, the gun pointing along it; lowered, to the right and tipped down as it comes up)
    const ease = k * k * (3 - 2 * k);
    const low = 1 - ease;
    // (each shot kicks it back and the muzzle up, settling in a fifth of a second)
    const since = nowSeconds() - partyMotion.current.firedAt;
    const kick = partyMotion.current.firedAt > 0 && since >= 0 && since < 0.35 ? Math.exp(-since * 16) * (partyMotion.current.kick || 0.4) : 0;
    v.current.off.set(0.16 * low, -0.22 * low, -relief + 0.035 * kick);
    v.current.tilt.setFromEuler(new THREE.Euler(-0.55 * low + 0.12 * kick, 0.25 * low, 0.2 * low));
    g.quaternion.copy(camera.quaternion).multiply(v.current.tilt).multiply(VIEW_Q);
    g.scale.setScalar(s);
    // (the gun's own eye socket is the point placed on the line)
    const socket = new THREE.Vector3(...eye).multiplyScalar(s).applyQuaternion(g.quaternion);
    g.position.copy(v.current.off).applyQuaternion(camera.quaternion).add(camera.position).sub(socket);
  });
  return <group ref={group} visible={false} />;
}
