'use strict';
// SequelFables checks. Every result in the bank came from running SQL in two engines; these tests
// check the runner itself, rebuild the bank to check the committed file, run every shown query and
// every wrong choice again in SQLite and DuckDB, and enforce the clarity rules (spec section 5).
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const Fables = require('../fables-core/fables.js');
const { build, runAll, alternatives, differingLine, isOrdered, sameResult, shown } = require('../tools/build-bank.js');
const { DOMAINS } = require('../tools/scenarios.js');
const { buildSite, loadBank } = require('../tools/build-site.js');

const committed = loadBank();
const days = committed.daily;
const parts = days.flatMap((d) => d.parts);
const all = [...parts, ...committed.unlimited];
const unversioned = (list) => list.map(({ puzzleVersion, ...p }) => p);
const indexesOf = (q) => q.context.indexes?.map((s) => { const [, table, cols] = s.match(/^(\w+) \((.*)\)$/); return { table, columns: cols.split(', ') }; });
const tablesOf = (q) => q.context.tables.map((t) => ({ name: t.name, columns: t.columns.map((c, i) => ({ name: c, type: t.rows.some((r) => typeof r[i] === 'string') ? 'text' : 'int' })), rows: t.rows }));

test('the runner keeps only results both engines agree on', () => {
  const tables = [{ name: 'scores', columns: [{ name: 'player_name', type: 'text' }, { name: 'points', type: 'int' }], rows: [['Ava', 7], ['Ben', 2], ['Cleo', null]] }];
  const q = { count: ['SELECT COUNT(points) AS counted', 'FROM scores'], half: ['SELECT 7 / 2 AS half'], bad: ['SELECT nothing', 'FROM scores'],
    tie: ['SELECT player_name, points', 'FROM scores', 'WHERE points IS NOT NULL', 'ORDER BY player_name'] };
  const res = runAll([{ tables, queries: Object.values(q).map((lines) => ({ lines })) }])(0);
  assert.deepEqual(res(q.count).rows, [[2]]);
  assert.equal(res(q.half).ok, false, 'SQLite says 3 and DuckDB 3.5: not kept');
  assert.equal(res(q.bad).ok, false);
  assert.deepEqual(res(q.tie).rows, [['Ava', 7], ['Ben', 2]]);
});

test('an ORDER BY with ties in its sort key is not used', () => {
  const tables = [{ name: 'scores', columns: [{ name: 'player_name', type: 'text' }, { name: 'points', type: 'int' }], rows: [['Ava', 7], ['Ben', 7], ['Cleo', 3]] }];
  const tied = ['SELECT player_name, points', 'FROM scores', 'ORDER BY points DESC', 'LIMIT 1'];
  assert.equal(runAll([{ tables, queries: [{ lines: tied }] }])(0)(tied).ok, false);
});

test('the line helpers: one differing line, and the other ways to fix a line', () => {
  assert.equal(differingLine(['a', 'b', 'c'], ['a', 'x', 'c']), 1);
  assert.equal(differingLine(['a', 'b'], ['x', 'y']), -1);
  const alts = alternatives(['SELECT c.customer_name', 'FROM customers AS c', 'LEFT JOIN orders AS o', '  ON o.customer_id = o.customer_id'], 3).map((l) => l[3]);
  assert.ok(alts.includes('  ON c.customer_id = o.customer_id'));
  assert.ok(alts.includes('  ON o.customer_id <> o.customer_id'));
});

test('the committed bank is what the builder makes', () => {
  assert.deepEqual(committed, JSON.parse(JSON.stringify(build())));
});

// Everything published stays exactly as it was: the daily puzzles played so far (re-pinned on
// 2026-12-05, when "Which query made this?" was added to days not yet published) and every Unlimited
// puzzle published so far (all 158 deployed on 2026-12-05). A deliberate correction re-pins it
// (issue #3 added each later part's note on whether its tables are the ones in the part before).
test('the published puzzles are pinned', () => {
  const v1 = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'bank-v1.json'), 'utf8'));
  assert.deepEqual(unversioned(days.slice(0, v1.daily.length)), v1.daily);
  assert.deepEqual(unversioned(committed.unlimited.slice(0, v1.unlimited.length)), v1.unlimited);
});

test('the bank passes the core checks, with the weekly ramp and a Sunday capstone', () => {
  assert.deepEqual(Fables.validateBank(committed), { ok: true, errors: [] });
  assert.ok(days.length >= 28);
  assert.equal(days[0].date, committed.firstDay);
  const themes = ['capstone', 'basics', 'conditions', 'nulls', 'joins', 'grouping', 'subqueries']; // by weekday, Sunday first
  for (const [i, day] of days.entries()) {
    if (i) assert.equal(day.date, Fables.addDays(days[i - 1].date, 1), `${day.id} follows the day before`);
    assert.deepEqual(day.concepts.filter((c) => c !== 'performance'), [themes[Fables.weekday(day.date)]], day.id);
    assert.ok(day.parts.length >= 2 && day.parts.length <= 3, day.id);
    assert.ok(day.parts.at(-1).moral, `${day.id} has no moral`);
    for (const p of day.parts) assert.equal(p.maxAttempts, 2, p.id);
  }
  // No dataset two days running, and a different query each day of a week.
  for (let i = 1; i < days.length; i++) assert.notEqual(days[i].dataset, days[i - 1].dataset, days[i].id);
});

test('Unlimited: about 60 or more, every level from Monday to the capstone', () => {
  assert.ok(committed.unlimited.length >= 60);
  for (let level = 1; level <= 8; level++) assert.ok(committed.unlimited.filter((p) => p.level === level).length >= 8, `level ${level}`);
  for (const p of committed.unlimited) assert.ok(p.moral && p.explanation, p.id);
});

test('every answer and every wrong choice is computed: run again in both engines, each matches', () => {
  const jobs = [];
  const checks = [];
  for (const q of all) {
    const tables = tablesOf(q);
    const queries = [];
    const add = (lines, then) => { queries.push({ lines }); checks.push({ d: jobs.length, lines, then, id: q.id }); };
    if (q.kind === 'count') {
      q.choices.forEach((c, i) => add(i === q.answer ? q.context.query : c.source, (r) => assert.equal(String(r.rows.length), c.label, `${q.id} choice ${i}`)));
    } else if (q.kind === 'rows') {
      const ordered = isOrdered(q.context.query);
      q.choices.forEach((c, i) => add(i === q.answer ? q.context.query : c.source, (r) => assert.deepEqual(shown(r, ordered), { columns: c.columns, rows: c.rows }, `${q.id} choice ${i}`)));
    } else if (q.kind === 'pick') {
      const results = [];
      q.choices.forEach((c, i) => add(c.lines, (r) => {
        assert.ok(r.ok, `${q.id} choice ${i} runs`);
        // Two sorted queries that return the same rows in a different order do differ.
        for (const other of results) assert.ok(!sameResult(other.r, r, isOrdered(other.lines) && isOrdered(c.lines)), `${q.id}: two options give the same result`);
        results.push({ r, lines: c.lines });
      }));
    } else if (q.kind === 'source') {
      // The answer returns the result shown; no other choice does.
      const ordered = isOrdered(q.context.query ?? q.choices[q.answer].lines);
      q.choices.forEach((c, i) => add(c.lines, (r) => {
        assert.ok(r.ok, `${q.id} choice ${i} runs`);
        const same = sameResult(shown(r, ordered && isOrdered(c.lines)), q.context.result, ordered && isOrdered(c.lines));
        assert.equal(same, i === q.answer, `${q.id} choice ${i} ${i === q.answer ? 'does not return' : 'also returns'} the result shown`);
      }));
    } else if (q.kind === 'line' || (q.kind === 'judge' && q.answer >= 0)) {
      const fixed = q.context.query.map((l, i) => (i === q.fix.line ? q.fix.text : l));
      add(fixed, (r) => assert.ok(r.ok, `${q.id}: the fix runs`));
      add(q.context.query, (r) => assert.ok(r.ok, `${q.id}: the query runs`));
    } else if (q.kind === 'judge') {
      add(q.context.query, (r) => assert.ok(r.ok, `${q.id}: the query runs`));
    }
    jobs.push({ tables, queries });
  }
  const res = runAll(jobs);
  for (const c of checks) {
    const r = res(c.d)(c.lines);
    assert.ok(r.ok, `${c.id}: ${r.error} in ${c.lines.join(' / ')}`);
    c.then(r);
  }
});

test('a tap-the-line answer is the only line whose fix gives what was meant', () => {
  const lineQs = all.filter((q) => q.kind === 'line' || (q.kind === 'judge' && q.answer >= 0));
  assert.ok(lineQs.length >= 20);
  const jobs = lineQs.map((q) => {
    const fixed = q.context.query.map((l, i) => (i === q.fix.line ? q.fix.text : l));
    const others = q.context.query.flatMap((_, i) => (i === q.answer ? [] : alternatives(q.context.query, i)));
    return { tables: tablesOf(q), queries: [{ lines: fixed }, { lines: q.context.query }, ...others.map((lines) => ({ lines }))], fixed, others };
  });
  const res = runAll(jobs);
  jobs.forEach((j, d) => {
    const q = lineQs[d];
    const meant = res(d)(j.fixed);
    assert.ok(!sameResult(res(d)(q.context.query), meant, isOrdered(j.fixed)), `${q.id}: the query already does what was meant`);
    for (const alt of j.others) {
      const r = res(d)(alt);
      assert.ok(!(r.ok && sameResult(r, meant, isOrdered(alt))), `${q.id}: another line's fix also works: ${alt.join(' / ')}`);
    }
  });
});

// ---------- clarity rules (spec section 5)

const KEYWORDS = /\b(select|from|where|and|or|not|in|is|null|as|on|join|left|group|by|having|order|asc|desc|limit|between|like|exists|with|over|partition|distinct|count|sum|avg|round|coalesce|rank|dense_rank|row_number|lag|lead|union|all|trim|lower)\b/;
const CLAUSES = /\b(SELECT|FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|JOIN|ON)\b/g;
const outsideParens = (line) => { let depth = 0; return [...line].map((ch) => { if (ch === '(') depth++; if (ch === ')') depth--; return depth > 0 && ch !== '(' ? ' ' : ch; }).join(''); };
const queriesIn = (q) => [q.context.query, ...(['pick', 'source', 'faster'].includes(q.kind) ? q.choices.map((c) => c.lines) : [])].filter(Boolean);

test('the data is always shown: every table the query reads, every row, NULL as NULL', () => {
  for (const q of all) {
    assert.ok(q.context.tables.length >= 1 && q.context.tables.length <= 3, q.id);
    const names = q.context.tables.map((t) => t.name);
    for (const lines of queriesIn(q)) {
      for (const [, name] of lines.join('\n').matchAll(/\b(?:FROM|JOIN)\s+(\w+)/g)) {
        if (['ranked', 'totals', 'plain', 'activity', 'steps', 'changes'].includes(name)) continue; // a step of the query (WITH)
        assert.ok(names.includes(name), `${q.id}: ${name} is not shown`);
      }
    }
    for (const t of q.context.tables) {
      assert.ok(t.rows.length >= 1 && t.rows.length <= 8, `${q.id}: ${t.name} has ${t.rows.length} rows`);
      for (const row of t.rows) for (const v of row) assert.notEqual(v, '', `${q.id}: an empty cell in ${t.name}`);
    }
  }
});

test('the intent is stated for every question about whether a query is right', () => {
  for (const q of all) {
    if (q.kind === 'line') assert.match(q.context.intent, /^Meant: /, q.id);
    if (q.kind === 'judge') assert.match(q.context.intent, /^Asked: /, q.id);
  }
});

test('order is stated: a question about which rows come back says whether order matters', () => {
  for (const q of all.filter((x) => x.kind === 'rows')) {
    const ordered = isOrdered(q.context.query);
    assert.match(q.prompt, ordered ? /Order matters/ : /Order doesn't matter/, q.id);
  }
});

test('no undefined terms: readable column names, and a note for any whose meaning is not obvious', () => {
  const needNotes = Object.values(DOMAINS).flatMap((D) => Object.entries(D.notes));
  for (const q of all) {
    for (const t of q.context.tables) {
      for (const c of t.columns) assert.match(c, /^[a-z]{3,}(_[a-z]+)*$/, `${q.id}: column ${c}`);
      for (const [col, note] of needNotes) {
        if (t.columns.includes(col) && Object.values(DOMAINS).some((D) => D.notes[col] === note && D.C.table === t.name)) {
          assert.ok((q.context.notes ?? []).includes(note), `${q.id}: ${col} has no note`);
        }
      }
    }
  }
});

test('keywords in capitals and one clause per line, so tapping a line is unambiguous', () => {
  for (const q of all) {
    for (const lines of queriesIn(q)) {
      for (const line of lines) {
        const code = line.replace(/'[^']*'/g, "''");
        assert.doesNotMatch(code, KEYWORDS, `${q.id}: a keyword in lower case: ${line}`);
        const clauses = (outsideParens(code).replace(/\b(LEFT |INNER )?JOIN\b/g, 'JOIN').match(CLAUSES) ?? []).length;
        assert.ok(clauses <= 1, `${q.id}: more than one clause on a line: ${line}`);
      }
    }
  }
});

test('every choice is different', () => {
  for (const q of all) {
    if (!q.choices) continue;
    const keys = q.choices.map((c) => JSON.stringify(c.lines ?? c.rows ?? c.label));
    assert.equal(new Set(keys).size, keys.length, q.id);
    if (q.kind !== 'judge') assert.ok(q.choices.length >= 3 && q.choices.length <= 4, `${q.id} has ${q.choices.length} choices`);
    if (q.kind === 'rows' || q.kind === 'count') for (const [i, c] of q.choices.entries()) if (i !== q.answer) assert.ok(c.mutation && c.source, `${q.id}: a wrong choice with no mistaken query`);
  }
});

test('"Which query made this?" shows a result, opens its day, and gives nothing away', () => {
  const sources = all.filter((q) => q.kind === 'source');
  assert.ok(sources.length >= 30);
  for (const q of sources) {
    assert.ok(q.context.result && !q.context.query, `${q.id}: the result is shown, not the query`);
    assert.ok(q.context.result.rows.length <= 8 && q.context.result.columns.length <= 4, q.id);
    assert.match(q.prompt, /Order (matters|doesn't matter)/, q.id);
  }
  for (const day of days) {
    const k = day.parts.findIndex((p) => p.kind === 'source');
    if (k < 0) continue;
    assert.equal(k, 0, `${day.id}: a later question would show the query first`);
    const q = day.parts[0];
    const answer = q.choices[q.answer].lines;
    // A performance question at the end is a scenario of its own, with its own tables.
    for (const later of day.parts.slice(1).filter((p) => p.concept !== 'performance')) {
      assert.ok(later.kind === 'line' || later.kind === 'judge', `${day.id}: a ${later.kind} question would be given away by the result shown`);
      if (!later.fix) continue;
      for (const [i, c] of q.choices.entries()) {
        if (i === q.answer) continue;
        assert.ok(!c.lines.includes(later.fix.text), `${day.id}: choice ${i} shows the fix`);
        assert.notEqual(differingLine(answer, c.lines), later.fix.line, `${day.id}: choice ${i} differs only on the culprit line`);
      }
    }
  }
});

test('LAG and LEAD join the Saturday rotation after the published puzzles, and Unlimited has them', () => {
  const keys = ['lag-order', 'lag-null', 'filter-before-lag'];
  const lagDays = days.filter((d) => keys.includes(d.scenario));
  assert.ok(lagDays.length >= 4);
  for (const d of lagDays) assert.ok(d.date >= '2026-12-07' && Fables.weekday(d.date) === 6, d.id);
  for (const key of keys) assert.ok(committed.unlimited.filter((p) => p.scenario === key).length >= 4, key);
});

// ---------- performance (checked in SQLite; the rows in both engines)

const LESS_WORK = 0.85;
test('performance claims hold: the same rows in both engines, and clearly less work in SQLite', () => {
  const perf = all.filter((q) => q.kind === 'slow-line' || q.kind === 'faster');
  assert.ok(perf.length >= 40);
  const jobs = perf.map((q) => {
    assert.ok(q.context.indexes?.length, `${q.id}: the indexes are shown`);
    const lines = q.kind === 'faster' ? q.choices.map((c) => c.lines) : [q.context.query, q.context.query.map((l, i) => (i === q.fix.line ? q.fix.text : l))];
    const others = q.kind === 'slow-line' ? q.context.query.flatMap((_, i) => (i === q.answer ? [] : alternatives(q.context.query, i))) : [];
    return { tables: tablesOf(q), indexes: indexesOf(q), queries: [...lines, ...others].map((l) => ({ lines: l })), lines, others };
  });
  const res = runAll(jobs);
  jobs.forEach((j, d) => {
    const q = perf[d];
    const ran = j.lines.map((l) => res(d)(l));
    for (const r of ran) assert.ok(r.ok, `${q.id}: ${r.error}`);
    for (const r of ran) assert.ok(sameResult(r, ran[0], false), `${q.id}: not the same rows`);
    if (q.kind === 'faster') {
      const best = ran[q.answer];
      for (const [i, r] of ran.entries()) if (i !== q.answer) assert.ok(best.steps <= r.steps * LESS_WORK, `${q.id}: choice ${i} is not clearly more work (${r.steps} and ${best.steps} steps)`);
    } else {
      const [slow, fast] = ran;
      assert.ok(fast.steps <= slow.steps * LESS_WORK, `${q.id}: the fix is not clearly less work`);
      // Another line's change that keeps the rows must not do the same.
      for (const alt of j.others) {
        const r = res(d)(alt);
        assert.ok(!(r.ok && sameResult(r, slow, false) && r.steps <= slow.steps * LESS_WORK), `${q.id}: another line's change also speeds it up: ${alt.join(' / ')}`);
      }
    }
  });
});

test('performance is woven into the daily: last on its day, from 2026-12-07, on themes it fits', () => {
  const woven = days.filter((d) => d.concepts.includes('performance'));
  assert.ok(woven.length >= 20);
  for (const d of woven) {
    assert.ok(d.date >= '2026-12-07', d.id);
    assert.ok([1, 2, 6].includes(Fables.weekday(d.date)), `${d.id} on weekday ${Fables.weekday(d.date)}`);
    const q = d.parts.at(-1);
    assert.ok(['slow-line', 'faster'].includes(q.kind) && q.concept === 'performance' && q.moral, d.id);
    assert.ok(d.parts.slice(0, -1).every((p) => p.concept !== 'performance'), d.id);
  }
  for (const kind of ['slow-line', 'faster']) assert.ok(woven.some((d) => d.parts.at(-1).kind === kind), kind);
  assert.ok(committed.unlimited.filter((p) => p.level === 8 && p.concept === 'performance').length >= 20);
});

test('explanations quote what was run', () => {
  for (const q of all) assert.match(q.explanation, /\bRun\b|returns/, q.id);
});

test('the published site holds only daily puzzles through today', () => {
  const out = mkdtempSync(join(tmpdir(), 'sequelfables-'));
  try {
    const r = buildSite(Fables.addDays(committed.firstDay, 9), out);
    assert.equal(r.daily, 10);
    assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes('SequelFables'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the vendored core matches its VERSION', () => {
  assert.equal(Fables.VERSION, readFileSync(join(__dirname, '..', 'fables-core', 'VERSION'), 'utf8').trim());
});
