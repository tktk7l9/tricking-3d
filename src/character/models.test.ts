import { describe, expect, it } from "vitest";
import { BONES, MAN, WOMAN } from "../tricks/body";
import { mixamoBoneName } from "../tricks/authoring";
import man from "./models/man.glb?url&inline";
import skeleton from "./models/skeleton.glb?url&inline";
import woman from "./models/woman.glb?url&inline";

type GltfNode = { name?: string; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] };

/** The nodes of a GLB file given as a data URL. Its first chunk is the JSON. */
function nodesOf(dataUrl: string): GltfNode[] {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const length = new DataView(bytes.buffer).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))).nodes;
}

// The motion is worked out on the bodies in body.ts and played on these models:
// a joint that sits elsewhere would lift the feet off the floor or push them through it.
describe.each([
  ["man", man, MAN],
  ["woman", woman, WOMAN],
  ["skeleton", skeleton, MAN],
])("the model %s", (_, file, body) => {
  const nodes = nodesOf(file);
  const find = (name: string) => nodes.find((n) => n.name === name);

  it.each(BONES)("has its %s where the motion expects it", (key) => {
    const node = find(mixamoBoneName(key))!;
    const { offset, parent } = body.joints[key];
    (node.translation ?? [0, 0, 0]).forEach((v, i) => expect(v).toBeCloseTo(offset[i], 3));
    expect(node.rotation ?? [0, 0, 0, 1]).toEqual([0, 0, 0, 1]);
    expect(node.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
    if (parent) expect(find(mixamoBoneName(parent))!.children).toContain(nodes.indexOf(node));
  });
});
