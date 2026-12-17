/*
 * fake-dom.js — test-only minimal DOM shim (NOT a prototype mechanism).
 *
 * Gives Node tests a deterministic document implementation covering exactly
 * the DOM surface safe-dom.js / embed.js use: createElementNS, createElement,
 * createTextNode, appendChild, replaceChildren, setAttribute/getAttribute,
 * addEventListener/removeEventListener (+ fire helper), textContent, focus,
 * remove. No parsing anywhere — nodes are objects, which is also how the
 * tests prove no HTML string is ever parsed to build a scene.
 */

function makeNode(doc, ns, name, nodeType) {
  const attrs = new Map();
  const listeners = new Map();
  const node = {
    nodeType, // 1 element, 3 text
    nodeName: name,
    localName: name,
    namespaceURI: ns,
    nodeValue: nodeType === 3 ? name : null,
    children: [],
    childNodes: [],
    parentNode: null,
    attributes: null,
    disabled: false,
    doc,
    appendChild(child) {
      child.parentNode = node;
      node.children.push(child);
      node.childNodes.push(child);
      return child;
    },
    replaceChildren(...kids) {
      for (const k of node.childNodes) k.parentNode = null;
      node.children = [];
      node.childNodes = [];
      for (const k of kids) node.appendChild(k);
    },
    setAttribute(name2, value) {
      attrs.set(name2, String(value));
      node.attributes = Array.from(attrs, ([n, v]) => ({ name: n, value: v }));
    },
    getAttribute(name2) {
      return attrs.has(name2) ? attrs.get(name2) : null;
    },
    removeAttribute(name2) {
      attrs.delete(name2);
      node.attributes = Array.from(attrs, ([n, v]) => ({ name: n, value: v }));
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    listenerCount(type) {
      return listeners.has(type) ? listeners.get(type).size : 0;
    },
    fire(type, ev) {
      const event = Object.assign({ type, preventDefault() { this.defaultPrevented = true; } }, ev || {});
      for (const fn of Array.from(listeners.get(type) || [])) fn(event);
      return event;
    },
    focus() {
      doc.activeElement = node;
    },
    remove() {
      if (node.parentNode) {
        const p = node.parentNode;
        p.children = p.children.filter((c) => c !== node);
        p.childNodes = p.childNodes.filter((c) => c !== node);
        node.parentNode = null;
      }
    },
    get textContent() {
      if (nodeType === 3) return node.nodeValue;
      return node.childNodes.map((c) => c.textContent).join('');
    },
    set textContent(v) {
      if (nodeType === 3) {
        node.nodeValue = String(v);
        return;
      }
      node.replaceChildren(makeNode(doc, null, String(v), 3));
    },
  };
  if (nodeType === 3) {
    // text nodes: no attribute surface
    node.setAttribute = () => {
      throw new Error('TEXT_NODE_NO_ATTRIBUTES');
    };
  }
  node.attributes = Array.from(attrs, ([n, v]) => ({ name: n, value: v }));
  return node;
}

export function createFakeDom() {
  const doc = {
    activeElement: null,
    createElementNS(ns, name) {
      return makeNode(doc, ns, name, 1);
    },
    createElement(name) {
      return makeNode(doc, null, name, 1);
    },
    createTextNode(text) {
      return makeNode(doc, null, String(text), 3);
    },
  };
  return doc;
}

/* createMatchMedia(initial): injectable matchMedia stub with change support. */
export function createMatchMedia(initialReduce) {
  let reduce = !!initialReduce;
  const listeners = new Set();
  const fn = (query) => ({
    matches: query.indexOf('prefers-reduced-motion') !== -1 ? reduce : false,
    media: query,
    addEventListener(type, cb) {
      if (type === 'change') listeners.add(cb);
    },
    removeEventListener(type, cb) {
      listeners.delete(cb);
    },
  });
  fn.setReduce = (v) => {
    reduce = !!v;
    for (const cb of listeners) cb({ matches: reduce });
  };
  return fn;
}
