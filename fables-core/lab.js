/*! FablesCore lab: the Give feedback panel for Fables Lab. */
// One panel, opened from the Lab page (collegeville.github.io/lab/) or from inside a Lab game. Its
// whole job is to help an invited tester write a message to the person who invited them: which
// game, the results played on this device (filled in, removable), three optional taps (Keep it?
// Which name? Anything else?), and the finished message with Share (the device's share sheet)
// and Copy. The site sends nothing: no form, no server, no address. The message leaves the device
// only when the tester shares it themselves. See docs/LAB.md.
//
//   FablesLab.feedback({ games: [{ id: 'lab-steps', names: ['StepFables', 'BalanceKids', 'UndoFables'], stars: true }], game: 'lab-steps' })
//
// Load after fables.js. Code: MIT, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.FablesLab = factory(root);
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';
  if (!win) return {};
  const doc = win.document;

  function el(tag, attrs, ...children) {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c);
    return node;
  }

  function storage() {
    try {
      return win.localStorage;
    } catch {
      return win.Fables.memoryStorage();
    }
  }

  // games: [{ id, names, stars }]; game: the id to preselect (from inside a game).
  function feedback({ games = [], game = null } = {}) {
    const F = win.Fables;
    const opener = doc.activeElement;
    const state = { id: game ?? (games.length === 1 ? games[0].id : null), keep: null, name: null, results: '', pasted: '', comment: '', resultsFor: null };
    const current = () => games.find((g) => g.id === state.id) ?? null;
    const message = () => {
      const g = current();
      if (!g) return '';
      const results = [state.results, state.pasted].map((t) => t.trim()).filter(Boolean).join(' ');
      return F.lab.message({ names: g.names, keep: state.keep, name: state.name, results, comment: state.comment });
    };

    const sheet = el('section', { class: 'fables-lab-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fables-lab-title' });
    const panel = el('div', { class: 'fables-lab-panel', onclick: (e) => { if (e.target === panel) close(); } }, sheet);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() {
      panel.remove();
      doc.removeEventListener('keydown', onKey);
      opener?.focus?.();
    }

    // A row of choices; one may be picked, and picking it again clears it.
    const choices = (label, options, value, set) => el('div', { class: 'fables-lab-choices', role: 'group', 'aria-label': label },
      options.map(([v, text]) => el('button', { type: 'button', 'aria-pressed': String(value === v), onclick: () => { set(value === v ? null : v); draw(); } }, text)));

    function draw() {
      const g = current();
      if (g && state.resultsFor !== g.id) {
        state.results = F.lab.results(storage(), g.id, { stars: !!g.stars });
        state.resultsFor = g.id;
        state.name = null;
      }
      const results = el('textarea', { 'aria-label': 'Your results', oninput: (e) => { state.results = e.target.value; preview.textContent = message(); } });
      results.value = state.results;
      const pasted = el('textarea', { 'aria-label': 'Paste a result from another device', placeholder: 'Paste a result from another device (optional)', oninput: (e) => { state.pasted = e.target.value; preview.textContent = message(); } });
      pasted.value = state.pasted;
      const comment = el('textarea', { 'aria-label': 'Anything else?', placeholder: 'Anything else? (optional)', oninput: (e) => { state.comment = e.target.value; preview.textContent = message(); } });
      comment.value = state.comment;
      const preview = el('p', { class: 'fables-lab-message', 'aria-live': 'polite' }, message());
      const status = el('p', { role: 'status', class: 'fables-lab-status' });
      // replaceChildren would print nested lists as text: flatten them, and drop the empty ones.
      const parts = (...xs) => xs.flat(Infinity).filter((x) => x != null && x !== false);
      sheet.replaceChildren(...parts(
        el('button', { type: 'button', class: 'fables-lab-close', 'aria-label': 'Close', onclick: close }, '×'),
        el('h2', { id: 'fables-lab-title' }, 'Give feedback'),
        el('p', {}, 'Invited to try these out? This helps you write a message. Send it to the person who invited you. Nothing is sent until you share it yourself.'),
        games.length > 1 || !g ? [el('h3', {}, 'Which game?'), choices('Which game?', games.map((x) => [x.id, x.names.map((n) => `${n}?`).join(' ')]), state.id, (v) => { state.id = v; })] : null,
        g ? [
          el('h3', {}, 'Results, filled in for you'),
          state.results ? [results, el('p', {}, el('button', { type: 'button', class: 'fables-link-button', onclick: () => { state.results = ''; draw(); } }, 'Remove my results'))] : el('p', {}, 'Nothing played on this device yet.'),
          pasted,
          el('h3', {}, 'Keep it?'),
          choices('Keep it?', [['keep', 'Keep it'], ['unsure', 'Not sure'], ['no', 'Not for me']], state.keep, (v) => { state.keep = v; }),
          el('h3', {}, 'Which name do you like?'),
          choices('Which name do you like?', [...g.names.map((n) => [n, n]), ['none', 'None of these']], state.name, (v) => { state.name = v; }),
          el('h3', {}, 'Anything else?'),
          comment,
          el('h3', {}, 'Your message'),
          preview,
          el('p', { class: 'fables-actions' },
            typeof win.navigator?.share === 'function' && el('button', { type: 'button', class: 'fables-button', onclick: async () => {
              try { await win.navigator.share({ text: message() }); status.textContent = 'Shared.'; } catch { /* the tester closed the share sheet */ }
            } }, 'Share'),
            el('button', { type: 'button', class: `fables-button${typeof win.navigator?.share === 'function' ? ' secondary' : ''}`, onclick: async () => {
              try { await win.navigator.clipboard.writeText(message()); status.textContent = 'Copied. Paste it into a message to the person who invited you.'; } catch { status.textContent = 'Copy didn’t work here: select the message and copy it.'; }
            } }, 'Copy')),
          status,
        ] : null));
    }

    draw();
    doc.body.append(panel);
    doc.addEventListener('keydown', onKey);
    sheet.querySelector('button:not(.fables-lab-close), textarea')?.focus();
    return { close, message };
  }

  return { feedback };
});
