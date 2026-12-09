// Tiny DOM builder for extension pages. Uses textContent only (page titles are untrusted).
(function (root) {
  'use strict';
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  const fmtSpeed = (x) => (typeof x === 'number' ? (Math.round(x * 100) / 100) + '×' : '—');
  root.VSG = Object.assign(root.VSG || {}, { h, fmtSpeed });
})(globalThis);
