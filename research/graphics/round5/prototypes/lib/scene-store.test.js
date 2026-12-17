/*
 * scene-store.test.js — SIMON-GRAPHICS-005 evidence for validated visual
 * scene add/replace/clear with fail-closed atomicity.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSceneStore } from './scene-store.js';

const scene = (fill = '#e4572e') => ({
  width: 100,
  height: 100,
  background: '#101418',
  elements: [{ type: 'circle', cx: 50, cy: 50, r: 10, fill }],
});

test('scene-store: add/replace/remove/clear with id discipline', () => {
  const s = createSceneStore();
  assert.equal(s.ok, true);
  const st = s;
  assert.equal(st.add('a', scene()).ok, true);
  assert.equal(st.add('a', scene()).error.code, 'SCENE_ID_TAKEN');
  assert.equal(st.replace('missing', scene()).error.code, 'SCENE_UNKNOWN');
  assert.equal(st.replace('a', scene('#669bbc')).ok, true);
  assert.equal(st.snapshot()[0].scene.elements[0].fill, '#669bbc');
  assert.equal(st.remove('a').ok, true);
  assert.equal(st.snapshot().length, 0);
  st.add('x', scene());
  assert.equal(st.clear().cleared, 1);
});

test('scene-store: validation is fail-closed — refused ops leave the store byte-identical', () => {
  const st = createSceneStore();
  st.add('a', scene());
  const before = JSON.stringify(st.snapshot());
  assert.equal(st.add('b', scene('red; drop table')).error.code, 'COLOR_INVALID');
  assert.equal(st.replace('a', { width: -1, height: 10, background: '#101418', elements: [] }).error.code, 'SCENE_SIZE_INVALID');
  assert.equal(JSON.stringify(st.snapshot()), before);
  assert.equal(st.stats().refused, 2);
});

test('scene-store: caps are enforced', () => {
  const st = createSceneStore({ maxScenes: 1 });
  st.add('a', scene());
  assert.equal(st.add('b', scene()).error.code, 'SCENE_CAP');
});

test('scene-store: snapshot is frozen, insertion-ordered, deterministic', () => {
  const st = createSceneStore();
  st.add('z', scene());
  st.add('a', scene('#669bbc'));
  const snap = st.snapshot();
  assert.deepEqual(snap.map((x) => x.id), ['z', 'a']);
  assert.ok(Object.isFrozen(snap));
  assert.equal(JSON.stringify(st.snapshot()), JSON.stringify(snap));
});

test('scene-store: planOps is atomic — one bad op refuses the whole batch', () => {
  const st = createSceneStore();
  st.add('a', scene());
  const before = JSON.stringify(st.snapshot());
  const bad = st.planOps([
    { op: 'add', id: 'b', scene: scene('#669bbc') },
    { op: 'replace', id: 'a', scene: scene('nope') },
  ]);
  assert.equal(bad.ok, false);
  assert.equal(JSON.stringify(st.snapshot()), before, 'nothing applied');
  const good = st.planOps([
    { op: 'add', id: 'b', scene: scene('#669bbc') },
    { op: 'remove', id: 'a' },
  ]);
  assert.equal(good.ok, true);
  const applied = good.apply();
  assert.equal(applied.ok, true);
  assert.deepEqual(st.snapshot().map((x) => x.id), ['b']);
});

test('scene-store: planOps refuses unknown ops and shape errors', () => {
  const st = createSceneStore();
  assert.equal(st.planOps('nope').error.code, 'OPS_SHAPE');
  assert.equal(st.planOps([{ op: 'teleport', id: 'x' }]).error.code, 'OPS_UNKNOWN');
  assert.equal(st.planOps([{ op: 'remove', id: 'ghost' }]).error.code, 'SCENE_UNKNOWN');
  assert.equal(st.planOps([{ op: 'add', id: 'x', scene: scene() }, { op: 'add', id: 'x', scene: scene() }]).error.code, 'SCENE_ID_TAKEN');
});
