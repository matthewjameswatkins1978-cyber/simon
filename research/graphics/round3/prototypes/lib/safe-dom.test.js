/*
 * safe-dom.test.js — SIMON-GRAPHICS-003 evidence for safe SVG/DOM construction.
 * The hostile payloads mirror Round 2's F05 probe set, re-targeted at DOM.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSceneDom, serializeNode } from './safe-dom.js';
import { createFakeDom } from '../testing/fake-dom.js';

const dom = () => createFakeDom();

const goodScene = () => ({
  width: 100,
  height: 80,
  background: '#101418',
  elements: [
    { type: 'line', x1: 0, y1: 0, x2: 10, y2: 10, stroke: '#e4572e', 'stroke-width': 2 },
    { type: 'circle', cx: 5, cy: 5, r: 2, fill: '#669bbc' },
    { type: 'text', x: 1, y: 2, content: 'hello & <friends>', fill: '#ffffff', 'font-size': 12 },
  ],
});

test('safe-dom: valid scene builds nodes; responsive default; text inert', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const res = renderSceneDom(container, goodScene(), doc);
  assert.equal(res.ok, true);
  assert.equal(res.count, 3);
  const xml = serializeNode(res.root);
  assert.ok(xml.indexOf('viewBox="0 0 100 80"') !== -1);
  assert.ok(xml.indexOf('width="100%"') !== -1, 'responsive by default');
  assert.ok(xml.indexOf('preserveAspectRatio') !== -1);
  assert.ok(xml.indexOf('&amp; &lt;friends&gt;') !== -1, 'text content is escaped, not parsed');
  assert.ok(xml.indexOf('<script') === -1);
  assert.equal(container.childNodes.length, 1);
});

test('safe-dom: responsive=false keeps fixed pixel size', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const res = renderSceneDom(container, goodScene(), doc, { responsive: false });
  assert.equal(res.ok, true);
  assert.equal(res.root.getAttribute('width'), '100');
  assert.equal(res.root.getAttribute('height'), '80');
});

test('safe-dom: F05 probe a" b="c style attribute smuggle is refused, zero output', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const scene = goodScene();
  scene.elements = [{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, stroke: '#e4572e', onclick: 'a" b="c' }];
  const res = renderSceneDom(container, scene, doc);
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'ATTR_NOT_ALLOWED');
  assert.equal(container.childNodes.length, 0, 'fail-closed: container untouched');
});

test('safe-dom: <script> label content is accepted as inert text, escaped on serialisation', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const scene = goodScene();
  scene.elements = [{ type: 'text', x: 1, y: 2, content: '<script>alert(1)</script>', fill: '#ffffff', 'font-size': 12 }];
  const res = renderSceneDom(container, scene, doc);
  assert.equal(res.ok, true);
  const xml = serializeNode(res.root);
  assert.ok(xml.indexOf('&lt;script&gt;') !== -1);
  assert.ok(xml.indexOf('<script>') === -1);
  const textNode = res.root.childNodes[1].childNodes[0];
  assert.equal(textNode.nodeType, 3, 'content becomes a text node (inert by construction)');
});

test('safe-dom: invalid colour refused with zero output', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const scene = goodScene();
  scene.elements = [{ type: 'circle', cx: 1, cy: 1, r: 2, fill: 'red; onload=alert(1)' }];
  const res = renderSceneDom(container, scene, doc);
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'COLOR_INVALID');
  assert.equal(container.childNodes.length, 0);
});

test('safe-dom: raw path data smuggle refused (points/segments only)', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const scene = goodScene();
  scene.elements = [{ type: 'path', d: 'M0 0 L1 1', stroke: '#e4572e', 'stroke-width': 2 }];
  const res = renderSceneDom(container, scene, doc);
  assert.equal(res.ok, false, 'raw d attribute must never pass validation');
  assert.equal(container.childNodes.length, 0);
});

test('safe-dom: unknown element type and NaN/OOB numbers refused', () => {
  const doc = dom();
  const container = doc.createElement('div');
  for (const el of [
    { type: 'script', content: 'x', fill: '#ffffff', 'font-size': 12 },
    { type: 'line', x1: NaN, y1: 0, x2: 1, y2: 1, stroke: '#e4572e', 'stroke-width': 2 },
    { type: 'circle', cx: 0, cy: 0, r: -5, fill: '#e4572e' },
    { type: 'polyline', points: [{ x: 0, y: 0 }], stroke: '#e4572e', 'stroke-width': 2 },
  ]) {
    const scene = goodScene();
    scene.elements = [el];
    const res = renderSceneDom(container, scene, doc);
    assert.equal(res.ok, false, 'should refuse: ' + JSON.stringify(el));
    assert.equal(container.childNodes.length, 0);
  }
});

test('safe-dom: caps preflighted (too many elements, oversized text)', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const many = goodScene();
  many.elements = Array.from({ length: 501 }, () => ({ type: 'circle', cx: 1, cy: 1, r: 1, fill: '#e4572e' }));
  assert.equal(renderSceneDom(container, many, doc).error.code, 'SCENE_TOO_MANY_ELEMENTS');
  const long = goodScene();
  long.elements = [{ type: 'text', x: 1, y: 2, content: 'x'.repeat(65), fill: '#ffffff', 'font-size': 12 }];
  assert.equal(renderSceneDom(container, long, doc).error.code, 'TEXT_TOO_LONG');
  assert.equal(container.childNodes.length, 0);
});

test('safe-dom: hostile batch — every result is a clean refusal or escaped output', () => {
  const doc = dom();
  const container = doc.createElement('div');
  const payloads = [
    { type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, stroke: '#e4572e', 'stroke-width': 2, onmouseover: 'x' },
    { type: 'text', x: 0, y: 0, content: 'a" b="c', fill: '#ffffff', 'font-size': 10 },
    { type: 'circle', cx: 0, cy: 0, r: 1, fill: '#gg0000' },
    { type: 'text', x: 0, y: 0, content: '</svg><img src=x onerror=alert(1)>', fill: '#ffffff', 'font-size': 10 },
    { type: 'line', x1: '0', y1: 0, x2: 1, y2: 1, stroke: '#e4572e', 'stroke-width': 2 },
    { type: 'circle', cx: 0, cy: 0, r: 1, fill: '#e4572e', stroke: '#e4572e', 'stroke-width': 2 },
  ];
  for (const el of payloads) {
    const scene = goodScene();
    scene.elements = [el];
    container.replaceChildren(); // each probe starts from a clean container
    const res = renderSceneDom(container, scene, doc);
    if (res.ok) {
      const xml = serializeNode(res.root);
      assert.ok(xml.indexOf('onerror') === -1 || xml.indexOf('&lt;') !== -1, 'output escaped');
      assert.ok(xml.indexOf('b="c') === -1, 'attribute smuggle cannot survive serialisation');
    } else {
      assert.equal(container.childNodes.length, 0, 'refusal leaves container untouched');
    }
  }
});

test('safe-dom: source scan — no HTML string parsing or dynamic code in safe-dom.js', () => {
  const src = readFileSync(new URL('./safe-dom.js', import.meta.url), 'utf8');
  for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'DOMParser', 'eval(', 'new Function', 'document.write']) {
    assert.ok(src.indexOf(banned) === -1, 'banned API found: ' + banned);
  }
});
