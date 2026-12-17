/*
 * safe-dom.js — SIMON-GRAPHICS-003 safe SVG/DOM construction
 * (research prototype, zero dependencies).
 *
 * Round 2 proved fail-closed SVG *string* emission. This module extends the
 * same policy to live DOM construction WITHOUT any string-HTML parsing:
 *   1. the scene descriptor is validated fail-closed through Round 2's
 *      SimonTimed.buildSvg (on ANY violation: error record, container
 *      untouched, zero nodes created);
 *   2. only validated descriptors are turned into nodes via createElementNS /
 *      createTextNode / setAttribute — never HTML string parsing of any kind
 *      (asserted by source-scan test);
 *   3. responsive output: width="100%" + viewBox + preserveAspectRatio so one
 *      validated render scales to any container without re-rendering pixels.
 *
 * `serializeNode` is a test/diagnostic walker producing escaped XML — used to
 * assert well-formedness of what was actually built (the evidence, not a
 * claim).
 */
import '../../../round2/prototypes/lib/timed.js';

const R = globalThis.SimonTimed;

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const SVG_NS = 'http://www.w3.org/2000/svg';
const COLOR_ATTRS = ['stroke', 'fill'];
const NUM_ATTRS = ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'x', 'y', 'stroke-width', 'font-size'];

function attrString(name, value) {
  if (COLOR_ATTRS.indexOf(name) !== -1) {
    const c = R.checkColor(value);
    return c.ok ? c.value : null;
  }
  if (name === 'content') {
    const t = R.escapeText(value);
    return t.ok ? t.value : null;
  }
  if (NUM_ATTRS.indexOf(name) !== -1) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    return value.toFixed(2);
  }
  return null;
}

function pointsAttr(kind, value) {
  const max = kind === 'points' ? R.CAPS.maxPathPoints : R.CAPS.maxPathPoints;
  if (!Array.isArray(value) || value.length < 2 || value.length > max) return null;
  const pts = [];
  for (const p of value) {
    if (!p || typeof p !== 'object') return null;
    const x = attrString('x', p.x);
    const y = attrString('y', p.y);
    if (x === null || y === null) return null;
    pts.push(x + ',' + y);
  }
  return kind === 'points' ? pts.join(' ') : 'M' + pts.join('L');
}

/*
 * renderSceneDom(container, scene, doc, opts?) -> { ok:true, root, count } | { ok:false, error }
 * opts.responsive (default true): width="100%" + preserveAspectRatio.
 * Fail-closed: validation happens BEFORE any node is created; on violation the
 * container is never touched.
 */
export function renderSceneDom(container, scene, doc, opts) {
  if (!container || typeof container.replaceChildren !== 'function') return err('DOM_CONTAINER');
  if (!doc || typeof doc.createElementNS !== 'function') return err('DOM_DOCUMENT');
  const validated = R.buildSvg(scene);
  if (!validated.ok) return validated; // fail-closed: zero output, container untouched
  const responsive = !opts || opts.responsive !== false;

  try {
    const root = doc.createElementNS(SVG_NS, 'svg');
    root.setAttribute('viewBox', '0 0 ' + scene.width + ' ' + scene.height);
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    if (responsive) {
      root.setAttribute('width', '100%');
      root.setAttribute('role', 'img');
    } else {
      root.setAttribute('width', String(scene.width));
      root.setAttribute('height', String(scene.height));
    }

    const bg = doc.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('x', '0');
    bg.setAttribute('y', '0');
    bg.setAttribute('width', String(scene.width));
    bg.setAttribute('height', String(scene.height));
    const bgFill = R.checkColor(scene.background);
    bg.setAttribute('fill', bgFill.value);
    root.appendChild(bg);

    let count = 0;
    for (const el of scene.elements) {
      const node = doc.createElementNS(SVG_NS, el.type);
      for (const name of Object.keys(el)) {
        if (name === 'type') continue;
        if (name === 'points' || name === 'segments') {
          const rendered = pointsAttr(name, el[name]);
          if (rendered === null) return err('POINTS_INVALID');
          node.setAttribute(name === 'points' ? 'points' : 'd', rendered);
        } else if (name === 'content') {
          const t = R.escapeText(el[name]);
          if (!t.ok) return t;
          node.appendChild(doc.createTextNode(el[name])); // text node: inert by construction
        } else {
          const rendered = attrString(name, el[name]);
          if (rendered === null) return err('ATTR_INVALID:' + name);
          node.setAttribute(name, rendered);
        }
      }
      root.appendChild(node);
      count += 1;
    }
    container.replaceChildren(root);
    return { ok: true, root, count };
  } catch (e) {
    return err('DOM_CONSTRUCTION:' + String(e && e.message ? e.message : e));
  }
}

/* serializeNode(node) -> escaped XML string (diagnostics/tests). */
export function serializeNode(node) {
  if (!node) return '';
  if (node.nodeType === 3) {
    return String(node.nodeValue)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const tag = node.localName || node.nodeName;
  const attrs = [];
  const rawAttrs = node.attributes || [];
  const entries = Array.isArray(rawAttrs)
    ? rawAttrs.map((a) => [a.name, a.value])
    : Object.entries(rawAttrs);
  for (const [name, value] of entries) {
    attrs.push(name + '="' + String(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;') + '"');
  }
  const kids = (node.childNodes || node.children || [])
    .map(serializeNode).join('');
  return '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '') + '>' + kids + '</' + tag + '>';
}
