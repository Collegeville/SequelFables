/*!
 * FablesCore: the shared framework for the Fables games.
 * © 2026 Michael A. Heroux. MIT License (code). See README.md for the game contract.
 *
 * One plain script, no build step and no modules, so a game works when its page is opened
 * straight from Finder (file://) as well as from GitHub Pages. In the browser it defines
 * window.Fables; under Node (tests) it is a CommonJS module.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Fables = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const VERSION = '0.20.3';

  // ---------------------------------------------------------------- dates
  // Dates are ISO strings (YYYY-MM-DD). Arithmetic is done in UTC day numbers so results never
  // depend on the host time zone.

  const DAY_MS = 86400000;
  const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function dayNumber(iso) {
    const m = ISO_DATE.exec(iso);
    if (!m) throw new Error(`Not an ISO date: ${iso}`);
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS;
  }
  const fromDayNumber = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
  const isValidDate = (s) => typeof s === 'string' && ISO_DATE.test(s) && fromDayNumber(dayNumber(s)) === s;
  const addDays = (iso, days) => fromDayNumber(dayNumber(iso) + days);
  // 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday.
  const weekday = (iso) => (((dayNumber(iso) + 4) % 7) + 7) % 7;
  const shortDate = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;

  // Today's date for the player: their own calendar day, or a named time zone if the game sets one.
  function today(now = new Date(), timeZone) {
    if (timeZone) {
      return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    }
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  // ---------------------------------------------------------------- weekly schedule
  // Weeks run Monday to Sunday. Monday to Saturday climb from level 1 to 6; Sunday is the capstone,
  // which mixes the week's concepts.

  function rampSlot(iso) {
    const w = weekday(iso);
    return w === 0
      ? { weekday: WEEKDAYS[w], level: null, capstone: true }
      : { weekday: WEEKDAYS[w], level: w, capstone: false };
  }
  const weekStart = (iso) => addDays(iso, -((weekday(iso) + 6) % 7));

  // Lay out one week: the six easiest-to-hardest non-capstone puzzles on Monday to Saturday and one
  // capstone on Sunday. Used when building a bank; the returned entries carry their dates, and the
  // caller assigns serial numbers (see assignSerials).
  function planWeek(candidates, monday) {
    if (weekday(monday) !== 1) throw new Error(`planWeek needs a Monday, got ${monday}`);
    const regular = candidates.filter((p) => !p.capstone).sort((a, b) => a.difficulty - b.difficulty);
    const capstone = candidates.find((p) => p.capstone);
    if (regular.length < 6 || !capstone) throw new Error('planWeek needs six regular puzzles and one capstone');
    return [
      ...regular.slice(0, 6).map((p, i) => ({ ...p, date: addDays(monday, i), capstone: false })),
      { ...capstone, date: addDays(monday, 6), capstone: true },
    ];
  }

  // Serial numbers are explicit data, never derived from dates. This helper numbers a track's
  // entries in order once, when a bank is built; after that, numbers never change.
  function assignSerials(entries, first = 1) {
    return entries.map((p, i) => ({ ...p, serial: first + i }));
  }

  // ---------------------------------------------------------------- puzzle banks
  // A bank is { game, daily: [...], unlimited: [...] }. Every puzzle has an `id` (permanent, unique
  // across the whole bank, never reused) and a `serial` (the number players see, in sequence within
  // its track). Daily puzzles also have a `date`; unlimited puzzles have a `concept` and `level`.

  // `ramp` is true (the weekly-ramp rules apply: Sunday capstones, the Monday-to-Saturday climb),
  // false (a game with no ramp), or a Monday 'YYYY-MM-DD' from which the ramp starts; earlier
  // days are checked without it.
  // Further reading: a puzzle (or a part of a day) may carry `learnMore`, one link or a list of
  // links, each { text, url }. Only https links with text are shown; validateBank reports the rest.
  function learnMoreLinks(p) {
    const raw = p?.learnMore;
    const list = raw === undefined || raw === null ? [] : Array.isArray(raw) ? raw : [raw];
    return list.filter((l) => typeof l?.text === 'string' && l.text.trim() && /^https:\/\/[^\s]+$/.test(l?.url ?? ''));
  }

  function checkLearnMore(p, where, errors) {
    const raw = p?.learnMore;
    if (raw === undefined) return;
    const list = Array.isArray(raw) ? raw : [raw];
    if (!list.length || learnMoreLinks(p).length !== list.length) errors.push(`${where}: learnMore must be a link or a list of links, each with text and an https url`);
  }

  const rampOn = (ramp, date) => ramp === true || (typeof ramp === 'string' && dayNumber(date) >= dayNumber(ramp));

  // A bank may name the Monday its own ramp starts (`rampFrom`), for a game that added the ramp
  // after it had players; an explicit `ramp` still wins.
  function validateBank(bank, { ramp = bank?.rampFrom ?? true } = {}) {
    const errors = [];
    if (!bank || typeof bank !== 'object') return { ok: false, errors: ['The puzzle bank is missing.'] };
    const ids = new Map();
    const tracks = { daily: bank.daily ?? [], unlimited: bank.unlimited ?? [] };
    for (const [track, list] of Object.entries(tracks)) {
      if (!Array.isArray(list)) {
        errors.push(`${track}: must be a list`);
        continue;
      }
      const serials = new Set();
      for (const [i, p] of list.entries()) {
        const where = `${track}[${i}]`;
        if (typeof p.id !== 'string' || !p.id.trim()) errors.push(`${where}: missing id`);
        else if (ids.has(p.id)) errors.push(`${where}: id "${p.id}" is also used by ${ids.get(p.id)}`);
        else ids.set(p.id, where);
        if (p.of !== undefined) continue; // a repeat: the same puzzle and number, on a new date
        if (!Number.isInteger(p.serial) || p.serial < 1) errors.push(`${where}: missing serial number`);
        else if (serials.has(p.serial)) errors.push(`${where}: serial ${p.serial} is used twice in ${track}`);
        else serials.add(p.serial);
        if (typeof p.difficulty !== 'number') errors.push(`${where}: missing difficulty score`);
        // A multi-part day (a set): each part is its own puzzle with its own permanent ID.
        if (p.parts !== undefined) {
          if (track !== 'daily') errors.push(`${where}: only daily puzzles can have parts`);
          if (!Array.isArray(p.parts) || !p.parts.length) errors.push(`${where}: parts must be a non-empty list`);
          else for (const [k, part] of p.parts.entries()) {
            const at = `${where}.parts[${k}]`;
            if (typeof part.id !== 'string' || !part.id.trim()) errors.push(`${at}: missing id`);
            else if (ids.has(part.id)) errors.push(`${at}: id "${part.id}" is also used by ${ids.get(part.id)}`);
            else ids.set(part.id, at);
            if (part.maxAttempts !== undefined && (!Number.isInteger(part.maxAttempts) || part.maxAttempts < 1)) errors.push(`${at}: maxAttempts must be a whole number`);
            checkLearnMore(part, at, errors);
          }
        }
        if (p.maxAttempts !== undefined && (!Number.isInteger(p.maxAttempts) || p.maxAttempts < 1)) errors.push(`${where}: maxAttempts must be a whole number`);
        checkLearnMore(p, where, errors);
        if (p.puzzleVersion !== undefined && (!Number.isInteger(p.puzzleVersion) || p.puzzleVersion < 1)) errors.push(`${where}: puzzleVersion must be a whole number from 1`);
      }
      const sorted = [...serials].sort((a, b) => a - b);
      if (sorted.some((s, i) => i > 0 && s !== sorted[i - 1] + 1)) errors.push(`${track}: serial numbers must run in sequence with no gaps`);
    }
    if (typeof ramp === 'string' && (!isValidDate(ramp) || weekday(ramp) !== 1)) errors.push(`the weekly ramp must start on a Monday, not ${ramp}`);
    if (Array.isArray(tracks.daily)) validateDaily(tracks.daily, errors, ramp);
    if (Array.isArray(tracks.unlimited)) {
      for (const [i, p] of tracks.unlimited.entries()) {
        if (typeof p.concept !== 'string') errors.push(`unlimited[${i}]: missing concept`);
        if (!Number.isInteger(p.level)) errors.push(`unlimited[${i}]: missing level`);
      }
    }
    return { ok: errors.length === 0, errors };
  }

  function validateDaily(daily, errors, ramp = true) {
    const dates = new Set();
    for (const [i, p] of daily.entries()) {
      const where = `daily[${i}]`;
      if (!isValidDate(p.date)) {
        errors.push(`${where}: missing or invalid date`);
        continue;
      }
      if (dates.has(p.date)) errors.push(`${where}: two puzzles on ${p.date}`);
      dates.add(p.date);
      if (!rampOn(ramp, p.date)) continue;
      const slot = rampSlot(p.date);
      if (slot.capstone && !p.capstone) errors.push(`${where}: ${p.date} is a Sunday, so it must be a capstone`);
      if (!slot.capstone && p.capstone) errors.push(`${where}: capstones belong on Sundays, not ${p.date}`);
    }
    const valid = daily.filter((p) => isValidDate(p.date) && Number.isInteger(p.serial));
    const byDate = [...valid].sort((a, b) => dayNumber(a.date) - dayNumber(b.date));
    const firsts = byDate.filter((p) => p.of === undefined);
    if (firsts.some((p, i) => i > 0 && p.serial < firsts[i - 1].serial)) errors.push('daily: serial numbers must increase with the date');
    // Within each week, Monday to Saturday must not get easier.
    const weeks = new Map();
    for (const p of byDate) {
      if (p.capstone || !rampOn(ramp, p.date)) continue;
      const key = weekStart(p.date);
      weeks.set(key, [...(weeks.get(key) ?? []), p]);
    }
    for (const [monday, list] of weeks) {
      if (list.some((p, i) => i > 0 && p.difficulty < list[i - 1].difficulty)) {
        errors.push(`daily: the week of ${monday} gets easier before Saturday; Monday to Saturday must climb`);
      }
    }
  }

  function assertBank(bank) {
    const { ok, errors } = validateBank(bank);
    if (!ok) throw new Error(`Puzzle bank problems:\n- ${errors.join('\n- ')}`);
    return bank;
  }

  // ---------------------------------------------------------------- playing the collection again
  // Every daily puzzle keeps the date it is first played. When a date has no first play left, the
  // collection is played again, in passes: each pass holds every puzzle played so far and gets its
  // own fixed order, so everyone has the same puzzle on the same day. Each day of the week draws on
  // the puzzles made for it, so the week still climbs to a Sunday capstone. New puzzles are added with
  // later dates of their own (see nextOpenMonday): those dates interrupt a pass, which then goes on
  // where it stopped, and the new puzzles join the next pass. Dates already played never change.

  function seeded(text) {
    let hash = 2166136261;
    for (const ch of text) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0;
    return () => {
      hash = (hash + 0x6d2b79f5) >>> 0;
      let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // `played` is oldest play first. The most recent quarter never lands in the first quarter of the
  // new order, so a puzzle does not come back soon after it was played.
  function passOrder(played, random) {
    const shuffle = (list) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    const quarter = played.length > 1 ? Math.max(1, Math.floor(played.length / 4)) : 0;
    const recent = played.slice(played.length - quarter);
    const front = shuffle(played.slice(0, played.length - quarter)).slice(0, quarter);
    return [...front, ...shuffle([...played.filter((p) => !front.includes(p) && !recent.includes(p)), ...recent])];
  }

  // Every repeat through a date: [{ of: puzzle id, play: 2, 3, ..., date }].
  function planRepeats(daily, through, { seed = '' } = {}) {
    const firsts = daily.filter((p) => !p.of).sort((a, b) => dayNumber(a.date) - dayNumber(b.date));
    if (!firsts.length) return [];
    const byDate = new Map(firsts.map((p) => [p.date, p]));
    const slots = Array.from({ length: 7 }, () => ({ played: [], queue: [], pass: 1 }));
    const plays = new Map();
    const touch = (slot, p) => {
      slot.played = [...slot.played.filter((q) => q !== p), p];
      plays.set(p.id, (plays.get(p.id) ?? 0) + 1);
    };
    const next = (i) => {
      const slot = slots[i];
      if (!slot.queue.length) {
        slot.pass++;
        slot.queue = passOrder(slot.played, seeded(`${seed}|${i}|${slot.pass}`));
      }
      const p = slot.queue.shift();
      if (p) touch(slot, p);
      return p;
    };
    const out = [];
    const first = firsts[0].date;
    for (let monday = weekStart(first); dayNumber(monday) <= dayNumber(through); monday = addDays(monday, 7)) {
      const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
      const open = days.map((date, i) => i).filter((i) => dayNumber(days[i]) >= dayNumber(first) && !byDate.has(days[i]));
      let picks = open.map((i) => [i, next(i)]).filter(([, p]) => p);
      // A whole week of repeats is put in climbing order, Monday to Saturday.
      if (picks.length === 7) {
        const climb = picks.slice(0, 6).map(([, p]) => p).sort((a, b) => a.difficulty - b.difficulty);
        picks = [...climb.map((p, i) => [i, p]), picks[6]];
      }
      for (const [i, p] of picks) {
        if (dayNumber(days[i]) <= dayNumber(through)) out.push({ of: p.id, play: plays.get(p.id), date: days[i] });
      }
      days.forEach((date, i) => byDate.has(date) && touch(slots[i], byDate.get(date)));
    }
    return out;
  }

  // A repeat is the same puzzle, with the same number, on a new date. Its ID says which play it is
  // (ux-d-0005@2), so it starts fresh and has its own result.
  const asRepeat = (p, play, date) => ({
    ...p, id: `${p.id}@${play}`, of: p.id, play, date,
    ...(p.parts && { parts: p.parts.map((q) => ({ ...q, id: `${q.id}@${play}`, of: q.id })) }),
  });

  // The bank as played: a published bank lists its repeats; a full bank (previewed from disk) works
  // them out through the day being played.
  function withRepeats(bank, day) {
    if (!Array.isArray(bank?.daily) || bank.daily.some((p) => !isValidDate(p.date))) return bank;
    const byId = new Map(bank.daily.map((p) => [p.id, p]));
    const repeats = bank.repeats ?? planRepeats(bank.daily, day, { seed: bank.seed ?? bank.game });
    return { ...bank, daily: [...bank.daily, ...repeats.filter((r) => byId.has(r.of)).map((r) => asRepeat(byId.get(r.of), r.play, r.date))] };
  }

  // The bank a site publishes: daily puzzles only through `day`, so later answers stay private, and
  // the repeats through `day`. Worked out from the full bank, so it never guesses at future puzzles.
  function publishedBank(bank, day) {
    return {
      ...bank,
      daily: bank.daily.filter((p) => dayNumber(p.date) <= dayNumber(day)),
      repeats: planRepeats(bank.daily, day, { seed: bank.seed ?? bank.game }),
    };
  }

  // Where new daily puzzles start: the first Monday after both the last first play and today's week.
  function nextOpenMonday(daily, day) {
    const last = daily.filter((p) => !p.of).map((p) => p.date).reduce((a, b) => (dayNumber(b) > dayNumber(a) ? b : a), day);
    return addDays(weekStart(last), 7);
  }

// ---------------------------------------------------------------- puzzle versions
  // A puzzle's version (`puzzleVersion`, so it never meets a game's own fields) starts at 1 and goes up whenever what a player sees or is graded on changes.
  // Moving a puzzle to another date or number is not a change. A builder passes the bank it made and
  // the one it is about to replace, and every puzzle gets its version. `content` may say what to
  // compare, for a game whose text includes details that vary between machines (measured counts).
  const SCHEDULE_FIELDS = ['id', 'serial', 'date', 'puzzleVersion', 'level', 'capstone', 'difficulty', 'difficultyInputs'];
  function puzzleContent(p) {
    const keep = (q) => Object.fromEntries(Object.entries(q).filter(([k]) => !SCHEDULE_FIELDS.includes(k)));
    return JSON.stringify({ ...keep(p), ...(p.parts && { parts: p.parts.map(keep) }) });
  }

  function versionPuzzles(bank, previous, { content = puzzleContent } = {}) {
    const stamp = (list, before) => {
      const old = new Map((before ?? []).map((p) => [p.id, p]));
      return list.map((p) => {
        const was = old.get(p.id);
        const puzzleVersion = !was ? 1 : content(was) === content(p) ? was.puzzleVersion ?? 1 : (was.puzzleVersion ?? 1) + 1;
        return { ...p, puzzleVersion };
      });
    };
    return { ...bank, daily: stamp(bank.daily ?? [], previous?.daily), unlimited: stamp(bank.unlimited ?? [], previous?.unlimited) };
  }

  const dailyFor = (bank, date) => (bank.daily ?? []).find((p) => p.date === date) ?? null;
  // Letters for the parts of a multi-part day: a, b, c, ...
  const partLetter = (k) => String.fromCharCode(97 + k);

  const findPuzzle = (bank, id) => {
    const daily = (bank.daily ?? []).find((p) => p.id === id);
    if (daily) return { puzzle: daily, track: 'daily' };
    for (const p of bank.daily ?? []) {
      const k = (p.parts ?? []).findIndex((part) => part.id === id);
      if (k >= 0) return { puzzle: p, track: 'daily', part: k };
    }
    const unlimited = (bank.unlimited ?? []).find((p) => p.id === id);
    return unlimited ? { puzzle: unlimited, track: 'unlimited' } : null;
  };

  // ---------------------------------------------------------------- difficulty
  // A structural score is a weighted sum of a game's own inputs (line count, concepts combined, and
  // so on). Games may later correct it with real player data through `adjust`.

  function difficultyScore(inputs, weights) {
    let total = 0;
    for (const [name, weight] of Object.entries(weights)) {
      if (typeof inputs[name] !== 'number') throw new Error(`Difficulty input "${name}" is missing`);
      total += weight * inputs[name];
    }
    return Math.round(total * 100) / 100;
  }

  // `hook(score, stats)` returns the corrected score. With no hook, or too few plays, the
  // structural score stands. stats: { plays, solveRate, meanAttempts }.
  function adjustDifficulty(score, stats, hook, minPlays = 30) {
    if (!hook || !stats || stats.plays < minPlays) return score;
    return hook(score, stats);
  }

  // ---------------------------------------------------------------- unlimited mode
  // Picks from the unlimited track only. Filters by concept and level when given (null means any),
  // prefers puzzles this player has not solved, and repeats only when everything matching is solved.
  // mode 'next' takes the lowest unsolved serial; 'random' takes any unsolved match.

  function pickUnlimited(list, solvedIds, { concept = null, level = null, mode = 'next', random = Math.random } = {}) {
    const matches = list.filter((p) => (concept == null || p.concept === concept) && (level == null || p.level === level));
    if (!matches.length) return null;
    const fresh = matches.filter((p) => !solvedIds.has(p.id));
    const pool = fresh.length ? fresh : matches;
    const puzzle = mode === 'random' || !fresh.length
      ? pool[Math.floor(random() * pool.length)]
      : pool.reduce((a, b) => (b.serial < a.serial ? b : a));
    return { puzzle, repeat: !fresh.length };
  }

  // Skills: how often each kind of puzzle (its concept) is solved, across every result, practice and
  // Unlimited included. Moved from DataFables. `labels` names the concepts.
  function skillsOf(records, labels = {}) {
    const map = new Map();
    for (const r of records) {
      if (!r.concept) continue;
      const s = map.get(r.concept) ?? { concept: r.concept, label: labels[r.concept] ?? r.concept, attempts: 0, solved: 0 };
      s.attempts++;
      if (r.solved) s.solved++;
      map.set(r.concept, s);
    }
    const list = [...map.values()].map((s) => ({ ...s, accuracy: s.solved / s.attempts }))
      .sort((a, b) => b.accuracy - a.accuracy || b.attempts - a.attempts);
    return {
      list,
      reliable: list.filter((s) => s.attempts >= 2 && s.accuracy >= 0.75),
      needsWork: list.filter((s) => s.accuracy < 0.5),
      weakest: list.length ? [...list].sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)[0] : null,
    };
  }

  // Unlimited runs: solves in a row, in the order played. A miss starts a new run.
  function unlimitedRuns(records) {
    const list = records.filter((r) => r.track === 'unlimited').sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')));
    let current = 0;
    let best = 0;
    for (const r of list) {
      current = r.solved ? current + 1 : 0;
      best = Math.max(best, current);
    }
    return { current, best, played: list.length };
  }

  // For games whose Unlimited level rises with the run: every `perLevel` solves goes up a level.
  const levelForRun = (run, { levels = 5, perLevel = 3 } = {}) => Math.min(levels, 1 + Math.floor(run / perLevel));

  // The puzzle provider: how the core gets puzzles. A game with all its puzzles in one bank needs
  // nothing more; a game that loads puzzles from files day by day supplies its own
  // provider with the same async methods.
  function bankProvider(bank, generated) {
    const unlimited = bank.unlimited ?? [];
    if (generated) return { ...bankProvider(bank), ...generatedUnlimited(bank, generated) };
    return {
      daily: async (date) => dailyFor(bank, date),
      byId: async (id) => findPuzzle(bank, id),
      dates: async () => (bank.daily ?? []).map((p) => p.date),
      concepts: () => [...new Set(unlimited.map((p) => p.concept))],
      levels: () => [...new Set(unlimited.map((p) => p.level))].sort((a, b) => a - b),
      // { concept, level, mode, avoid } -> { puzzle, notice? } or null. `avoid` holds IDs to skip
      // if possible: solved ones in the picker, played ones in a run.
      async unlimited({ concept = null, level = null, mode = 'next', avoid = new Set() }) {
        const pick = pickUnlimited(unlimited, avoid, { concept, level, mode });
        if (pick && !pick.repeat) return { puzzle: pick.puzzle };
        if (level != null && concept == null) {
          const any = pickUnlimited(unlimited, avoid, { mode });
          if (any && !any.repeat) return { puzzle: any.puzzle, notice: `Level ${level} is used up for now, so this one is level ${any.puzzle.level}.` };
        }
        return pick ? { puzzle: pick.puzzle, notice: 'You have played every puzzle that matches, so this is a repeat.' } : null;
      },
    };
  }

  // Unlimited puzzles made on demand, with no end: a game whose puzzles come from a seeded
  // generator (the music games) passes `unlimitedGenerator` to Fables.start:
  //   { levels: [1, …], levelOf(serial), idOf(serial), serialOf(id), make(serial) }
  // U-n is always the same puzzle. `levelOf` must be cheap: the picker walks serials with it.
  function generatedUnlimited(bank, gen) {
    const LIMIT = 100000;
    const find = (level, avoid, from = 1) => {
      for (let n = from; n < LIMIT; n++) {
        if (level != null && gen.levelOf(n) !== level) continue;
        if (!avoid.has(gen.idOf(n))) return n;
      }
      return null;
    };
    return {
      async byId(id) {
        const found = findPuzzle(bank, id);
        if (found) return found;
        const n = gen.serialOf(id);
        return n ? { puzzle: gen.make(n), track: 'unlimited' } : null;
      },
      concepts: () => gen.concepts ?? [],
      levels: () => gen.levels,
      async unlimited({ level = null, mode = 'next', avoid = new Set() }) {
        // Random mix: a random start among the next few hundred unplayed serials.
        const from = mode === 'random' ? 1 + Math.floor(Math.random() * (avoid.size + 400)) : 1;
        const n = find(level, avoid, from) ?? find(level, avoid);
        return n ? { puzzle: gen.make(n) } : null;
      },
    };
  }

  // ---------------------------------------------------------------- calendar reminder
  // A small calendar file (RFC 5545) with a daily event that links to the game, offered under
  // "Make it a habit" in Help. The time is the calendar's own local time (floating), so it follows
  // the player across time zones. Nothing is sent anywhere. Moved from DataFables.

  const CRLF = '\r\n';
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  // Lines over 75 octets continue on the next line after a single space.
  function icsFold(line) {
    const size = (s) => new TextEncoder().encode(s).length;
    if (size(line) <= 75) return line;
    const parts = [];
    let current = '';
    let n = 0;
    for (const ch of line) {
      const k = size(ch);
      if (n + k > (parts.length ? 74 : 75)) {
        parts.push(current);
        current = '';
        n = 0;
      }
      current += ch;
      n += k;
    }
    parts.push(current);
    return parts.join(`${CRLF} `);
  }

  function reminderIcs({ id, name, url, description = '', startDate, time = '08:00', now = new Date() }) {
    const compact = (iso) => iso.replace(/-/g, '');
    const [hh, mm] = time.split(':').map(Number);
    const endMinutes = Math.min(hh * 60 + mm + 10, 23 * 60 + 59);
    const end = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}${String(endMinutes % 60).padStart(2, '0')}00`;
    const title = `Today's ${name} puzzle`;
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      `PRODID:-//${name}//Daily reminder//EN`,
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${id}-daily-${compact(startDate)}-${time.replace(':', '')}@${id}`,
      `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
      `DTSTART:${compact(startDate)}T${time.replace(':', '')}00`,
      `DTEND:${compact(startDate)}T${end}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${icsText(title)}`,
      `DESCRIPTION:${icsText(description ? `${description} ${url}` : url)}`,
      `URL:${url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(title)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    return lines.map(icsFold).join(CRLF) + CRLF;
  }

  // ---------------------------------------------------------------- progress and streaks
  // A record is written once per finished puzzle:
  // { id, serial, track, date, onTime, solved, attempts, maxAttempts }
  // plus, for one part of a multi-part day: { set: the day's id, part: 'a', parts: how many }
  // `date` is the puzzle's date for daily puzzles, and the day it was played for unlimited ones.
  // `onTime` is false when a daily puzzle was played on a later day (from a shared link).
  // Only daily puzzles count toward the streak. A streak day is a day whose daily puzzle was
  // finished on that day, solved or not: showing up and working the puzzle is what counts. For a
  // multi-part day, every part must be finished.

  function streakDays(records) {
    const days = new Set();
    const sets = new Map();
    for (const r of records) {
      if (r.track !== 'daily' || r.onTime === false) continue;
      if (!r.set) {
        days.add(r.date);
        continue;
      }
      const entry = sets.get(r.set) ?? { date: r.date, parts: r.parts, done: new Set() };
      entry.done.add(r.part);
      sets.set(r.set, entry);
    }
    for (const s of sets.values()) if (s.done.size >= s.parts) days.add(s.date);
    return days;
  }

  // Today still counts as pending, so an unplayed today does not break the streak.
  function currentStreak(records, day) {
    const days = streakDays(records);
    let d = days.has(day) ? day : addDays(day, -1);
    let n = 0;
    while (days.has(d)) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  }

  function maxStreak(records) {
    const days = [...streakDays(records)].map(dayNumber).sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    days.forEach((d, i) => {
      run = i > 0 && d === days[i - 1] + 1 ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  }

  // Daily totals count puzzles played on their own day; archive practice builds skill but, like
  // the streak, is not counted here.
  function trackStats(records, track) {
    const mine = records.filter((r) => r.track === track && (track !== 'daily' || r.onTime !== false));
    const solved = mine.filter((r) => r.solved);
    const distribution = {};
    for (const r of solved) distribution[r.attempts] = (distribution[r.attempts] ?? 0) + 1;
    return {
      played: mine.length,
      solved: solved.length,
      winRate: mine.length ? Math.round((100 * solved.length) / mine.length) : 0,
      distribution,
    };
  }

  // Local storage only: no accounts, nothing leaves the device. Keys are namespaced per game, and a
  // schema number plus migration list lets later versions change the layout without losing streaks.
  const SCHEMA = 1;

  function memoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      key: (i) => [...map.keys()][i] ?? null,
      get length() { return map.size; },
    };
  }

  // `player` (optional, Young Learners games): one child's id from the shared player list. Keys are
  // then fables:<game>@<player>:<name>, so siblings on one device keep separate progress. Without
  // it the store is exactly as before, so the grown-up games are untouched.
  function createStore(gameId, storage, migrations = [], { player } = {}) {
    let backing = storage;
    if (!backing) {
      try {
        backing = root.localStorage;
        backing.setItem('fables:probe', '1');
        backing.removeItem('fables:probe');
      } catch {
        backing = memoryStorage(); // private mode or blocked storage: the game still works this visit
      }
    }
    const key = (name) => `fables:${player ? `${gameId}@${player}` : gameId}:${name}`;
    const read = (name, fallback) => {
      try {
        const raw = backing.getItem(key(name));
        return raw == null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    };
    const write = (name, value) => {
      try {
        backing.setItem(key(name), JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    };

    // Migrations run in order from the stored schema up to the current one, before anything is read.
    const stored = read('schema', null);
    if (stored == null) write('schema', SCHEMA + migrations.length);
    else for (let v = stored; v < SCHEMA + migrations.length; v++) {
      migrations[v - SCHEMA]({ read, write });
      write('schema', v + 1);
    }

    return {
      records: () => Object.values(read('records', {})),
      record(entry) {
        const all = read('records', {});
        if (all[entry.id]) return false; // a finished puzzle is recorded once
        all[entry.id] = entry;
        return write('records', all);
      },
      solvedIds: () => new Set(Object.values(read('records', {})).filter((r) => r.solved).map((r) => r.id)),
      // Forgets these puzzles' results and progress (a Lab game's Play again).
      forget(ids) {
        const all = read('records', {});
        for (const id of ids) {
          delete all[id];
          try { backing.removeItem(key(`state:${id}`)); } catch { /* nothing to forget */ }
        }
        return write('records', all);
      },
      loadState: (id) => read(`state:${id}`, null),
      saveState: (id, state) => write(`state:${id}`, state),
      settings: () => ({ sound: false, ...read('settings', {}) }),
      saveSettings: (s) => write('settings', s),
      // Everything this game keeps on the device, for a player moving to another phone or browser:
      // finished puzzles, puzzles in progress and settings (see "Your data" in Help).
      exportData() {
        const prefix = key('state:');
        const states = {};
        for (let i = 0; i < (backing.length ?? 0); i++) {
          const k = backing.key(i);
          if (k?.startsWith(prefix)) states[k.slice(prefix.length)] = read(k.slice(key('').length), null);
        }
        const out = { schema: read('schema', SCHEMA), records: read('records', {}), states, settings: read('settings', {}) };
        // A Young Learners game's whole save: the shared player list and each player's progress.
        if (!player) {
          const byPlayer = {};
          for (const p of kidsPlayers(backing)) {
            const data = createStore(gameId, backing, [], { player: p.id }).exportData();
            if (nonEmpty(data.records) || nonEmpty(data.states) || nonEmpty(data.settings)) byPlayer[p.id] = data;
          }
          if (nonEmpty(byPlayer)) Object.assign(out, { players: kidsPlayers(backing).filter((p) => byPlayer[p.id]), byPlayer });
        }
        return out;
      },
      // Adds what is missing and never replaces a solved puzzle with an unsolved one; this device's
      // settings win. Returns how many results were added, how many became solved, and how many
      // puzzles in progress came across.
      importData(data) {
        if (!data || typeof data.records !== 'object' || Array.isArray(data.records)) throw new Error('That file is not saved progress for this game.');
        if ((data.schema ?? SCHEMA) > read('schema', SCHEMA)) throw new Error('That file is from a newer version of this game. Reload the page and try again.');
        const all = read('records', {});
        let added = 0;
        let upgraded = 0;
        for (const [id, r] of Object.entries(data.records)) {
          if (!all[id]) {
            all[id] = r;
            added++;
          } else if (!all[id].solved && r?.solved) {
            all[id] = r;
            upgraded++;
          }
        }
        write('records', all);
        let inProgress = 0;
        for (const [id, s] of Object.entries(data.states ?? {})) {
          const mine = read(`state:${id}`, null);
          if (mine == null || (s?.answers?.length ?? 0) > (mine?.answers?.length ?? 0)) {
            write(`state:${id}`, s);
            if (s?.answers?.length && !all[id]) inProgress++;
          }
        }
        write('settings', { ...(data.settings ?? {}), ...read('settings', {}) });
        // Each saved player's progress goes to the player on this device with the same picture, or
        // to a new player if there is room; importing twice adds nothing.
        if (!player && data.byPlayer && typeof data.byPlayer === 'object') {
          for (const saved of Array.isArray(data.players) ? data.players : []) {
            const mine = matchOrAddKidsPlayer(backing, saved);
            if (!mine || !data.byPlayer[saved?.id]) continue;
            const r = createStore(gameId, backing, [], { player: mine.id }).importData(data.byPlayer[saved.id]);
            added += r.added;
            upgraded += r.upgraded;
            inProgress += r.inProgress;
          }
        }
        return { added, upgraded, inProgress };
      },
      read,
      write,
      player: player ?? null,
      backing, // the device storage itself, which every Fables game on the same site shares
    };
  }

  // ---------------------------------------------------------------- Fables Lab
  // A Lab game (`lab: true`) is a small first try at a new game idea: a fixed set of puzzles played
  // in order with Play again, a strip saying it's an experiment, three name ideas instead of one
  // name, and a Give feedback panel (lab.js) that helps an invited tester write to the person who
  // invited them. The site sends nothing. See docs/LAB.md.
  const LAB_URL = 'https://collegeville.github.io/lab/';

  // A Lab bank's fixed set as one day that is always today: the core's parts flow plays it in
  // order, and the results screen ends it. Part ids stay fixed, so progress survives from day to
  // day until Play again.
  function labDay(bank, gameId, day) {
    const set = (bank.set ?? []).map((p, i) => ({ ...p, id: p.id ?? `${gameId}-${i + 1}` }));
    return { ...bank, daily: set.length ? [{ id: `${gameId}-set`, serial: 1, date: day, level: 1, difficulty: 1, parts: set }] : [] };
  }

  // What one device has played of a Lab game, for its feedback message: one line per player who
  // played it (a Young Learners game's players, unnamed), or one for the device. Puzzles played,
  // and stars (a game with stars for playing) or puzzles solved.
  function labResults(storage, gameId, { stars = false } = {}) {
    const lines = [];
    const describe = (records) => {
      const list = Object.values(records ?? {});
      if (!list.length) return null;
      const solved = list.filter((r) => r.solved).length;
      return `Played ${plural(list.length, 'puzzle')}, ${stars ? plural(list.length, 'star') : `${solved} solved`}`;
    };
    const plain = describe(readJson(storage, `fables:${gameId}:records`));
    if (plain) lines.push(plain);
    kidsPlayers(storage).forEach((p) => {
      const line = describe(readJson(storage, `fables:${gameId}@${p.id}:records`));
      if (line) lines.push(line);
    });
    if (lines.length > 1) return lines.map((l, i) => `Player ${i + 1}: ${l}.`).join(' ');
    return lines.length ? `${lines[0]}.` : '';
  }

  // The finished feedback message. names: the game's name ideas; keep: 'keep' | 'unsure' | 'no';
  // name: one of the names, 'none' or null; results and comment: text. Nothing personal goes in.
  function labMessage({ names = [], keep = null, name = null, results = '', comment = '' }) {
    const parts = [`Fables Lab: ${names.map((n) => `${n}?`).join(' ')}`];
    const KEEP = { keep: 'Keep it.', unsure: 'Not sure about it.', no: 'Not for me.' };
    if (KEEP[keep]) parts.push(KEEP[keep]);
    if (name === 'none') parts.push('Name: none of these.');
    else if (name) parts.push(`Name: ${name}.`);
    if (String(results).trim()) parts.push(String(results).trim());
    if (String(comment).trim()) parts.push(`Comment: ${String(comment).trim()}`);
    return parts.join(' ');
  }
  const lab = { URL: LAB_URL, day: labDay, results: labResults, message: labMessage };

  // ---------------------------------------------------------------- players (Young Learners)
  // Families share tablets, so each child has a place on the device, picked by tapping a picture.
  // One list serves every Young Learners game (they are all served from one site, so they share
  // one storage): a player added in CatchFables is there in TeachFables too. Stars, finished
  // puzzles and puzzles in progress stay per game and per player (createStore's `player`).
  //
  //   fables:kids:players = [{ id, picture, color, level, nickname?, added }]   (level: 1 or 2)
  //   fables:kids:current = the last player's id
  //   fables:kids:schema  = the list's format number, so later changes can migrate it
  //
  // The pictures and the screens are in kids/players.js; nothing here needs a document.
  const KIDS_PLAYERS_KEY = 'fables:kids:players';
  const KIDS_CURRENT_KEY = 'fables:kids:current';
  const KIDS_SCHEMA_KEY = 'fables:kids:schema';
  const KIDS_SCHEMA = 1;
  const MAX_PLAYERS = 8;

  function kidsPlayers(storage) {
    const list = readJson(storage, KIDS_PLAYERS_KEY);
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === 'string' && typeof p.picture === 'string') : [];
  }
  function saveKidsPlayers(storage, list) {
    try {
      storage.setItem(KIDS_PLAYERS_KEY, JSON.stringify(list));
      storage.setItem(KIDS_SCHEMA_KEY, JSON.stringify(KIDS_SCHEMA));
      return true;
    } catch {
      return false;
    }
  }
  const newPlayerId = () => Math.random().toString(36).slice(2, 8);

  // Adds a player; the picture must be free and there must be room (up to 8).
  function addKidsPlayer(storage, { picture, color, level = 1, nickname }) {
    const list = kidsPlayers(storage);
    if (list.length >= MAX_PLAYERS) throw new Error('There can be up to 8 players on a device.');
    if (list.some((p) => p.picture === picture)) throw new Error('That picture is taken.');
    let id = newPlayerId();
    while (list.some((p) => p.id === id)) id = newPlayerId();
    const player = { id, picture, color, level: level === 2 ? 2 : 1, ...(nickname ? { nickname: String(nickname).slice(0, 20) } : {}), added: today(new Date()) };
    saveKidsPlayers(storage, [...list, player]);
    return player;
  }

  function updateKidsPlayer(storage, id, change) {
    const list = kidsPlayers(storage);
    const p = list.find((x) => x.id === id);
    if (!p) return null;
    if (change.picture && change.picture !== p.picture && list.some((x) => x.picture === change.picture)) throw new Error('That picture is taken.');
    const next = { ...p, ...change };
    if (next.level !== 2) next.level = 1;
    if (!next.nickname) delete next.nickname;
    saveKidsPlayers(storage, list.map((x) => (x.id === id ? next : x)));
    return next;
  }

  // Removes a player and everything kept for them, in every game, on this device.
  function removeKidsPlayer(storage, id) {
    saveKidsPlayers(storage, kidsPlayers(storage).filter((p) => p.id !== id));
    for (const k of storageKeys(storage)) {
      if (new RegExp(`^fables:[^:@]+@${id}:`).test(k)) storage.removeItem(k);
    }
    if (readJson(storage, KIDS_CURRENT_KEY) === id) storage.removeItem(KIDS_CURRENT_KEY);
  }

  // A saved player (from another device) matched to this device's player with the same picture,
  // or added if there is room. Returns the player on this device, or null if there was no room.
  function matchOrAddKidsPlayer(storage, saved) {
    if (!saved || typeof saved.picture !== 'string') return null;
    const same = kidsPlayers(storage).find((p) => p.picture === saved.picture);
    if (same) return same;
    try {
      return addKidsPlayer(storage, { picture: saved.picture, color: saved.color, level: saved.level, nickname: saved.nickname });
    } catch {
      return null;
    }
  }

  // The first load after the update, with nothing lost: a game's single-player progress moves
  // under Player 1 (made with the given picture and color, at the level from that game's myLevel)
  // or, if another game already made the list, under its first player. Safe to call every load.
  function migrateToPlayers(storage, gameId, { picture, color } = {}) {
    const prefix = `fables:${gameId}:`;
    const keys = storageKeys(storage).filter((k) => k.startsWith(prefix) && k !== `${prefix}schema`);
    const has = keys.some((k) => nonEmpty(readJson(storage, k)));
    if (!has) return null;
    let list = kidsPlayers(storage);
    if (!list.length) {
      const myLevel = readJson(storage, `${prefix}settings`)?.myLevel;
      addKidsPlayer(storage, { picture, color, level: myLevel === 2 ? 2 : 1 });
      list = kidsPlayers(storage);
    }
    const target = list[0];
    for (const k of keys) {
      const name = k.slice(prefix.length);
      const to = `fables:${gameId}@${target.id}:${name}`;
      const value = readJson(storage, k);
      const there = readJson(storage, to);
      // Records merge (a finished puzzle is kept from either side); anything else moves if missing.
      const merged = name === 'records' && there && typeof there === 'object' ? { ...value, ...there } : there ?? value;
      try {
        storage.setItem(to, JSON.stringify(merged));
        storage.removeItem(k);
      } catch {
        return null; // storage full or blocked: leave everything where it was
      }
    }
    return target;
  }

  const kidsCurrent = (storage) => {
    const id = readJson(storage, KIDS_CURRENT_KEY);
    return kidsPlayers(storage).find((p) => p.id === id) ?? null;
  };
  const setKidsCurrent = (storage, id) => {
    try { storage.setItem(KIDS_CURRENT_KEY, JSON.stringify(id)); } catch { /* the choice lasts this visit */ }
  };
  const kids = {
    PLAYERS_KEY: KIDS_PLAYERS_KEY, CURRENT_KEY: KIDS_CURRENT_KEY, SCHEMA_KEY: KIDS_SCHEMA_KEY, MAX_PLAYERS,
    players: kidsPlayers, add: addKidsPlayer, update: updateKidsPlayer, remove: removeKidsPlayer,
    matchOrAdd: matchOrAddKidsPlayer, migrate: migrateToPlayers, current: kidsCurrent, setCurrent: setKidsCurrent,
  };

  // ---------------------------------------------------------------- my daily list
  // A player can choose some of the Fables to play each day, in their own order, on the Games page
  // (collegeville.github.io/games/me/#my-list, My Fables), then keep one tab on games/today/: it opens the first
  // game on the list not yet played today, each game's results offer "Next: <game>", and the last
  // one goes back to games/today/, which says the list is done and starts again the next day.
  // Every game is served from that one site, so they all see the same storage: the Games page
  // writes the list under LIST_KEY, and each game reads it. Nothing is sent anywhere.
  //
  //   fables:list = { "v": 1,
  //                   "games":   [{ "id": "codefables", "name": "CodeFables", "url": "https://…/CodeFables/" }, …],
  //                   "offered": ["codefables", …],    // every game the player has been shown, so later ones can be tagged New
  //                   "skipped": { "date": "2026-12-07", "ids": ["earfables"] } }   // skipped today; ignored on any other day
  //
  // The Games page keeps its own copy of these few lines (it does not load the core); this format
  // is pinned by test/daily-list.test.js, so change both together.

  const LIST_KEY = 'fables:list';

  // The player's list, or null when they have none (or it cannot be read).
  function dailyList(storage) {
    try {
      const list = JSON.parse(storage?.getItem(LIST_KEY) ?? 'null');
      if (list?.v !== 1 || !Array.isArray(list.games)) return null;
      const games = list.games.filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string' && typeof g.url === 'string');
      const skipped = typeof list.skipped?.date === 'string' && Array.isArray(list.skipped.ids) ? { date: list.skipped.date, ids: list.skipped.ids } : null;
      return games.length ? { games, offered: Array.isArray(list.offered) ? list.offered : [], skipped } : null;
    } catch {
      return null;
    }
  }

  // Whether a game's daily puzzle for `day` is finished on this device, read from that game's own
  // records: a single puzzle once it is recorded, a multi-part day once every part is. A Young
  // Learners game keeps each child's records apart (fables:<game>@<player>:records), so its records
  // are read for `player`, or else the device's current child (fables:kids:current), as well as
  // the game's plain records.
  function playedToday(storage, gameId, day, player) {
    const who = player ?? readJson(storage, KIDS_CURRENT_KEY);
    const keys = [`fables:${gameId}:records`, ...(typeof who === 'string' && who ? [`fables:${gameId}@${who}:records`] : [])];
    const records = [];
    for (const key of keys) {
      try {
        records.push(...Object.values(JSON.parse(storage?.getItem(key) ?? '{}') ?? {}));
      } catch { /* unreadable records count as none */ }
    }
    const todays = records.filter((r) => r?.track === 'daily' && r.date === day);
    if (todays.some((r) => !r.set)) return true;
    const parts = new Map();
    for (const r of todays) parts.set(r.set, { need: r.parts, have: new Set([...(parts.get(r.set)?.have ?? []), r.part]) });
    return [...parts.values()].some((s) => s.have.size >= s.need);
  }

  // Done with a game for today: its daily puzzle is played, or the player skipped it today.
  const skippedToday = (list, gameId, day) => list?.skipped?.date === day && list.skipped.ids.includes(gameId);
  const doneToday = (storage, list, gameId, day, player) => skippedToday(list, gameId, day) || playedToday(storage, gameId, day, player);

  // Where a game points next: null when the game is not on the player's list; otherwise its place
  // on the list (`at`, from 0, of `count`) and the next game after it not yet done today (null
  // when there is none). `player`: the Young Learners child playing, as for playedToday.
  function nextInList(storage, gameId, day, player) {
    const list = dailyList(storage);
    const at = list ? list.games.findIndex((g) => g.id === gameId) : -1;
    if (at < 0) return null;
    return { at, count: list.games.length, next: list.games.slice(at + 1).find((g) => !doneToday(storage, list, g.id, day, player)) ?? null };
  }

  // Skip a game for today: it counts as done until the day changes. Returns false if the list
  // could not be written.
  function skipInList(storage, gameId, day) {
    try {
      const raw = JSON.parse(storage.getItem(LIST_KEY));
      const ids = raw.skipped?.date === day && Array.isArray(raw.skipped.ids) ? raw.skipped.ids : [];
      raw.skipped = { date: day, ids: [...new Set([...ids, gameId])] };
      storage.setItem(LIST_KEY, JSON.stringify(raw));
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------- new in the Fables family
  // When a game joins the family, a player hears about it once, on the next results screen of any
  // Fables game. The Games page publishes the family as games/catalog.json on the same site:
  //
  //   { "v": 1, "games": [{ "id", "name", "url", "summary", "launched" }, …] }   // newest first
  //
  // and every game, and the Games page, remember which games this player already knows:
  //
  //   fables:family = { "v": 1, "known": ["codefables", …] }
  //
  // The first time, every game in the catalog is known, so nobody gets a list of the whole family.
  // Nothing is sent anywhere. The format is pinned by test/new-games.test.js.

  const FAMILY_KEY = 'fables:family';

  function knownGames(storage) {
    try {
      const f = JSON.parse(storage?.getItem(FAMILY_KEY) ?? 'null');
      return f?.v === 1 && Array.isArray(f.known) ? f.known : null;
    } catch {
      return null;
    }
  }

  function markKnown(storage, ids) {
    try {
      storage.setItem(FAMILY_KEY, JSON.stringify({ v: 1, known: [...new Set([...(knownGames(storage) ?? []), ...ids])] }));
      return true;
    } catch {
      return false;
    }
  }

  // The catalog's games this player has not heard of, newest first; [] the first time (when every
  // game becomes known) and for a catalog that cannot be read. The game being played is never new.
  function newGames(storage, catalog, selfId) {
    const games = (Array.isArray(catalog?.games) ? catalog.games : []).filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string' && /^https:\/\//.test(g.url ?? ''));
    if (!games.length) return [];
    const known = knownGames(storage);
    if (!known) {
      markKnown(storage, [...games.map((g) => g.id), selfId]);
      return [];
    }
    return games.filter((g) => !known.includes(g.id) && g.id !== selfId);
  }

  // ---------------------------------------------------------------- my Fables: the whole profile
  // Every Fables game is served from one site, so one browser storage holds them all. A profile is
  // all of it at once, for a player saving a copy or moving to another device (My Fables, on the
  // site at games/me/):
  //
  //   { "format": "fables-profile", "v": 1, "exportedAt": "…",
  //     "games": { "<gameId>": <that game's store.exportData()>, … },
  //     "list": <fables:list or null>, "family": <fables:family or null> }
  //
  // Importing uses each game's own importData, so the rules are the same as one game at a time: it
  // adds what is missing, never turns a solved puzzle unsolved, and keeps this device's settings.
  // A profile can travel as a file, or packed into a link (after a #, which never leaves the
  // browser). Nothing is sent anywhere. The format is pinned by test/profile.test.js.

  const PROFILE_SAVED_KEY = 'fables:profile:lastSaved';
  const PROFILE_REMIND_KEY = 'fables:profile:remindAfter';
  const INSTALL_KEY = 'fables:today:install';
  const REMIND_DAYS = 30;
  const INSTALL_FROM_DAYS = 3;
  const NOT_A_PROFILE = 'That isn’t a saved Fables profile.';
  const BAD_LINK = 'That link is incomplete. Some apps shorten long links: try the file instead.';
  // Keys under fables: that are not games.
  const NOT_GAMES = new Set(['profile', 'today', 'probe', 'list', 'family', 'kids', 'lab']);
  const GAME_ID = /^[a-z0-9][a-z0-9-]*$/;

  function storageKeys(storage) {
    const keys = [];
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) {
        const k = storage.key(i);
        if (k != null) keys.push(k);
      }
    } catch {
      // storage that cannot be listed holds nothing we can save
    }
    return keys;
  }

  function readJson(storage, key) {
    try {
      const raw = storage?.getItem(key);
      return raw == null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  // Every game with anything stored on this device, whether or not the catalog still lists it.
  function storedGameIds(storage) {
    const ids = new Set();
    for (const k of storageKeys(storage)) {
      const m = /^fables:([^:@]+)(?:@[^:]+)?:/.exec(k); // a Young Learners player's keys count for their game
      if (m && !NOT_GAMES.has(m[1]) && GAME_ID.test(m[1])) ids.add(m[1]);
    }
    return [...ids];
  }

  const nonEmpty = (v) => v != null && typeof v === 'object' && Object.keys(v).length > 0;
  const gameHasData = (storage, id) => storageKeys(storage).some((k) => new RegExp(`^fables:${id}(@[^:]+)?:(records|settings)$`).test(k) && nonEmpty(readJson(storage, k)));

  // `catalog`: the ids of the games the site lists (or its catalog entries). Games found in storage
  // but missing from it are included too, so a retired or renamed game is never lost.
  function exportAll(storage, catalog = []) {
    const listed = (Array.isArray(catalog) ? catalog : catalog?.games ?? []).map((g) => (typeof g === 'string' ? g : g?.id)).filter((id) => typeof id === 'string');
    const games = {};
    for (const id of [...new Set([...listed, ...storedGameIds(storage)])]) {
      if (GAME_ID.test(id) && !NOT_GAMES.has(id) && gameHasData(storage, id)) games[id] = createStore(id, storage).exportData();
    }
    return { format: 'fables-profile', v: 1, exportedAt: new Date().toISOString(), games, list: readJson(storage, LIST_KEY), family: readJson(storage, FAMILY_KEY) };
  }

  // A profile, or one game's saved progress (the per-game "fables-progress" file), as
  // { games: { id: data }, list, family }; throws NOT_A_PROFILE for anything else.
  function profileGames(data) {
    if (data?.format === 'fables-progress' && typeof data.game === 'string' && data.data && typeof data.data === 'object') {
      return { games: { [data.game]: data.data }, list: null, family: null };
    }
    if (data?.format !== 'fables-profile' || data.v !== 1 || !data.games || typeof data.games !== 'object' || Array.isArray(data.games)) throw new Error(NOT_A_PROFILE);
    return { games: data.games, list: data.list ?? null, family: data.family ?? null };
  }

  // What a file or link holds, before importing it: [{ id, results }], for "CodeFables 41 results, …".
  function profileSummary(data) {
    const { games } = profileGames(data);
    return Object.entries(games)
      .filter(([id]) => GAME_ID.test(id) && !NOT_GAMES.has(id))
      .map(([id, g]) => {
        const count = (d) => (d?.records && typeof d.records === 'object' ? Object.keys(d.records).length : 0);
        return { id, results: count(g) + Object.values(g?.byPlayer ?? {}).reduce((s, d) => s + count(d), 0) };
      });
  }

  // Imports every game in the profile with that game's own importData. `stores` may give a game's
  // own store (a game page passes its wrapped store, like DataFables', so its wrapper still runs).
  // Returns { games: { id: { added, upgraded, inProgress } or { error } }, list, family }: whether
  // the daily list was restored (only when this device has none) and whether known games merged.
  function importAll(storage, data, { stores = {} } = {}) {
    const p = profileGames(data);
    const games = {};
    for (const [id, saved] of Object.entries(p.games)) {
      if (!GAME_ID.test(id) || NOT_GAMES.has(id)) continue;
      try {
        const { added = 0, upgraded = 0, inProgress = 0 } = (stores[id] ?? createStore(id, storage)).importData(saved);
        games[id] = { added, upgraded, inProgress };
      } catch (err) {
        games[id] = { error: err.message };
      }
    }
    let list = false;
    if (!dailyList(storage) && p.list?.v === 1 && Array.isArray(p.list.games) && p.list.games.length) {
      try {
        storage.setItem(LIST_KEY, JSON.stringify(p.list));
        list = true;
      } catch {
        list = false;
      }
    }
    const family = p.family?.v === 1 && Array.isArray(p.family.known) && markKnown(storage, p.family.known.filter((id) => typeof id === 'string'));
    return { games, list, family: !!family };
  }

  // A profile as URL-safe text (JSON, deflated, base64url) and back. Where the browser has no
  // compression streams, pack gives null and the page offers only the file.
  const streams = () => (typeof globalThis.CompressionStream === 'function' && typeof globalThis.DecompressionStream === 'function' && typeof globalThis.Response === 'function' && typeof globalThis.Blob === 'function');

  function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const bin = globalThis.atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function pack(obj) {
    if (!streams()) return null;
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    const stream = new globalThis.Blob([bytes]).stream().pipeThrough(new globalThis.CompressionStream('deflate-raw'));
    return toBase64Url(new Uint8Array(await new globalThis.Response(stream).arrayBuffer()));
  }

  // Accepts the packed text itself, or a whole link with #import=<packed>.
  async function unpack(text) {
    const packed = String(text ?? '').trim().replace(/^.*#import=/, '');
    if (!packed || !/^[A-Za-z0-9_-]+$/.test(packed) || !streams()) throw new Error(BAD_LINK);
    try {
      const stream = new globalThis.Blob([fromBase64Url(packed)]).stream().pipeThrough(new globalThis.DecompressionStream('deflate-raw'));
      return JSON.parse(await new globalThis.Response(stream).text());
    } catch {
      throw new Error(BAD_LINK);
    }
  }

  function lastSaved(storage) {
    const t = readJson(storage, PROFILE_SAVED_KEY);
    return typeof t === 'number' ? t : null;
  }

  function markSaved(storage, now = Date.now()) {
    try {
      storage.setItem(PROFILE_SAVED_KEY, JSON.stringify(now));
      return true;
    } catch {
      return false;
    }
  }

  // When this player first finished a puzzle in any game (ms), or null with no results.
  function firstPlayed(storage) {
    let first = null;
    for (const id of storedGameIds(storage)) {
      const records = readJson(storage, `fables:${id}:records`);
      for (const r of Object.values(records && typeof records === 'object' ? records : {})) {
        const t = isValidDate(r?.date) ? dayNumber(r.date) * DAY_MS : Date.parse(r?.at ?? '');
        if (Number.isFinite(t) && (first == null || t < first)) first = t;
      }
    }
    return first;
  }

  // The monthly reminder: the player has results, hasn't saved for 30 days (counting from their
  // first result if they never have, so nobody is reminded on day one), and hasn't dismissed it
  // in the last 30 days.
  function shouldRemind(storage, now = Date.now()) {
    const since = lastSaved(storage) ?? firstPlayed(storage);
    if (since == null || now - since <= REMIND_DAYS * DAY_MS) return false;
    const after = readJson(storage, PROFILE_REMIND_KEY);
    return !(typeof after === 'number' && now < after);
  }

  function dismissReminder(storage, now = Date.now()) {
    try {
      storage.setItem(PROFILE_REMIND_KEY, JSON.stringify(now + REMIND_DAYS * DAY_MS));
      return true;
    } catch {
      return false;
    }
  }

  // The distinct days with a daily result, across every game on this device.
  function playedDays(storage) {
    const days = new Set();
    for (const id of storedGameIds(storage)) {
      const records = readJson(storage, `fables:${id}:records`);
      for (const r of Object.values(records && typeof records === 'object' ? records : {})) if (r?.track === 'daily' && isValidDate(r.date)) days.add(r.date);
    }
    return days.size;
  }

  // Running as an installed app (home screen or dock)?
  function isStandalone(win = root) {
    try {
      return !!(win?.matchMedia?.('(display-mode: standalone)')?.matches || win?.navigator?.standalone === true);
    } catch {
      return false;
    }
  }

  // The home-screen note: from the third day with a daily result, until dismissed, and never in the app itself.
  function shouldOfferInstall(storage, { standalone = false } = {}) {
    if (standalone) return false;
    if (storage?.getItem?.(INSTALL_KEY) != null) return false;
    return playedDays(storage) >= INSTALL_FROM_DAYS;
  }

  function dismissInstall(storage, now = Date.now()) {
    try {
      storage.setItem(INSTALL_KEY, JSON.stringify({ dismissed: now }));
      return true;
    } catch {
      return false;
    }
  }

  const profile = {
    exportAll, importAll, summary: profileSummary, pack, unpack, lastSaved, markSaved,
    shouldRemind, dismissReminder, firstPlayed, playedDays, shouldOfferInstall, dismissInstall, isStandalone,
    storedGameIds, NOT_A_PROFILE, BAD_LINK,
    KEYS: { saved: PROFILE_SAVED_KEY, remindAfter: PROFILE_REMIND_KEY, install: INSTALL_KEY },
  };

  // ---------------------------------------------------------------- my level
  // A player may set their own level in a game (Help > My level), kept in that game's settings as
  // `myLevel`, so it travels with exported progress. The daily puzzle, streaks and the weekly
  // climb never change: it only sets where Unlimited starts, and offers "One more at your level"
  // after the daily puzzle.

  // The player's level, if it is one of this game's levels; otherwise null.
  const myLevelOf = (settings, levels) => (settings?.myLevel != null && (levels ?? []).includes(settings.myLevel) ? settings.myLevel : null);

  // How Unlimited opens: in Pick at the player's level when they have one; otherwise as before.
  function unlimitedStart({ myLevel = null, storedMode = null, defaultMode = 'pick' } = {}) {
    return myLevel != null ? { mode: 'pick', level: myLevel } : { mode: storedMode ?? defaultMode, level: null };
  }

  // After a daily puzzle, with a level set: one unsolved Unlimited puzzle at that level, or null.
  function oneMoreAtLevel(list, solvedIds, { track, myLevel }) {
    if (track !== 'daily' || myLevel == null) return null;
    const pick = pickUnlimited(list ?? [], solvedIds ?? new Set(), { level: myLevel });
    return pick && !pick.repeat ? pick.puzzle : null;
  }

  // ---------------------------------------------------------------- sharing
  // Spoiler-free by construction: the core only ever sees marks, never answers.

  // `star` is a puzzle played, right or wrong, in a game that gives stars for playing (`effort: true`).
  const MARKS = { hit: '🟩', near: '🟨', miss: '🟥', skip: '⬜', star: '⭐' };

  // The pieces of a shared result, used by both the text and the picture.
  function shareParts({ game, puzzle, track, rows, solved, attempts, maxAttempts, streak, url, score, gameVersion, note }) {
    return {
      game,
      gameVersion: gameVersion || null,
      tag: `${track === 'unlimited' ? `U-${puzzle.serial}` : `#${puzzle.serial}`} v${puzzle.puzzleVersion ?? 1}`,
      when: track === 'unlimited' ? 'Unlimited' : `${WEEKDAYS[weekday(puzzle.date)].slice(0, 3)} ${shortDate(puzzle.date)}`,
      score: score ?? (solved ? `${attempts}/${maxAttempts}` : `X/${maxAttempts}`),
      note: note || null,
      solved: !!solved,
      streak: track === 'daily' && Number.isInteger(streak) ? streak : null,
      rows: rows.map((row) => row.map((m) => (MARKS[m] ? m : 'skip'))),
      url: url || '',
    };
  }

  function shareText(opts) {
    const p = shareParts(opts);
    const head = [`${p.game} ${p.tag}`, p.when, p.score];
    if (p.note) head.push(p.note);
    if (p.streak != null) head.push(`Streak ${p.streak}`);
    const lines = [head.join(' · '), ...p.rows.map((row) => row.map((m) => MARKS[m]).join(''))];
    if (p.gameVersion) lines.push(`Game version ${p.gameVersion}`);
    if (p.url) lines.push(p.url);
    return lines.join('\n');
  }

  // The picture: a 1200 x 630 card (the shape link previews use) drawn from the same pieces as
  // the text, so it is just as spoiler-free. Shapes and text only, no photos.
  const CARD = { width: 1200, height: 630 };
  const CARD_COLORS = { hit: '#16a34a', near: '#eab308', miss: '#dc2626', skip: '#cbd5e1', star: '#f5b301' };

  function drawShareCard(canvas, parts, color = '#0e7c86') {
    canvas.width = CARD.width;
    canvas.height = CARD.height;
    const c = canvas.getContext('2d');
    const serif = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";
    const sans = "system-ui, -apple-system, 'Segoe UI', sans-serif";
    c.fillStyle = color;
    c.fillRect(0, 0, CARD.width, CARD.height);
    const round = (x, y, w, hgt, r) => {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + hgt, r);
      c.arcTo(x + w, y + hgt, x, y + hgt, r);
      c.arcTo(x, y + hgt, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    };
    c.fillStyle = '#faf7f0';
    round(40, 40, CARD.width - 80, CARD.height - 80, 28);
    c.fill();
    c.fillStyle = '#1f2a37';
    c.font = `700 64px ${serif}`;
    c.fillText(parts.game, 90, 140);
    c.fillStyle = '#5b6573';
    c.font = `500 34px ${sans}`;
    c.fillText(`${parts.tag} · ${parts.when}`, 90, 192);
    if (parts.gameVersion) {
      c.textAlign = 'right';
      c.font = `400 24px ${sans}`;
      c.fillText(`Game version ${parts.gameVersion}`, CARD.width - 90, 540);
      c.textAlign = 'left';
    }
    c.fillStyle = parts.solved ? CARD_COLORS.hit : '#b42318';
    c.font = `700 120px ${serif}`;
    c.fillText(parts.score, 90, 360);
    if (parts.note) {
      c.fillStyle = '#1f2a37';
      c.font = `500 34px ${sans}`;
      c.fillText(parts.note, 90, 412);
    }
    // Squares shrink to fit when a game has many tries per row.
    const longest = Math.max(1, ...parts.rows.map((row) => row.length));
    const gap = 14;
    const size = Math.min(64, Math.floor((CARD.width - 90 - 470) / longest) - gap);
    parts.rows.forEach((row, r) => row.forEach((m, i) => {
      c.fillStyle = CARD_COLORS[m];
      round(470 + i * (size + gap), 282 + r * (size + gap), size, size, 10);
      c.fill();
    }));
    c.fillStyle = '#1f2a37';
    c.font = `600 36px ${sans}`;
    if (parts.streak != null) c.fillText(`Streak: ${parts.streak} ${parts.streak === 1 ? 'day' : 'days'}`, 90, 470);
    c.fillStyle = '#5b6573';
    c.font = `400 26px ${sans}`;
    if (parts.url) c.fillText(parts.url.replace(/^https?:\/\//, '').replace(/\?.*$/, ''), 90, 540);
    return canvas;
  }

  // The link in a share opens the same puzzle by its permanent ID.
  function shareUrl(base, puzzle) {
    if (!base) return '';
    return `${base}${base.includes('?') ? '&' : '?'}p=${encodeURIComponent(puzzle.id)}`;
  }

  // Fills {id}, {serial} and {track} in a game's feedback address, for "Report a problem" links.
  // The problem-report link: a new issue in the game's own repo. The template may use {id}, {serial}
  // and {track}; the issue is prefilled with what's needed to find the exact puzzle (the game and its
  // version, the puzzle's permanent ID, number and version) unless the template sets its own body.
  function feedbackLink(template, puzzle, track, { game = '', version = '', puzzleVersion = 1 } = {}) {
    if (!template) return '';
    const number = track === 'unlimited' ? `U-${puzzle.serial}` : `#${puzzle.serial}`;
    const fill = { id: puzzle.id, serial: number, track };
    const url = template.replace(/\{(id|serial|track)\}/g, (_, k) => encodeURIComponent(fill[k]));
    if (/[?&]body=/.test(url)) return url;
    const body = [
      `Game: ${game}${version ? ` (version ${version})` : ''}`,
      `Puzzle: ${puzzle.id} (${number}${track === 'unlimited' ? ', Unlimited' : ''}), version ${puzzleVersion}`,
      '',
      'What looks wrong?',
      '',
    ].join('\n');
    return `${url}${url.includes('?') ? '&' : '?'}body=${encodeURIComponent(body)}`;
  }

  // Settings every game must give, so no game quietly differs from the family.
  const REQUIRED_SETTINGS = ['id', 'name', 'url', 'feedbackUrl'];
  const missingSettings = (game) => REQUIRED_SETTINGS.filter((k) => typeof game?.[k] !== 'string' || !game[k].trim());

  // Default marks: one square per attempt, in a single row.
  const defaultRows = (marks) => [marks];

  // ---------------------------------------------------------------- results messages
  // What the results screen says: congratulations, encouragement, or something in between for a
  // multi-part day with some parts solved. The line is chosen by the puzzle's ID, so the same
  // puzzle always shows the same line. A game can pass its own lists as `game.messages`.

  const GAMES_URL = 'https://collegeville.github.io/games/';

  // The Collegeville mark, shown small at the right of every game's header and linking to the
  // Games page. Inline, so it needs no file and works wherever a game keeps its copy of the core.
  const COLLEGEVILLE_MARK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#1b2a49"/><path d="M362.07 149.93 A150 150 0 1 0 362.07 362.07" fill="none" stroke="#8fa4ff" stroke-width="64" stroke-linecap="round"/><circle cx="362.07" cy="149.93" r="32" fill="#ffb84d"/><path d="M190 300 L250 250 L300 275 L350 205" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/></svg>');

  const MESSAGES = {
    solved: [
      'You saw exactly what was going on.',
      'That took a careful eye.',
      'Your judgment is in good shape.',
      'Nicely reasoned from start to finish.',
      'You checked it instead of trusting it, and you got it.',
      'That is the kind of judgment worth keeping sharp.',
      'Clear thinking, and it paid off.',
      'Another good workout for your judgment.',
    ],
    some: [
      'You are close to a clean sweep.',
      'The parts you missed are the ones worth a second look.',
      'Solid work, with a little room to grow.',
      'You got part of the way there, and that counts.',
      'Look back at the one that got away, and it may stick for good.',
      'That is real progress.',
      'Some of these are meant to stretch you, and you kept up.',
      'A good workout, with something left to learn.',
    ],
    missed: [
      'The puzzles you miss are the ones that teach the most.',
      'Some puzzles are meant to catch people. The next one is a fresh start.',
      'Now that you have seen this one, you will spot the next one like it sooner.',
      'Getting stronger means working at the edge of what you can do.',
      'Everyone misses some. Showing up to practice is what builds the skill.',
      'A miss now makes the pattern easier to see next time.',
      'Look over the answer, then give another one a go.',
      'Good judgment is built one puzzle at a time, misses included.',
    ],
  };

  // For a game that gives stars for playing (`effort: true`): one cheerful word for every finish,
  // right or wrong, and never a count of right answers.
  const EFFORT_MESSAGES = [
    'Every puzzle you play makes you a sharper checker.',
    'You looked carefully, and that is what counts.',
    'Thinking it through is the best part.',
    'Playing is how you learn. See you tomorrow!',
    'You did the thinking. Great job.',
    'Checking takes practice, and you are practicing.',
  ];

  const outcomeOf = (solved, total) => (solved >= total ? 'solved' : solved > 0 ? 'some' : 'missed');

  // The same line for the same puzzle, every time it is shown.
  function pickLine(lines, id) {
    let hash = 0;
    for (const ch of String(id)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    return lines[hash % lines.length];
  }

  // { lead, line } for an outcome: a short heading and the sentence under it.
  function resultMessage({ solved, total, id, messages = {} }) {
    const outcome = outcomeOf(solved, total);
    const lines = messages[outcome]?.length ? messages[outcome] : MESSAGES[outcome];
    let hash = 0;
    for (const ch of String(id)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    const lead = outcome === 'solved' ? 'Congratulations!' : outcome === 'some' ? `Nice work, ${solved} of ${total} solved` : 'Good try, next time!';
    return { outcome, lead, line: lines[hash % lines.length] };
  }

  // ---------------------------------------------------------------- browser UI
  // Everything below needs a document. The page shell, the check-and-announce flow, the share box,
  // the Unlimited picker, Stats and Help all live here, so every game gets them for free.

  const doc = root.document;

  function h(tag, attrs, ...children) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs ?? {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  // "Learn more:" and the puzzle's further-reading links, after the moral; each opens in a new tab.
  function learnMore(p) {
    const links = learnMoreLinks(p);
    return links.length ? h('p', { class: 'fables-learn' }, h('span', {}, 'Learn more: '),
      links.flatMap((l, i) => [i > 0 && ', ', h('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.text)])) : null;
  }

  const plural = (n, word) => `${n} ${n === 1 ? word : word === 'try' ? 'tries' : `${word}s`}`;
  const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const tries = (n) => `${WORDS[n] ?? n} ${n === 1 ? 'try' : 'tries'}`;

  // A short two-note chime, made in the browser. Off unless the player turns sound on in Help.
  function chime() {
    try {
      const Ctx = root.AudioContext || root.webkitAudioContext;
      const ctx = new Ctx();
      [660, 880].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.3);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.32);
      });
    } catch {
      // No audio available; the visual and text announcement already happened.
    }
  }

  // Hover highlights only where the player points: a choice lights up when the mouse goes to it, never
  // when the choice comes to the mouse. A new puzzle is drawn, or the page scrolls, under a mouse (or
  // a finger that just tapped Next), and a choice there would light up (`:hover`) before the player
  // chose it, looking like a given-away answer. So every `:hover` rule on the page, the games' own
  // too, works only while the page is not `fables-still`. Returns `still()`, called when a puzzle is
  // drawn. It ends when the mouse has clearly moved and has left whatever it was resting on; a hand
  // drifting on a trackpad does neither. Touch never ends it. Clicks, taps and the keyboard are
  // unaffected. (Opened from disk, some browsers keep style sheets private; there hover works as it
  // always did.)
  function quietHover() {
    const page = doc.documentElement;
    const quiet = (rules) => {
      for (const rule of rules) {
        if (rule.selectorText?.includes(':hover')) rule.selectorText = rule.selectorText.replaceAll(':hover', ':hover:where(:root:not(.fables-still) *)');
        if (rule.cssRules?.length) quiet(rule.cssRules);
      }
    };
    for (const sheet of doc.styleSheets) {
      try {
        quiet(sheet.cssRules);
      } catch {
        // Not readable (opened from disk, or another site's): left as it is.
      }
    }
    const SETTLE = 24; // pixels: less than this is the hand settling, not pointing
    // The whole choice at a point: its list item (a music card is more than its button), else the control.
    const choiceAt = (p) => {
      const node = doc.elementFromPoint(p.x, p.y);
      return node?.closest('li') ?? node?.closest('button, a, label, select, summary') ?? null;
    };
    let at = null; // where the mouse last was
    let from = null; // where it was when the puzzle was drawn or the page scrolled
    let under; // the choice it was resting on then; undefined until the next move looks
    const still = () => {
      from = at;
      under = undefined;
      page.classList.add('fables-still');
    };
    const watch = { passive: true, capture: true };
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      at = { x: e.clientX, y: e.clientY };
      if (!page.classList.contains('fables-still')) return;
      from ??= at; // the first sign of a mouse says where it rests
      if (under === undefined) under = choiceAt(from);
      if (Math.hypot(at.x - from.x, at.y - from.y) > SETTLE && !under?.contains(e.target)) page.classList.remove('fables-still');
    }, watch);
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') at = { x: e.clientX, y: e.clientY };
      else still();
    }, watch);
    root.addEventListener('scroll', still, watch);
    still();
    return still;
  }

  // Start a game. See README.md for the full contract. The game supplies `game` settings, a `bank`,
  // `render(puzzle, el, play)` to draw a puzzle, and `check(puzzle, answer)` returning
  // { correct, mark }. The core does the rest.
  function start(options) {
    const { game, render, check } = options;
    const rowsFor = options.rows ?? defaultRows;
    const params = new URLSearchParams(root.location.search);
    const day = isValidDate(params.get('date')) ? params.get('date') : today(new Date(), game.timeZone);
    // A Lab game plays its fixed set as today's puzzle, every day, with no archive or weekly ramp.
    const isLab = game.lab === true;
    const bank = options.bank ? (isLab && options.bank.set ? labDay(options.bank, game.id, day) : withRepeats(options.bank, day)) : null;
    const maxAttempts = game.maxAttempts ?? 3;
    // Stars for playing (`effort: true`): every finished puzzle earns a star, right or wrong, and the
    // player never sees a score of right answers or a streak. For the children's games.
    const effort = game.effort === true;
    const starsInAll = () => store.records().length;
    // What kind of puzzle this is, for Skills: the game's own conceptOf, or the puzzle's (or its
    // day's) concept.
    const conceptOf = (p, set) => options.conceptOf?.(p, set) ?? p?.concept ?? set?.concept ?? null;
    // The Archive tab (past days as practice) is on by default, for the last 60 days; false turns it off.
    const archive = game.archive === false || isLab ? null : { days: 60, ...(game.archive ?? {}) };
    // true by default; false for no ramp; { from: 'YYYY-MM-DD' } for a ramp that starts on a Monday.
    const ramp = game.weeklyRamp === false || isLab ? false : game.weeklyRamp?.from ?? options.bank?.rampFrom ?? true;
    // Unlimited offers two ways to play in every game: Run (the level rises with solves in a row) and
    // Pick (choose a level or concept, or a random mix). unlimitedLevels: 'run' makes Run the default.
    const MODE_KEY = '__unlimited:mode';
    const defaultMode = game.unlimitedLevels === 'run' ? 'run' : 'pick';
    const unlimitedMode = () => (preferPick ? 'pick' : store.loadState(MODE_KEY) ?? defaultMode);
    // A game may plug in its own storage (see README, "Store adapter"); otherwise the core's.
    const store = options.store ?? createStore(game.id, undefined, options.migrations);
    if (knownGames(store.backing)) markKnown(store.backing, [game.id]); // playing a game makes it known: no longer New on the Games page
    const shell = mountShell(game);
    const stillHover = quietHover();
    const provider = options.provider ?? bankProvider(bank ?? {}, options.unlimitedGenerator);
    const ctx = () => ({ store, records: store.records(), day, el: h });
    const missing = missingSettings(game);
    if (missing.length) {
      console.error(`FablesCore: this game's settings are missing ${missing.join(', ')}`);
      shell.main.replaceChildren(h('p', { class: 'fables-notice' }, `This game can't start: its settings are missing ${missing.join(', ')}. Details are in the browser console.`));
      return { store, errors: missing.map((k) => `missing setting: ${k}`) };
    }

    const refuse = (errors) => {
      console.error('FablesCore: puzzle problems', errors);
      shell.main.replaceChildren(h('p', { class: 'fables-notice' }, "This game's puzzles failed their checks, so it can't start. Details are in the browser console."));
    };
    if (bank) {
      const { ok, errors } = validateBank(bank, { ramp });
      if (!ok) {
        refuse(errors);
        return { store, errors };
      }
    }
    // Puzzles from a provider are checked one at a time as they load.
    const checkOne = (puzzle, track) => {
      if (bank || !puzzle) return true;
      const { ok, errors } = validateBank({ [track]: [puzzle] }, { ramp });
      if (!ok) refuse(errors);
      return ok;
    };

    let unlimitedFilter = { concept: null, level: null, mode: 'next' };
    // My level (Help): Unlimited opens in Pick at the player's level, until they choose otherwise.
    let preferPick = false;
    const levelChoices = () => provider.levels?.() ?? [];
    const myLevel = () => myLevelOf(store.settings(), levelChoices());
    let appliedLevel = null; // the level Unlimited was last set to, so a change made by the game is seen
    const applyMyLevel = () => {
      appliedLevel = myLevel();
      const start = unlimitedStart({ myLevel: appliedLevel });
      preferPick = start.level != null;
      unlimitedFilter = { ...unlimitedFilter, level: start.level };
    };
    applyMyLevel();
    let current = null; // the unlimited puzzle on screen, kept across tab switches
    let unlimitedNotice = null;
    let viewingPart = params.get('t') ? params.get('t').charCodeAt(0) - 97 : null;
    let linkedId = params.get('p'); // a shared link (?p=<id>) opens that puzzle once
    const archiveDate = archive && isValidDate(params.get('archive')) && dayNumber(params.get('archive')) < dayNumber(day)
      ? params.get('archive') : null;
    let nav = 0; // bumped on every route, so a slow load never draws over a newer view
    let justFinished = null; // { puzzle, track } handed to the results screen by the last answer
    let firstRoute = true;

    if (archive) {
      shell.tabs.querySelector('[data-view="unlimited"]').after(h('a', { href: '#archive', 'data-view': 'archive' }, 'Archive'));
    }

    async function route() {
      const token = ++nav;
      let view = (root.location.hash || '#today').slice(1);
      const opening = firstRoute;
      firstRoute = false;
      let target = null; // what the results screen is about
      if (view.startsWith(RESULT)) {
        target = await resultTarget(view.slice(RESULT.length), opening);
        if (token !== nav) return;
        if (target) {
          view = target.track === 'unlimited' ? 'unlimited' : 'today';
        } else {
          // Nothing finished to show (a stale or mistyped address): go to today's puzzle.
          root.history.replaceState(null, '', '#today');
          view = 'today';
        }
      } else if (root.history.state?.board && root.history.state.day === day) {
        linkedId ??= root.history.state.board; // Back from the results screen: the same puzzle
      }
      if (linkedId && !target) {
        const found = await provider.byId(linkedId);
        if (token !== nav) return;
        linkedId = null;
        if (found?.track === 'unlimited') {
          current = found.puzzle;
          if (view !== 'unlimited') root.history.replaceState(null, '', '#unlimited');
          view = 'unlimited';
        } else if (found) {
          if (found.part !== undefined) viewingPart = found.part;
          linkedDaily = found.puzzle;
        }
      }
      for (const a of shell.tabs.querySelectorAll('a')) {
        // In archive practice the Archive tab is the current one, not Today.
        const shown = view === 'today' && archiveDate ? 'archive' : view;
        a.toggleAttribute('aria-current', a.dataset.view === shown);
      }
      // In archive practice, Today goes back to the real today.
      const todayTab = shell.tabs.querySelector('[data-view="today"]');
      if (archiveDate) {
        const url = new URL(root.location.href);
        for (const key of ['archive', 't', 'p']) url.searchParams.delete(key);
        url.hash = '';
        todayTab.href = url.href;
      }
      if (target) return showResults(target);
      if (view === 'unlimited') return showUnlimited(token);
      if (view === 'archive' && archive) return showArchive(token);
      if (view === 'stats') return showStats();
      if (view === 'help') return showHelp();
      if (view === 'about' && game.about) return showAbout();
      return showToday(token);
    }
    let linkedDaily = null;

    // ---- the results screen: its own address (#result/<id>), so Back returns to the puzzle.
    const RESULT = 'result/';

    const finished = (puzzle) => {
      const state = store.loadState(puzzle.id);
      return !!state && (state.solved || state.answers.length >= triesFor(puzzle));
    };
    const triesFor = (puzzle) => puzzle.maxAttempts ?? maxAttempts; // per puzzle, else the game's

    // The finished puzzle an address names, or null. A daily result left open overnight gives way
    // to the new day's puzzle when the page is opened again.
    async function resultTarget(hashId, opening) {
      let id = hashId;
      try {
        id = decodeURIComponent(hashId);
      } catch {
        return null;
      }
      if (justFinished?.puzzle.id === id) return justFinished;
      loading();
      const found = await provider.byId(id);
      if (!found || !checkOne(found.puzzle, found.track)) return null;
      const { puzzle, track } = found;
      if (opening && track === 'daily' && puzzle.date !== (archiveDate ?? day) && !params.get('p')) return null;
      return (puzzle.parts ? puzzle.parts.every(partDone) : finished(puzzle)) ? { puzzle, track } : null;
    }

    const resultHash = (puzzle) => `#${RESULT}${encodeURIComponent(puzzle.id)}`;

    // A link back to a finished puzzle (or one part of a day), with its answer shown.
    const boardLink = (id, track, text) => h('a', {
      href: track === 'unlimited' ? '#unlimited' : '#today',
      onclick: () => {
        linkedId = id;
        root.scrollTo({ top: 0 });
      },
    }, text);

    const practiceNote = (puzzle) => puzzle.date !== day && h('p', { class: 'fables-practice' },
      effort ? `Practice: ${shortDate(puzzle.date)} is from the archive. ` : `Practice: ${shortDate(puzzle.date)} is from the archive, so it doesn't change your streak. `,
      h('a', { href: shell.tabs.querySelector('[data-view="today"]').href }, 'Back to today'));

    // A quiet line under every finished puzzle and on the results screen. A repeat reports the
    // original puzzle's ID; a multi-part day reports the part.
    const reportLink = (puzzle, track, set) => {
      const target = set ? { id: puzzle.of ?? puzzle.id, serial: `${set.serial}${partLetter(set.parts.indexOf(puzzle))}` } : { id: puzzle.of ?? puzzle.id, serial: puzzle.serial };
      const href = feedbackLink(game.feedbackUrl, target, track, { game: game.name, version: game.version, puzzleVersion: puzzle.puzzleVersion ?? set?.puzzleVersion ?? 1 });
      return href && h('p', { class: 'fables-report' },
        h('a', { href, target: '_blank', rel: 'noopener' }, 'Spotted a problem with this puzzle? Tell us.'),
        ' Reporting uses a free GitHub account.');
    };

    const partName = (part, k) => `Part ${partLetter(k)}${part.label ? `, ${part.label}` : ''}`;
    const verdictFor = (solved, used, max) => (solved ? `Solved in ${tries(used)}.` : max === 1 ? 'Not solved.' : `Not solved. All ${tries(max)} used.`);

    // New in the Fables family: the catalog comes from the Games page on this same site, read once
    // per visit, and only when the page is served over http(s) (not opened from disk).
    let catalogRead = null;
    const familyCatalog = () => {
      if (game.newGames === false || !/^https?:$/.test(root.location.protocol)) return Promise.resolve(null);
      catalogRead ??= root.fetch(new URL('catalog.json', game.gamesUrl ?? GAMES_URL).pathname, { cache: 'no-cache' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
      return catalogRead;
    };
    // One line on the results screen for games added since the player last looked, then they are known.
    async function announceNewGames(result) {
      const catalog = await familyCatalog();
      const fresh = newGames(store.backing, catalog, game.id);
      const after = result.querySelector('.fables-after');
      if (!fresh.length || !result.isConnected || !after) return;
      const shown = fresh.slice(0, 3);
      const more = fresh.length - shown.length;
      after.before(h('aside', { class: 'fables-new-games', 'aria-label': 'New in the Fables family' },
        h('p', {}, h('strong', {}, 'New in the Fables family')),
        shown.map((g) => h('p', {}, h('a', { href: g.url }, g.name), typeof g.summary === 'string' && g.summary ? `: ${g.summary}` : '')),
        more > 0 && h('p', {}, h('a', { href: game.gamesUrl ?? GAMES_URL }, `And ${plural(more, 'more game')} on the Games page`))));
      markKnown(store.backing, catalog.games.map((g) => g.id));
    }

    // `puzzle` is the whole daily entry (with its parts, on a multi-part day) or an Unlimited puzzle.
    function showResults({ puzzle, track }) {
      const fresh = justFinished?.puzzle === puzzle;
      justFinished = null;
      const set = puzzle.parts ? puzzle : null;
      const last = set ? set.parts[set.parts.length - 1] : puzzle;
      const states = (set ? set.parts : [puzzle]).map((p) => store.loadState(p.id) ?? { answers: [], marks: [] });
      const state = states[states.length - 1];
      const solved = set ? set.parts.filter((p) => partDone(p)?.solved).length : state.solved ? 1 : 0;
      const total = states.length;
      const used = state.answers.length;
      const max = triesFor(puzzle);
      const onTime = track === 'daily' && puzzle.date === day;
      // My daily list (from the Games page): after today's puzzle, point to the next game on it.
      const gamesUrl = game.gamesUrl ?? GAMES_URL;
      const inList = onTime ? nextInList(store.backing, game.id, day, store.player) : null;
      const listDone = !!inList && !inList.next;
      const streak = currentStreak(store.records(), day);
      const message = resultMessage({ solved, total, id: puzzle.id, messages: game.messages });
      // With stars for playing, every finish is the same happy one, and the count is of stars.
      const { outcome, lead, line } = effort
        ? { outcome: 'played', lead: 'Great playing!', line: pickLine(game.messages?.played?.length ? game.messages.played : EFFORT_MESSAGES, puzzle.id) }
        : message;
      const verdict = effort
        ? `You earned ${total === 1 ? 'a star' : plural(total, 'star')}${onTime ? ' today' : ''}. You have ${plural(starsInAll(), 'star')} in all.`
        : set ? (solved ? `${solved} of ${total} parts solved.` : `None of the ${total} parts solved.`) : verdictFor(solved, used, max);
      const shareInput = {
        game: isLab && game.nameIdeas ? game.nameIdeas.join(' · ') : game.name, gameVersion: game.version, puzzle, track, solved: effort || solved > 0,
        ...(effort
          ? { rows: [], score: '⭐'.repeat(total) }
          : set
            ? { rows: states.map((s) => s.marks), score: `${solved}/${total}` }
            : { rows: rowsFor(state.marks, puzzle), attempts: used, maxAttempts: max }),
        streak: onTime && !effort && !isLab ? streak : undefined, url: shareUrl(game.url, puzzle),
        note: options.shareNote?.(last, { track, set }) ?? null,
      };
      const heading = h('h2', { class: 'fables-verdict', id: 'fables-results-heading' },
        h('span', { class: 'fables-icon', 'aria-hidden': 'true' }, { solved: '✓', some: '◐', missed: '↻', played: '★' }[outcome]),
        h('span', {}, lead));
      const result = h('section', {
        class: `fables-result fables-results is-${outcome === 'missed' ? 'lost' : outcome}`,
        'aria-labelledby': 'fables-results-heading',
        tabindex: '-1',
      }, ...[
        heading,
        h('p', { class: 'fables-message' }, `${line}${outcome === 'some' && onTime && !isLab ? ' A fresh set arrives tomorrow.' : ''}`),
        h('p', { class: 'fables-score' }, verdict),
        onTime && !effort && !isLab && h('p', { class: 'fables-streak' }, `Streak: ${plural(streak, 'day')}`),
        set && h('ul', { class: 'fables-outcomes', 'aria-label': 'Each part' }, set.parts.map((part, k) => {
          const r = partDone(part);
          if (effort) return h('li', {}, h('span', { class: 'fables-outcome solved', 'aria-hidden': 'true' }, '★'), boardLink(part.id, track, partName(part, k)), ': played');
          return h('li', {},
            h('span', { class: `fables-outcome ${r.solved ? 'solved' : 'missed'}`, 'aria-hidden': 'true' }, r.solved ? '✓' : '✕'),
            boardLink(part.id, track, partName(part, k)),
            `: ${r.solved ? `solved in ${tries(r.attempts)}` : 'not solved'}`);
        })),
        set && h('h3', { class: 'fables-part-heading' }, partName(last, total - 1)),
        ...[].concat(options.resultNote?.(last, { solved: !!state.solved, track, set, screen: 'results' }) ?? []),
        last.explanation && h('p', { class: 'fables-explanation' }, last.explanation),
        last.moral && h('p', { class: 'fables-moral' }, h('span', {}, 'Moral: '), last.moral),
        learnMore(last),
        !set && h('p', { class: 'fables-after' }, boardLink(puzzle.id, track, 'See the puzzle')),
        // In a Lab game with stars for playing (a Young Learners experiment), Share sits in a
        // grown-ups' corner, and shares only the game and the stars.
        isLab && effort
          ? h('section', { class: 'fables-grownups-corner', 'aria-label': 'For grown-ups' }, h('p', {}, 'For grown-ups'),
            shareBox(shareText(shareInput), shareParts(shareInput), `${game.id}-${puzzle.serial}.png`))
          : shareBox(shareText(shareInput), shareParts(shareInput), `${game.id}-${track === 'unlimited' ? 'U' : ''}${puzzle.serial}.png`),
        isLab && set && h('p', { class: 'fables-after fables-actions' },
          h('button', { type: 'button', class: 'fables-button', onclick: () => { store.forget(set.parts.map((p) => p.id)); root.location.hash = '#today'; root.location.reload(); } }, 'Play again'),
          root.FablesLab && h('button', { type: 'button', class: 'fables-button secondary', onclick: () => root.FablesLab.feedback({ games: [{ id: game.id, names: game.nameIdeas ?? [game.name], stars: effort }], game: game.id }) }, 'Give feedback')),
        listDone && h('p', { class: 'fables-list-done' }, 'That’s your list for today.'),
        h('p', { class: 'fables-after fables-actions' },
          track === 'unlimited' && h('button', { type: 'button', class: 'fables-button', onclick: nextUnlimited }, 'Next puzzle'),
          inList?.next
            ? h('a', { class: 'fables-button fables-more fables-next-game', href: inList.next.url }, `Next: ${inList.next.name}`)
            : h('a', { class: `fables-button${track === 'unlimited' ? ' secondary' : ''} fables-more`, href: listDone ? `${gamesUrl}today/` : gamesUrl }, listDone ? 'Back to my list' : 'Play more Fables?'),
          track === 'daily' && h('a', { href: '#unlimited' }, 'Play more in Unlimited')),
        reportLink(last, track, set),
      ].filter(Boolean));
      const tag = `${track === 'unlimited' ? `U-${puzzle.serial}` : `#${puzzle.serial}`} v${puzzle.puzzleVersion ?? 1}${track === 'unlimited' ? '' : ` · ${shortDate(puzzle.date)}`}`;
      shell.main.replaceChildren(...[
        track === 'daily' && practiceNote(puzzle),
        h('p', { class: 'fables-results-tag' }, `${tag} · Results`),
        result,
      ].filter(Boolean));
      if (fresh) {
        shell.say(`${lead} ${line} ${verdict}${last.moral ? ` Moral: ${last.moral}` : ''}`);
        result.classList.add('fables-enter');
        if ((outcome === 'solved' || outcome === 'played') && store.settings().sound) chime();
        result.focus({ preventScroll: true });
      }
      root.scrollTo({ top: 0 });
      const note = profileNote();
      if (note) result.querySelector('.fables-actions')?.after(note);
      offerOneMore(result, track);
      announceNewGames(result);
    }

    // After the daily puzzle, with My level set: one unsolved Unlimited puzzle at that level.
    async function offerOneMore(result, track) {
      const level = myLevel();
      if (track !== 'daily' || level == null) return;
      const solved = store.solvedIds();
      let puzzle = null;
      if (bank?.unlimited?.length) puzzle = oneMoreAtLevel(bank.unlimited, solved, { track, myLevel: level });
      else {
        const got = await Promise.resolve(provider.unlimited?.({ concept: null, level, mode: 'next', avoid: solved })).catch(() => null);
        puzzle = got?.puzzle && got.puzzle.level === level && !solved.has(got.puzzle.id) ? got.puzzle : null;
      }
      const actions = result.querySelector('.fables-actions');
      if (!puzzle || !result.isConnected || !actions) return;
      actions.append(h('button', {
        type: 'button',
        class: 'fables-button secondary fables-one-more',
        onclick: () => {
          if (finishedIds().has(puzzle.id)) store.saveState(puzzle.id, { answers: [], marks: [] }); // a missed one is played fresh
          current = puzzle;
          unlimitedNotice = null;
          store.saveState(CURRENT_KEY, puzzle.id);
          unlimitedFilter = { concept: null, level, mode: 'next' };
          preferPick = true;
          root.location.hash = '#unlimited';
          root.scrollTo({ top: 0 });
        },
      }, 'One more at your level'));
    }

    // One quiet line on a results screen, at most: the monthly reminder to save all your Fables, or
    // (from the third day of play) the note about adding Fables Today to the home screen.
    function profileNote() {
      const storage = store.backing;
      if (!storage) return null;
      const me = `${game.gamesUrl ?? GAMES_URL}me/`;
      const line = (text, link, href, dismissText, dismissLabel, dismiss) => {
        const p = h('p', { class: 'fables-after fables-profile-note' }, text, ' ', h('a', { href }, link), ' ',
          h('button', { type: 'button', class: 'fables-link-button', 'aria-label': dismissLabel, onclick: () => { dismiss(storage); p.remove(); } }, dismissText));
        return p;
      };
      if (profile.shouldRemind(storage)) return line('It’s been a while since you saved your Fables.', 'Save them in My Fables', `${me}#save`, 'Not now', 'Remind me in a month', profile.dismissReminder);
      if (profile.shouldOfferInstall(storage, { standalone: profile.isStandalone(root) })) return line('Add Fables Today to your home screen.', 'How', `${me}#home-screen`, 'No thanks', 'Don’t show the home-screen note again', profile.dismissInstall);
      return null;
    }

    // A first-visit card for a tab, shown once with a "Got it" button. A game may supply its own
    // (`intro: { today, unlimited }`); otherwise Today's card is the game's "How to play" help.
    // `intro: false` turns them off.
    function intro(tab) {
      const fallback = tab === 'today' && game.help ? `${game.help}<p class="fables-intro-note">This is always under Help.</p>` : null;
      const content = options.intro === false ? null : options.intro ? options.intro[tab] : fallback;
      if (!content || store.loadState(`__intro:${tab}`)) return null;
      const card = h('section', { class: 'fables-intro', 'aria-label': 'How to play' },
        typeof content === 'string' ? h('div', { html: content }) : content,
        h('button', {
          type: 'button',
          class: 'fables-button secondary',
          onclick: () => {
            store.saveState(`__intro:${tab}`, true);
            card.remove();
          },
        }, 'Got it'));
      return card;
    }

    const loading = () => shell.main.replaceChildren(h('p', { class: 'fables-notice' }, 'Loading…'));

    // My daily list: while today's puzzle here is not done, a line says where this game is on the
    // player's list and offers to skip it for today, on to the next game (or back to the list).
    function listBar() {
      if (archiveDate) return null;
      const place = nextInList(store.backing, game.id, day, store.player);
      if (!place || playedToday(store.backing, game.id, day, store.player)) return null;
      const to = place.next ? place.next.url : `${game.gamesUrl ?? GAMES_URL}today/`;
      return h('p', { class: 'fables-list-bar' },
        `Your daily list: game ${place.at + 1} of ${place.count}. `,
        h('a', {
          href: to,
          onclick: () => { skipInList(store.backing, game.id, day); }, // the link then goes on as usual
        }, place.next ? `Skip to ${place.next.name}` : 'Skip, back to my list'));
    }

    async function showToday(token) {
      const date = archiveDate ?? day;
      let puzzle = linkedDaily;
      linkedDaily = null;
      if (!puzzle) {
        loading();
        puzzle = await provider.daily(date);
        if (token !== nav) return undefined;
      }
      if (!checkOne(puzzle, 'daily')) return undefined;
      if (!puzzle) {
        shell.main.replaceChildren(...[listBar()].filter(Boolean), h('section', { class: 'fables-empty' },
          h('h2', {}, archiveDate ? 'No puzzle that day' : 'No puzzle today'),
          h('p', {}, 'There is no daily puzzle for this date. Unlimited mode always has more.'),
          h('p', {}, h('a', { href: '#unlimited' }, 'Play Unlimited'))));
        return undefined;
      }
      const slot = rampSlot(puzzle.date);
      const label = !rampOn(ramp, puzzle.date) ? WEEKDAYS[weekday(puzzle.date)] : slot.capstone ? 'Sunday capstone' : `${slot.weekday} · level ${slot.level} of 6`;
      const before = [listBar(), intro('today'), practiceNote(puzzle)].filter(Boolean);
      if (puzzle.parts) return showParts(puzzle, label, before);
      return play(puzzle, 'daily', `#${puzzle.serial} · ${shortDate(puzzle.date)} · ${label}`, before);
    }

    // ---- multi-part days: parts are played in order, each unlocking when the one before is done.
    const partDone = (part) => store.records().find((r) => r.id === part.id) ?? null;

    function partSteps(set) {
      const done = set.parts.map(partDone);
      const firstOpen = done.findIndex((d) => !d);
      return set.parts.map((part, k) => {
        let state = 'locked';
        if (done[k]) state = done[k].solved ? 'solved' : 'missed';
        else if (k === firstOpen) state = 'current';
        return { part, k, letter: partLetter(k), state, open: state !== 'locked' };
      });
    }

    function showParts(set, label, before = []) {
      const steps = partSteps(set);
      const open = steps.filter((s) => s.open).map((s) => s.k);
      const firstUnfinished = steps.find((s) => s.state === 'current');
      const k = open.includes(viewingPart) ? viewingPart : firstUnfinished ? firstUnfinished.k : set.parts.length - 1;
      viewingPart = k;
      const navEl = stepsNav(set, k);
      const part = set.parts[k];
      const kicker = `#${set.serial}${partLetter(k)} · ${shortDate(set.date)}${part.label ? ` · ${part.label}` : ''} · ${label}`;
      return play(part, 'daily', kicker, [...before, navEl], { set, k, nav: navEl, label, before });
    }

    function stepsNav(set, k) {
      const GLYPH = { solved: '✓', missed: '✕', current: '•', locked: '' };
      const STATE = { solved: 'solved', missed: 'missed', current: 'playing now', locked: 'locked until the one before is done' };
      return h('ol', { class: 'fables-steps', 'aria-label': `#${set.serial} parts` }, partSteps(set).map((st) => h('li', {},
        h('button', {
          type: 'button',
          class: `fables-step ${st.state}${st.k === k ? ' viewing' : ''}`,
          disabled: !st.open,
          'aria-current': st.k === k ? 'step' : null,
          'aria-label': `Part ${st.letter}${st.part.label ? `, ${st.part.label}` : ''}: ${STATE[st.state]}`,
          onclick: () => {
            viewingPart = st.k;
            linkedDaily = set;
            showToday(++nav);
          },
        }, h('span', { class: 'fables-step-letter' }, st.letter), h('span', { 'aria-hidden': 'true' }, GLYPH[st.state])))));
    }

    // ---- Unlimited
    const CURRENT_KEY = '__unlimited:current';
    const finishedIds = () => new Set(store.records().filter((r) => r.track === 'unlimited').map((r) => r.id));

    // The level a run has earned: every `perLevel` solves in a row climbs one step through the game's
    // levels, in order; a miss starts again at the first.
    function runLevel() {
      // The game's levels in order; a provider that doesn't list them counts 1 to runLevels.levels.
      const listed = [...(provider.levels?.() ?? [])].sort((a, b) => a - b);
      const levels = listed.length ? listed : Array.from({ length: game.runLevels?.levels ?? 5 }, (_, i) => i + 1);
      const steps = Math.min(game.runLevels?.levels ?? levels.length, levels.length) || 1;
      const run = unlimitedRuns(store.records());
      const step = levelForRun(run.current, { levels: steps, perLevel: game.runLevels?.perLevel ?? 3 });
      return { ...run, step, steps, level: levels[step - 1] ?? null };
    }

    async function chooseUnlimited() {
      // Resume a puzzle that was started and not finished.
      const saved = store.loadState(CURRENT_KEY);
      if (saved && !finishedIds().has(saved)) {
        const found = await provider.byId(saved);
        if (found?.track === 'unlimited') return { puzzle: found.puzzle };
      }
      if (unlimitedMode() === 'run') return provider.unlimited({ level: runLevel().level, mode: 'next', avoid: finishedIds() });
      // Prefer puzzles not played yet, then ones missed, and repeat solved ones only after that.
      const played = finishedIds();
      const first = await provider.unlimited({ ...unlimitedFilter, avoid: played });
      if (!first?.puzzle || !played.has(first.puzzle.id)) return first;
      const solved = store.solvedIds();
      const missed = await provider.unlimited({ ...unlimitedFilter, avoid: solved });
      if (missed?.puzzle && !solved.has(missed.puzzle.id)) {
        return { puzzle: missed.puzzle, notice: "You've played every puzzle that matches, so here is one you missed, to try again." };
      }
      return first;
    }

    async function showUnlimited(token) {
      // A game may set My level itself (CatchFables asks "Who is playing?"): follow it, as the Help picker does.
      if (myLevel() !== appliedLevel) {
        applyMyLevel();
        if (current && current.level !== appliedLevel) { current = null; store.saveState(CURRENT_KEY, null); }
      }
      if (!current) {
        if (root.history.state?.board) root.history.replaceState(null, ''); // this place now holds a new puzzle
        loading();
        const pick = await chooseUnlimited();
        if (token !== nav) return;
        current = pick?.puzzle ?? null;
        unlimitedNotice = pick?.notice ?? null;
        if (current) {
          // A finished puzzle served again starts fresh, so it can be played rather than shown settled.
          if (finishedIds().has(current.id)) store.saveState(current.id, { answers: [], marks: [] });
          store.saveState(CURRENT_KEY, current.id);
        }
      }
      if (!checkOne(current, 'unlimited')) return;
      const labels = game.conceptLabels ?? {};
      const mode = unlimitedMode();
      const restart = () => {
        current = null;
        store.saveState(CURRENT_KEY, null); // a new choice starts fresh rather than resuming
        showUnlimited(++nav);
      };
      const modeChoice = h('div', { class: 'fables-modes', role: 'radiogroup', 'aria-label': 'How to play Unlimited' },
        [['run', 'Run'], ['pick', 'Pick']].map(([value, text]) => h('label', {},
          h('input', {
            type: 'radio', name: 'fables-mode', value, checked: mode === value,
            onchange: () => {
              store.saveState(MODE_KEY, value);
              preferPick = false; // the player chose a mode themselves
              restart();
            },
          }), ` ${text}`)));
      let header;
      if (mode === 'run') {
        const r = runLevel();
        const label = game.levelLabels?.[r.level];
        const where = r.level == null ? '' : label ? ` · ${label} (step ${r.step} of ${r.steps})` : r.level === r.step ? ` · level ${r.level} of ${r.steps}` : ` · level ${r.level} (step ${r.step} of ${r.steps})`;
        header = h('div', { class: 'fables-picker fables-run' },
          modeChoice,
          h('p', {}, h('strong', {}, `Run ${r.current}`), ` · best ${r.best}${where}. `,
            'Every three solves in a row moves up a level; a miss starts again. Runs never change your daily streak.'),
          unlimitedNotice && h('p', { class: 'fables-notice' }, unlimitedNotice));
      } else {
        const select = (name, label, values, value, text) => h('label', {}, label, ' ',
          h('select', {
            name,
            onchange: (e) => {
              const v = e.target.value;
              unlimitedFilter = { ...unlimitedFilter, [name]: v === '' ? null : name === 'level' ? Number(v) : v };
              restart();
            },
          }, h('option', { value: '' }, name === 'concept' ? 'Any concept' : 'Any level'),
          values.map((v) => h('option', { value: v, selected: value === v }, text(v)))));
        header = h('form', { class: 'fables-picker', onsubmit: (e) => e.preventDefault() },
          modeChoice,
          (provider.concepts?.() ?? []).length > 0 && select('concept', 'Concept', provider.concepts(), unlimitedFilter.concept, (v) => labels[v] ?? v),
          select('level', 'Level', provider.levels?.() ?? [], unlimitedFilter.level, (v) => game.levelLabels?.[v] ?? `Level ${v}`),
          h('label', {}, h('input', {
            type: 'checkbox',
            checked: unlimitedFilter.mode === 'random',
            onchange: (e) => {
              unlimitedFilter = { ...unlimitedFilter, mode: e.target.checked ? 'random' : 'next' };
              restart();
            },
          }), ' Random mix'),
          unlimitedNotice && h('p', { class: 'fables-notice' }, unlimitedNotice));
      }
      if (!current) {
        shell.main.replaceChildren(...[intro('unlimited'), header, h('p', { class: 'fables-notice' }, mode === 'run'
          ? "You've played every Unlimited puzzle there is. New ones arrive with the next update."
          : 'No unlimited puzzles match these choices.')].filter(Boolean));
        return;
      }
      const concept = current.concept ? `${labels[current.concept] ?? current.concept} · ` : '';
      play(current, 'unlimited', `U-${current.serial} · ${concept}${game.levelLabels?.[current.level] ?? `level ${current.level}`}`, [intro('unlimited'), header].filter(Boolean));
    }

    function nextUnlimited() {
      current = null;
      store.saveState(CURRENT_KEY, null);
      if (root.location.hash !== '#unlimited') root.location.hash = '#unlimited';
      else showUnlimited(++nav);
      root.scrollTo({ top: 0 });
    }

    // ---- Archive: past days, played as practice.
    async function showArchive(token) {
      loading();
      const all = await provider.dates();
      if (token !== nav) return;
      const { days } = archive;
      const past = [...new Set(all)].filter((d) => dayNumber(d) < dayNumber(day)).sort((a, b) => dayNumber(b) - dayNumber(a)).slice(0, days);
      const records = store.records().filter((r) => r.track === 'daily');
      const statusOf = (d) => {
        const mine = records.filter((r) => r.date === d);
        if (!mine.length) return { text: 'Not played', cls: 'unplayed' };
        const parts = mine[0].parts;
        const solved = mine.filter((r) => r.solved).length;
        if (parts && mine.length < parts) return { text: `${mine.length} of ${parts} played`, cls: 'progress' };
        if (parts) return { text: `Played · ${solved} of ${parts} solved`, cls: solved ? 'won' : 'lost' };
        return mine[0].solved ? { text: `Solved in ${mine[0].attempts}`, cls: 'won' } : { text: 'Missed', cls: 'lost' };
      };
      const link = (d) => {
        const url = new URL(root.location.href);
        url.searchParams.set('archive', d);
        url.searchParams.delete('p');
        url.searchParams.delete('t');
        url.hash = '';
        return url.href;
      };
      shell.main.replaceChildren(
        h('h2', {}, 'Archive'),
        h('p', { class: 'fables-notice' }, effort ? 'Past puzzles are extra practice, and each one still earns a star.' : 'Past puzzles are practice. They build skill but never change your streak.'),
        past.length
          ? h('ol', { class: 'fables-archive' }, past.map((d) => {
            const s = statusOf(d);
            return h('li', {}, h('a', { href: link(d) }, h('span', {}, `${WEEKDAYS[weekday(d)].slice(0, 3)} ${shortDate(d)}`), h('span', { class: `fables-status ${s.cls}` }, s.text)));
          }))
          : h('p', { class: 'fables-notice' }, 'No past puzzles yet.'));
    }

    // One puzzle on screen: the game draws it, the core checks, records and announces.
    // `inSet` is { set, k } when this puzzle is part k of a multi-part day.
    function play(puzzle, track, kicker, before, inSet) {
      const maxAttempts = triesFor(puzzle);
      const day0 = inSet ? inSet.set : puzzle; // the daily entry that carries the date and number
      // A puzzle revised since it was started starts fresh; a result already recorded is kept.
      const version = puzzle.puzzleVersion ?? day0.puzzleVersion ?? 1;
      const saved = store.loadState(puzzle.id);
      const revised = !!saved && saved.answers?.length > 0 && (saved.v ?? 1) !== version;
      const state = saved && !revised ? saved : { answers: [], marks: [] };
      if (revised) store.saveState(puzzle.id, { ...state, v: version });
      kicker = kicker.replace(/^(\S+)/, `$1 v${version}`);
      before = [...[].concat(before ?? []), revised && h('p', { class: 'fables-notice' }, 'This puzzle was revised since you started it, so it starts fresh. Any result you finished is still in your stats.')];
      const area = h('div', { class: 'fables-puzzle' });
      const result = h('section', { class: 'fables-result', 'aria-label': 'Result', tabindex: '-1' });
      const head = h('header', { class: 'fables-puzzle-head' },
        h('p', { class: 'fables-kicker' }, kicker),
        puzzle.title && h('h2', {}, puzzle.title),
        h('div', { class: 'fables-pips', 'aria-hidden': 'true' },
          Array.from({ length: maxAttempts }, (_, i) => h('span', { class: `fables-pip${i < state.answers.length ? ` ${state.marks[i]}` : ''}` }))));
      shell.main.replaceChildren(...[...[].concat(before ?? []), head, area, result].filter(Boolean));

      const done = () => state.solved || state.answers.length >= maxAttempts;
      // A multi-part day is over after its last part; anything else, when the puzzle is done.
      const gameOver = () => (inSet ? inSet.set.parts.every(partDone) : true);
      const draw = () => {
        area.replaceChildren();
        render(puzzle, area, {
          answers: state.answers,
          marks: state.marks,
          done: done(),
          solved: !!state.solved,
          attemptsLeft: maxAttempts - state.answers.length,
          submit,
        });
      };

      function submit(answer) {
        if (done()) return;
        const verdict = check(puzzle, answer);
        state.answers.push(answer);
        state.marks.push(verdict.mark ?? (verdict.correct ? 'hit' : 'miss'));
        if (verdict.correct) state.solved = true;
        state.v = version;
        store.saveState(puzzle.id, state);
        if (done()) {
          store.record({
            id: puzzle.id, serial: day0.serial, track,
            date: track === 'daily' ? day0.date : day,
            onTime: track === 'daily' ? day0.date === day : undefined,
            solved: !!state.solved, attempts: state.answers.length, maxAttempts, at: new Date().toISOString(),
            ...(inSet && { set: inSet.set.id, part: partLetter(inSet.k), parts: inSet.set.parts.length }),
            ...(conceptOf(puzzle, inSet?.set) && { concept: conceptOf(puzzle, inSet?.set) }),
            ...(options.tagRecord && options.tagRecord()),
          });
          logDifficulty(puzzle, track, day0, inSet, state, maxAttempts, version);
          // Redraw the a/b/c steps so the next part unlocks.
          if (inSet) {
            const navEl = stepsNav(inSet.set, inSet.k);
            inSet.nav.replaceWith(navEl);
            inSet.nav = navEl;
          }
        }
        // The end of the game opens the results screen. The board's place in the history remembers
        // its puzzle, so Back returns to it.
        if (done() && gameOver()) {
          justFinished = { puzzle: day0, track };
          root.history.replaceState({ board: puzzle.id, day }, '');
          root.location.hash = resultHash(day0);
          return;
        }
        head.querySelectorAll('.fables-pip').forEach((pip, i) => {
          if (i < state.marks.length) pip.className = `fables-pip ${state.marks[i]}`;
        });
        draw();
        announce(true);
      }

      // `fresh` is true right after a submit: that is when the moment plays (animation, sound,
      // screen reader). Reopening a finished puzzle just shows its settled state.
      function announce(fresh) {
        result.replaceChildren();
        result.className = 'fables-result';
        if (!state.answers.length) return;
        const used = state.answers.length;
        if (!done()) {
          result.classList.add('is-miss');
          const left = maxAttempts - used;
          const text = effort
            ? `Let’s look again. ${left === 1 ? 'One more try.' : `${plural(left, 'try')} left.`}`
            : `Not yet. ${plural(used, 'try')} used, ${plural(left, 'try')} left.`;
          result.append(h('p', { class: 'fables-verdict' }, h('span', { class: 'fables-icon', 'aria-hidden': 'true' }, '↻'), text));
          if (fresh) {
            shell.say(text);
            result.classList.add('fables-enter');
          }
          return;
        }
        result.classList.add(state.solved ? 'is-solved' : effort ? 'is-played' : 'is-lost');
        const verdict = effort ? (state.solved ? 'You got it!' : 'Here’s the right answer.') : verdictFor(state.solved, used, maxAttempts);
        // Between parts, point to the next one. When the game is over, the rest is on the results screen.
        const over = gameOver();
        const nextPart = over ? -1 : inSet.set.parts.findIndex((part) => !partDone(part));
        // DOM append writes false and null as text, so drop the optional pieces that are absent.
        result.append(...[
          h('p', { class: 'fables-verdict' },
            h('span', { class: 'fables-icon', 'aria-hidden': 'true' }, state.solved ? '✓' : effort ? '★' : '✕'),
            h('span', {}, verdict)),
          effort && h('p', { class: 'fables-stars' }, '⭐ One star for playing.'),
          ...[].concat(options.resultNote?.(puzzle, { solved: !!state.solved, track, set: inSet?.set ?? null, screen: 'puzzle' }) ?? []),
          puzzle.explanation && h('p', { class: 'fables-explanation' }, puzzle.explanation),
          puzzle.moral && h('p', { class: 'fables-moral' }, h('span', {}, 'Moral: '), puzzle.moral),
          learnMore(puzzle),
          nextPart >= 0 && h('p', { class: 'fables-after' }, h('button', {
            type: 'button',
            class: 'fables-button',
            onclick: () => {
              viewingPart = nextPart;
              linkedDaily = inSet.set;
              showToday(++nav);
              root.scrollTo({ top: 0 });
            },
          }, `Next: part ${partLetter(nextPart)}${inSet.set.parts[nextPart].label ? `, ${inSet.set.parts[nextPart].label}` : ''} →`)),
          h('p', { class: 'fables-after' },
            over && h('a', { class: 'fables-button', href: resultHash(day0) }, 'See your results'),
            over && track === 'unlimited' && h('button', { type: 'button', class: 'fables-button secondary', onclick: nextUnlimited }, 'Next puzzle')),
          reportLink(puzzle, track, inSet?.set),
        ].filter(Boolean));
        if (fresh) {
          shell.say(`${verdict}${effort ? ' One star for playing.' : ''}${puzzle.moral ? ` Moral: ${puzzle.moral}` : ''}`);
          result.classList.add('fables-enter');
          if (state.solved && store.settings().sound) chime();
          result.focus({ preventScroll: true });
        }
      }

      stillHover();
      draw();
      announce(false);
    }

    function shareBox(text, parts, filename) {
      const cardColor = getComputedStyle(doc.body).getPropertyValue('--game').trim() || game.color;
      const status = h('span', { class: 'fables-copied', role: 'status' });
      return h('section', { class: 'fables-share', 'aria-label': 'Share your result' },
        h('pre', { class: 'fables-share-text' }, text),
        h('div', { class: 'fables-share-buttons' },
          h('button', {
            type: 'button',
            class: 'fables-button',
            onclick: async () => {
              try {
                await root.navigator.clipboard.writeText(text);
                status.textContent = 'Copied. Paste it anywhere.';
              } catch {
                status.textContent = 'Copy did not work here. Select the text above and copy it.';
              }
            },
          }, 'Copy result'),
          root.navigator?.share && h('button', {
            type: 'button',
            class: 'fables-button secondary',
            onclick: async () => {
              try {
                await root.navigator.share({ text });
              } catch {
                // The player closed the share sheet.
              }
            },
          }, 'Share…'),
          h('button', {
            type: 'button',
            class: 'fables-button secondary',
            onclick: () => {
              const canvas = drawShareCard(doc.createElement('canvas'), parts, game.color || cardColor);
              canvas.toBlob(async (blob) => {
                const file = new root.File([blob], filename, { type: 'image/png' });
                // Phones can share the picture straight to an app; elsewhere it downloads.
                if (root.navigator.canShare?.({ files: [file] })) {
                  try {
                    await root.navigator.share({ files: [file] });
                    return;
                  } catch {
                    // Closed the share sheet; fall back to saving.
                  }
                }
                const link = h('a', { href: root.URL.createObjectURL(blob), download: filename });
                doc.body.append(link);
                link.click();
                link.remove();
                status.textContent = 'Picture saved.';
              }, 'image/png');
            },
          }, 'Save picture'),
          status));
    }

    // The longest guess limit, for the Stats chart: from the bank, or what the player has met.
    const mostAttempts = () => Math.max(maxAttempts,
      ...(bank ? [...(bank.daily ?? []), ...(bank.unlimited ?? [])].flatMap((p) => [p, ...(p.parts ?? [])]).map((p) => p.maxAttempts ?? 0) : []),
      ...store.records().map((r) => r.maxAttempts ?? 0));

    // Results from before records noted their concept get it from the bank.
    function withConcepts(records) {
      return records.map((r) => {
        if (r.concept || !bank) return r;
        const found = findPuzzle(bank, String(r.id).replace(/@\d+$/, ''));
        if (!found) return r;
        const concept = found.part != null ? conceptOf(found.puzzle.parts[found.part], found.puzzle) : conceptOf(found.puzzle);
        return concept ? { ...r, concept } : r;
      });
    }

    // Practice it: an unplayed puzzle of the weakest kind from the Archive; or else, for Unlimited
    // made on demand, the first unplayed one of that kind (making them is quick); or else Unlimited's
    // Pick mode set to that concept.
    async function practice(concept, button) {
      button.disabled = true;
      button.textContent = 'Finding a puzzle…';
      const finished = new Set(store.records().map((r) => r.id));
      const past = archive ? [...new Set(await provider.dates())].filter((d) => dayNumber(d) < dayNumber(day)).sort((a, b) => dayNumber(b) - dayNumber(a)).slice(0, archive.days) : [];
      for (const date of past) {
        const p = await provider.daily(date).catch(() => null);
        if (!p) continue;
        const k = (p.parts ?? [p]).findIndex((q) => !finished.has(q.id) && conceptOf(q, p.parts ? p : null) === concept);
        if (k >= 0) {
          root.location.href = `?archive=${date}${p.parts ? `&t=${partLetter(k)}` : ''}`;
          return;
        }
      }
      const gen = options.unlimitedGenerator;
      if (gen) {
        for (let n = 1; n <= 1000; n++) {
          const q = gen.make(n);
          if (!finished.has(q.id) && conceptOf(q) === concept) {
            root.location.href = `?p=${encodeURIComponent(q.id)}#unlimited`;
            return;
          }
        }
      }
      if ((provider.concepts?.() ?? []).includes(concept)) {
        store.saveState(MODE_KEY, 'pick');
        unlimitedFilter = { concept, level: null, mode: 'next' };
        current = null;
        store.saveState(CURRENT_KEY, null);
        root.location.hash = '#unlimited';
        return;
      }
      button.textContent = 'No unplayed puzzle of that kind yet';
    }

    function skillsSection(records) {
      const skills = skillsOf(withConcepts(records), game.conceptLabels);
      if (skills.list.length < 2) return null;
      const names = (list) => list.map((s) => s.label).join(', ');
      const pct = (s) => Math.round(100 * s.accuracy);
      return h('section', { class: 'fables-skills' },
        h('h2', {}, 'Skills'),
        h('p', { class: 'fables-notice' }, 'How often you solve each kind of puzzle, practice and Unlimited included.'),
        skills.reliable.length > 0 && h('p', {}, h('strong', {}, 'Reliable: '), names(skills.reliable)),
        skills.needsWork.length > 0 && h('p', {}, h('strong', {}, 'Needs work: '), names(skills.needsWork)),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kind'), h('th', { scope: 'col' }, 'Solved'), h('th', { scope: 'col' }, h('span', { class: 'fables-sr' }, 'Share solved')))),
          h('tbody', {}, skills.list.map((s) => h('tr', {},
            h('th', { scope: 'row' }, s.label),
            h('td', { class: 'fables-num' }, `${s.solved}/${s.attempts}`),
            h('td', { class: 'fables-bar-cell' }, h('span', { class: 'fables-bar-track', role: 'img', 'aria-label': `${pct(s)}% solved` },
              pct(s) > 0 && h('span', { class: 'fables-bar-fill', style: `width:${pct(s)}%` }))))))),
        skills.weakest && skills.weakest.accuracy < 1 && h('p', { class: 'fables-practice-it' },
          h('span', { class: 'fables-notice' }, `Weakest so far: ${skills.weakest.label}. `),
          h('button', { type: 'button', class: 'fables-button secondary', onclick: (e) => practice(skills.weakest.concept, e.currentTarget) }, 'Practice it')));
    }

    function showStats() {
      const records = store.records();
      const daily = trackStats(records, 'daily');
      const unlimited = trackStats(records, 'unlimited');
      const runs = unlimitedRuns(records);
      const longest = mostAttempts();
      const tile = (value, label) => h('div', { class: 'fables-tile' }, h('span', { class: 'fables-tile-value' }, String(value)), h('span', { class: 'fables-tile-label' }, label));
      const dist = (s) => {
        const max = Math.max(1, ...Object.values(s.distribution));
        return h('ol', { class: 'fables-dist', 'aria-label': 'Solved by number of tries' },
          Array.from({ length: longest }, (_, i) => {
            const n = s.distribution[i + 1] ?? 0;
            return h('li', {}, h('span', {}, String(i + 1)),
              h('span', { class: 'fables-bar', style: `width:${Math.max(4, (100 * n) / max)}%` }), h('span', {}, String(n)));
          }));
      };
      // Stars for playing: the player sees stars; how often answers were right is folded away for grown-ups.
      if (effort) {
        shell.main.replaceChildren(...[
          h('h2', {}, 'Your stars'),
          h('div', { class: 'fables-tiles' }, tile(records.length, 'Stars'), tile(daily.played, 'Daily puzzles'), tile(unlimited.played, 'Extra puzzles')),
          h('p', { class: 'fables-notice' }, 'A star for every puzzle played, right or wrong.'),
          h('details', { class: 'fables-grown-ups' }, h('summary', {}, 'For grown-ups: right answers'),
            h('h2', {}, 'Daily'), h('div', { class: 'fables-tiles' }, tile(daily.played, 'Played'), tile(`${daily.winRate}%`, 'Right')), dist(daily),
            h('h2', {}, 'Unlimited'), h('div', { class: 'fables-tiles' }, tile(unlimited.played, 'Played'), tile(`${unlimited.winRate}%`, 'Right')), dist(unlimited),
            skillsSection(records)),
          ...[].concat(options.stats?.(ctx()) ?? []),
          h('p', { class: 'fables-notice' }, 'Your progress is saved on this device only. Nothing is sent anywhere.'),
        ].filter(Boolean));
        return;
      }
      shell.main.replaceChildren(...[
        h('h2', {}, 'Daily'),
        h('div', { class: 'fables-tiles' },
          tile(daily.played, 'Played'), tile(`${daily.winRate}%`, 'Solved'),
          tile(currentStreak(records, day), 'Streak'), tile(maxStreak(records), 'Best streak')),
        dist(daily),
        h('h2', {}, 'Unlimited'),
        h('p', { class: 'fables-notice' }, 'Unlimited puzzles have their own numbers and never change your daily streak.'),
        h('div', { class: 'fables-tiles' }, tile(runs.current, 'Current run'), tile(runs.best, 'Best run'), tile(unlimited.played, 'Played'), tile(`${unlimited.winRate}%`, 'Solved')),
        dist(unlimited),
        skillsSection(records),
        ...[].concat(options.stats?.(ctx()) ?? []),
        h('p', { class: 'fables-notice' }, 'Your progress is saved on this device only. Nothing is sent anywhere.'),
      ].filter(Boolean));
    }

    // ---- About: the game's purpose, why it matters now, and what regular players learn (game.about),
    // then a word on the family it belongs to.
    function showAbout() {
      shell.main.replaceChildren(
        h('section', { class: 'fables-help fables-about', html: game.about }),
        h('section', { class: 'fables-help' },
          h('h2', {}, 'The Fables family'),
          h('p', {}, `${game.name} is one of the Fables games: short daily puzzles for the skills that matter more as AI changes how we work. `,
            h('a', { href: game.gamesUrl ?? GAMES_URL }, 'Play more Fables?'))));
    }

    // ---- Difficulty log (opt-in, under Help): for each finished puzzle, its difficulty and how many
    // tries it took, kept on this device to help tune difficulty scores against real play. A game
    // may add its own details with logDetails(puzzle, day). Moved from DataFables.
    const LOG_KEY = '__difficulty-log';
    const difficultyLog = () => store.loadState(LOG_KEY) ?? {};
    function logDifficulty(puzzle, track, day0, inSet, state, max, version) {
      if (!store.settings().calibrate) return;
      const log = difficultyLog();
      if (log[puzzle.id]) return; // once per puzzle, like its result
      log[puzzle.id] = {
        id: puzzle.id, serial: day0.serial, track, ...(inSet && { part: partLetter(inSet.k) }),
        date: track === 'daily' ? day0.date : day, puzzleVersion: version,
        concept: conceptOf(puzzle, inSet?.set), level: puzzle.level ?? day0.level ?? null,
        difficulty: puzzle.difficulty ?? day0.difficulty ?? null,
        solved: !!state.solved, attempts: state.answers.length, maxAttempts: max, at: new Date().toISOString(),
        ...(options.logDetails?.(puzzle, inSet?.set) ?? {}),
      };
      store.saveState(LOG_KEY, log);
    }

    function difficultyLogSection() {
      const settings = store.settings();
      const count = Object.keys(difficultyLog()).length;
      const download = () => {
        const saved = { format: 'fables-difficulty-log', game: game.id, exportedAt: new Date().toISOString(), entries: Object.values(difficultyLog()) };
        const link = h('a', { href: root.URL.createObjectURL(new root.Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' })), download: `${game.id}-difficulty-log-${day}.json` });
        doc.body.append(link);
        link.click();
        link.remove();
      };
      return h('section', { class: 'fables-help' },
        h('h2', {}, 'Difficulty log'),
        h('p', {}, h('button', {
          type: 'button',
          class: 'fables-button secondary',
          'aria-pressed': String(!!settings.calibrate),
          onclick: () => {
            store.saveSettings({ ...store.settings(), calibrate: !store.settings().calibrate });
            showHelp();
          },
        }, `Difficulty log: ${settings.calibrate ? 'on' : 'off'}`)),
        h('p', { class: 'fables-notice' }, 'When it is on, this keeps a private log of how many tries each puzzle took, with its difficulty, to help tune future puzzles. It stays on this device and is never sent anywhere; download it only if you choose to share it.'),
        (settings.calibrate || count > 0) && h('p', { class: 'fables-data-buttons' },
          h('button', { type: 'button', class: 'fables-button secondary', onclick: download }, `Download log (${count})`),
          ' ',
          h('button', {
            type: 'button',
            class: 'fables-button secondary',
            onclick: () => {
              store.saveState(LOG_KEY, {});
              showHelp();
            },
          }, 'Clear log')));
    }

    // "Your data" in Help: results live only on this device, so a player can download them to keep
    // a copy or move to another phone or browser, and import the file there. A game with its own
    // storage supplies exportData and importData on its store adapter.
    function makeItAHabit() {
      if (!game.url) return null;
      const time = '08:00';
      return h('section', { class: 'fables-help' },
        h('h2', {}, 'Make it a habit'),
        h('p', {}, h('button', {
          type: 'button',
          class: 'fables-button secondary',
          onclick: () => {
            const text = reminderIcs({ id: game.id, name: game.name, url: game.url, description: game.tagline, startDate: addDays(day, 1), time });
            const link = h('a', { href: root.URL.createObjectURL(new root.Blob([text], { type: 'text/calendar' })), download: `${game.id}-daily-reminder.ics` });
            doc.body.append(link);
            link.click();
            link.remove();
          },
        }, 'Add a daily 8:00 AM reminder to your calendar')),
        h('p', { class: 'fables-notice' }, 'It downloads a small calendar file with a daily event that links here. Your calendar app does the reminding; nothing is sent anywhere.'));
    }

    function yourData() {
      if (typeof store.exportData !== 'function' || typeof store.importData !== 'function') return null;
      const status = h('p', { class: 'fables-data-status', role: 'status' });
      const input = h('input', {
        type: 'file', id: 'fables-import', accept: 'application/json,.json', class: 'fables-sr',
        onchange: async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            let saved;
            try {
              saved = JSON.parse(await file.text());
            } catch {
              throw new Error('That file is not saved progress for this game.');
            }
            if (saved?.format === 'fables-progress' && saved.game !== game.id) throw new Error(`That file is saved progress for another game (${saved.game}).`);
            const { added = 0, upgraded = 0, inProgress = 0 } = store.importData(saved?.format === 'fables-progress' ? saved.data : saved);
            const parts = [
              added && `${added} new ${added === 1 ? 'result' : 'results'}`,
              upgraded && `${upgraded} now solved`,
              inProgress && `${inProgress} ${inProgress === 1 ? 'puzzle' : 'puzzles'} in progress`,
            ].filter(Boolean);
            status.textContent = parts.length ? `Imported: ${parts.join(', ')}.` : 'Nothing new to import: this device already has everything in that file.';
          } catch (err) {
            status.textContent = err.message;
          }
        },
      });
      return h('section', { class: 'fables-help' },
        h('h2', {}, 'Your data'),
        h('p', {}, 'Your results are saved only on this device. To keep a copy, or to move to another phone or browser, download them here and import the file there. Importing adds what is missing and never replaces a solved puzzle with an unsolved one.'),
        h('p', {}, 'To save or move all your Fables at once, use ', h('a', { href: `${game.gamesUrl ?? GAMES_URL}me/` }, 'My Fables'), '.'),
        h('p', { class: 'fables-data-buttons' },
          h('button', {
            type: 'button',
            class: 'fables-button secondary',
            onclick: () => {
              const saved = { format: 'fables-progress', game: game.id, exportedAt: new Date().toISOString(), data: store.exportData() };
              const blob = new root.Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' });
              const link = h('a', { href: root.URL.createObjectURL(blob), download: `${game.id}-progress-${day}.json` });
              doc.body.append(link);
              link.click();
              link.remove();
              status.textContent = 'Downloaded.';
            },
          }, 'Download my results'),
          ' ',
          input,
          h('label', { class: 'fables-button secondary', for: 'fables-import' }, 'Import results')),
        status);
    }

    function showHelp() {
      const settings = store.settings();
      const climb = 'they get harder from Monday to Saturday, and Sunday brings a capstone that mixes the week’s ideas.';
      let week = 'A new daily puzzle arrives every day.';
      if (rampOn(ramp, day)) week += ` They get harder from Monday to Saturday, and Sunday brings a capstone that mixes the week’s ideas.`;
      else if (typeof ramp === 'string') week += ` Starting ${WEEKDAYS[weekday(ramp)].slice(0, 3)} ${shortDate(ramp)}, ${climb}`;
      week += effort ? ' Every puzzle you play earns a star, right or wrong.' : ' Finish the day’s puzzle, solved or not, to keep your streak going.';
      const unlimitedText = effort
        ? ' Unlimited has as many extra puzzles as you like, and they earn stars too. In Pick, choose a level or a random mix.'
        : ' Unlimited has as many extra puzzles as you like, with their own numbers, and never touches your streak. In Run, solve them in a row and the level rises as the run grows; in Pick, choose a level or a random mix.';
      shell.main.replaceChildren(...[
        h('section', { class: 'fables-help', html: game.help ?? '' }),
        h('section', { class: 'fables-help' },
          h('h2', {}, ramp !== false ? 'How the week works' : 'Daily and Unlimited'),
          h('p', {}, week + unlimitedText + (archive ? ' Past days are in the Archive as practice.' : ''))),
        ...[].concat(options.help?.(ctx()) ?? []),
        makeItAHabit(),
        yourData(),
        difficultyLogSection(),
        h('section', { class: 'fables-help' },
          h('h2', {}, 'Settings'),
          h('p', {}, h('button', {
            type: 'button',
            class: 'fables-button secondary',
            'aria-pressed': String(settings.sound),
            onclick: (e) => {
              const next = { ...store.settings(), sound: !store.settings().sound };
              store.saveSettings(next);
              e.target.setAttribute('aria-pressed', String(next.sound));
              e.target.textContent = `Sound: ${next.sound ? 'on' : 'off'}`;
              if (next.sound) chime();
            },
          }, `Sound: ${settings.sound ? 'on' : 'off'}`)),
          myLevelPicker(settings)),
      ].filter(Boolean));
    }

    // Help > My level: where Unlimited starts, and "One more at your level" after the daily
    // puzzle. Games without levels show nothing.
    function myLevelPicker(settings) {
      const levels = levelChoices();
      if (levels.length < 2) return null;
      const name = (v) => game.levelLabels?.[v] ?? `Level ${v}`;
      return h('div', { class: 'fables-my-level' },
        h('p', {}, h('label', {}, 'My level ',
          h('select', {
            name: 'my-level',
            onchange: (e) => {
              const level = levels.find((v) => String(v) === e.target.value);
              const next = { ...store.settings() };
              if (level == null) delete next.myLevel;
              else next.myLevel = level;
              store.saveSettings(next);
              applyMyLevel();
              current = null; // the next Unlimited puzzle comes from the new level
              store.saveState(CURRENT_KEY, null);
            },
          }, h('option', { value: '' }, 'No preference'),
          levels.map((v) => h('option', { value: String(v), selected: settings.myLevel === v }, name(v)))))),
        h('p', { class: 'fables-notice' }, 'Unlimited starts at your level, and after the daily puzzle you can play one more at your level. The daily puzzle stays the same for everyone.'));
    }

    // ---- staying current: a page left open learns about a new day or a new release by itself.
    // It looks when the page is shown again, and every few minutes while it is open. If the player
    // is not in the middle of something it reloads; otherwise it offers to. Progress is saved after
    // every answer, so a reload loses nothing that was submitted.
    function watchForUpdates() {
      const { every = 5 * 60000, idle = 2 * 60000 } = game.updates ?? {};
      const GUARD = `fables:${game.id}:reloaded`;
      const RETRY = 10 * 60000; // never reload for the same reason more often than this
      const onSite = /^https?:$/.test(root.location.protocol);
      let known = options.bank?.build ?? null; // the release this page is running
      let lastInput = -Infinity;
      let lastLook = -Infinity;
      for (const type of ['pointerdown', 'keydown']) root.addEventListener(type, () => { lastInput = Date.now(); }, { passive: true, capture: true });

      async function why() {
        const now = today(new Date(), game.timeZone);
        const newDay = !params.get('date') && now !== day;
        let build = null;
        if (onSite) {
          let published;
          try {
            const res = await root.fetch('version.json', { cache: 'no-store' });
            published = res.ok ? await res.json() : {};
          } catch {
            return null; // offline: keep the page that works
          }
          build = published.build ?? null;
          if (published.version && game.version && published.version !== game.version) return { key: `version ${published.version}`, text: `Version ${published.version} is ready.` };
          if (build && known && build !== known) return { key: `build ${build}`, text: newDay ? 'A new daily puzzle is ready.' : 'A new version is ready.' };
          known ??= build;
          // Just after midnight the new puzzle may not be published yet: wait for it.
          if (published.day && dayNumber(published.day) < dayNumber(now)) return null;
        }
        if (newDay) return { key: `day ${now}`, text: 'A new daily puzzle is ready.' };
        if (onSite && !params.get('date') && !archiveDate && shell.main.querySelector('.fables-empty')) return { key: `empty ${now}`, text: "Today's puzzle is ready." };
        return null;
      }

      async function reload(key) {
        try {
          root.sessionStorage.setItem(GUARD, JSON.stringify({ key, at: Date.now() }));
        } catch {
          // No session storage: the page still reloads, once per look.
        }
        try {
          // Let a waiting service worker take over, and refresh the browser's copies of the page's
          // own files, so the reload cannot bring the old ones back.
          const reg = await root.navigator.serviceWorker?.getRegistration();
          await reg?.update();
          const worker = reg?.installing ?? reg?.waiting;
          if (worker) await Promise.race([
            new Promise((resolve) => worker.addEventListener('statechange', () => worker.state === 'activated' && resolve())),
            new Promise((resolve) => root.setTimeout(resolve, 5000)),
          ]);
          if (onSite) {
            const own = [...doc.querySelectorAll('script[src], link[rel="stylesheet"]')].map((el) => el.src || el.href).filter((u) => new URL(u).origin === root.location.origin);
            await Promise.all(own.map((u) => root.fetch(u, { cache: 'reload' })));
          }
        } catch {
          // Reload with whatever the browser has.
        }
        root.location.reload();
      }

      function offer({ key, text }) {
        if (doc.querySelector('.fables-update')) return;
        doc.body.append(h('div', { class: 'fables-update', role: 'status' },
          h('span', {}, text),
          h('button', { type: 'button', class: 'fables-button', onclick: () => reload(key) }, 'Refresh')));
      }

      async function look() {
        if (doc.visibilityState === 'hidden' || Date.now() - lastLook < 1000) return;
        lastLook = Date.now();
        const found = await why();
        if (!found) return;
        if (Date.now() - lastInput < idle) {
          offer(found);
          return;
        }
        try {
          const last = JSON.parse(root.sessionStorage.getItem(GUARD));
          if (last?.key === found.key && Date.now() - last.at < RETRY) return;
        } catch {
          // No session storage.
        }
        reload(found.key);
      }

      doc.addEventListener('visibilitychange', look);
      root.addEventListener('pageshow', look);
      root.addEventListener('focus', look);
      root.addEventListener('online', look);
      root.setInterval(look, every);
      look();
    }

    root.addEventListener('hashchange', route);
    route();
    if (game.updates !== false) watchForUpdates();
    return { store, day, rerender: () => route() };
  }

  // The page shell: header with icon, name and the Collegeville mark, tabs, main area, a screen-reader live region, and
  // the standard footer. The game's color is set once here so the whole page follows it.
  function mountShell(game) {
    const body = doc.body;
    body.classList.add('fables');
    if (game.color) body.style.setProperty('--game', game.color);
    if (game.colorDark) body.style.setProperty('--game-dark', game.colorDark);
    const year = game.year ?? 2026;
    const live = h('div', { class: 'fables-sr', 'aria-live': 'polite', role: 'status' });
    const tabs = h('nav', { class: 'fables-tabs', 'aria-label': 'Sections' },
      [['today', 'Today'], ['unlimited', 'Unlimited'], ['stats', 'Stats'], ['help', 'Help'], ...(game.about ? [['about', 'About']] : [])]
        .map(([view, label]) => h('a', { href: `#${view}`, 'data-view': view }, label)));
    const main = h('main', { class: 'fables-main', id: 'fables-main' });
    // A Lab game: a quiet strip on every screen, and its name ideas instead of one name.
    const labStrip = game.lab === true && h('aside', { class: 'fables-lab-strip', 'aria-label': 'Fables Lab' }, h('a', { href: game.labUrl ?? LAB_URL }, 'Fables Lab experiment: puzzles may change or reset.'));
    const title = game.lab === true && Array.isArray(game.nameIdeas) && game.nameIdeas.length
      ? [h('a', { href: './' }, game.nameIdeas.map((n) => `${n}?`).join(' ')), h('small', { class: 'fables-working-names' }, 'Working names')]
      : [h('a', { href: './' }, game.name)];
    body.replaceChildren(
      ...[labStrip].filter(Boolean),
      h('header', { class: 'fables-masthead' },
        game.icon && h('img', { class: 'fables-logo', src: game.icon, alt: '', width: '40', height: '40' }),
        h('div', {}, h('h1', {}, ...title), game.tagline && h('p', { class: 'fables-tagline' }, game.tagline),
          game.version && h('p', { class: 'fables-version' }, `Version ${game.version} · FablesCore ${VERSION}`)),
        h('a', { class: 'fables-family', href: game.gamesUrl ?? GAMES_URL, 'aria-label': 'Collegeville games', title: 'Collegeville games' },
          h('img', { src: COLLEGEVILLE_MARK, alt: '', width: '28', height: '28' }))),
      tabs,
      main,
      live,
      h('footer', { class: 'fables-footer' },
        h('p', {}, `© ${year} ${game.author ?? 'Michael A. Heroux'}`),
        h('p', {}, 'Code under ', h('a', { href: 'https://opensource.org/license/mit', rel: 'noopener', target: '_blank' }, 'MIT'),
          ', content under ', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', rel: 'noopener', target: '_blank' }, 'CC BY 4.0'), '.')));
    return {
      main,
      tabs,
      // Clearing first makes screen readers announce a repeated message ("Not yet…" twice).
      say(text) {
        live.textContent = '';
        root.setTimeout(() => { live.textContent = text; }, 30);
      },
    };
  }

  return {
    VERSION,
    // dates and schedule
    dayNumber, addDays, weekday, isValidDate, today, shortDate, rampSlot, weekStart, planWeek, assignSerials,
    // banks
    validateBank, assertBank, learnMoreLinks, dailyFor, findPuzzle,
    // playing the collection again
    planRepeats, withRepeats, publishedBank, nextOpenMonday,
    // versions
    versionPuzzles, puzzleContent,
    // difficulty
    difficultyScore, adjustDifficulty,
    // unlimited
    pickUnlimited,
    // unlimited runs and providers
    generatedProvider: (bank, generator) => bankProvider(bank, generator),
    unlimitedRuns, levelForRun, bankProvider,
    // browser helper for games' hooks
    el: (...args) => h(...args),
    // progress
    createStore, memoryStorage, reminderIcs,
    // players (Young Learners) and Fables Lab
    kids, lab,
    // my daily list
    LIST_KEY, dailyList, playedToday, nextInList, skipInList,
    // my Fables (save and move everything at once) and my level
    profile, myLevelOf, unlimitedStart, oneMoreAtLevel,
    // new in the Fables family
    FAMILY_KEY, newGames, markKnown, skillsOf, streakDays, currentStreak, maxStreak, trackStats,
    // sharing
    MARKS, shareParts, shareText, shareUrl, feedbackLink, missingSettings, drawShareCard,
    // results screen
    MESSAGES, outcomeOf, resultMessage,
    // browser
    start,
  };
});
