import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url))); // sample writes are CWD-relative
/* Runs every sample generator in sequence. PNGs come from rendering the
 * resulting SVGs in a browser (see ARTWORK-GUIDE.md). */
await import("./media.mjs");
await import("./wash-dla.mjs");
await import("./optics-field.mjs");
await import("./press-guilloche.mjs");
await import("./engrave-specimen.mjs");
await import("./halftone-bloom.mjs");
await import("./family-dry-poster.mjs");
await import("./charset-poster.mjs");
await import("./plasma-phyllotaxis.mjs");
await import("./scribble-opart.mjs");
await import("./maze-bokeh.mjs");
await import("./screen-stipple.mjs");
await import("./golden-mesh-glaze.mjs");
await import("./graphite-gouache.mjs");
await import("./spatter-leak-emboss.mjs");
await import("./project3d.mjs");
console.log("regenerated 16 samples");
