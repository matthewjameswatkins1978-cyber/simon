/*
 * cartridge-oracle.js — TEST SUPPORT: the INDEPENDENT reference oracle for
 * cartridge.js (not a prototype mechanism).
 *
 * A deliberately naive second implementation of the cartridge rules: walk the
 * document, recompute every entry hash, check paths/refs/kinds/bounds with
 * straightforward code, and compute the canonical digest with its own
 * (duplicated-simple) sorted-key serialiser. Differential tests compare its
 * verdicts and digests against cartridge.js — two algorithms, one truth.
 *
 * It also computes digests with a DIFFERENT hasher where the test provides one
 * (e.g. crypto.subtle in the browser vs node:crypto in tests), giving a true
 * cross-implementation integrity check.
 */

export function naiveCanonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(naiveCanonical).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + naiveCanonical(value[k])).join(',') + '}';
}

export async function naiveVerify(doc, sha256Hex) {
  const problems = [];
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, problems: ['CARTRIDGE_SHAPE'] };

  const required = ['format', 'version', 'meta', 'entries', 'source', 'modules', 'state', 'seed', 'assets', 'presentation', 'author', 'license', 'capabilities', 'resources', 'integrity'];
  for (const k of Object.keys(doc)) {
    if (!required.includes(k)) problems.push('UNKNOWN_KEY:' + k);
  }
  for (const k of required) {
    if (!(k in doc)) problems.push('MISSING_KEY:' + k);
  }
  if (problems.length) return { ok: false, problems };

  if (doc.format !== 'simon-cartridge') problems.push('FORMAT_UNSUPPORTED');
  if (doc.version !== '0.1') problems.push('VERSION_UNSUPPORTED');

  const badPath = (p) => typeof p !== 'string' || !/^[a-z0-9][a-z0-9._\-/]{0,120}$/i.test(p) || p.includes('..') || p.startsWith('/') || p.includes('//');

  const entries = doc.entries || {};
  const paths = Object.keys(entries);
  if (paths.length === 0 || paths.length > 32) problems.push('ENTRY_COUNT');
  for (const p of paths) {
    if (badPath(p)) problems.push('PATH_INVALID');
    const e = entries[p];
    if (!e || e.encoding !== 'utf8' || typeof e.data !== 'string') { problems.push('ENTRY_SHAPE'); continue; }
    const bytes = new TextEncoder().encode(e.data).length;
    if (bytes > 262144) problems.push('ENTRY_TOO_LARGE');
    if (e.bytes !== bytes) problems.push('ENTRY_BYTES_MISMATCH');
    const actual = await sha256Hex(e.data);
    if (actual !== e.sha256) problems.push('HASH_MISMATCH:' + p);
  }

  if (!doc.source || badPath(doc.source.entry) || !(doc.source.entry in entries)) problems.push('SOURCE_MISSING');
  for (const m of doc.modules || []) {
    if (!m || badPath(m.path) || typeof m.version !== 'string') { problems.push('MODULE_SHAPE'); continue; }
    if (!(m.path in entries)) problems.push('MISSING_ENTRY:' + m.path);
    else if (entries[m.path].sha256 !== m.sha256) problems.push('MODULE_HASH_MISMATCH:' + m.path);
  }

  for (const a of doc.assets || []) {
    if (!a || badPath(a.path) || !['svg', 'json', 'png', 'text'].includes(a.kind)) { problems.push('ASSET_KIND_NOT_ALLOWED'); continue; }
    if (!(a.path in entries)) problems.push('MISSING_ENTRY:' + a.path);
    else if (a.bytes !== entries[a.path].bytes) problems.push('ASSET_BYTES_MISMATCH');
  }

  const requestable = ['gfx.segment', 'gfx.turtle_path', 'gfx.bezier_pts', 'gfx.mat_id', 'music.tone', 'music.rest', 'anim.keyframe', 'time.rat', 'time.mul', 'rand.next', 'math.pi'];
  for (const c of (doc.capabilities && doc.capabilities.requests) || []) {
    if (!requestable.includes(c)) problems.push('CAPABILITY_NOT_REQUESTABLE:' + c);
  }

  const resourceBounds = { maxFuel: [1, 2000000], maxOutputBytes: [1, 262144], maxSegments: [1, 1024], maxNotes: [1, 1024], maxFrames: [1, 480], maxNotesPerTick: [1, 64] };
  for (const [k, v] of Object.entries(doc.resources || {})) {
    if (!(k in resourceBounds)) problems.push('RESOURCE_UNKNOWN:' + k);
    else if (!Number.isSafeInteger(v) || v < resourceBounds[k][0] || v > resourceBounds[k][1]) problems.push('RESOURCE_OUT_OF_BOUNDS:' + k);
  }

  const { integrity, ...rest } = doc;
  const digest = await sha256Hex(naiveCanonical({ ...rest, integrity: { digest: '' } }));
  if (!integrity || integrity.digest !== digest) problems.push('DIGEST_MISMATCH');

  return { ok: problems.length === 0, problems, digest };
}
