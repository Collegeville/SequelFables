/*! FablesCore kids: read-aloud. */
// Read-aloud for the Young Learners games, with the browser's own voice (speechSynthesis). Nothing
// is recorded and nothing is sent anywhere; the games never use a microphone.
// Browsers allow sound only after the player has tapped something, so speaking by itself waits for
// the first tap of the visit. Code: MIT, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = { speech: factory(null), makeSpeech: factory };
  else root.FablesKids = Object.assign(root.FablesKids || {}, { speech: factory(root) });
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  const can = (() => { try { return !!win && 'speechSynthesis' in win && typeof win.SpeechSynthesisUtterance === 'function'; } catch { return false; } })();
  let tapped = false;
  let audio = null;
  if (win && win.document) win.document.addEventListener('pointerdown', () => { tapped = true; }, { capture: true, once: true });

  // How long to wait between sentences, so a screen's lines don't run together.
  const PAUSE_MS = 450;
  let turn = 0; // bumped by stop(), so a reading that was stopped never starts its next sentence
  let timer = null;
  let current = null; // kept so the browser can't drop the utterance (and its onend) mid-sentence

  function stop() {
    turn += 1;
    if (timer) { clearTimeout(timer); timer = null; }
    current = null;
    try { if (can) win.speechSynthesis.cancel(); } catch { /* nothing to stop */ }
    if (audio) { audio.pause(); audio = null; }
  }

  // One voice, chosen the same way every time (TeachFables issue #5). Left to itself, a browser
  // may read with a different voice from one visit to the next, and some of those blur words.
  // Prefer, in order: a voice named as high quality (Enhanced, Premium, Natural, Neural), a
  // well-known clear one, any US English voice on the device, then any US English voice; never a
  // novelty voice (Apple's Bells, Zarvox and the like). Null keeps the browser's default.
  const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|pipe organ)\b/i;
  const GOOD = /\b(enhanced|premium|natural|neural)\b/i;
  const KNOWN = /\b(samantha|ava|allison|susan|google us english|aria|jenny|zira)\b/i;
  function pickVoice(voices) {
    const us = (voices ?? []).filter((v) => v && /^en[-_]US$/i.test(v.lang ?? '') && !NOVELTY.test(v.name ?? ''));
    if (!us.length) return null;
    const score = (v) => (GOOD.test(v.name) ? 8 : 0) + (KNOWN.test(v.name) ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
    return us.reduce((best, v) => (score(v) > score(best) ? v : best), us[0]);
  }
  let voice = null;
  function chooseVoice() {
    try { voice = pickVoice(win.speechSynthesis.getVoices()); } catch { voice = null; }
  }
  if (can) {
    chooseVoice();
    try { win.speechSynthesis.addEventListener('voiceschanged', chooseVoice); } catch { /* the list is read when speaking */ }
  }

  // Math written for the eye, said for the ear: 3x + 7 = 67 becomes "3 x plus 7 equals 67", and
  // the minus sign (−) is "minus" with spaces around it (x − 8) and "negative" when it is attached
  // to its number (x = −4).
  function spoken(text) {
    return String(text)
      .replace(/(\d)\(([^()]+)\)/g, '$1 times, $2,')
      .replace(/×\s*\(([^()]+)\)/g, '×, $1,')
      .replace(/(^|[\s(=+×÷])−(?=[\dx(])/g, '$1negative ')
      .replace(/\s*−\s*/g, ' minus ')
      .replace(/([\dx)]) - (?=[\dx(])/g, '$1 minus ')
      .replace(/\s*\+\s*/g, ' plus ')
      .replace(/\s*=\s*/g, ' equals ')
      .replace(/\s*×\s*/g, ' times ')
      .replace(/\s*÷\s*/g, ' divided by ')
      .replace(/(\d)x\b/g, '$1 x')
      .replace(/[✓✔]/g, '')
      .replace(/\s+([,.!?])/g, '$1')
      .replace(/,([.!?])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // The sentences of a text, each read with a short pause after it.
  const pieces = (text) => String(text).split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean);

  // Speak the text now (call from a tap), a sentence at a time. Returns false where the browser has
  // no voice.
  function say(text) {
    if (!can || !text) return false;
    stop();
    const mine = turn;
    const queue = pieces(spoken(text));
    const next = () => {
      timer = null;
      if (mine !== turn || !queue.length) return;
      const u = new win.SpeechSynthesisUtterance(queue.shift());
      u.rate = 0.9;
      u.lang = 'en-US';
      if (!voice) chooseVoice(); // some browsers list their voices only once asked
      if (voice) u.voice = voice;
      let done = false;
      const after = () => {
        if (done || mine !== turn) return;
        done = true;
        timer = setTimeout(next, PAUSE_MS);
      };
      u.onend = after;
      u.onerror = after;
      current = u;
      win.speechSynthesis.speak(u);
    };
    try {
      next();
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

  return { can, say, sayIfAllowed, playOrSay, stop, spoken, pieces, pickVoice, PAUSE_MS, markTapped: () => { tapped = true; } };
});
