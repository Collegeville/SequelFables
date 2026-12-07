#!/usr/bin/env node
// Builds the SequelFables puzzle bank: node tools/build-bank.js
//
// Every daily puzzle is one small invented database and one query, with two or three linked
// questions answered in turn (the core's a, b, c parts). Unlimited puzzles ask one question each.
//
// Nothing is asserted by hand. tools/run_sql.py runs every query (the one shown, the one meant,
// every plausible mistaken version, and the fixes tried on other lines) in SQLite and in DuckDB,
// and a result is used only when both engines agree. Wrong choices are the real results of
// mistaken queries; a "tap the line" answer must be the only line whose fix gives what was meant.
'use strict';
const { execFileSync } = require('node:child_process');
const { writeFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const Fables = require('../fables-core/fables.js');
const { DOMAINS, TEMPLATES } = require('./scenarios.js');

const SEED = 'sequelfables-v1';
// The game launched on Friday 2026-12-04: its first week is that Friday, Saturday and the Sunday
// capstone, and full weeks follow from Monday 2026-12-07.
const FIRST_MONDAY = '2026-11-30';
const FIRST_DAY = '2026-12-04';
const WEEKS = 14;
const UNLIMITED_PER_LEVEL = 15;
const ROOT = join(__dirname, '..');
const MAX_RESULT_ROWS = 8; // a result shown as a choice

const CONCEPTS = ['basics', 'conditions', 'nulls', 'joins', 'grouping', 'subqueries', 'capstone', 'performance'];
const CONCEPT_LABELS = { basics: 'SELECT, WHERE, ORDER BY', conditions: 'Conditions', nulls: 'NULLs', joins: 'Joins', grouping: 'Grouping', subqueries: 'Subqueries and windows', capstone: 'Queries in steps', performance: 'Performance' };
const LEVEL_LABELS = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday capstone', 8: 'Bonus' };
const LABELS = { count: 'How many', rows: 'Which rows', line: 'Tap the line', judge: 'Does it answer?', pick: 'Which query', source: 'Which query made this?', 'slow-line': 'Tap the slow line', faster: 'Which does less work?', 'count-right': 'How many', 'rows-right': 'Which rows' };
// "Which query made this?" (the result shown, pick the query): in Unlimited, this many more per level,
// numbered after the first edition's; on a daily from the first full week, it opens the days that go on
// to tap a line, in place of their first question (which its result would give away).
const UNLIMITED_SOURCE_PER_LEVEL = 5;
const SOURCE_FROM_WEEK = 1;
const UNLIMITED_PER_NEW_TEMPLATE = 6;
// Performance: an extra last question on two days a week from the first full week (even weeks Monday
// and Saturday, odd weeks Tuesday and Saturday), each on a day whose theme it fits and that has at most
// two questions of its own; and in Unlimited, its own level, this many per template and kind.
const PERF_FROM_WEEK = 1;
const PERF_DAYS = [[1, 6], [2, 6]];
const UNLIMITED_PER_PERF_KIND = 5;
// A query does less work when SQLite runs at most this share of the other's steps. Set from
// tools/perf-margins.js on both SQLite versions the bank is checked with (3.45 in CI, 3.54 where it
// was built): every comparison asked does at least 1.22 times the work on 3.45 and 1.81 on 3.54, so
// at 0.85 (1.18 times) the builder decides the same on either, and the bank rebuilds the same in CI.
const LESS_WORK = 0.85;
const planText = (res) => (res.plan ?? []).join(' / ');
// The day templates with enough mistaken queries left once the meant one is kept out. (The others'
// mistakes are mostly the fix itself, and adding more would change published Unlimited puzzles.)
const SOURCE_OPENS = new Set(['count-star-left', 'top-per-group', 'lag-order']);
// An always-true join makes a result too big to show.
const SOURCE_SKIPS = new Set(['self-match']);

// ---------- seeded random numbers (as in ScaleFables)
function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, shuffle, pick: (arr) => arr[int(0, arr.length - 1)] };
}

// ---------- queries
const sqlOf = (lines) => lines.join('\n');
// Order matters only for a query whose last step sorts: a top-level ORDER BY (no indent).
const isOrdered = (lines) => lines.some((l) => /^ORDER BY\b/.test(l));
// The columns a top-level ORDER BY sorts on, as they appear in the result.
const sortColumns = (lines) => lines.find((l) => /^ORDER BY\b/.test(l)).replace(/^ORDER BY\s+/, '').split(',').map((s) => s.trim().replace(/\s+(ASC|DESC)$/i, '').replace(/^\w+\./, '').toLowerCase());
const withoutLimit = (lines) => lines.filter((l) => !/^LIMIT\b/.test(l));

// Runs every query of every database in both engines. jobs: [{ tables, queries: [lines] }]
// Returns a function from lines to { ok, columns, rows } (ok false: an error, or the engines disagree,
// or an ORDER BY whose sort key has ties, so the order would not be fully determined).
function runAll(jobs) {
  const payload = jobs.map((j, d) => {
    const queries = [];
    const seen = new Set();
    const addQuery = (lines, extra = {}) => {
      const key = `${d}:${sqlOf(lines)}`;
      if (seen.has(key)) return;
      seen.add(key);
      queries.push({ key, sql: sqlOf(lines), ordered: isOrdered(lines), ...extra });
    };
    for (const q of j.queries) {
      addQuery(q.lines, q.countOnly ? { compare: 'count' } : {});
      if (isOrdered(q.lines)) addQuery(withoutLimit(q.lines));
    }
    return { tables: j.tables, ...(j.indexes && { indexes: j.indexes }), queries };
  });
  const out = JSON.parse(execFileSync('python3', [join(__dirname, 'run_sql.py')], { input: JSON.stringify(payload), maxBuffer: 1 << 28 }));
  return (d) => (lines) => {
    const res = out[`${d}:${sqlOf(lines)}`];
    if (!res) throw new Error(`not run: ${sqlOf(lines)}`);
    if (!res.ok || !isOrdered(lines)) return res;
    // Ties in the sort key (before LIMIT) would leave the order up to the engine.
    const full = out[`${d}:${sqlOf(withoutLimit(lines))}`];
    if (!full?.ok) return { ok: false, error: 'the query without LIMIT fails' };
    const cols = sortColumns(lines).map((c) => full.columns.indexOf(c));
    if (cols.some((i) => i < 0)) return { ok: false, error: 'ORDER BY a column not in the result' };
    const keys = full.rows.map((row) => JSON.stringify(cols.map((i) => row[i])));
    return new Set(keys).size === keys.length ? res : { ok: false, error: 'ties in the ORDER BY' };
  };
}

// ---------- comparing and describing results
const norm = (v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v);
const rowKey = (row) => JSON.stringify(row.map(norm));
function sameResult(a, b, ordered) {
  if (JSON.stringify(a.columns) !== JSON.stringify(b.columns) || a.rows.length !== b.rows.length) return false;
  const ka = a.rows.map(rowKey);
  const kb = b.rows.map(rowKey);
  if (!ordered) { ka.sort(); kb.sort(); }
  return ka.every((k, i) => k === kb[i]);
}
// A result as shown: the rows of an unordered result in a fixed order (so the order gives nothing away).
const cmp = (a, b) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));
function shown(res, ordered) {
  const rows = res.rows.map((r) => r.map((v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)));
  if (!ordered) rows.sort((x, y) => { for (let i = 0; i < x.length; i++) { const c = cmp(x[i], y[i]); if (c) return c; } return 0; });
  return { columns: res.columns, rows };
}
const nRows = (n) => (n === 0 ? 'no rows' : n === 1 ? '1 row' : `${n} rows`);
const fmtValue = (v) => (v === null ? 'NULL' : typeof v === 'number' && !Number.isInteger(v) ? String(Math.round(v * 100) / 100) : String(v));
function describe(res) {
  if (res.rows.length === 1 && res.columns.length <= 3) return `one row: ${res.columns.map((c, i) => `${c} ${fmtValue(res.rows[0][i])}`).join(', ')}`;
  return nRows(res.rows.length);
}
// Two results with the same number of rows: say the rows themselves, when they are few.
function describePair(a, b) {
  if (a.rows.length !== b.rows.length || a.rows.length > 5 || a.columns.length > 3) return [describe(a), describe(b)];
  const list = (res) => `${nRows(res.rows.length)}, ${shown(res, false).rows.map((r) => `(${r.map(fmtValue).join(', ')})`).join(' ')}`;
  return [list(a), list(b)];
}
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const joinWhys = (whys) => (whys.length === 1 ? whys[0] : `${whys.slice(0, -1).join('; ')}; or ${whys.at(-1)}`);

// The one line where two versions of a query differ, or -1.
function differingLine(a, b) {
  if (a.length !== b.length) return -1;
  const diff = a.map((l, i) => (l === b[i] ? -1 : i)).filter((i) => i >= 0);
  return diff.length === 1 ? diff[0] : -1;
}

// Other ways to "fix" a line: the usual small changes, and deleting it. If any of these, on a line
// other than the culprit, also gives what was meant, the line question has two answers.
const SWAPS = [[' >= ', ' > '], [' > ', ' >= '], [' <= ', ' < '], [' < ', ' <= '], [' = ', ' <> '], [' <> ', ' = '], [' ASC', ' DESC'], [' DESC', ' ASC'],
  ['LEFT JOIN ', 'JOIN '], ['JOIN ', 'LEFT JOIN '], [' AND ', ' OR '], [' OR ', ' AND '], ['= NULL', 'IS NULL'], ['IS NULL', 'IS NOT NULL'], ['IS NOT NULL', 'IS NULL'],
  ['COUNT(', 'COUNT(DISTINCT '], ['COUNT(*)', 'COUNT(1)'], ['NOT EXISTS', 'EXISTS'], ['EXISTS', 'NOT EXISTS'], [' NOT IN ', ' IN '], [' IN ', ' NOT IN '],
  ['LAG(', 'LEAD('], ['LEAD(', 'LAG('], ['ROW_NUMBER()', 'RANK()'], ['RANK()', 'ROW_NUMBER()'], ['SELECT ', 'SELECT DISTINCT '], ['WHERE ', 'AND '], ['  AND ', 'WHERE '], ['SUM(', 'SUM(DISTINCT ']];
function alternatives(lines, i) {
  const out = new Set();
  const line = lines[i];
  for (const [a, b] of SWAPS) {
    let at = line.indexOf(a);
    while (at >= 0) {
      out.add(line.slice(0, at) + b + line.slice(at + a.length));
      at = line.indexOf(a, at + 1);
    }
  }
  // Pointing a column at another table: o.customer_id -> c.customer_id, and so on.
  const aliases = [...new Set(lines.join(' ').match(/\b[a-z]\w?\d?(?=\.)/g) ?? [])];
  for (const m of line.matchAll(/\b([a-z]\w?\d?)\./g)) for (const al of aliases) if (al !== m[1]) out.add(line.slice(0, m.index) + al + line.slice(m.index + m[1].length));
  out.delete(line);
  return [...out].map((text) => lines.map((l, k) => (k === i ? text : l))).concat([lines.filter((_, k) => k !== i)]);
}

// ---------- one scenario, drawn and checked

// The mistaken queries a "which query made this?" question can offer. When a line question follows,
// any mistake that shows the fixed line, or differs from the query only on the culprit line, would
// give its answer away, so it stays out.
function sourceMutations(spec, parts) {
  const ms = (spec.mutations ?? []).filter((m) => !m.countOnly);
  if (!(parts.some((k) => k === 'line' || k === 'judge') && spec.right)) return ms;
  const culprit = differingLine(spec.query, spec.right);
  if (culprit < 0) return ms;
  return ms.filter((m) => !m.lines.includes(spec.right[culprit]) && differingLine(spec.query, m.lines) !== culprit);
}

// Every query a spec needs run.
function queriesFor(spec, parts) {
  const qs = spec.query ? [{ lines: spec.query }] : [];
  if (spec.right) qs.push({ lines: spec.right });
  for (const m of spec.mutations ?? []) qs.push({ lines: m.lines, countOnly: m.countOnly });
  if (spec.slow) {
    qs.push({ lines: spec.slow }, { lines: spec.fast });
    if (parts.includes('slow-line')) for (let i = 0; i < spec.slow.length; i++) if (i !== spec.culprit) qs.push(...alternatives(spec.slow, i).map((lines) => ({ lines })));
  }
  if (spec.variants) qs.push(...spec.variants.map((v) => ({ lines: v.lines })));
  if (parts.includes('source')) qs.push(...sourceMutations(spec, parts).map((m) => ({ lines: m.lines })));
  if (spec.pick) qs.push({ lines: spec.pick.right }, ...spec.pick.wrong.map((w) => ({ lines: w.lines })));
  if (parts.some((k) => k === 'line' || k === 'judge') && spec.right) {
    const culprit = differingLine(spec.query, spec.right);
    for (let i = 0; i < spec.query.length; i++) if (i !== culprit) qs.push(...alternatives(spec.query, i).map((lines) => ({ lines })));
  }
  return qs;
}

const display = (tables) => tables.map((t) => ({ name: t.name, columns: t.columns.map((c) => c.name), rows: t.rows }));

// Builds the questions of one scenario, or returns { fail } saying why it cannot be used.
const MAX_TABLE_ROWS = 8; // "no more than about eight rows each"

// A note for every column whose meaning isn't obvious, from the dataset, plus any the scenario adds.
const notesOf = (spec, D) => [...new Set([...spec.tables.flatMap((t) => t.columns.map((c) => D.notes[c.name]).filter(Boolean)), ...(spec.notes ?? [])])];

function questions(spec, parts, res, r, D) {
  if (spec.tables.some((t) => t.rows.length > MAX_TABLE_ROWS || t.rows.length === 0)) return { fail: 'a table with more than 8 rows, or none' };
  const notes = notesOf(spec, D);
  const base = { tables: display(spec.tables), ...(notes.length && { notes }), ...(spec.indexes && { indexes: spec.indexes.map((ix) => `${ix.table} (${ix.columns.join(', ')})`) }) };
  if (spec.indexes) return perfQuestions(spec, parts, res, r, base);
  const q = res(spec.query);
  if (!q.ok) return { fail: `the query: ${q.error}` };
  const ordered = isOrdered(spec.query);
  const right = spec.right ? res(spec.right) : null;
  if (spec.right && !right.ok) return { fail: `the meant query: ${right.error}` };
  const usable = (m) => { const x = res(m.lines); return x.ok ? x : null; };
  const out = [];
  for (const kind of parts) {
    const onRight = kind.endsWith('-right');
    const shownLines = onRight ? spec.right : spec.query;
    const R = onRight ? right : q;
    const kOrdered = isOrdered(shownLines);
    if (kind === 'count' || kind === 'count-right') {
      const pool = onRight ? [{ name: 'as written', lines: spec.query, why: 'from the query as written, before the fix' }, ...spec.mutations] : spec.mutations;
      const seen = new Set([R.rows.length]);
      const wrong = [];
      for (const m of pool) {
        const x = res(m.lines);
        if (!x.ok || seen.has(x.rows.length) || (onRight && m.lines === spec.right)) continue;
        seen.add(x.rows.length);
        wrong.push({ value: x.rows.length, why: m.why, mutation: m.name, source: m.lines });
      }
      if (wrong.length < 2) return { fail: `${kind}: only ${wrong.length} different wrong counts` };
      const choices = [{ value: R.rows.length }, ...wrong.slice(0, 3)].sort((a, b) => a.value - b.value);
      out.push({
        kind: 'count', label: LABELS[kind],
        context: { ...base, query: shownLines, ...(onRight && { intent: spec.intent, highlight: differingLine(spec.query, spec.right) }) },
        prompt: onRight ? 'How many rows does the fixed query return?' : 'How many rows does this query return?',
        // Each wrong choice keeps the mistaken query that made it, so tests can run it again.
        choices: choices.map((c) => ({ label: String(c.value), ...(c.mutation && { mutation: c.mutation, source: c.source }) })),
        answer: choices.findIndex((c) => c.value === R.rows.length && !c.mutation),
        explanation: `Run: ${onRight ? 'the fixed query' : 'this query'} returns ${nRows(R.rows.length)}. ${choices.filter((c) => c.mutation).map((c) => `${c.value} is what you'd get ${c.why}.`).join(' ')}`,
      });
    } else if (kind === 'rows' || kind === 'rows-right') {
      if (R.rows.length > MAX_RESULT_ROWS || R.columns.length > 4) return { fail: `${kind}: the result is too big to show` };
      const pool = onRight ? [{ name: 'as written', lines: spec.query, why: 'from the query as written, before the fix' }, ...spec.mutations] : spec.mutations;
      const picked = [];
      for (const m of pool) {
        if (m.countOnly || isOrdered(m.lines) !== kOrdered || (onRight && m.lines === spec.right)) continue;
        const x = usable(m);
        if (!x || x.rows.length > MAX_RESULT_ROWS || sameResult(x, R, kOrdered) || picked.some((p) => sameResult(p.res, x, kOrdered))) continue;
        picked.push({ res: x, m });
      }
      if (picked.length < 2) return { fail: `${kind}: only ${picked.length} different wrong results` };
      const choices = r.shuffle([{ res: R }, ...picked.slice(0, 3)]);
      out.push({
        kind: 'rows', label: LABELS[kind],
        context: { ...base, query: shownLines, ...(onRight && { intent: spec.intent, highlight: differingLine(spec.query, spec.right) }) },
        prompt: `Which result does ${onRight ? 'the fixed query' : 'this query'} return? ${kOrdered ? 'Order matters: the rows are shown in the order it returns them.' : "Order doesn't matter."}`,
        choices: choices.map((c) => ({ ...shown(c.res, kOrdered), ...(c.m && { mutation: c.m.name, source: c.m.lines }) })),
        answer: choices.findIndex((c) => !c.m),
        explanation: `Run: it returns ${describe(R)}. The others are what you'd get ${joinWhys(choices.filter((c) => c.m).map((c) => c.m.why))}.`,
      });
    } else if (kind === 'line' || kind === 'judge') {
      const fine = kind === 'judge' && sqlOf(spec.query) === sqlOf(spec.right);
      const culprit = fine ? -1 : differingLine(spec.query, spec.right);
      if (!fine) {
        if (culprit < 0) return { fail: `${kind}: the query and the meant query must differ in exactly one line` };
        if (sameResult(q, right, ordered)) return { fail: `${kind}: the query already gives what was meant` };
        for (let i = 0; i < spec.query.length; i++) {
          if (i === culprit) continue;
          for (const alt of alternatives(spec.query, i)) {
            const x = res(alt);
            if (x.ok && sameResult(x, right, isOrdered(alt))) return { fail: `${kind}: changing line ${i + 1} also fixes it (${alt[i] ?? 'deleted'})` };
          }
        }
      }
      const said = kind === 'line' ? spec.intent : spec.request;
      out.push({
        kind, label: LABELS[kind],
        context: { ...base, query: spec.query, intent: said },
        prompt: kind === 'line' ? 'Tap the line that keeps this query from doing what was meant.' : 'An AI assistant wrote this query for the request above. Tap the line that is off, or tap "It answers the request".',
        ...(kind === 'judge' && { choices: [{ label: 'It answers the request' }] }),
        answer: culprit,
        ...(!fine && { fix: { line: culprit, text: spec.right[culprit] } }),
        explanation: fine
          ? `It answers the request. Run: it returns ${describe(q)}, the ones asked for.`
          : `Line ${culprit + 1}: ${spec.point} Run: as written it returns ${describePair(q, right)[0]}; with the fix, ${describePair(q, right)[1]}.`,
      });
    } else if (kind === 'source') {
      // The result is shown, not the query: pick the query that made it. Every other choice is a real
      // mistaken query whose result differs (and none gives away a line question that follows).
      if (q.rows.length > MAX_RESULT_ROWS || q.columns.length > 4) return { fail: 'source: the result is too big to show' };
      const picked = [];
      for (const m of sourceMutations(spec, parts)) {
        if (sqlOf(m.lines) === sqlOf(spec.query)) continue;
        const x = usable(m);
        if (!x || sameResult(x, q, ordered && isOrdered(m.lines)) || picked.some((p) => sqlOf(p.m.lines) === sqlOf(m.lines))) continue;
        picked.push({ res: x, m });
      }
      if (picked.length < 2) return { fail: `source: only ${picked.length} wrong queries with a different result` };
      const choices = r.shuffle([{ lines: spec.query }, ...picked.slice(0, 3).map((p) => ({ lines: p.m.lines, res: p.res, m: p.m }))]);
      const answer = choices.findIndex((c) => !c.m);
      out.push({
        kind: 'source', label: LABELS[kind],
        context: { ...base, result: shown(q, ordered) },
        prompt: `One of these queries, run on the tables above, returned this result. Which one? ${ordered ? 'Order matters: the rows are shown in the order it returned them.' : "Order doesn't matter."}`,
        choices: choices.map((c) => ({ lines: c.lines, ...(c.m && { mutation: c.m.name }) })),
        answer,
        explanation: `Run: query ${'ABCD'[answer]} returns ${describe(q)}, the result shown. ${choices.filter((c) => c.m).map((c) => `Query ${'ABCD'[choices.indexOf(c)]} is what you'd get ${c.m.why} (${describe(c.res)}).`).join(' ')}`,
      });
    } else if (kind === 'pick') {
      const P = res(spec.pick.right);
      if (!P.ok) return { fail: `pick: ${P.error}` };
      const pOrdered = isOrdered(spec.pick.right);
      const picked = [];
      for (const w of spec.pick.wrong) {
        const x = usable(w);
        if (!x || sameResult(x, P, pOrdered && isOrdered(w.lines)) || picked.some((p) => sameResult(p.res, x, pOrdered))) continue;
        picked.push({ res: x, m: w });
      }
      if (picked.length < 2) return { fail: `pick: only ${picked.length} wrong queries with different results` };
      const choices = r.shuffle([{ lines: spec.pick.right, res: P }, ...picked.slice(0, 3).map((p) => ({ lines: p.m.lines, res: p.res, m: p.m }))]);
      out.push({
        kind: 'pick', label: LABELS[kind],
        context: base,
        prompt: spec.pick.ask,
        choices: choices.map((c) => ({ lines: c.lines, ...(c.m && { mutation: c.m.name }) })),
        answer: choices.findIndex((c) => !c.m),
        explanation: `Run on this data, the right one returns ${describe(P)}. ${choices.filter((c) => c.m).map((c) => `${sentence(c.m.why)} (${describe(c.res)}).`).join(' ')}`,
      });
    }
  }
  return { questions: out };
}

// Performance questions: every claim is run. The queries compared return the same rows in both
// engines, and the one said to do less work runs at most LESS_WORK of the other's steps in SQLite.
function perfQuestions(spec, parts, res, r, base) {
  const out = [];
  const lessWork = (a, b) => a.steps <= b.steps * LESS_WORK;
  const listed = spec.indexes.length === 1 ? 'the index listed' : 'the indexes listed';
  for (const kind of parts) {
    if (kind === 'slow-line') {
      const slow = res(spec.slow);
      const fast = res(spec.fast);
      if (!slow.ok || !fast.ok) return { fail: `slow-line: ${slow.error ?? fast.error}` };
      const ordered = isOrdered(spec.slow);
      if (differingLine(spec.slow, spec.fast) !== spec.culprit) return { fail: 'slow-line: the fix must change only the culprit line' };
      if (!sameResult(slow, fast, ordered)) return { fail: 'slow-line: the fix changes the rows' };
      if (!lessWork(fast, slow)) return { fail: `slow-line: the fix does not do less work (${fast.steps} and ${slow.steps} steps)` };
      if (!spec.slowPlan.test(planText(slow)) || spec.slowPlan.test(planText(fast))) return { fail: `slow-line: the plans are not as said (${planText(slow)} | ${planText(fast)})` };
      // No other line's change keeps the rows and loses the slow step.
      for (let i = 0; i < spec.slow.length; i++) {
        if (i === spec.culprit) continue;
        for (const alt of alternatives(spec.slow, i)) {
          const x = res(alt);
          if (x.ok && sameResult(x, slow, ordered && isOrdered(alt)) && (!spec.slowPlan.test(planText(x)) || lessWork(x, slow))) return { fail: `slow-line: changing line ${i + 1} also speeds it up (${alt[i] ?? 'deleted'})` };
        }
      }
      out.push({
        kind, label: LABELS[kind],
        context: { ...base, query: spec.slow },
        prompt: `This query returns the right rows, with ${listed}. Tap the line that makes SQLite do more work than it needs to.`,
        answer: spec.culprit,
        fix: { line: spec.culprit, text: spec.fast[spec.culprit] },
        explanation: `Line ${spec.culprit + 1}: ${spec.point} Run: with the fix it returns the same ${nRows(slow.rows.length)}, and SQLite does less work.`,
        moral: spec.moral,
      });
    } else if (kind === 'faster') {
      const ran = spec.variants.map((v) => ({ ...v, res: res(v.lines) }));
      if (ran.some((v) => !v.res.ok)) return { fail: `faster: ${ran.find((v) => !v.res.ok).res.error}` };
      const best = ran[0];
      const ordered = isOrdered(best.lines);
      if (ran.some((v) => !sameResult(v.res, best.res, ordered && isOrdered(v.lines)))) return { fail: 'faster: the queries do not all return the same rows' };
      const slower = ran.slice(1).filter((v) => lessWork(best.res, v.res));
      if (slower.length < 2) return { fail: `faster: only ${slower.length} queries do clearly more work (${ran.map((v) => v.res.steps).join(', ')})` };
      const choices = r.shuffle([best, ...slower.slice(0, 3)]);
      const answer = choices.indexOf(best);
      out.push({
        kind, label: LABELS[kind],
        context: base,
        prompt: `These queries all return the same ${nRows(best.res.rows.length)} here, with ${listed}. Which one does the least work in SQLite?`,
        choices: choices.map((c) => ({ lines: c.lines })),
        answer,
        explanation: `Run: all return the same ${nRows(best.res.rows.length)}. Query ${'ABCD'[answer]} ${best.why}. ${choices.filter((c) => c !== best).map((c) => `Query ${'ABCD'[choices.indexOf(c)]} ${c.why}.`).join(' ')}`,
        moral: spec.moral,
      });
    }
  }
  return { questions: out };
}

// Draws a scenario for (template, domain) at a label, retrying with new seeds until every check
// passes. Batches attempts so each round is one call to the engines.
function draw(items) {
  const done = new Map();
  for (let round = 0; round < 12 && done.size < items.length; round++) {
    const batch = items.filter((it) => !done.has(it.label)).flatMap((it) => [0, 1, 2].map((k) => {
      const attempt = round * 3 + k;
      const r = rng(`${SEED}:${it.label}:${attempt}`);
      const spec = it.template.make(r, DOMAINS[it.domain], { right: !!it.right });
      return { it, r, spec, attempt };
    }));
    const res = runAll(batch.map((b) => ({ tables: b.spec.tables, indexes: b.spec.indexes, queries: queriesFor(b.spec, b.it.parts) })));
    batch.forEach((b, d) => {
      if (done.has(b.it.label)) return;
      const got = questions(b.spec, b.it.parts, res(d), rng(`${SEED}:${b.it.label}:${b.attempt}:choices`), DOMAINS[b.it.domain]);
      if (got.questions) done.set(b.it.label, { ...b, questions: got.questions });
      else if (process.env.DEBUG) console.error(`${b.it.label} (${b.it.template.key}/${b.it.domain}) attempt ${b.attempt}: ${got.fail}`);
    });
  }
  const missing = items.filter((it) => !done.has(it.label));
  if (missing.length) throw new Error(`No valid scenario for ${missing.map((m) => `${m.label} (${m.template.key}/${m.domain})`).join(', ')}`);
  return done;
}

// ---------- the bank

const DOMAIN_KEYS = Object.keys(DOMAINS);
// The templates in a level's rotation in week w (templates join it in their `since` week). The
// first edition's Unlimited puzzles use the launch templates (week 0).
const byLevel = (level, w = 0) => TEMPLATES.filter((t) => t.level === level && t.since <= w);

function plan() {
  const items = [];
  const p = rng(`${SEED}:plan`);
  let lastDomain = null;
  for (let w = 0; w < WEEKS; w++) {
    // Each week's days use different datasets, and no two days in a row share one.
    let order = p.shuffle(DOMAIN_KEYS);
    if (order[0] === lastDomain) order = [...order.slice(1), order[0]];
    const domains = [...order, order.find((d) => d !== order[5] && d !== order[0])];
    for (let level = 1; level <= 7; level++) {
      const list = byLevel(level, w);
      const template = list[(w + level) % list.length];
      // About one week in four, the AI-written query is right: the answer is "It answers the request".
      const opens = w >= SOURCE_FROM_WEEK && SOURCE_OPENS.has(template.key);
      items.push({ label: `w${w}:L${level}`, week: w, level, template, domain: domains[level - 1], parts: opens ? ['source', template.parts[1]] : template.parts, right: w % 4 === 2 });
    }
    // Performance, woven in: an extra question on two days whose theme it fits.
    if (w >= PERF_FROM_WEEK) {
      for (const level of PERF_DAYS[w % 2]) {
        const day = items.find((it) => it.label === `w${w}:L${level}`);
        const template = TEMPLATES.find((t) => t.level === 8 && t.day === level);
        if (!template || day.parts.length > 2) continue;
        const kind = template.parts[Math.floor(w / 2) % template.parts.length];
        items.push({ label: `w${w}:L${level}:perf`, week: w, level, perfFor: day.label, template, domain: day.domain, parts: [kind] });
      }
    }
    lastDomain = domains[6];
  }
  // Unlimited: one question each, every template and every kind of question it asks, in turn.
  for (let level = 1; level <= 7; level++) {
    const list = byLevel(level);
    for (let k = 0; k < UNLIMITED_PER_LEVEL; k++) {
      const template = list[k % list.length];
      const kinds = template.parts.filter((x) => !x.endsWith('-right'));
      const kind = kinds[Math.floor(k / list.length) % kinds.length];
      items.push({ label: `u:L${level}:${k}`, unlimited: true, level, template, domain: DOMAIN_KEYS[(k + level) % DOMAIN_KEYS.length], parts: [kind], right: k % 4 === 2 });
    }
  }
  // Added after the first edition, so its numbers stay as they were.
  for (let level = 1; level <= 7; level++) {
    const list = byLevel(level).filter((t) => !SOURCE_SKIPS.has(t.key));
    for (let k = 0; k < UNLIMITED_SOURCE_PER_LEVEL; k++) {
      const template = list[(k + level) % list.length];
      items.push({ label: `u:L${level}:source${k}`, unlimited: true, level, template, domain: DOMAIN_KEYS[(k + level + 3) % DOMAIN_KEYS.length], parts: ['source'] });
    }
  }
  // Templates added after launch: a few Unlimited questions each, every kind it asks in turn.
  for (const template of TEMPLATES.filter((t) => t.since > 0 && t.level <= 7)) {
    const kinds = template.parts.filter((x) => !x.endsWith('-right'));
    for (let k = 0; k < UNLIMITED_PER_NEW_TEMPLATE; k++) {
      items.push({ label: `u:L${template.level}:${template.key}${k}`, unlimited: true, level: template.level, template, domain: DOMAIN_KEYS[(k * 5 + template.key.length) % DOMAIN_KEYS.length], parts: [kinds[k % kinds.length]] });
    }
  }
  // Performance: its own level in Unlimited (numbered after every earlier puzzle).
  for (const template of TEMPLATES.filter((t) => t.level === 8)) {
    for (const kind of template.parts) {
      for (let k = 0; k < UNLIMITED_PER_PERF_KIND; k++) {
        items.push({ label: `u:L8:${template.key}:${kind}${k}`, unlimited: true, level: 8, template, domain: DOMAIN_KEYS[(k * 2 + kind.length + template.key.length) % DOMAIN_KEYS.length], parts: [kind] });
      }
    }
  }
  return items;
}

function build() {
  const items = plan();
  const drawn = draw(items);
  const daily = [];
  for (let w = 0; w < WEEKS; w++) {
    const days = items.filter((it) => !it.unlimited && !it.perfFor && it.week === w).map((it) => {
      const d = drawn.get(it.label);
      const concept = CONCEPTS[it.level - 1];
      const perf = items.find((x) => x.perfFor === it.label);
      // A performance question, when the day has one, comes last and keeps its own moral.
      const extra = perf ? drawn.get(perf.label).questions.map((q) => ({ ...q, concept: 'performance' })) : [];
      const qs = [...d.questions.map((q, k) => ({ ...q, concept, ...(k === d.questions.length - 1 && { moral: d.spec.moral }) })), ...extra];
      const difficultyInputs = { level: it.level, questions: qs.length };
      return { parts: qs, concepts: perf ? [concept, 'performance'] : [concept], scenario: it.template.key, ...(perf && { performance: perf.template.key }), dataset: it.domain, capstone: it.level === 7,
        difficulty: Fables.difficultyScore(difficultyInputs, { level: 1, questions: 0.1 }), difficultyInputs };
    });
    const monday = Fables.addDays(FIRST_MONDAY, 7 * w);
    for (const [i, day] of Fables.planWeek(days, monday).entries()) daily.push({ ...day, level: i === 6 ? 'capstone' : i + 1 });
  }
  // Days before launch are planned (so the first week keeps its climb) but never played.
  const numberedDaily = Fables.assignSerials(daily.filter((d) => d.date >= FIRST_DAY)).map((d) => {
    const id = `sq-d-${String(d.serial).padStart(4, '0')}`;
    return { id, ...d, parts: d.parts.map((p, k) => ({ id: `${id}${'abc'[k]}`, maxAttempts: 2, ...p, ...(k > 0 && { context: { ...p.context, sameAs: tablesNote(d.parts, k) } }) })) };
  });
  const unlimited = items.filter((it) => it.unlimited).map((it) => {
    const d = drawn.get(it.label);
    return { concept: CONCEPTS[it.level - 1], level: it.level, difficulty: it.level, scenario: it.template.key, dataset: it.domain, ...d.questions[0], moral: d.spec.moral };
  });
  const numberedUnlimited = Fables.assignSerials(unlimited).map((p) => ({ id: `sq-u-${String(p.serial).padStart(4, '0')}`, maxAttempts: 2, ...p }));
  const bank = { game: 'SequelFables', seed: SEED, generator: 'build-bank.js v1', firstDay: FIRST_DAY, daily: numberedDaily, unlimited: numberedUnlimited };
  const versioned = Fables.versionPuzzles(bank, committedBank());
  Fables.assertBank(versioned);
  return versioned;
}

// Parts b and c say whether their tables are the ones in the part before (SequelFables issue #3):
// "Same tables as part a." or which tables changed, so a player need not compare them row by row.
function tablesNote(parts, k) {
  const before = parts[k - 1].context.tables, now = parts[k].context.tables;
  const prev = `part ${'abc'[k - 1]}`;
  const key = (t) => JSON.stringify(t);
  const named = (t, list) => list.find((u) => u.name === t.name);
  if (JSON.stringify(before.map(key)) === JSON.stringify(now.map(key))) return `Same tables as ${prev}.`;
  const sameShape = before.length === now.length && now.every((t) => named(t, before) && key(named(t, before).columns) === key(t.columns));
  if (!sameShape) return `New tables: not the ones in ${prev}.`;
  const changed = now.filter((t) => key(named(t, before)) !== key(t)).map((t) => t.name);
  const list = changed.length === 1 ? changed[0] : `${changed.slice(0, -1).join(', ')} and ${changed.at(-1)}`;
  return `Same tables as ${prev}, but ${list} ${changed.length === 1 ? 'has' : 'have'} different rows.`;
}

// The bank in puzzles/bank.js now, or null before the first build.
function committedBank() {
  try {
    const sandbox = {};
    new Function('window', readFileSync(join(ROOT, 'puzzles', 'bank.js'), 'utf8'))(sandbox);
    return sandbox.SEQUELFABLES_BANK ?? null;
  } catch {
    return null;
  }
}

module.exports = { build, rng, runAll, alternatives, differingLine, isOrdered, sameResult, shown, CONCEPT_LABELS, LEVEL_LABELS, committedBank };

if (require.main === module) {
  const started = Date.now();
  const bank = build();
  writeFileSync(join(ROOT, 'puzzles', 'bank.js'), `// Generated by tools/build-bank.js. Do not edit by hand.\nwindow.SEQUELFABLES_BANK = ${JSON.stringify(bank, null, 1)};\n`);
  const kinds = (list) => list.reduce((m, p) => ({ ...m, [p.kind]: (m[p.kind] ?? 0) + 1 }), {});
  console.log(`Wrote ${bank.daily.length} daily puzzles (${bank.daily.reduce((s, d) => s + d.parts.length, 0)} questions ${JSON.stringify(kinds(bank.daily.flatMap((d) => d.parts)))}) and ${bank.unlimited.length} unlimited ${JSON.stringify(kinds(bank.unlimited))} in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}
