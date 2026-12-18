/*
 * SIMON-BABY-GRAPHICS-001 — bounded host rasterizer tests.
 *
 * Verifies the gfx.render_preview_png capability: deterministic raster,
 * correct coverage at sampled pixels, PNG structural validity (chunk CRCs
 * recomputed independently, stored-DEFLATE IDAT decoded and row structure
 * checked), bounds/refusals, and the HostGrants surface shape.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import {
  BABY_GRAPHICS_PREVIEW_CAPABILITIES,
  createBabyGraphicsPreviewHost,
  encodePng,
  renderArtToRaster,
  renderSceneToRaster,
} from "../src/host/baby-graphics-preview.js";

const mkEl = (fields: Record<string, unknown>) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

const scene = {
  kind: "scene",
  background: "#ffffff",
  elements: [
    mkEl({ shape: "rect", x: 2, y: 2, width: 20, height: 12, fill: "#ff0000" }),
    mkEl({ shape: "circle", cx: 40, cy: 12, r: 6, fill: "#0000ff" }),
    mkEl({ shape: "line", x1: 0, y1: 30, x2: 60, y2: 30, stroke: "#00ff00", strokeWidth: 2 }),
  ],
};

function pixel(r: { width: number; pixels: Uint8Array }, x: number, y: number): [number, number, number, number] {
  const i = (y * r.width + x) * 4;
  return [r.pixels[i]!, r.pixels[i + 1]!, r.pixels[i + 2]!, r.pixels[i + 3]!];
}

test("baby.graphics preview: deterministic raster with correct coverage", () => {
  const r1 = renderSceneToRaster(scene, 64, 48);
  const r2 = renderSceneToRaster(scene, 64, 48);
  assert.deepEqual(Array.from(r1.pixels), Array.from(r2.pixels), "raster must be deterministic");
  // background outside shapes
  assert.deepEqual(pixel(r1, 62, 2), [255, 255, 255, 255]);
  // inside the red rect
  assert.deepEqual(pixel(r1, 10, 8).slice(0, 3), [255, 0, 0]);
  // inside the blue circle
  assert.deepEqual(pixel(r1, 40, 12).slice(0, 3), [0, 0, 255]);
  // green line row
  assert.deepEqual(pixel(r1, 30, 30).slice(0, 3), [0, 255, 0]);
  // opacity blending: half-opacity rect over white
  const faded = renderSceneToRaster({
    kind: "scene", background: "#ffffff",
    elements: [mkEl({ shape: "rect", x: 0, y: 0, width: 8, height: 8, fill: "#000000", opacity: 0.5 })],
  }, 8, 8);
  const v = pixel(faded, 4, 4)[0]!;
  assert.ok(Math.abs(v - 128) <= 2, `half blend expected ~128, got ${v}`);
});

test("baby.graphics preview: PNG is structurally valid (independent chunk + stream check)", () => {
  const png = encodePng(renderSceneToRaster(scene, 64, 48));
  // signature
  assert.deepEqual(Array.from(png.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  // walk chunks, recompute CRCs
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let off = 8;
  const types: string[] = [];
  let idat: Uint8Array | null = null;
  let ihdr: { w: number; h: number } | null = null;
  while (off < png.length) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(png[off + 4]!, png[off + 5]!, png[off + 6]!, png[off + 7]!);
    types.push(type);
    const data = png.subarray(off + 8, off + 8 + len);
    // independent table-free CRC32 recomputation over type+data
    let cc = 0xffffffff;
    const whole = png.subarray(off + 4, off + 8 + len);
    for (let i = 0; i < whole.length; i++) {
      cc ^= whole[i]!;
      for (let k = 0; k < 8; k++) cc = (cc >>> 1) ^ (0xedb88320 & -(cc & 1));
    }
    cc = (cc ^ 0xffffffff) >>> 0;
    assert.equal(dv.getUint32(off + 8 + len), cc, `chunk ${type} CRC mismatch`);
    if (type === "IHDR") {
      ihdr = { w: dv.getUint32(off + 8), h: dv.getUint32(off + 12) };
      assert.equal(data[8], 8, "bit depth 8");
      assert.equal(data[9], 6, "RGBA colour type");
    }
    if (type === "IDAT") idat = data;
    off += 12 + len;
  }
  assert.deepEqual(types, ["IHDR", "IDAT", "IEND"]);
  assert.deepEqual(ihdr, { w: 64, h: 48 });
  assert.ok(idat);
  // zlib header + stored blocks; reconstruct raw stream
  assert.equal(idat![0], 0x78);
  assert.equal(idat![1], 0x01);
  const raw: number[] = [];
  let p = 2;
  let final = 0;
  while (!final) {
    const header: number = idat![p]!;
    final = header & 1;
    assert.equal(header & 0x06, 0, "only stored blocks expected");
    const len: number = idat![p + 1]! | (idat![p + 2]! << 8);
    const nlen: number = idat![p + 3]! | (idat![p + 4]! << 8);
    assert.equal(len ^ 0xffff, nlen, "stored block length check");
    p += 5;
    for (let i = 0; i < len; i++) raw.push(idat![p + i]!);
    p += len;
  }
  assert.equal(raw.length, 48 * (1 + 64 * 4), "raw scanline bytes");
  for (let y = 0; y < 48; y++) assert.equal(raw[y * (1 + 64 * 4)], 0, "filter byte 0 per row");
  // adler32 tail present
  assert.equal(p + 4, idat!.length, "adler32 trailer");
});

test("baby.graphics preview: art composites layer in paint order over one background", () => {
  const art = {
    kind: "art", width: 8, height: 8, background: "#ffffff",
    layers: [
      { name: "under", scene: { kind: "scene", background: "#ffffff", elements: [mkEl({ shape: "rect", x: 0, y: 0, width: 8, height: 8, fill: "#ff0000" })] } },
      { name: "over", scene: { kind: "scene", background: "#ffffff", elements: [mkEl({ shape: "rect", x: 0, y: 0, width: 4, height: 8, fill: "#0000ff" })] } },
    ],
  };
  // opaque layer colours must come through the compositor at FULL strength
  // (regression: a 0..1 vs 0..255 domain mismatch once double-darkened layers)
  const r = renderArtToRaster(art, 8, 8);
  assert.deepEqual(pixel(r, 2, 4).slice(0, 3), [0, 0, 255], "top layer left half");
  assert.deepEqual(pixel(r, 6, 4).slice(0, 3), [255, 0, 0], "under layer right half");
  // 30% text mass over paper reads as light grey, not ink
  const textArt = {
    kind: "art", width: 8, height: 8, background: "#ffffff",
    layers: [
      { name: "type", scene: { kind: "scene", background: "#ffffff", elements: [mkEl({ shape: "text", x: 0, y: 6, size: 4, content: "ab", fill: "#000000" })] } },
    ],
  };
  const t = renderArtToRaster(textArt, 8, 8);
  const v = pixel(t, 2, 4)[0]!;
  assert.ok(v > 150 && v < 210, `text mass expected light grey ~178, got ${v}`);
});

test("baby.graphics preview: capability surface, bounds and refusals", () => {
  assert.equal(BABY_GRAPHICS_PREVIEW_CAPABILITIES[0]!.name, "gfx.render_preview_png");
  const host = createBabyGraphicsPreviewHost();
  assert.equal(host.grants.allowedCapabilities.has("gfx.render_preview_png"), true);
  assert.equal(typeof host.executors["gfx.render_preview_png"], "function");
  // executor path stores an artifact
  const artifact = host.executors["gfx.render_preview_png"]!([ "p1", scene, 64, 48 ]) as { pngBytes: number; width: number };
  assert.ok(artifact.pngBytes > 100);
  assert.equal(artifact.width, 64);
  assert.equal(host.artifacts.get("p1") !== undefined, true);
  // deterministic artifact bytes
  const again = host.renderPreviewPng("p2", scene, 64, 48);
  assert.deepEqual(Array.from(again.png), Array.from(host.artifacts.get("p1")!.png));
  // refusals
  assert.throws(() => host.renderPreviewPng("", scene, 64, 48), DataBoundaryError);
  assert.throws(() => host.renderPreviewPng("big", scene, 1024, 48), DataBoundaryError);
  assert.doesNotThrow(() => host.renderPreviewPng("at-cap", scene, 512, 512)); // exactly at the 262144-pixel boundary is admitted
  assert.throws(() => host.renderPreviewPng("bad", { kind: "nope" }, 64, 48), DataBoundaryError);
  assert.throws(() => host.renderPreviewPng("frac", scene, 64.5, 48), DataBoundaryError);
});
