// Keyboard helpers: binding lookup and speed stepping. Pure, no DOM.
(function (root) {
  'use strict';

  const D = (typeof module !== 'undefined' && module.exports) ? require('./defaults.js') : root.VSG;

  /** Action bound to a KeyboardEvent.code, or null. */
  function actionForCode(code, keys) {
    if (!code) return null;
    for (const [action, bound] of Object.entries(keys)) {
      if (bound && bound === code) return action;
    }
    return null;
  }

  /** Human label for a KeyboardEvent.code: 'KeyD' → 'D', 'Digit1' → '1'. */
  function codeLabel(code) {
    if (!code) return '—';
    let m = code.match(/^Key([A-Z])$/);
    if (m) return m[1];
    m = code.match(/^(?:Digit|Numpad)(\d)$/);
    if (m) return m[1];
    return code;
  }

  /** current ± step, rounded to 0.01 and kept inside [minSpeed, maxSpeed]. */
  function stepSpeed(current, direction, settings) {
    const next = D.roundSpeed(current + direction * settings.step);
    return D.roundSpeed(D.clamp(next, settings.minSpeed, settings.maxSpeed));
  }

  /**
   * Toggle-style jump (R → 1.0, G → preferred): go to target; if already at the
   * target and there is a remembered previous speed, go back to it.
   * Returns { speed, remember } — remember = speed to store as "previous".
   */
  function toggleSpeed(current, target, previous) {
    if (Math.abs(current - target) < 0.005 && typeof previous === 'number' && Math.abs(previous - target) >= 0.005) {
      return { speed: previous, remember: null };
    }
    return { speed: target, remember: current };
  }

  const api = { actionForCode, codeLabel, stepSpeed, toggleSpeed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VSG = Object.assign(root.VSG || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
