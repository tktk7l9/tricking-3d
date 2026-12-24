// Builds the figures the app shows (src/character/models/*.glb):
//
//   npm install
//   node build.mjs <rocketbox> <myo_sim> [man|woman|skeleton ...]
//
// <rocketbox> holds Sports_Male_01.high.glb and Sports_Female_01.high.glb from
// https://github.com/ch-bas/rocketbox-threejs (release v0.1.0, high.zip), a glTF
// conversion of https://github.com/microsoft/Microsoft-Rocketbox (both MIT).
// <myo_sim> is a clone of https://github.com/MyoHub/myo_sim (Apache-2.0), whose
// models/meshes hold the bones of the skeleton.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, reorder, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { addBones, turnToGlass } from "./anatomy.mjs";
import { rerig } from "./rerig.mjs";
import { wearSuit } from "./suit.mjs";

const OUT = fileURLToPath(new URL("../../src/character/models/", import.meta.url));
/** The edges of the suit's colours need 2048 texels; twice 1024 for the others
 * adds 600 KB and no visible detail at the app's distances. */
const webp = (pattern, size) => textureCompress({ encoder: sharp, targetFormat: "webp", pattern, resize: [size, size], quality: 86 });

const [rocketbox, myoSim, ...only] = process.argv.slice(2);
if (!myoSim) throw new Error("usage: node build.mjs <rocketbox> <myo_sim> [man|woman|skeleton ...]");

const FIGURES = {
  man: { source: "Sports_Male_01", dress: (doc, rig) => wearSuit(doc, rig, "man") },
  woman: { source: "Sports_Female_01", dress: (doc, rig) => wearSuit(doc, rig, "woman") },
  skeleton: {
    source: "Sports_Male_01",
    dress: async (doc, rig) => {
      turnToGlass(doc);
      await addBones(doc, rig, path.join(myoSim, "models/meshes"));
    },
  },
};

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
fs.mkdirSync(OUT, { recursive: true });

for (const name of only.length ? only : Object.keys(FIGURES)) {
  const { source, dress } = FIGURES[name];
  const doc = await io.read(path.join(rocketbox, `${source}.high.glb`));
  const rig = rerig(doc);
  await dress(doc, rig);
  // The source is meshopt-compressed. The result is only quantised: a meshopt
  // decoder is WebAssembly, which the site's CSP does not allow.
  for (const extension of doc.getRoot().listExtensionsUsed()) {
    if (extension.extensionName.includes("meshopt")) extension.dispose();
  }
  await doc.transform(
    prune(),
    dedup(),
    weld(),
    webp(/body_color/, 2048),
    webp(/head|normal|roughness/, 1024),
    reorder({ encoder: MeshoptEncoder }),
    quantize(),
  );
  const out = path.join(OUT, `${name}.glb`);
  await io.write(out, doc);
  console.log(`${out}: ${fs.statSync(out).size} bytes. Joints for src/tricks/body.ts:`);
  for (const [bone, offset] of Object.entries(rig.offsets)) {
    if (!bone.startsWith("right")) console.log(`  ${bone}: [${offset.join(", ")}],`);
  }
}
