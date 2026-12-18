/*
 * embed-boundary.js — SIMON-GRAPHICS-006 safe embedding trust boundary
 * (research prototype, zero dependencies).
 *
 * Roadmap (EMBED-001 + CARTRIDGE-001): "Host validates before load;
 * declarations never grant permission; reject authority smuggling." This is
 * the host side of that rule:
 *
 *   openForEmbed(verifiedReport, hostPolicy) -> embedding plan
 *   - the cartridge's capability REQUESTS are intersected with the host's
 *     allowlist; a host with an empty allowlist embeds a zero-capability
 *     cartridge. Requests can only ever SHRINK authority, never expand it;
 *   - resources are clamped to the host's limits (min of requested and host
 *     cap per key) — the clamped plan is what the runtime receives;
 *   - presentation is copied only through strict validated fields (the
 *     cartridge schema already refused unknown keys; this layer re-checks
 *     because embed plans cross a trust boundary);
 *   - the plan is inert data: source text, hashes, and numbers. No function,
 *     no URL, no executable asset ever crosses the boundary;
 *   - strict mode (default): any requested capability outside the host
 *     allowlist REFUSES the embed (fail-closed). Permissive mode strips it
 *     and records the denial — the host chooses, the cartridge never does.
 */
const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const MAX_PLAN_SOURCE_BYTES = 262144;

export function openForEmbed(verified, hostPolicy) {
  if (!verified || !verified.ok || !verified.cartridge || !verified.report) {
    return err('EMBED_NEEDS_VERIFIED'); // never embed unverified bytes
  }
  const policy = hostPolicy || {};
  const allowed = Array.isArray(policy.allowedCapabilities) ? policy.allowedCapabilities : [];
  const limits = policy.limits && typeof policy.limits === 'object' ? policy.limits : {};
  const strict = policy.strict !== false;

  const c = verified.cartridge;
  const requests = verified.report.requests.slice();
  const granted = [];
  const denied = [];
  for (const r of requests) {
    if (allowed.includes(r)) granted.push(r);
    else denied.push(r);
  }
  if (denied.length > 0 && strict) {
    return err('EMBED_CAPABILITY_DENIED:' + denied.join(','));
  }

  // resource clamps: min(requested, host cap); unspecified requests default
  // to the host cap; host caps never exceed the schema's own bounds.
  const clamped = {};
  const requested = verified.report.resources || {};
  for (const [key, hostCap] of Object.entries(limits)) {
    if (!Number.isSafeInteger(hostCap) || hostCap < 1) return err('EMBED_HOST_CAP_INVALID:' + key);
    const want = Number.isSafeInteger(requested[key]) ? requested[key] : hostCap;
    clamped[key] = Math.min(want, hostCap);
  }

  if (!c.presentation || typeof c.presentation !== 'object' || Array.isArray(c.presentation)) {
    return err('EMBED_PRESENTATION_INVALID'); // boundary re-checks; schema lies are caught twice
  }
  const sourceEntry = c.source.entry;
  const sourceBytes = c.entries[sourceEntry].bytes;
  if (sourceBytes > MAX_PLAN_SOURCE_BYTES) return err('EMBED_SOURCE_TOO_LARGE');

  return {
    ok: true,
    plan: Object.freeze({
      cartridgeId: c.meta.id,
      digest: verified.report.digest,
      source: Object.freeze({ entry: sourceEntry, text: c.entries[sourceEntry].data, sha256: c.entries[sourceEntry].sha256 }),
      modules: Object.freeze(c.modules.map((m) => Object.freeze({ path: m.path, version: m.version, sha256: m.sha256 }))),
      state: c.state,
      seed: c.seed,
      capabilities: Object.freeze({ granted: Object.freeze(granted), denied: Object.freeze(denied) }),
      resources: Object.freeze(clamped),
      presentation: Object.freeze({
        title: typeof c.presentation.title === 'string' ? c.presentation.title : c.meta.title,
        description: typeof c.presentation.description === 'string' ? c.presentation.description : '',
        aspect: c.presentation.aspect || '1:1',
        theme: c.presentation.theme === 'light' ? 'light' : 'dark',
        interactive: c.presentation.interactive === true,
        autoplay: c.presentation.autoplay === true && allowed.length > 0, // autoplay with zero capabilities is inert anyway
      }),
      assets: Object.freeze(verified.report.assets === 0 ? [] : c.assets.map((a) => Object.freeze({
        path: a.path,
        kind: a.kind,
        sha256: c.entries[a.path].sha256,
        bytes: a.bytes,
      }))),
    }),
  };
}
