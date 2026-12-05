#!/usr/bin/env node
// Reports how much more work the slower queries of each performance template do, in the SQLite this
// machine (or CI) runs: node tools/perf-margins.js [draws per template and dataset, default 20]
//
// The builder only says one query does less work when SQLite runs at most LESS_WORK of the other's
// steps, and step counts change between SQLite versions. This draws many scenarios from every
// performance template and prints, for each comparison the game could make, the smallest and typical
// ratio (slower steps / faster steps), so the bar can be set from what each version actually does.
'use strict';
const { execFileSync } = require('node:child_process');
const { rng, runAll, sameResult, isOrdered } = require('./build-bank.js');
const { DOMAINS, TEMPLATES } = require('./scenarios.js');

const draws = Number(process.argv[2]) || 20;
const sqlite = execFileSync('python3', ['-c', 'import sqlite3; print(sqlite3.sqlite_version)']).toString().trim();
const jobs = [];
for (const t of TEMPLATES.filter((x) => x.level === 8)) {
  for (const [domain, D] of Object.entries(DOMAINS)) {
    for (let i = 0; i < draws; i++) {
      let spec;
      try { spec = t.make(rng(`margins:${t.key}:${domain}:${i}`), D); } catch { continue; }
      if (spec.tables.some((x) => x.rows.length > 8)) continue;
      const comparisons = [];
      if (spec.slow) comparisons.push({ name: 'slow-line: fix', fast: spec.fast, slow: spec.slow, plan: spec.slowPlan });
      // Each alternative is named by its place in the list, with the line where it differs as an example.
      for (const [k, v] of (spec.variants ?? []).entries()) {
        if (k) comparisons.push({ name: `faster: alternative ${k}`, example: v.lines.find((l, n) => l !== spec.variants[0].lines[n])?.trim(), fast: spec.variants[0].lines, slow: v.lines });
      }
      jobs.push({ key: t.key, tables: spec.tables, indexes: spec.indexes, comparisons, queries: comparisons.flatMap((c) => [{ lines: c.fast }, { lines: c.slow }]) });
    }
  }
}
const res = runAll(jobs);
const stats = new Map();
const plans = new Map();
jobs.forEach((j, d) => {
  for (const c of j.comparisons) {
    const [f, s] = [res(d)(c.fast), res(d)(c.slow)];
    const name = `${j.key} | ${c.name}${c.example ? ` (e.g. ${c.example})` : ''}`.replace(/ \(e\.g\. .*\)$/, '');
    if (c.example && !plans.has(`${name} example`)) plans.set(`${name} example`, c.example);
    if (!stats.has(name)) stats.set(name, { ratios: [], unequal: 0, planOk: 0 });
    const st = stats.get(name);
    if (!f.ok || !s.ok || !sameResult(f, s, isOrdered(c.fast) && isOrdered(c.slow))) { st.unequal++; continue; }
    st.ratios.push(s.steps / f.steps);
    if (c.plan && c.plan.test(s.plan.join(' / ')) && !c.plan.test(f.plan.join(' / '))) st.planOk++;
    if (!plans.has(name)) plans.set(name, { fast: f.plan.join(' / '), slow: s.plan.join(' / ') });
  }
});
const q = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
console.log(`SQLite ${sqlite}, ${draws} draws per template and dataset. Ratio = slower steps / faster steps.`);
for (const [name, st] of stats) {
  const xs = st.ratios.sort((a, b) => a - b);
  console.log(`${name}\n    n=${xs.length} min=${xs[0]?.toFixed(2)} p10=${q(xs, 0.1)?.toFixed(2)} median=${q(xs, 0.5)?.toFixed(2)}` +
    `${st.unequal ? ` rows-differ=${st.unequal}` : ''}${name.includes('slow-line') ? ` plan-as-said=${st.planOk}/${xs.length}` : ''}`);
  if (plans.has(`${name} example`)) console.log(`    e.g. ${plans.get(`${name} example`)}`);
  console.log(`    fast plan: ${plans.get(name)?.fast}\n    slow plan: ${plans.get(name)?.slow}`);
}
