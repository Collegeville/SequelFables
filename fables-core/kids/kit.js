/*! FablesCore kids: the screens the Young Learners games share. */
// "Who's playing?" (with kids/players.js) or the level welcome, the level bar, the robot with its speech bubble, the board,
// big answer buttons with a picture beside every word, and read-aloud. A game supplies only its
// own boards and answers. Load after kids/robots.js, kids/robot.js and kids/speech.js, and style
// with kids/kids.css. See docs/KIDS.md.
//
//   const kit = FablesKids.kit({ store, intro: 'Hi! We are ...', grownUps: 'grown-ups.html' });
//   render(puzzle, area, play) {
//     const level = kit.levelOf(puzzle, play.answers);
//     if (!level) return kit.welcome(area, () => render(puzzle, area, play));
//     const d = puzzle[level];
//     kit.screen(area, { puzzle, play, level, say: d.say, ask: d.ask, speak: '...', hint: d.hint,
//       board: [...nodes], answers: kit.answers(play, level, [{ v: true, label: 'Yes', icon: kit.ICON.yes }], d.answer),
//       redraw: () => render(puzzle, area, play) });
//   }
//
// Puzzles carry both levels' data as `early` and `big` (a daily puzzle) or one of them (an
// Unlimited puzzle), a `robot` index into ROBOTS, and text that says {R} for the robot's name.
// Answers are submitted as { lvl, v }, so a puzzle is checked at the level it was played.
// Code: MIT, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null, null);
  else root.FablesKids = Object.assign(root.FablesKids || {}, factory(root, root.FablesKids));
})(typeof self !== 'undefined' ? self : this, function (win, K) {
  'use strict';

  const LEVEL_KEY = { 1: 'early', 2: 'big' };
  const LEVEL_NAME = { early: 'Early reader', big: 'Big kid' };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const ICON = {
    speaker: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8q3 4 0 8M19 5q5 7 0 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    yes: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="17" fill="#2e9e6b"/><path d="M11 21 L17 27 L29 13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    no: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="17" fill="#e0544f"/><path d="M13 13 L27 27 M27 13 L13 27" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>',
    early: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M20 4l4.5 10 11 1-8.3 7.4 2.5 10.8L20 27.5 10.3 33.2l2.5-10.8L4.5 15l11-1z" fill="#ffc94a" stroke="#3a4a6b" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    big: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M12 4l3 6.5 7 .7-5.3 4.7 1.6 7L12 19.3 5.7 23l1.6-7L2 11.2l7-.7z" fill="#ffc94a" stroke="#3a4a6b" stroke-width="2" stroke-linejoin="round"/><path d="M28 16l3 6.5 7 .7-5.3 4.7 1.6 7L28 31.3 21.7 35l1.6-7L18 23.2l7-.7z" fill="#5ec2c6" stroke="#3a4a6b" stroke-width="2" stroke-linejoin="round"/></svg>',
  };

  // The robot's mood from how the puzzle is going.
  function moodOf(play) {
    const tries = play.answers.length;
    if (play.done) return play.solved ? (tries === 1 ? 'proud' : 'happy') : 'oops';
    return tries ? 'oops' : 'think';
  }

  // Which level a puzzle is played at: an Unlimited puzzle has one; a daily puzzle has both and is
  // played at the child's level, or at the level of the first try if they changed it since.
  function levelFor(puzzle, answers, chosen) {
    if (!(puzzle.early && puzzle.big)) return puzzle.early ? 'early' : 'big';
    return answers?.[0]?.lvl ?? chosen;
  }

  // The checker for kit answers: the value submitted against the right one, at the level played.
  function checkAgainst(rightValue) {
    return (puzzle, answer) => {
      const d = puzzle[answer?.lvl] ?? puzzle.early ?? puzzle.big;
      const correct = !!d && same(answer.v, rightValue(puzzle, d));
      return { correct, mark: correct ? 'hit' : 'miss' };
    };
  }

  function kit({ store, intro, introAudio = 'audio/intro.m4a', grownUps = 'grown-ups.html', robots } = {}) {
    const doc = win.document;
    const ROBOTS = robots ?? K.ROBOTS;
    const { robotSvg, named, speech: Speech } = K;
    const settings = () => store.settings();
    const saveSettings = (change) => store.saveSettings({ ...settings(), ...change });
    // With kids/players.js loaded, the level is the chosen player's, shared by every Young Learners
    // game; without it, each game keeps its own (the core's myLevel), as before.
    const P = () => K.players ?? null;
    const chosenLevel = () => (P() ? LEVEL_KEY[P().chosen()?.level] ?? null : LEVEL_KEY[settings().myLevel] ?? null);
    const setChosenLevel = (n) => (P() && P().chosen() ? P().setLevel(P().chosen().id, n) : saveSettings({ myLevel: n }));
    // Read questions aloud by itself: on by default for Early reader.
    const autoRead = (level) => settings().readAloud ?? level === 'early';
    const levelOf = (puzzle, answers = []) => levelFor(puzzle, answers, chosenLevel());
    const robotOf = (puzzle) => ROBOTS[(puzzle.robot ?? 0) % ROBOTS.length];

    function el(tag, attrs, ...children) {
      const node = doc.createElement(tag);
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
    const svg = (html, extra = '') => el('span', { class: `kids-svg ${extra}`.trim(), html });

    function speakerButton(onclick, label = 'Read it to me') {
      if (!Speech.can) return null;
      return el('button', { type: 'button', class: 'kids-speaker', 'aria-label': label, title: label, onclick }, svg(ICON.speaker));
    }

    // ---------------------------------------------------------------- welcome and level
    function welcome(area, onPick) {
      const text = typeof intro === 'function' ? intro(ROBOTS) : intro;
      if (P()) return P().whoScreen(area, { intro: text, robots: ROBOTS, grownUps });
      area.append(el('section', { class: 'kids-welcome', 'aria-labelledby': 'kids-welcome-title' },
        el('div', { class: 'kids-robots' }, ROBOTS.map((r) => el('figure', {}, svg(robotSvg(r, 'happy')), el('figcaption', {}, r.name)))),
        el('div', { class: 'kids-bubble' },
          speakerButton(() => Speech.playOrSay(introAudio, text)),
          el('h2', { id: 'kids-welcome-title', class: 'kids-kind' }, 'Welcome!'),
          el('p', {}, text)),
        el('h3', { class: 'kids-who' }, 'Who is playing?'),
        el('div', { class: 'kids-levels' },
          levelButton(1, 'Early reader', 'About 5 to 7, or with a grown-up', ICON.early, onPick),
          levelButton(2, 'Big kid', 'About 8 to 12', ICON.big, onPick)),
        grownUps ? el('p', { class: 'kids-grownups' }, el('a', { href: grownUps }, 'For grown-ups')) : null));
    }
    function levelButton(n, label, note, icon, onPick) {
      return el('button', {
        type: 'button', class: 'kids-big kids-level',
        onclick: () => { Speech.markTapped(); saveSettings({ myLevel: n }); onPick(); },
      }, svg(icon), el('span', {}, el('b', {}, label), el('small', {}, note)));
    }

    // The child's level, and changing it. A puzzle already started keeps the level it started at.
    function levelBar(puzzle, play, level, redraw) {
      const both = !!(puzzle.early && puzzle.big);
      const read = autoRead(level);
      return el('div', { class: 'kids-bar' },
        P() ? P().badge() : null,
        el('span', { class: 'kids-level-name' }, svg(ICON[level]), LEVEL_NAME[level]),
        both && !play.answers.length ? el('button', {
          type: 'button', class: 'kids-link',
          onclick: () => { setChosenLevel(level === 'early' ? 2 : 1); redraw(); },
        }, `Switch to ${level === 'early' ? 'Big kid' : 'Early reader'}`) : null,
        Speech.can ? el('button', {
          type: 'button', class: 'kids-link', 'aria-pressed': String(read),
          onclick: () => { saveSettings({ readAloud: !read }); if (!read) lastSpoken = null; redraw(); },
        }, read ? 'Reading aloud: on' : 'Reading aloud: off') : null);
    }

    // ---------------------------------------------------------------- the puzzle screen
    let lastSpoken = null;
    // say: the robot's words; ask: the question over the answers; speak: what read-aloud says
    // (defaults to say and ask); board: the game's own pictures; answers: from kit.answers or the
    // game's own controls; hint: shown after a wrong try.
    function screen(area, { puzzle, play, level, say, ask, speak, board = [], answers, hint, redraw, mood }) {
      area.replaceChildren();
      const robot = robotOf(puzzle);
      const m = mood ?? moodOf(play);
      const text = speak ?? [say, ask].filter(Boolean).map((t) => named(t, robot)).join(' ');
      const tries = play.answers.length;
      area.append(
        levelBar(puzzle, play, level, redraw),
        el('div', { class: `kids-stage mood-${m}` },
          el('div', { class: 'kids-robot' }, svg(robotSvg(robot, m, `${robot.name} the robot`))),
          el('div', { class: 'kids-bubble' },
            speakerButton(() => Speech.say(text)),
            el('p', { class: 'kids-kind' }, `${robot.name} says:`),
            el('p', { class: 'kids-say' }, named(say, robot)))),
        el('div', { class: 'kids-board' },
          board,
          ask ? el('p', { class: 'kids-ask' }, named(ask, robot)) : null,
          answers,
          tries && !play.done && hint ? el('p', { class: 'kids-hint' }, `Hint: ${named(hint, robot)}`) : null));
      // Read the question by itself, once per puzzle, if that's on and the child has tapped already.
      if (!play.done && !tries && autoRead(level) && lastSpoken !== puzzle.id) {
        lastSpoken = puzzle.id;
        Speech.sayIfAllowed(text);
      } else if (play.done || tries) Speech.stop();
    }

    // Big answer buttons. choices: [{ v, label, icon?, content?, picture? }]; right: the right value,
    // revealed when the puzzle is over. layout: 'two', 'three', 'pictures' or 'list'.
    function answers(play, level, choices, right, layout = choices.length === 2 ? 'two' : 'three') {
      const submit = (v) => { Speech.markTapped(); Speech.stop(); play.submit({ lvl: level, v }); };
      return el('div', { class: `kids-answers ${layout}` }, choices.map((c) => {
        const reveal = play.done && same(c.v, right);
        const tried = play.answers.some((a) => same(a.v, c.v));
        const content = c.content ?? [c.icon ? svg(c.icon) : null, el('span', {}, c.label)];
        return el('button', {
          type: 'button',
          class: `kids-answer ${c.picture ? 'kids-picture' : ''} ${reveal ? 'is-answer' : ''} ${tried && !reveal ? 'tried' : ''}`.replace(/\s+/g, ' ').trim(),
          disabled: play.done || tried,
          'aria-label': `${c.label}${reveal ? ', the right answer' : tried ? ', already tried' : ''}`,
          onclick: () => submit(c.v),
        }, content);
      }));
    }

    // The explanation, at the level the puzzle was played, on the puzzle and the results screen.
    function resultNote(puzzle, textOf = (d) => d.why) {
      const state = store.loadState(puzzle.id);
      const d = puzzle[levelOf(puzzle, state?.answers ?? [])];
      if (!d) return null;
      return el('p', { class: 'kids-why' }, named(textOf(d), robotOf(puzzle)));
    }

    return {
      ROBOTS, ICON, el, svg, speakerButton, welcome, levelBar, screen, answers, resultNote,
      levelOf, robotOf, chosenLevel, autoRead, settings, saveSettings, moodOf, named,
      speech: Speech, robotSvg, markTapped: () => Speech.markTapped(),
    };
  }

  return { kit, moodOf, levelFor, checkAgainst, KIDS_ICON: ICON, LEVEL_KEY, LEVEL_NAME };
});
