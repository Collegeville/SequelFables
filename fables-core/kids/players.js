/*! FablesCore kids: players for the Young Learners games. */
// Families share tablets, so each child picks their own place by tapping a picture: no typing, no
// accounts. "Who's playing?" (one big round button per player, then Add a player), adding a player
// in three taps (picture, color, level), the player's picture in the corner of every screen, and
// grown-up controls behind a press-and-hold. The list itself, per-player storage, migration and
// saving live in fables.js (Fables.kids and createStore's `player`). See docs/KIDS.md, "Players".
//
//   const store = FablesKids.players.store('catchfables');   // this tab's player's store
//   FablesKids.kit({ store, ... })                            // the kit shows "Who's playing?"
//   FablesKids.players.manage(element)                        // grown-up controls (For grown-ups)
//
// Load after fables.js and before kids/kit.js. Pictures: original drawings made with Claude, in the
// style of the robots. Code: MIT. Pictures: CC BY 4.0, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.FablesKids = Object.assign(root.FablesKids || {}, { players: factory(root) });
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';

  const LINE = '#3a4a6b';
  const s = (body) => `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
  const eye = (x, y, r = 2.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${LINE}"/>`;
  // Sixteen pictures. Each is drawn to sit on a colored circle, so it has its own light fills and
  // a dark outline, and reads in light and dark themes.
  const PICTURES = [
    { id: 'fox', name: 'Fox', svg: s(`<path d="M14 14l12 12h12l12-12-2 22c0 9-7 16-16 16s-16-7-16-16z" fill="#ff8c42" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 38c4 6 8 8 12 8s8-2 12-8c-4 1-8 2-12 2s-8-1-12-2z" fill="#fff"/>${eye(25, 33)}${eye(39, 33)}<circle cx="32" cy="44" r="2.6" fill="${LINE}"/>`) },
    { id: 'owl', name: 'Owl', svg: s(`<path d="M16 18l6 6h20l6-6v26c0 8-7 12-16 12s-16-4-16-12z" fill="#b5835a" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="25" cy="32" r="7" fill="#fff" stroke="${LINE}" stroke-width="2"/><circle cx="39" cy="32" r="7" fill="#fff" stroke="${LINE}" stroke-width="2"/>${eye(25, 32, 3)}${eye(39, 32, 3)}<path d="M29 39l3 5 3-5z" fill="#ffc94a" stroke="${LINE}" stroke-width="1.5" stroke-linejoin="round"/>`) },
    { id: 'cat', name: 'Cat', svg: s(`<path d="M14 14l10 10h16l10-10v26c0 10-8 16-18 16s-18-6-18-16z" fill="#c9c9d4" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>${eye(25, 34)}${eye(39, 34)}<path d="M29 41l3 3 3-3z" fill="#f472b6"/><path d="M12 42h10M12 47h10M42 42h10M42 47h10" stroke="${LINE}" stroke-width="1.5" stroke-linecap="round"/>`) },
    { id: 'fish', name: 'Fish', svg: s(`<path d="M10 32c8-12 22-14 34-6l10-8v28l-10-8c-12 8-26 6-34-6z" fill="#7cc0ff" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>${eye(22, 30, 3)}<path d="M30 24c3 5 3 11 0 16" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>`) },
    { id: 'turtle', name: 'Turtle', svg: s(`<circle cx="52" cy="34" r="6" fill="#7ddc8c" stroke="${LINE}" stroke-width="2.5"/>${eye(54, 33, 1.8)}<path d="M10 40c0-12 9-20 21-20s21 8 21 20z" fill="#2e9e6b" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 40v6M42 40v6" stroke="${LINE}" stroke-width="5" stroke-linecap="round"/><path d="M22 30l9-5 9 5-3 9h-12z" fill="#7ddc8c"/>`) },
    { id: 'frog', name: 'Frog', svg: s(`<circle cx="22" cy="20" r="8" fill="#7ddc8c" stroke="${LINE}" stroke-width="2.5"/><circle cx="42" cy="20" r="8" fill="#7ddc8c" stroke="${LINE}" stroke-width="2.5"/>${eye(22, 20, 3)}${eye(42, 20, 3)}<path d="M10 36c0-10 10-14 22-14s22 4 22 14-10 18-22 18-22-8-22-18z" fill="#7ddc8c" stroke="${LINE}" stroke-width="2.5"/><path d="M22 40q10 7 20 0" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`) },
    { id: 'bee', name: 'Bee', svg: s(`<ellipse cx="22" cy="20" rx="9" ry="7" fill="#fff" stroke="${LINE}" stroke-width="2" opacity=".95"/><ellipse cx="42" cy="20" rx="9" ry="7" fill="#fff" stroke="${LINE}" stroke-width="2" opacity=".95"/><ellipse cx="32" cy="38" rx="18" ry="14" fill="#ffc94a" stroke="${LINE}" stroke-width="2.5"/><path d="M26 25v26M38 25v26" stroke="${LINE}" stroke-width="5"/>${eye(17, 36, 2.4)}`) },
    { id: 'whale', name: 'Whale', svg: s(`<path d="M8 36c0-10 10-16 24-16s22 8 22 16l6-8v14c-4 6-14 12-28 12S8 46 8 36z" fill="#4f8cff" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 40c8 6 30 8 46 0" fill="none" stroke="#fff" stroke-width="2.5"/>${eye(20, 33)}<path d="M28 18c0-6 4-8 6-6M28 18c0-6-4-8-6-6" fill="none" stroke="#7cc0ff" stroke-width="2.5" stroke-linecap="round"/>`) },
    { id: 'rocket', name: 'Rocket', svg: s(`<path d="M32 6c10 8 12 22 10 34H22c-2-12 0-26 10-34z" fill="#fff" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="32" cy="24" r="5" fill="#7cc0ff" stroke="${LINE}" stroke-width="2"/><path d="M22 32l-8 10 8 2zM42 32l8 10-8 2z" fill="#ff6b5e" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/><path d="M26 42l6 14 6-14z" fill="#ffc94a" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/>`) },
    { id: 'star', name: 'Star', svg: s(`<path d="M32 6l7.5 16 17.5 2-13 12 3.5 17.5L32 45l-15.5 8.5L20 36 7 24l17.5-2z" fill="#ffc94a" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>${eye(27, 30, 2.2)}${eye(37, 30, 2.2)}<path d="M28 36q4 3 8 0" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>`) },
    { id: 'moon', name: 'Moon', svg: s(`<path d="M40 8a24 24 0 1 0 16 38A20 20 0 0 1 40 8z" fill="#ffe08a" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>${eye(30, 30, 2.4)}<path d="M26 38q5 4 10 1" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>`) },
    { id: 'sun', name: 'Sun', svg: s(`<g stroke="#ff8c42" stroke-width="4" stroke-linecap="round"><path d="M32 4v8M32 52v8M4 32h8M52 32h8M12 12l6 6M46 46l6 6M12 52l6-6M46 18l6-6"/></g><circle cx="32" cy="32" r="15" fill="#ffc94a" stroke="${LINE}" stroke-width="2.5"/>${eye(27, 30, 2.2)}${eye(37, 30, 2.2)}<path d="M27 36q5 4 10 0" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>`) },
    { id: 'tree', name: 'Tree', svg: s(`<rect x="28" y="40" width="8" height="18" rx="2" fill="#b5835a" stroke="${LINE}" stroke-width="2.5"/><circle cx="32" cy="26" r="18" fill="#2e9e6b" stroke="${LINE}" stroke-width="2.5"/><circle cx="24" cy="22" r="3" fill="#ff6b5e"/><circle cx="38" cy="30" r="3" fill="#ff6b5e"/><circle cx="36" cy="16" r="3" fill="#ff6b5e"/>`) },
    { id: 'flower', name: 'Flower', svg: s(`<path d="M32 38v20" stroke="#2e9e6b" stroke-width="4" stroke-linecap="round"/><path d="M32 50c-6-6-12-4-14-2 4 4 10 4 14 2z" fill="#7ddc8c" stroke="${LINE}" stroke-width="1.5"/><g fill="#f9a8d4" stroke="${LINE}" stroke-width="2"><circle cx="32" cy="14" r="8"/><circle cx="44" cy="24" r="8"/><circle cx="40" cy="38" r="8"/><circle cx="24" cy="38" r="8"/><circle cx="20" cy="24" r="8"/></g><circle cx="32" cy="28" r="7" fill="#ffc94a" stroke="${LINE}" stroke-width="2"/>`) },
    { id: 'kite', name: 'Kite', svg: s(`<path d="M32 4l18 20-18 24-18-24z" fill="#a78bfa" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 4v44M14 24h36" stroke="${LINE}" stroke-width="2"/><path d="M32 48c-4 4 4 6 0 10" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/><path d="M28 52l-4 2 4 2zM34 56l4 2-4 2z" fill="#ff6b5e"/>`) },
    { id: 'boat', name: 'Boat', svg: s(`<path d="M32 8v30" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/><path d="M34 10l16 24H34z" fill="#fff" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M30 16L18 34h12z" fill="#ffc94a" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 40h48l-8 12H16z" fill="#ff6b5e" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>`) },
  ];
  const COLORS = [
    { id: 'teal', name: 'Teal', hex: '#5ec2c6' },
    { id: 'coral', name: 'Coral', hex: '#ff9f8a' },
    { id: 'gold', name: 'Gold', hex: '#ffd76a' },
    { id: 'violet', name: 'Violet', hex: '#c4b2ff' },
    { id: 'green', name: 'Green', hex: '#9fe3a9' },
    { id: 'pink', name: 'Pink', hex: '#fbc1df' },
    { id: 'sky', name: 'Sky', hex: '#a9d6ff' },
    { id: 'orange', name: 'Orange', hex: '#ffc08a' },
  ];
  const pictureOf = (id) => PICTURES.find((p) => p.id === id) ?? PICTURES[0];
  const colorOf = (id) => COLORS.find((c) => c.id === id) ?? COLORS[0];
  const LEVELS = { 1: 'Early reader', 2: 'Big kid' };
  const CHOSEN_KEY = 'fables:kids:chosen'; // sessionStorage: the player chosen in this tab

  if (!win) return { PICTURES, COLORS, pictureOf, colorOf };

  const Fables = () => win.Fables;
  const K = () => win.FablesKids;

  // The device storage, or a memory stand-in where the browser won't keep anything.
  let backing = null;
  let persistent = true;
  function storage() {
    if (backing) return backing;
    try {
      win.localStorage.setItem('fables:probe', '1');
      win.localStorage.removeItem('fables:probe');
      backing = win.localStorage;
    } catch {
      backing = Fables().memoryStorage();
      persistent = false;
    }
    return backing;
  }

  // The player chosen in this tab. A page opened fresh asks again, so the next child doesn't land
  // in a sibling's game; reloading the same tab keeps the choice. Where the browser blocks tab
  // storage, the last player stands in.
  let chosenHere = null;
  function chosen() {
    const list = Fables().kids.players(storage());
    let id = chosenHere;
    try { id = win.sessionStorage.getItem(CHOSEN_KEY) ?? id; } catch { id = id ?? Fables().kids.current(storage())?.id; }
    return list.find((p) => p.id === id) ?? null;
  }
  function choose(id) {
    chosenHere = id;
    Fables().kids.setCurrent(storage(), id);
    try { win.sessionStorage.setItem(CHOSEN_KEY, id); } catch { /* chosenHere and the last player stand in */ }
    win.location.reload();
  }
  function forget() {
    chosenHere = null;
    try { win.sessionStorage.removeItem(CHOSEN_KEY); } catch { /* nothing to forget */ }
  }
  function switchPlayer() {
    forget();
    win.location.reload();
  }

  // This tab's player's store for a game: their own records, states and settings, while saving and
  // loading (the game's Help, and the grown-up controls) cover every player at once. Before a
  // player is chosen it is a memory store, so nothing is kept for nobody.
  function store(gameId) {
    const st = storage();
    Fables().kids.migrate(st, gameId, { picture: PICTURES[0].id, color: COLORS[0].id });
    const p = chosen();
    const all = Fables().createStore(gameId, st);
    const mine = p ? Fables().createStore(gameId, st, [], { player: p.id }) : Fables().createStore(gameId, Fables().memoryStorage());
    return Object.assign(mine, { exportData: all.exportData, importData: all.importData, gameId });
  }

  const setLevel = (id, level) => Fables().kids.update(storage(), id, { level });

  // ---------------------------------------------------------------- drawing
  function el(tag, attrs, ...children) {
    const node = win.document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) node.append(c);
    return node;
  }
  // A player's picture on their color.
  const face = (picture, color, extra = '') => el('span', { class: `kids-face ${extra}`.trim(), style: `--face:${colorOf(color).hex}`, html: pictureOf(picture).svg });
  const labelOf = (p) => `${pictureOf(p.picture).name}${p.nickname ? `, ${p.nickname}` : ''}`;
  const speak = (text) => K()?.speech?.say?.(text);
  const tapped = () => K()?.speech?.markTapped?.();
  function speaker(text) {
    if (!K()?.speech?.can) return null;
    return el('button', { type: 'button', class: 'kids-speaker', 'aria-label': 'Read it to me', title: 'Read it to me', onclick: () => speak(text) }, el('span', { class: 'kids-svg', html: K().KIDS_ICON?.speaker ?? '' }));
  }
  const keptNote = () => (persistent ? null : el('p', { class: 'kids-note' }, "This browser won't keep progress after you leave, so stars last only for this visit."));

  // ---------------------------------------------------------------- "Who's playing?"
  // intro: the game's welcome words, shown while there are no players yet.
  function whoScreen(area, { intro, robots, grownUps = 'grown-ups.html' } = {}) {
    const list = Fables().kids.players(storage());
    area.replaceChildren();
    const welcome = !list.length && intro ? el('div', { class: 'kids-welcome' },
      robots ? el('div', { class: 'kids-robots' }, robots.map((r) => el('figure', {}, el('span', { class: 'kids-svg', html: K().robotSvg(r, 'happy') }), el('figcaption', {}, r.name)))) : null,
      el('div', { class: 'kids-bubble' }, el('p', {}, intro))) : null;
    area.append(el('section', { class: 'kids-who-screen', 'aria-labelledby': 'kids-who-title' },
      welcome,
      el('div', { class: 'kids-who-head' },
        speaker("Who's playing? Tap your picture."),
        el('h2', { id: 'kids-who-title', class: 'kids-who' }, "Who's playing?")),
      el('div', { class: 'kids-players' },
        list.map((p) => el('button', {
          type: 'button', class: 'kids-player', 'aria-label': labelOf(p),
          onclick: () => { tapped(); choose(p.id); },
        }, face(p.picture, p.color), p.nickname ? el('span', { class: 'kids-nick' }, p.nickname) : null)),
        list.length < Fables().kids.MAX_PLAYERS ? el('button', {
          type: 'button', class: 'kids-player kids-add', 'aria-label': 'Add a player',
          onclick: () => { tapped(); addPicture(area, { intro, robots, grownUps }); },
        }, el('span', { class: 'kids-face kids-plus', 'aria-hidden': 'true' }, '+'), el('span', { class: 'kids-nick' }, 'Add a player')) : null),
      keptNote(),
      grownUps ? el('p', { class: 'kids-grownups' }, el('a', { href: grownUps }, 'For grown-ups')) : null));
  }

  // Adding a player: picture, then color, then level (three taps).
  function step(area, title, say, body, back) {
    area.replaceChildren(el('section', { class: 'kids-who-screen kids-add-step', 'aria-labelledby': 'kids-add-title' },
      el('div', { class: 'kids-who-head' }, speaker(say), el('h2', { id: 'kids-add-title', class: 'kids-who' }, title)),
      body,
      el('p', {}, el('button', { type: 'button', class: 'kids-link', onclick: back }, 'Back'))));
  }
  function addPicture(area, opts) {
    const taken = new Set(Fables().kids.players(storage()).map((p) => p.picture));
    step(area, 'Pick your picture', 'Pick your picture.', el('div', { class: 'kids-players kids-pick' },
      PICTURES.filter((p) => !taken.has(p.id)).map((p) => el('button', {
        type: 'button', class: 'kids-player', 'aria-label': p.name,
        onclick: () => { tapped(); addColor(area, opts, p.id); },
      }, face(p.id, 'gold')))), () => whoScreen(area, opts));
  }
  function addColor(area, opts, picture) {
    step(area, 'Pick a color', 'Pick a color.', el('div', { class: 'kids-players kids-pick' },
      COLORS.map((c) => el('button', {
        type: 'button', class: 'kids-player', 'aria-label': `${pictureOf(picture).name} on ${c.name}`,
        onclick: () => { tapped(); addLevel(area, opts, picture, c.id); },
      }, face(picture, c.id)))), () => addPicture(area, opts));
  }
  function addLevel(area, opts, picture, color) {
    const nick = el('input', { type: 'text', maxlength: '20', autocomplete: 'off', 'aria-label': 'Nickname, optional, for grown-ups to type', placeholder: 'Nickname (optional)' });
    const add = (level) => {
      tapped();
      const p = Fables().kids.add(storage(), { picture, color, level, nickname: nick.value.trim() || undefined });
      choose(p.id);
    };
    const ICON = K()?.KIDS_ICON ?? {};
    step(area, 'Who is it for?', 'Early reader, or big kid?', el('div', {},
      el('div', { class: 'kids-add-preview' }, face(picture, color, 'kids-face-big')),
      el('div', { class: 'kids-levels' },
        el('button', { type: 'button', class: 'kids-big kids-level', onclick: () => add(1) }, el('span', { class: 'kids-svg', html: ICON.early ?? '' }), el('span', {}, el('b', {}, 'Early reader'), el('small', {}, 'About 5 to 7, or with a grown-up'))),
        el('button', { type: 'button', class: 'kids-big kids-level', onclick: () => add(2) }, el('span', { class: 'kids-svg', html: ICON.big ?? '' }), el('span', {}, el('b', {}, 'Big kid'), el('small', {}, 'About 8 to 12')))),
      el('p', { class: 'kids-nick-field' }, el('label', {}, el('small', {}, 'Grown-ups: a nickname is optional. The picture is enough.'), nick))), () => addColor(area, opts, picture));
  }

  // The chosen player's picture, small, for the corner of every screen; tapping it goes back to
  // "Who's playing?".
  function badge() {
    const p = chosen();
    if (!p) return null;
    return el('button', { type: 'button', class: 'kids-badge', 'aria-label': `${labelOf(p)}. Tap to change who's playing`, title: "Change who's playing", onclick: () => { tapped(); switchPlayer(); } }, face(p.picture, p.color));
  }

  // ---------------------------------------------------------------- grown-up controls
  // Behind a two-second press-and-hold, so a young child doesn't wander in. A speed bump, not a lock.
  function manage(container, { gameId, gameName } = {}) {
    const body = el('div', { class: 'kids-manage-body' });
    let timer = null;
    const open = () => { clearTimeout(timer); timer = null; gate.hidden = true; draw(); };
    const start = () => { if (!timer) timer = setTimeout(open, 2000); gate.classList.add('holding'); };
    const stop = () => { clearTimeout(timer); timer = null; gate.classList.remove('holding'); };
    const gate = el('button', {
      type: 'button', class: 'kids-hold',
      onpointerdown: start, onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } },
      onkeyup: stop, oncontextmenu: (e) => e.preventDefault(),
    }, 'Press and hold for 2 seconds to change players');
    container.replaceChildren(
      el('p', { class: 'kids-note' }, 'This is a speed bump to keep young players out, not a lock: anyone who holds the button can get in.'),
      gate, body);

    function draw() {
      const st = storage();
      const list = Fables().kids.players(st);
      body.replaceChildren(
        list.length ? el('ul', { class: 'kids-manage' }, list.map(row)) : el('p', {}, 'No players yet. Children add themselves from the game\'s first screen.'),
        gameId ? saveLoad() : null);

      function row(p) {
        const nick = el('input', { type: 'text', maxlength: '20', value: p.nickname ?? '', placeholder: 'Nickname', 'aria-label': `Nickname for ${pictureOf(p.picture).name}` });
        const pic = el('select', { 'aria-label': `Picture for ${labelOf(p)}` }, PICTURES.filter((x) => x.id === p.picture || !list.some((o) => o.picture === x.id)).map((x) => el('option', { value: x.id, selected: x.id === p.picture }, x.name)));
        const col = el('select', { 'aria-label': `Color for ${labelOf(p)}` }, COLORS.map((c) => el('option', { value: c.id, selected: c.id === p.color }, c.name)));
        const lvl = el('select', { 'aria-label': `Level for ${labelOf(p)}` }, [1, 2].map((n) => el('option', { value: String(n), selected: n === p.level }, LEVELS[n])));
        const confirm = el('span', { class: 'kids-confirm', hidden: true },
          'This removes their stars on this device. ',
          el('button', { type: 'button', onclick: () => { Fables().kids.remove(st, p.id); if (chosen()?.id === p.id) forget(); draw(); } }, 'Remove'), ' ',
          el('button', { type: 'button', onclick: () => { confirm.hidden = true; } }, 'Keep'));
        return el('li', {},
          face(p.picture, p.color),
          el('span', { class: 'kids-manage-fields' },
            pic, col, lvl, nick,
            el('button', { type: 'button', onclick: () => { Fables().kids.update(st, p.id, { picture: pic.value, color: col.value, level: Number(lvl.value), nickname: nick.value.trim() || undefined }); draw(); } }, 'Save'),
            el('button', { type: 'button', onclick: () => { confirm.hidden = false; } }, 'Remove…'),
            confirm));
      }
    }

    // Save or load every player's progress in this game at once (the game's progress file).
    function saveLoad() {
      const msg = el('p', { class: 'kids-note', role: 'status' });
      const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
        try {
          const data = JSON.parse(await file.files[0].text());
          const payload = data?.format === 'fables-progress' ? data.data : data;
          const r = Fables().createStore(gameId, storage()).importData(payload);
          msg.textContent = `Loaded: ${r.added} new results.`;
          draw();
        } catch (err) {
          msg.textContent = err.message || 'That file could not be read.';
        }
      } });
      return el('div', { class: 'kids-saveload' },
        el('button', { type: 'button', onclick: () => {
          const data = { format: 'fables-progress', game: gameId, savedAt: new Date().toISOString(), data: Fables().createStore(gameId, storage()).exportData() };
          const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: `${gameName ?? gameId}-players.json` });
          win.document.body.append(a);
          a.click();
          a.remove();
          msg.textContent = 'Saved every player\'s progress to a file.';
        } }, 'Save everyone\'s progress'),
        ' ',
        el('button', { type: 'button', onclick: () => file.click() }, 'Load progress'),
        file, msg);
    }
  }

  return { PICTURES, COLORS, pictureOf, colorOf, store, chosen, choose, switchPlayer, forget, setLevel, whoScreen, badge, manage, face, persistent: () => (storage(), persistent) };
});
