/*
 * cartridge.js — SIMON-GRAPHICS-006 portable creative cartridge format v0
 * (research prototype, zero dependencies).
 *
 * Roadmap (SIMON-0.1-ROADMAP, CARTRIDGE-001): "Common portable cartridge JSON
 * format for Toolglass/Glass '78: source, module hashes and versions, initial
 * state, seed, bounded assets, presentation metadata, author/licence,
 * requested capabilities and resource requirements. Host validates before
 * load; declarations never grant permission; reject authority smuggling and
 * missing/hash-mismatched dependencies. Define version/compatibility and
 * import/export integrity."
 *
 * This module is that schema as executable code:
 *   - ONE self-contained JSON document: { format, version, meta, entries,
 *     source, modules, state, seed, assets, presentation, author, license,
 *     capabilities, resources, integrity };
 *   - every entry { encoding: 'utf8'|'base64', data, sha256, bytes } is
 *     hash-verified; the whole document has a canonical digest;
 *   - FAIL-CLOSED validation: unknown keys are refused (an embedded
 *     `grants`/`permissions` key is REJECTED as authority smuggling —
 *     declarations never grant), paths are confined (no traversal, no
 *     duplicates), asset kinds are a fixed non-executable allowlist,
 *     version compatibility is explicit, and every bound is checked
 *     (entry size, state depth, asset bytes, resource caps);
 *   - hashing is INJECTED (sha256Hex async) so the same verify code runs
 *     under node:crypto in tests and crypto.subtle in browsers — the browser
 *     measurement cross-checks both implementations (independent oracle).
 */
const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export const FORMAT = 'simon-cartridge';
export const FORMAT_VERSION = '0.1';
export const SUPPORTED_VERSIONS = ['0.1'];

export const MAX_ENTRY_BYTES = 262144; // 256 KiB per entry
export const MAX_ENTRIES = 32;
export const MAX_STATE_DEPTH = 6;
export const MAX_STATE_KEYS = 64;
export const ASSET_KINDS = ['svg', 'json', 'png', 'text']; // deliberately NO executable kinds
export const REQUESTABLE_CAPABILITIES = [
  'gfx.segment', 'gfx.turtle_path', 'gfx.bezier_pts', 'gfx.mat_id',
  'music.tone', 'music.rest', 'anim.keyframe',
  'time.rat', 'time.mul', 'rand.next', 'math.pi',
];
export const RESOURCE_LIMITS = Object.freeze({
  maxFuel: [1, 2000000],
  maxOutputBytes: [1, 262144],
  maxSegments: [1, 1024],
  maxNotes: [1, 1024],
  maxFrames: [1, 480],
  maxNotesPerTick: [1, 64],
});

const TOP_LEVEL_KEYS = ['format', 'version', 'meta', 'entries', 'source', 'modules', 'state', 'seed', 'assets', 'presentation', 'author', 'license', 'capabilities', 'resources', 'integrity'];
const PATH_RE = /^[a-z0-9][a-z0-9._\-/]{0,120}$/i;
const HEX64_RE = /^[0-9a-f]{64}$/;

function isPlainBounded(v, depth, keysLeft) {
  if (depth > MAX_STATE_DEPTH) return false;
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return typeof v !== 'string' || v.length <= 4096;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.length <= MAX_STATE_KEYS && v.every((x) => isPlainBounded(x, depth + 1, keysLeft));
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    return keys.length <= MAX_STATE_KEYS && keys.every((k) => k.length <= 64 && isPlainBounded(v[k], depth + 1, keysLeft));
  }
  return false;
}

function validPath(p) {
  return typeof p === 'string' && PATH_RE.test(p) && p.indexOf('..') === -1 && !p.startsWith('/') && !p.includes('//');
}

/* canonical(doc): stable serialisation (sorted object keys) for integrity. */
export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}

/*
 * packCartridge(spec, { sha256Hex }) -> { ok:true, cartridge } | err
 * spec: { meta:{id,title}, files: { path: text }, sourceEntry, modules:[path],
 *         state, seed, assets:[{path,kind}], presentation, author, license,
 *         capabilities:{requests:[],notes}, resources:{} }
 * Computes every hash and the canonical digest. Fail-closed on bad spec.
 */
export async function packCartridge(spec, hash) {
  if (!spec || typeof spec !== 'object') return err('SPEC_SHAPE');
  if (!hash || typeof hash.sha256Hex !== 'function') return err('SPEC_NO_HASHER');
  if (!spec.meta || !validPath(spec.meta.id)) return err('META_ID_INVALID');
  if (!spec.files || typeof spec.files !== 'object' || Array.isArray(spec.files)) return err('FILES_SHAPE');
  const paths = Object.keys(spec.files);
  if (paths.length === 0 || paths.length > MAX_ENTRIES) return err('ENTRY_COUNT');

  const entries = {};
  for (const p of paths) {
    if (!validPath(p)) return err('PATH_INVALID');
    const text = spec.files[p];
    if (typeof text !== 'string') return err('ENTRY_NOT_TEXT');
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > MAX_ENTRY_BYTES) return err('ENTRY_TOO_LARGE');
    entries[p] = {
      encoding: 'utf8',
      data: text,
      bytes,
      sha256: await hash.sha256Hex(text),
    };
  }
  if (!entries[spec.sourceEntry]) return err('SOURCE_MISSING');

  const v = await validateCartridge({
    format: FORMAT,
    version: FORMAT_VERSION,
    meta: { id: spec.meta.id, title: String(spec.meta.title || spec.meta.id) },
    entries,
    source: { entry: spec.sourceEntry },
    modules: spec.modules || [],
    state: spec.state === undefined ? null : spec.state,
    seed: spec.seed === undefined ? 0 : spec.seed,
    assets: (spec.assets || []).map((a) => ({ path: a.path, kind: a.kind, bytes: entries[a.path] ? entries[a.path].bytes : 0 })),
    presentation: spec.presentation || {},
    author: spec.author || 'unknown',
    license: spec.license || 'MIT',
    capabilities: spec.capabilities || { requests: [], notes: '' },
    resources: spec.resources || {},
    integrity: { digest: '' },
  }, hash);
  if (!v.ok) return v;

  const digest = await hash.sha256Hex(canonical({ ...v.cartridge, integrity: { digest: '' } }));
  return { ok: true, cartridge: { ...v.cartridge, integrity: { digest } } };
}

/*
 * verifyCartridge(doc, { sha256Hex }) -> { ok:true, cartridge, report } | err
 * Full fail-closed verification: schema (unknown keys refused), path
 * confinement, per-entry hashes, referential integrity, asset kinds and byte
 * counts, capability requests against the requestable vocabulary, resource
 * bounds, and the canonical whole-document digest.
 */
export async function verifyCartridge(doc, hash) {
  if (!hash || typeof hash.sha256Hex !== 'function') return err('VERIFY_NO_HASHER');
  const v = await validateCartridge(doc, hash);
  if (!v.ok) return v;

  // whole-document integrity: digest must cover everything except itself
  const { integrity, ...rest } = v.cartridge;
  const digest = await hash.sha256Hex(canonical({ ...rest, integrity: { digest: '' } }));
  if (digest !== integrity.digest) return err('DIGEST_MISMATCH');

  return {
    ok: true,
    cartridge: v.cartridge,
    report: {
      entries: Object.keys(v.cartridge.entries).length,
      modules: v.cartridge.modules.length,
      assets: v.cartridge.assets.length,
      requests: v.cartridge.capabilities.requests.slice(),
      resources: { ...v.cartridge.resources },
      digest,
    },
  };
}

async function validateCartridge(doc, hash) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return err('CARTRIDGE_SHAPE');
  for (const k of Object.keys(doc)) {
    if (!TOP_LEVEL_KEYS.includes(k)) return err('UNKNOWN_KEY:' + k); // authority smuggling dies here
  }
  for (const k of TOP_LEVEL_KEYS) {
    if (!(k in doc)) return err('MISSING_KEY:' + k);
  }
  if (doc.format !== FORMAT) return err('FORMAT_UNSUPPORTED');
  if (!SUPPORTED_VERSIONS.includes(doc.version)) return err('VERSION_UNSUPPORTED');

  if (!doc.meta || typeof doc.meta !== 'object' || !validPath(doc.meta.id) || typeof doc.meta.title !== 'string' || doc.meta.title.length > 120) {
    return err('META_INVALID');
  }

  if (!doc.entries || typeof doc.entries !== 'object' || Array.isArray(doc.entries)) return err('ENTRIES_SHAPE');
  const paths = Object.keys(doc.entries);
  if (paths.length === 0 || paths.length > MAX_ENTRIES) return err('ENTRY_COUNT');
  const seen = new Set();
  for (const p of paths) {
    if (!validPath(p)) return err('PATH_INVALID');
    if (seen.has(p)) return err('DUPLICATE_PATH');
    seen.add(p);
    const e = doc.entries[p];
    if (!e || typeof e !== 'object' || e.encoding !== 'utf8' || typeof e.data !== 'string') return err('ENTRY_SHAPE');
    if (!HEX64_RE.test(e.sha256 || '')) return err('ENTRY_HASH_SHAPE');
    const bytes = new TextEncoder().encode(e.data).length;
    if (bytes > MAX_ENTRY_BYTES) return err('ENTRY_TOO_LARGE');
    if (e.bytes !== bytes) return err('ENTRY_BYTES_MISMATCH');
    const actual = await hash.sha256Hex(e.data);
    if (actual !== e.sha256) return err('HASH_MISMATCH:' + p);
  }

  if (!doc.source || !validPath(doc.source.entry) || !entriesHas(doc.entries, doc.source.entry)) return err('SOURCE_MISSING');
  if (!Array.isArray(doc.modules)) return err('MODULES_SHAPE');
  for (const m of doc.modules) {
    if (!m || typeof m !== 'object' || !validPath(m.path) || typeof m.version !== 'string') return err('MODULE_SHAPE');
    if (!HEX64_RE.test(m.sha256 || '')) return err('MODULE_HASH_SHAPE');
    if (!entriesHas(doc.entries, m.path)) return err('MISSING_ENTRY:' + m.path);
    if (doc.entries[m.path].sha256 !== m.sha256) return err('MODULE_HASH_MISMATCH:' + m.path);
  }

  if (doc.state !== null && !isPlainBounded(doc.state, 0)) return err('STATE_INVALID');
  if (!Number.isSafeInteger(doc.seed)) return err('SEED_INVALID');

  if (!Array.isArray(doc.assets)) return err('ASSETS_SHAPE');
  for (const a of doc.assets) {
    if (!a || typeof a !== 'object' || !validPath(a.path) || !ASSET_KINDS.includes(a.kind)) return err('ASSET_KIND_NOT_ALLOWED');
    if (!entriesHas(doc.entries, a.path)) return err('MISSING_ENTRY:' + a.path);
    if (a.bytes !== doc.entries[a.path].bytes) return err('ASSET_BYTES_MISMATCH');
    if (a.kind === 'svg' && !doc.entries[a.path].data.trim().startsWith('<svg')) return err('ASSET_CONTENT_MISMATCH');
  }

  const pres = doc.presentation;
  if (!pres || typeof pres !== 'object' || Array.isArray(pres)) return err('PRESENTATION_SHAPE');
  for (const k of Object.keys(pres)) {
    if (!['title', 'description', 'aspect', 'theme', 'interactive', 'autoplay'].includes(k)) return err('PRESENTATION_UNKNOWN:' + k);
  }
  if ('title' in pres && (typeof pres.title !== 'string' || pres.title.length > 120)) return err('PRESENTATION_INVALID');
  if ('description' in pres && (typeof pres.description !== 'string' || pres.description.length > 500)) return err('PRESENTATION_INVALID');
  if ('aspect' in pres && !['1:1', '4:3', '16:9'].includes(pres.aspect)) return err('PRESENTATION_INVALID');
  if ('theme' in pres && !['dark', 'light'].includes(pres.theme)) return err('PRESENTATION_INVALID');
  if ('interactive' in pres && typeof pres.interactive !== 'boolean') return err('PRESENTATION_INVALID');
  if ('autoplay' in pres && typeof pres.autoplay !== 'boolean') return err('PRESENTATION_INVALID');

  if (typeof doc.author !== 'string' || doc.author.length > 120) return err('AUTHOR_INVALID');
  if (typeof doc.license !== 'string' || doc.license.length > 64) return err('LICENSE_INVALID');

  const caps = doc.capabilities;
  if (!caps || typeof caps !== 'object' || !Array.isArray(caps.requests) || typeof caps.notes !== 'string') return err('CAPABILITIES_SHAPE');
  for (const c of caps.requests) {
    if (typeof c !== 'string' || !REQUESTABLE_CAPABILITIES.includes(c)) return err('CAPABILITY_NOT_REQUESTABLE:' + String(c));
  }

  const res = doc.resources;
  if (!res || typeof res !== 'object' || Array.isArray(res)) return err('RESOURCES_SHAPE');
  for (const k of Object.keys(res)) {
    const range = RESOURCE_LIMITS[k];
    if (!range) return err('RESOURCE_UNKNOWN:' + k);
    const v = res[k];
    if (!Number.isSafeInteger(v) || v < range[0] || v > range[1]) return err('RESOURCE_OUT_OF_BOUNDS:' + k);
  }

  if (!doc.integrity || typeof doc.integrity !== 'object' || typeof doc.integrity.digest !== 'string') return err('INTEGRITY_SHAPE');
  return { ok: true, cartridge: doc };
}

function entriesHas(entries, p) {
  return Object.prototype.hasOwnProperty.call(entries, p);
}
