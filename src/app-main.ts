import * as THREE from "three";
import { Stage } from "./scene/Stage";
import { Cameras } from "./scene/Cameras";
import { Character } from "./character/Character";
import { loadFigure, plainFigure } from "./character/figures";
import { AnimationPlayer } from "./character/AnimationPlayer";
import { AxisOverlay } from "./analysis/AxisOverlay";
import { ComTracer } from "./analysis/ComTracer";
import { Annotations } from "./analysis/Annotations";
import { AppState } from "./state/AppState";
import { TrickPicker } from "./ui/TrickPicker";
import { Timeline } from "./ui/Timeline";
import { InfoPanel } from "./ui/InfoPanel";
import { CameraSwitcher, OverlaySwitcher } from "./ui/CameraSwitcher";
import { FigureSwitcher } from "./ui/FigureSwitcher";
import { DEFAULT_TRICK_ID, TRICKS, getTrick } from "./tricks/catalog";
import { hashForTrick, trickIdFromHash, trickIdOnHashChange } from "./lib/hash";
import { sceneLabel } from "./lib/labels";
import { STILL, buildFollowPath, followOffsetAt, type FollowPath } from "./lib/follow";
import { loadFigureId, saveFigureId, type FigureId } from "./lib/figure";
import { MODELLED_SPIN, loadSpin, saveSpin, trickForSpin } from "./lib/handedness";
import { escapeHtml, phraseHtml } from "./lib/phrases";
import { isTap, type PressPoint } from "./lib/tap";
import { PanelTabs } from "./ui/PanelTabs";

/** The figure starts loading with this module, which main.ts fetches ahead of
 * the click when it can. Without its model, a plain one performs the tricks. */
export const ready = loadFigure(loadFigureId()).catch((e) => {
  console.warn("The figure could not be loaded; showing the plain one instead:", e);
  return plainFigure();
});

export async function startApp() {
  const canvas = document.getElementById("canvas") as HTMLCanvasElement;
  const stage = new Stage(canvas);
  const cameras = new Cameras(canvas);

  const character = new Character(await ready);
  stage.scene.add(character.root);

  const player = new AnimationPlayer(character);
  const axisOverlay = new AxisOverlay(character);
  stage.scene.add(axisOverlay.group);
  const comTracer = new ComTracer(character, player);
  stage.scene.add(comTracer.line);
  const annotations = new Annotations(character, player);
  annotations.setCamera(cameras.camera);
  stage.scene.add(annotations.group);

  // The trick in the URL hash survives reloads and can be shared (SHIG 59, 12).
  const trickIds = TRICKS.map((t) => t.id);
  const initialId = trickIdFromHash(location.hash, trickIds) ?? DEFAULT_TRICK_ID;
  const initialTrick = getTrick(initialId);
  const state = new AppState({
    trickId: initialId,
    time: 0,
    duration: initialTrick.duration,
    speed: 1,
    playing: true,
    cameraMode: "free",
    showAxis: true,
    showCom: true,
    showAnnotations: true,
    spin: loadSpin(),
    figure: character.figure.id,
    figureStatus: character.figure.id ? "shown" : "failed",
  });

  // Build HUD title (current trick name). It is the page's h1 once the title
  // screen is gone, and focusable so boot can move focus onto it.
  const hudTop = document.getElementById("hud-top")!;
  const titleBlock = document.createElement("h1");
  titleBlock.className = "title-block";
  titleBlock.tabIndex = -1;
  hudTop.appendChild(titleBlock);

  // UI mount
  new TrickPicker(document.getElementById("sidebar")!, state);
  const timeline = new Timeline(document.getElementById("timeline")!, state);
  new InfoPanel(document.getElementById("info")!, state);
  new CameraSwitcher(document.getElementById("hud-camera")!, state);
  new OverlaySwitcher(document.getElementById("hud-overlays")!, state);
  new FigureSwitcher(document.getElementById("hud-figure")!, state);
  new PanelTabs(document.getElementById("panel-tabs")!, document.getElementById("app")!);

  // Camera follow for tricks that travel (SHIG 59: the body stays in view).
  // With reduced motion the camera does not move during playback; it frames
  // the whole travelled area instead.
  let follow: FollowPath = STILL;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reduceMotion = reducedMotion?.matches ?? false;
  reducedMotion?.addEventListener?.("change", (e) => {
    reduceMotion = e.matches;
  });

  // Someone who spins the other way sees the mirror image: the figure is
  // flipped left to right, and everything measured from it (labels, trace,
  // camera path) is taken again.
  const applySpin = () => {
    const spin = state.get("spin");
    const meta = trickForSpin(getTrick(state.get("trickId")), spin);
    character.setMirrored(spin !== MODELLED_SPIN);
    canvas.setAttribute("aria-label", sceneLabel(meta, spin));
    annotations.setTrick(meta);
    comTracer.bake();
    follow = buildFollowPath(comTracer.samples, player.getDuration());
  };

  // Handlers wiring state -> systems
  const applyTrick = (id: string) => {
    player.loadTrick(id);
    const meta = getTrick(id);
    state.set("duration", meta.duration);
    state.set("time", 0);
    axisOverlay.setTrick(meta);
    applySpin();
    titleBlock.innerHTML = `<span class="jp">${phraseHtml(meta.nameJp)}</span><span class="en">${escapeHtml(meta.nameEn)}</span>`;
    updateLabelKeepOut();
  };

  // Another figure keeps the trick, the moment and the speed. The present one
  // stays until its model has arrived.
  const applyFigure = async (id: FigureId | null) => {
    if (id === null || id === character.figure.id) {
      state.set("figureStatus", "shown");
      return;
    }
    state.set("figureStatus", "loading");
    const figure = await loadFigure(id).catch((e) => {
      console.warn(`The figure "${id}" could not be loaded:`, e);
      return null;
    });
    if (state.get("figure") !== id) return; // another one was asked for meanwhile
    if (!figure) {
      state.set("figure", character.figure.id);
      state.set("figureStatus", "failed");
      return;
    }
    const time = player.getTime();
    character.wear(figure);
    player.loadTrick(state.get("trickId"));
    player.setTime(time);
    applySpin();
    state.set("figureStatus", "shown");
    saveFigureId(id);
  };

  state.subscribe("trickId", applyTrick, true);
  state.subscribe("figure", applyFigure);
  state.subscribe("spin", applySpin);
  state.subscribe("spin", saveSpin);
  const syncHash = (id: string) => {
    const hash = hashForTrick(id);
    if (location.hash !== hash) history.replaceState(null, "", hash);
  };
  state.subscribe("trickId", syncHash);
  // An unknown trick in the URL falls back to the default; make the URL say so.
  if (location.hash) syncHash(initialId);
  // Links between tricks add history entries, so the browser's back button
  // returns to the previous trick (SHIG 60).
  window.addEventListener("hashchange", () => {
    const id = trickIdOnHashChange(location.hash, trickIds, DEFAULT_TRICK_ID);
    if (id) state.set("trickId", id);
    else syncHash(state.get("trickId"));
  });
  cameras.setUserOrbitHandler(() => state.set("cameraMode", "free"));
  state.subscribe("playing", (p) => player.setPlaying(p));
  state.subscribe("speed", (s) => player.setSpeed(s));
  state.subscribe("cameraMode", (m) => cameras.setMode(m));
  state.subscribe("time", (t) => {
    if (Math.abs(player.getTime() - t) > 1e-3) player.setTime(t);
  });
  state.subscribe("showAxis", (v) => axisOverlay.setVisible(v));
  state.subscribe("showCom", (v) => comTracer.setVisible(v));
  state.subscribe("showAnnotations", (v) => annotations.setVisible(v));

  annotations.setSeekHandler((t) => {
    state.set("playing", false);
    state.set("time", t);
  });

  // Tapping a label jumps to its moment; dragging from one turns the camera.
  let press: PressPoint | null = null;
  const pressPoint = (e: PointerEvent): PressPoint => ({ x: e.clientX, y: e.clientY, pointerId: e.pointerId });
  canvas.addEventListener("pointerdown", (e) => {
    press = e.isPrimary ? pressPoint(e) : null; // a second finger makes it a pinch
  });
  canvas.addEventListener("pointerup", (e) => {
    const tapped = isTap(press, pressPoint(e));
    press = null;
    if (!tapped) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -(((e.clientY - rect.top) / rect.height) * 2 - 1),
    );
    annotations.tryClick(ndc);
  });

  // Labels in the 3D view stay clear of the controls drawn over it (SHIG 85).
  function updateLabelKeepOut() {
    const base = canvas.getBoundingClientRect();
    const controls = [titleBlock, ...["hud-camera", "hud-overlays", "hud-figure"].map((id) => document.getElementById(id))];
    annotations.setBlockedAreas(
      controls
        .map((el) => el?.getBoundingClientRect())
        .filter((r): r is DOMRect => !!r && r.width > 0 && r.height > 0)
        .map((r) => ({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height })),
    );
  }

  // Resize
  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    stage.resize(w, h);
    cameras.resize(w, h);
    annotations.setViewport(w, h);
    updateLabelKeepOut();
  };
  window.addEventListener("resize", resize);
  // initial resize once layout settles
  requestAnimationFrame(resize);

  // A paused, untouched view keeps showing the same picture, so it is not drawn
  // again: studying a still pose should not keep the GPU busy. Anything that
  // can change it keeps drawing for a moment, long enough for the camera's
  // damping and the labels to settle.
  const SETTLE_MS = 1500;
  let drawUntil = 0;
  const wake = () => {
    drawUntil = performance.now() + SETTLE_MS;
  };
  for (const key of ["trickId", "time", "playing", "cameraMode", "showAxis", "showCom", "showAnnotations", "spin", "figureStatus"] as const) {
    state.subscribe(key, wake);
  }
  for (const type of ["pointerdown", "pointermove", "pointerup", "wheel", "webglcontextrestored"]) {
    canvas.addEventListener(type, wake, { passive: true });
  }
  window.addEventListener("keydown", wake);
  window.addEventListener("resize", wake);
  document.addEventListener("visibilitychange", wake);
  wake();

  // Main loop
  // THREE.Clock is deprecated since r183; Timer needs an explicit update() per frame.
  const timer = new THREE.Timer();

  const tick = () => {
    requestAnimationFrame(tick);
    timer.update();
    if (!state.get("playing") && performance.now() > drawUntil) return;
    const dt = timer.getDelta();
    player.update(dt);
    if (!follow.active) cameras.setFollow(0, 0, 1);
    else if (reduceMotion) cameras.setFollow(follow.center.x, follow.center.z, follow.zoom);
    else {
      const offset = followOffsetAt(follow, player.getTime());
      cameras.setFollow(offset.x, offset.z, 1);
    }
    cameras.update();
    cameras.camera.updateMatrixWorld();
    axisOverlay.follow();
    stage.light(axisOverlay.group.position);
    annotations.highlightAt(player.getTime());
    annotations.updateLayout(dt, reduceMotion);

    // Sync state.time from player when playing
    if (state.get("playing")) {
      state.set("time", player.getTime());
    }
    timeline.syncFromTime(player.getTime());

    stage.render(cameras.camera, cameras.controls.target);
  };
  tick();
}

