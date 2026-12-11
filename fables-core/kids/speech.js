/*! FablesCore kids: read-aloud. */
// Read-aloud for the Young Learners games, with the browser's own voice (speechSynthesis). Nothing
// is recorded and nothing is sent anywhere; the games never use a microphone.
// Browsers allow sound only after the player has tapped something, so speaking by itself waits for
// the first tap of the visit. Code: MIT, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = { speech: factory(null) };
  else root.FablesKids = Object.assign(root.FablesKids || {}, { speech: factory(root) });
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  const can = (() => { try { return !!win && 'speechSynthesis' in win && typeof win.SpeechSynthesisUtterance === 'function'; } catch { return false; } })();
  let tapped = false;
  let audio = null;
  if (win && win.document) win.document.addEventListener('pointerdown', () => { tapped = true; }, { capture: true, once: true });

  function stop() {
    try { if (can) win.speechSynthesis.cancel(); } catch { /* nothing to stop */ }
    if (audio) { audio.pause(); audio = null; }
  }

  // Speak the text now (call from a tap). Returns false where the browser has no voice.
  function say(text) {
    if (!can || !text) return false;
    stop();
    try {
      const u = new win.SpeechSynthesisUtterance(text);
      u.rate = 0.9;
      u.lang = 'en-US';
      win.speechSynthesis.speak(u);
      return true;
    } catch {
      return false;
    }
  }

  // Speak by itself, only once the player has tapped something this visit.
  const sayIfAllowed = (text) => tapped && say(text);

  // A recorded file if there is one (the welcome may one day be Mike's own voice), else the voice.
  function playOrSay(src, text) {
    stop();
    if (!win || typeof win.Audio !== 'function') return say(text);
    const a = new win.Audio(src);
    audio = a;
    let fellBack = false;
    const fallback = () => { if (!fellBack && audio === a) { fellBack = true; audio = null; say(text); } };
    a.addEventListener('error', fallback);
    a.play().catch(fallback);
    return true;
  }

  return { can, say, sayIfAllowed, playOrSay, stop, markTapped: () => { tapped = true; } };
});
