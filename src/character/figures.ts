import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FigureId } from "../lib/figure";
import { mixamoBoneName } from "../tricks/authoring";
import { BONES, MAN, WOMAN, type Body } from "../tricks/body";
import type { BoneKey, Bones } from "./Character";
import { paintSuit, turnToGlass } from "./materials";
import manUrl from "./models/man.glb?url";
import skeletonUrl from "./models/skeleton.glb?url";
import womanUrl from "./models/woman.glb?url";

/** A figure that can be posed: what is drawn, its joints and its measures. */
export type Figure = {
  /** null for the plain figure, which is not one to choose */
  id: FigureId | null;
  object: THREE.Object3D;
  bones: Bones;
  body: Body;
  /** Trades the colours of the left and the right limbs, for the mirror image. */
  swapSides(swapped: boolean): void;
};

/** The glass body with the bones is the man's. */
const MODELS: Record<FigureId, { url: string; body: Body }> = {
  man: { url: manUrl, body: MAN },
  woman: { url: womanUrl, body: WOMAN },
  skeleton: { url: skeletonUrl, body: MAN },
};

const loading = new Map<FigureId, Promise<Figure>>();

/** Loads a figure once. A load that failed is tried again the next time. */
export function loadFigure(id: FigureId): Promise<Figure> {
  let figure = loading.get(id);
  if (!figure) {
    figure = fetchFigure(id);
    figure.catch(() => loading.delete(id));
    loading.set(id, figure);
  }
  return figure;
}

async function fetchFigure(id: FigureId): Promise<Figure> {
  const { url, body } = MODELS[id];
  const { scene } = await new GLTFLoader().loadAsync(url);
  const bones = Object.fromEntries(BONES.map((k) => [k, scene.getObjectByName(mixamoBoneName(k))!])) as Bones;
  const swap = { value: 0 };
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
  });
  for (const mesh of meshes) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The bounds are those of the rest pose; the clips carry the figure metres away from it.
    mesh.frustumCulled = false;
    const material = mesh.material as THREE.Material;
    if (material.name === "suit") paintSuit(material, swap);
    if (material.name === "glass") turnToGlass(mesh, swap);
  }
  return { id, object: scene, bones, body, swapSides: (swapped) => (swap.value = swapped ? 1 : 0) };
}

/* A plain figure made of capsules on the same joints, for when no model can be loaded. */

const LEFT_COLOUR = 0x1f7ae0;
const RIGHT_COLOUR = 0xf0641e;

type Limb = { from: BoneKey; to: BoneKey; radius: number };

const LIMBS: Limb[] = (["left", "right"] as const).flatMap((side) => [
  { from: `${side}Arm`, to: `${side}ForeArm`, radius: 0.05 },
  { from: `${side}ForeArm`, to: `${side}Hand`, radius: 0.04 },
  { from: `${side}UpLeg`, to: `${side}Leg`, radius: 0.075 },
  { from: `${side}Leg`, to: `${side}Foot`, radius: 0.055 },
]);

export function plainFigure(body: Body = MAN): Figure {
  const object = new THREE.Group();
  const bones = {} as Bones;
  for (const key of BONES) {
    bones[key] = new THREE.Object3D();
    bones[key].name = mixamoBoneName(key);
    bones[key].position.set(...body.joints[key].offset);
  }
  for (const key of BONES) {
    const { parent } = body.joints[key];
    (parent ? bones[parent] : object).add(bones[key]);
  }

  const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const skin = matte(0xc99a7c);
  const suit = matte(0x2a2f38);
  const sides = { left: matte(LEFT_COLOUR), right: matte(RIGHT_COLOUR) };
  const part = (bone: BoneKey, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    bones[bone].add(mesh);
    return mesh;
  };
  for (const { from, to, radius } of LIMBS) {
    const along = new THREE.Vector3(...body.joints[to].offset);
    const length = along.length();
    const side = from.startsWith("left") ? "left" : "right";
    const [x, y, z] = along.clone().multiplyScalar(0.5).toArray();
    const mesh = part(from, new THREE.CapsuleGeometry(radius, length - radius, 6, 16), sides[side], x, y, z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
  }
  for (const [side, x] of [["left", 1], ["right", -1]] as const) {
    part(`${side}Hand`, new THREE.BoxGeometry(0.16, 0.035, 0.08), skin, x * 0.08, 0, 0);
    part(`${side}Foot`, new THREE.BoxGeometry(0.09, 0.08, 0.26), suit, x * 0.005, 0.04 - body.ankle, 0.05);
  }
  part("hips", new THREE.BoxGeometry(0.3, 0.2, 0.2), suit, 0, 0.03, 0);
  part("spine1", new THREE.BoxGeometry(0.34, 0.42, 0.2), suit, 0, 0.08, 0);
  part("neck", new THREE.CapsuleGeometry(0.05, 0.06, 6, 12), skin, 0, 0.03, 0.01);
  part("head", new THREE.SphereGeometry(0.115, 24, 16), skin, 0, 0.1, 0.02);
  // The nose shows which way the figure faces.
  part("head", new THREE.SphereGeometry(0.022, 12, 8), skin, 0, 0.09, 0.14);

  const swapSides = (swapped: boolean) => {
    sides.left.color.setHex(swapped ? RIGHT_COLOUR : LEFT_COLOUR);
    sides.right.color.setHex(swapped ? LEFT_COLOUR : RIGHT_COLOUR);
  };
  return { id: null, object, bones, body, swapSides };
}
