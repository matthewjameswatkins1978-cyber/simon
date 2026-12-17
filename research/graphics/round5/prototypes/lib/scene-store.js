/*
 * scene-store.js — SIMON-GRAPHICS-005 validated visual scene operations
 * (research prototype, zero dependencies).
 *
 * The performance surface for visuals is three operations — add / replace /
 * clear (plus remove) — all validated FAIL-CLOSED through the round-2 SVG
 * policy builder before anything changes: a refused operation leaves the
 * store byte-identical (atomic; the transactional swap in live-set.js relies
 * on this to apply audio+visual together or not at all).
 *
 * Snapshots are frozen, deterministic (insertion-ordered) and safe to hand to
 * any renderer (round-3 safe-dom builds DOM from exactly this shape).
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const MAX_SCENES = 32;

export function createSceneStore(options) {
  const o = options || {};
  const maxScenes = o.maxScenes === undefined ? MAX_SCENES : o.maxScenes;
  if (!Number.isSafeInteger(maxScenes) || maxScenes < 1) return err('STORE_MAX_SCENES');

  const scenes = new Map(); // id -> scene (validated)
  let seq = 0;
  const counts = { added: 0, replaced: 0, removed: 0, cleared: 0, refused: 0 };

  function validate(scene) {
    const res = R.buildSvg(scene);
    if (!res.ok) {
      counts.refused += 1;
      return res;
    }
    return { ok: true };
  }

  const api = {
    validate,
    stats: () => ({ ...counts, size: scenes.size }),

    /* add(id, scene): new id only. */
    add(id, scene) {
      const key = String(id);
      if (scenes.has(key)) return err('SCENE_ID_TAKEN');
      if (scenes.size >= maxScenes) return err('SCENE_CAP');
      const v = validate(scene);
      if (!v.ok) return v;
      scenes.set(key, scene);
      counts.added += 1;
      seq += 1;
      return { ok: true, id: key, seq };
    },

    /* replace(id, scene): existing id; refused ops leave the old scene intact. */
    replace(id, scene) {
      const key = String(id);
      if (!scenes.has(key)) return err('SCENE_UNKNOWN');
      const v = validate(scene);
      if (!v.ok) return v;
      scenes.set(key, scene);
      counts.replaced += 1;
      seq += 1;
      return { ok: true, id: key, seq };
    },

    remove(id) {
      const key = String(id);
      if (!scenes.delete(key)) return err('SCENE_UNKNOWN');
      counts.removed += 1;
      seq += 1;
      return { ok: true, id: key, seq };
    },

    clear() {
      const had = scenes.size;
      scenes.clear();
      counts.cleared += 1;
      seq += 1;
      return { ok: true, cleared: had, seq };
    },

    /* snapshot(): frozen insertion-ordered copy for renderers/oracles. */
    snapshot() {
      return Object.freeze(Array.from(scenes, ([id, scene]) => Object.freeze({ id, scene })));
    },

    /*
     * planOps(ops): dry-run a list of ops against a COPY — the transactional
     * validation half. Returns { ok, apply } where apply() commits the SAME
     * validated ops atomically (all-or-nothing).
     */
    planOps(ops) {
      if (!Array.isArray(ops)) return err('OPS_SHAPE');
      const draft = new Map(scenes);
      for (const op of ops) {
        if (!op || typeof op !== 'object') return err('OPS_SHAPE');
        const key = String(op.id);
        if (op.op === 'add') {
          if (draft.has(key)) { counts.refused += 1; return err('SCENE_ID_TAKEN'); }
          if (draft.size >= maxScenes) { counts.refused += 1; return err('SCENE_CAP'); }
          const v = validate(op.scene);
          if (!v.ok) return v;
          draft.set(key, op.scene);
        } else if (op.op === 'replace') {
          if (!draft.has(key)) { counts.refused += 1; return err('SCENE_UNKNOWN'); }
          const v = validate(op.scene);
          if (!v.ok) return v;
          draft.set(key, op.scene);
        } else if (op.op === 'remove') {
          if (!draft.delete(key)) { counts.refused += 1; return err('SCENE_UNKNOWN'); }
        } else if (op.op === 'clear') {
          draft.clear();
        } else {
          counts.refused += 1;
          return err('OPS_UNKNOWN');
        }
      }
      return {
        ok: true,
        apply: () => {
          scenes.clear();
          for (const [k, v] of draft) scenes.set(k, v);
          seq += 1;
          return { ok: true, seq, size: scenes.size };
        },
      };
    },
  };
  return { ok: true, ...api };
}
