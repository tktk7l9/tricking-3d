import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const BACKGROUND = 0x181c22;
/** Where the key light stands from the figure it lights. */
const KEY_LIGHT = new THREE.Vector3(3, 6, 4);
/** Half the width of the area the key light casts shadows in, in metres. */
const SHADOW_REACH = 3;

/** Radius of the lit part of the floor, in metres. */
const FLOOR_RADIUS = 9;

/** A dim photo studio: a warm key light with a soft shadow, a cool light from
 * behind that draws the outline, and a floor that fades into the background. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly canvas: HTMLCanvasElement;
  private readonly key = new THREE.DirectionalLight(0xfff1e0, 2.6);
  private readonly floor = new THREE.Mesh(
    new THREE.CircleGeometry(FLOOR_RADIUS, 64),
    new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.8, envMapIntensity: 0.25, transparent: true, alphaMap: poolOfLight(), dithering: true }),
  );
  private readonly fog = new THREE.Fog(BACKGROUND, 6, 15);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed; PCFShadowMap is soft now
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.25;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.fog = this.fog;

    this.addLights();
    this.addGround();
  }

  private addLights() {
    // The reflections of a room with softboxes give the suit and the skin their shape.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const { key } = this;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, {
      left: -SHADOW_REACH,
      right: SHADOW_REACH,
      top: SHADOW_REACH,
      bottom: -SHADOW_REACH,
      near: 0.5,
      far: 20,
    });
    this.scene.add(key, key.target);
    this.light(new THREE.Vector3());

    const rim = new THREE.DirectionalLight(0x9cc4ff, 1.6);
    rim.position.set(-4, 4, -4);
    this.scene.add(rim);
  }

  private addGround() {
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.floor.renderOrder = -1;
    drawMetres(this.floor.material);
    this.scene.add(this.floor);
  }

  /** Keeps the light, and the pool it makes on the floor, on the figure wherever the trick goes. */
  light(at: THREE.Vector3) {
    this.key.target.position.set(at.x, 1, at.z);
    this.key.position.copy(this.key.target.position).add(KEY_LIGHT);
    this.floor.position.set(at.x, 0, at.z);
  }

  render(camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
    // The floor fades out at the same distance behind the figure at every zoom.
    const distance = camera.position.distanceTo(target);
    this.fog.near = distance + 0.5;
    this.fog.far = distance + 10;
    this.renderer.render(this.scene, camera);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
  }
}

/** Rules squares of one metre on the floor, to read distances from. They stay put while the pool of light moves. */
function drawMetres(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vMetres;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMetres = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vMetres;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        const float WIDTH = 0.014;
        vec2 pixel = fwidth(vMetres);
        vec2 away = abs(fract(vMetres - 0.5) - 0.5);
        vec2 line = clamp((0.5 * WIDTH - away) / pixel + 0.5, 0.0, 1.0) * min(vec2(1.0), WIDTH / pixel);
        diffuseColor.rgb *= 1.0 + 1.1 * max(line.x, line.y);`,
      );
  };
}

/** Bright in the middle, fading to nothing at the rim. */
function poolOfLight(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.35, "#bbb");
  gradient.addColorStop(1, "#000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(canvas);
}
