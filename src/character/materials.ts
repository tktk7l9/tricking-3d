import * as THREE from "three";

/** 1 while the figure is shown mirrored: its left limbs are the model's right
 * ones then, so the two colours trade places. */
export type Swap = { value: number };

/** Trades blue for orange on the painted suit. Only the limbs are that
 * saturated: the suit is grey, and skin never comes close. */
export function paintSuit(material: THREE.Material, swap: Swap) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.swapSides = swap;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float swapSides;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        if (swapSides > 0.5 && min(diffuseColor.r, diffuseColor.b) < 0.15 * max(diffuseColor.r, diffuseColor.b))
          diffuseColor.rgb = diffuseColor.bgr;`,
      );
  };
}

const glsl = (hex: number) => {
  const { r, g, b } = new THREE.Color(hex);
  return `vec3(${[r, g, b].map((x) => x.toFixed(4)).join(", ")})`;
};
const GLASS = glsl(0xa9c4dc);
const LEFT_GLASS = glsl(0x2f8cff);
const RIGHT_GLASS = glsl(0xff7a2a);

/** Makes a skinned mesh a body of glass: clear where one looks straight into
 * it, dense along the outline. Its vertex colours say how much of a left limb
 * (red) and of a right limb (green) each vertex is. */
export function turnToGlass(mesh: THREE.SkinnedMesh, swap: Swap) {
  const material = mesh.material as THREE.MeshStandardMaterial;
  material.transparent = true;
  material.depthWrite = false;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.swapSides = swap;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float swapSides;\nvoid main() {")
      .replace(
        "#include <color_fragment>",
        `vec2 sides = swapSides > 0.5 ? vColor.gr : vColor.rg;
        diffuseColor.rgb = ${GLASS} * (1.0 - sides.x - sides.y) + ${LEFT_GLASS} * sides.x + ${RIGHT_GLASS} * sides.y;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `diffuseColor.a = mix(0.1, 0.9, pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.5));
        #include <opaque_fragment>`,
      );
  };
  mesh.renderOrder = 2;
  mesh.receiveShadow = false;

  // Drawn into the depth buffer first, so that only the nearest skin shows and
  // not every fold behind it.
  const nearest = new THREE.SkinnedMesh(mesh.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }));
  nearest.bind(mesh.skeleton, mesh.bindMatrix);
  nearest.renderOrder = 1;
  nearest.frustumCulled = false;
  mesh.add(nearest);
}
