// Dresses the avatar in a motion-capture suit: paints the body texture (left
// limbs blue, right limbs orange, so the sides can be told apart upside down)
// and glues the reflective markers on.
import sharp from "sharp";
import * as THREE from "three";
import { iron, stretch } from "./fabric.mjs";
import { addPrimitive, values, vec } from "./mesh.mjs";

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

const SUIT = rgb(0x1a1d23);
const LEFT = rgb(0x1f7ae0);
const RIGHT = rgb(0xf0641e);
const SHOE = rgb(0x3b414b);
const SOLE = rgb(0xd8d8d4);
const TRIM = rgb(0x3a3f49);
const PANEL = rgb(0x2a2f38);

/** A normal map without relief. */
const FLAT = [128, 128, 255];

/** Texture size to paint at. */
const SIZE = 2048;
/** Texels the colours run on past the seams of the texture. */
const BLEED = 48;

/** Where the avatars differ. Heights and widths in metres, in the bind pose. */
const CUTS = {
  man: {
    collar: 0.045,
    /** Beyond [x, y] an arm begins. */
    arms: [[0.24, 0.9], [0.2, 1.3]],
    markerRadius: 0.0125,
    /** Markers on the chest, the belly and the back: how far up from the joint below, how far out. */
    chest: [0.45, 0.09],
    belly: [0.2, 0.11],
    back: [0.3, 0.1],
  },
  woman: {
    collar: 0.03,
    arms: [[0.21, 0.92], [0.165, 1.27]],
    markerRadius: 0.0115,
    chest: [0.55, 0.07],
    belly: [0.2, 0.1],
    back: [0.3, 0.09],
  },
};

/** Where along a → b (0 to 1) the point lies. */
function along(point, a, b) {
  const axis = b.clone().sub(a);
  return point.clone().sub(a).dot(axis) / axis.lengthSq();
}
const between = (a, b, t) => a.clone().lerp(b, t);
const isArm = (p, cuts) => cuts.arms.some(([x, y]) => Math.abs(p.x) > x && p.y > y);

/** Colour of the head texture: skin (null) down to the collar. */
function neckColour(p, J, cuts) {
  const height = p.y + (p.z - J.neck.z) * 0.45 - J.neck.y;
  if (height >= cuts.collar) return null;
  return height > cuts.collar - 0.009 ? TRIM : SUIT;
}

/** Colour of the body texture at a point of the bind pose; null keeps the avatar's own (hands, bare feet). */
function bodyColour(p, J, cuts, shoes) {
  const side = p.x > 0 ? "left" : "right";
  const outward = p.x > 0 ? 1 : -1;
  const limb = p.x > 0 ? LEFT : RIGHT;
  const joint = (name) => J[side + name];

  if (isArm(p, cuts)) {
    const [shoulder, elbow, wrist] = [joint("Arm"), joint("ForeArm"), joint("Hand")];
    const fore = along(p, elbow, wrist);
    if (fore > 0.93) return null;
    if (fore > 0.88) return TRIM;
    const upper = along(p, shoulder, elbow);
    const bone = fore > 0 ? between(elbow, wrist, fore) : between(shoulder, elbow, upper);
    const facing = p.clone().sub(bone).normalize();
    return upper > 0.05 && facing.dot(vec(outward * 0.7, 0.7, 0)) > 0.25 ? limb : SUIT;
  }

  const [hip, knee, ankle] = [joint("UpLeg"), joint("Leg"), joint("Foot")];
  if (shoes && (p.y < 0.105 || (p.y < 0.13 && p.z > 0.03))) return p.y < 0.014 ? SOLE : SHOE;
  if (!shoes) {
    const cuff = p.y - ankle.y - (p.z - ankle.z) * 0.35;
    if (cuff < 0.012) return null;
    if (cuff < 0.024) return TRIM;
  }

  const bone = p.y > knee.y ? between(hip, knee, along(p, hip, knee)) : between(knee, ankle, along(p, knee, ankle));
  const facing = p.clone().sub(bone).setY(0).normalize();
  if (p.y < hip.y - 0.02 && facing.x * outward > 0.62) return limb;
  if (shoes && p.y > 1 && Math.abs(p.x) > 0.115 && Math.abs(facing.x) > 0.75) return PANEL;
  return SUIT;
}

/** Extends the painted colours into the unused texels around them, which the
 * smaller mipmap levels would otherwise mix in as light lines along the seams. */
function bleed(pixels, covered) {
  let edge = [];
  for (let i = 0; i < covered.length; i++) if (covered[i]) edge.push(i);
  for (let pass = 0; pass < BLEED && edge.length; pass++) {
    const next = [];
    for (const from of edge) {
      const x = from % SIZE;
      for (const to of [x > 0 ? from - 1 : -1, x < SIZE - 1 ? from + 1 : -1, from - SIZE, from + SIZE]) {
        if (to < 0 || to >= covered.length || covered[to]) continue;
        covered[to] = 1;
        for (let k = 0; k < 3; k++) pixels[to * 3 + k] = pixels[from * 3 + k];
        next.push(to);
      }
    }
    edge = next;
  }
}

/** Repaints a texture of a primitive with `colourAt(point in the bind pose)`; null leaves a texel as it is. */
async function paint(prim, texture, colourAt) {
  const pixels = await sharp(Buffer.from(texture.getImage())).resize(SIZE, SIZE).removeAlpha().raw().toBuffer();
  const position = values(prim.getAttribute("POSITION"));
  const uv = values(prim.getAttribute("TEXCOORD_0")).map((v) => v * SIZE);
  const index = prim.getIndices().getArray();
  const covered = new Uint8Array(SIZE * SIZE);
  for (let t = 0; t < index.length; t += 3) {
    const corner = [index[t], index[t + 1], index[t + 2]];
    const [a, b, c] = corner.map((i) => [uv[i * 2], uv[i * 2 + 1]]);
    const area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(area) < 1e-6) continue;
    const range = (k) => [
      Math.max(0, Math.floor(Math.min(a[k], b[k], c[k])) - 1),
      Math.min(SIZE - 1, Math.ceil(Math.max(a[k], b[k], c[k])) + 1),
    ];
    const [x0, x1] = range(0);
    const [y0, y1] = range(1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const wa = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / area;
        const wb = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / area;
        const weights = [wa, wb, 1 - wa - wb];
        const inside = Math.min(...weights);
        const pixel = y * SIZE + x;
        // A little over the edge, so no seam shows, but never over a neighbour.
        if (inside < -0.08 || (covered[pixel] && inside < 0)) continue;
        const p = [0, 1, 2].map((k) => corner.reduce((sum, i, j) => sum + position[i * 3 + k] * weights[j], 0));
        covered[pixel] = inside >= 0 ? 1 : 0;
        const colour = colourAt(vec(...p));
        if (colour) for (let k = 0; k < 3; k++) pixels[pixel * 3 + k] = colour[k];
      }
    }
  }
  bleed(pixels, covered);
  const png = await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 3 } }).png().toBuffer();
  texture.setImage(png).setMimeType("image/png");
}

/** Marker spots: a ray from inside the body outwards, [from, direction]. */
function markerRays(J, { chest, belly, back }) {
  const rays = [];
  for (const [side, x] of [["left", 1], ["right", -1]]) {
    const j = (name) => J[side + name];
    const armUp = vec(x * 0.7, 0.7, 0);
    rays.push(
      [j("Arm"), vec(x * 0.5, 1, 0)],
      [between(j("Arm"), j("ForeArm"), 0.5), armUp],
      [j("ForeArm"), vec(x * 0.8, 0.5, -0.3)],
      [between(j("ForeArm"), j("Hand"), 0.5), armUp],
      [j("Hand"), vec(x * 0.6, 0.5, -0.2)],
      [j("UpLeg"), vec(x * 0.9, 0, 0.5)],
      [between(j("UpLeg"), j("Leg"), 0.5), vec(x * 0.35, 0, 1)],
      [j("Leg"), vec(x, 0, 0.35)],
      [between(j("Leg"), j("Foot"), 0.5), vec(x * 0.3, 0, 1)],
      [j("Foot"), vec(x, 0, 0)],
      [j("Toe"), vec(0, 1, 0.2)],
      [between(J.spine2, J.neck, chest[0]).add(vec(x * chest[1], 0, 0)), vec(0, 0, 1)],
      [between(J.spine, J.spine1, belly[0]).add(vec(x * belly[1], 0, 0)), vec(0, 0, 1)],
      [between(J.spine2, J.neck, back[0]).add(vec(x * back[1], 0, 0)), vec(0, 0, -1)],
    );
  }
  rays.push([J.spine1, vec(0, 0, 1)], [J.spine1, vec(0, 0, -1)], [J.spine, vec(0, 0, -1)]);
  return rays;
}

function glueMarkers(doc, mesh, prim, J, cuts) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(values(prim.getAttribute("POSITION")), 3));
  geometry.setIndex([...prim.getIndices().getArray()]);
  const surface = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const caster = new THREE.Raycaster();
  const ball = new THREE.IcosahedronGeometry(cuts.markerRadius, 1).attributes.position;
  const markers = { position: [], normal: [], joints: [], weights: [] };
  for (const [from, direction] of markerRays(J, cuts)) {
    caster.set(from, direction.normalize());
    const hit = caster.intersectObject(surface).pop();
    if (!hit) throw new Error(`no skin to glue the marker on at ${from.toArray()}`);
    const centre = hit.point.addScaledVector(direction, 0.004);
    for (let i = 0; i < ball.count; i++) {
      const v = vec().fromBufferAttribute(ball, i);
      markers.position.push(...v.clone().add(centre).toArray());
      markers.normal.push(...v.normalize().toArray());
      // The marker moves with the skin it sits on.
      markers.joints.push(...prim.getAttribute("JOINTS_0").getElement(hit.face.a, []));
      markers.weights.push(...prim.getAttribute("WEIGHTS_0").getElement(hit.face.a, []));
    }
  }
  const material = doc
    .createMaterial("markers")
    .setBaseColorFactor([0.86, 0.87, 0.9, 1])
    .setEmissiveFactor([0.12, 0.12, 0.13])
    .setRoughnessFactor(0.35)
    .setMetallicFactor(0);
  addPrimitive(doc, mesh, material, markers);
}

/** The source of the woman wears swimwear, sculpted into the mesh. The suit
 * stretches over it: no straps, hems or hollows are left on the trunk. */
function smoothTrunk(doc, prim, J, names) {
  const position = values(prim.getAttribute("POSITION"));
  const normal = values(prim.getAttribute("NORMAL"));
  const index = prim.getIndices().getArray();
  const joints = values(prim.getAttribute("JOINTS_0"));
  const weights = values(prim.getAttribute("WEIGHTS_0"));
  const limb = names.map((n) => /ForeArm|Hand|Finger|Arm|Leg|Foot|Toe/.test(n));
  const trunk = (i) => [0, 1, 2, 3].reduce((sum, k) => sum + (limb[joints[i * 4 + k]] ? 0 : weights[i * 4 + k]), 0);
  const { smoothstep } = THREE.MathUtils;
  const at = (i, k) => position[i * 3 + k];
  const shares = Array.from({ length: position.length / 3 }, (_, i) => smoothstep(trunk(i), 0.3, 0.8));
  const area = (i) => shares[i] * smoothstep(at(i, 1), 0.86, 0.93) * (1 - smoothstep(Math.abs(at(i, 0)), 0.15, 0.2));
  iron(position, normal, index, area);
  stretch(position, normal, index, { bottom: 0.96, top: J.neck.y - 0.02, axis: J.spine2.z, onTrunk: (i) => shares[i] });
  prim.getAttribute("POSITION").setArray(position);
  prim.getAttribute("NORMAL").setArray(normal);
}

/** Paints the suit and adds the markers; `rig` is what rerig() returned, `who` "man" or "woman". */
export async function wearSuit(doc, rig, who) {
  const { joints: J, names } = rig;
  const cuts = CUTS[who];
  const man = who === "man";
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial();
      if (/head/.test(material.getName())) {
        if (!man) await paint(prim, material.getNormalTexture(), (p) => neckColour(p, J, cuts) && FLAT);
        await paint(prim, material.getBaseColorTexture(), (p) => neckColour(p, J, cuts));
        continue;
      }
      if (!man) {
        smoothTrunk(doc, prim, J, names);
        await paint(prim, material.getNormalTexture(), (p) => bodyColour(p, J, cuts, man) && FLAT);
      }
      await paint(prim, material.getBaseColorTexture(), (p) => bodyColour(p, J, cuts, man));
      material.setName("suit").setNormalScale(0.55).setMetallicRoughnessTexture(null).setRoughnessFactor(0.62);
      glueMarkers(doc, mesh, prim, J, cuts);
    }
  }
}
