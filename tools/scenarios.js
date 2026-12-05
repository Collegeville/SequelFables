// SequelFables scenarios: small invented databases and the queries asked about them.
//
// A template's make(r, D, opts) draws a database from domain D with the seeded random numbers r and
// returns a spec. Nothing in a spec is a result: tools/build-bank.js runs every query in it
// (in SQLite and DuckDB) and builds the questions, choices and explanations from what comes back.
//
// A spec:
//   tables      [{ name, columns: [{ name, type: 'int' | 'text' | 'real' }], rows }] (at most 8 rows each)
//   notes       any extra notes; the builder adds the dataset's note for every column that has one
//   query       the lines shown (one clause per line, keywords in capitals)
//   right       the lines that do what is meant, when `query` is wrong (same length, one line differs)
//   intent      'Meant: …' in plain words, for questions about whether the query is right
//   request     'Asked: …', for the "does it answer?" question (capstones and Saturday). With
//               opts.right the query shown is the right one, and the answer is "It answers the request"
//   mutations   [{ name, lines, why }]: plausible mistaken versions of `query`. Their real results
//               are the wrong choices for "how many rows?" and "which rows?"; `why` finishes the
//               sentence "… is what you'd get …"
//   pick        { ask, right, wrong: [{ name, lines, why }] } for "which query answers it?"
//   parts       the questions, in order: count, rows, line, judge, pick, count-right, rows-right
//   point       why the culprit line is wrong (line and judge questions)
//   moral       one line
'use strict';

const NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Farah', 'Gus', 'Hana', 'Ike', 'Jade', 'Kai', 'Lena', 'Milo', 'Nia', 'Omar', 'Pia',
  'Quinn', 'Rosa', 'Sami', 'Theo', 'Uma', 'Vic', 'Wren', 'Yara', 'Zane', 'Ines', 'Joel', 'Kira', 'Luis', 'Maya', 'Noor', 'Otto',
  'Pax', 'Rhea', 'Seth', 'Tess', 'Ugo', 'Vera', 'Wes', 'Zoe', 'Bo', 'Cy', 'Dina', 'Emi', 'Fern', 'Gil', 'Hal', 'Ivy'];

// Each domain: a parent table (people), a child table (what they did), and a second child table
// (for joins that fan out). Column names are readable; any whose meaning isn't obvious has a note.
const DOMAINS = {
  bakery: {
    P: { table: 'customers', alias: 'c', id: 'customer_id', name: 'customer_name', attr: 'city', attrs: ['Ashford', 'Brookline', 'Cedar Falls'], one: 'customer', many: 'customers' },
    C: { table: 'orders', alias: 'o', id: 'order_id', item: 'item', items: ['bagel', 'bread', 'brioche', 'scone', 'cookie', 'crumb cake', 'muffin', 'pie', 'rye loaf'],
      amount: 'quantity', range: [1, 12], unit: 'items', nullable: 'discount', nulls: [5, 10, 15, 20, 25], one: 'order', many: 'orders',
      of: (x) => `orders for ${x}`, has: 'placed' },
    O: { table: 'visits', alias: 'v', id: 'visit_id', col: 'visit_day', one: 'visit', many: 'visits' },
    notes: { quantity: 'quantity is how many items are in the order.', discount: 'discount is the percent taken off the order, or NULL when there was none.' },
  },
  library: {
    P: { table: 'members', alias: 'm', id: 'member_id', name: 'member_name', attr: 'branch', attrs: ['Main', 'Eastside', 'Harbor'], one: 'member', many: 'members' },
    C: { table: 'loans', alias: 'l', id: 'loan_id', item: 'book_title', items: ['Paper Moons', 'Paper Kites', 'River of Lamps', 'A Map of Winter', 'Small Engines', 'The Salt Road', 'North Wind', 'Lamplight'],
      amount: 'days_out', range: [2, 30], unit: 'days', nullable: 'late_fee', nulls: [1, 2, 3, 4, 5], one: 'loan', many: 'loans',
      of: (x) => `loans of ${x}`, has: 'borrowed' },
    O: { table: 'holds', alias: 'h', id: 'hold_id', col: 'hold_day', one: 'hold', many: 'holds' },
    notes: { days_out: 'days_out is how many days the book was out.', late_fee: 'late_fee is the fee in dollars, or NULL when there was none.' },
  },
  bikes: {
    P: { table: 'riders', alias: 'r', id: 'rider_id', name: 'rider_name', attr: 'plan', attrs: ['monthly', 'yearly', 'pay as you go'], one: 'rider', many: 'riders' },
    C: { table: 'rentals', alias: 'b', id: 'rental_id', item: 'station', items: ['Mill St', 'Mill Pond', 'Market', 'Riverside', 'Park Gate', 'Park Row', 'Depot', 'Hilltop'],
      amount: 'minutes', range: [5, 90], unit: 'minutes', nullable: 'rating', nulls: [1, 2, 3, 4, 5], one: 'rental', many: 'rentals',
      of: (x) => `rentals from ${x}`, has: 'taken' },
    O: { table: 'repairs', alias: 'f', id: 'repair_id', col: 'repair_day', one: 'repair report', many: 'repair reports' },
    notes: { minutes: 'minutes is how long the bike was out.', rating: 'rating is the stars (1 to 5) the rider gave, or NULL if they gave none.', station: 'station is where the rental started.' },
  },
  classes: {
    P: { table: 'students', alias: 's', id: 'student_id', name: 'student_name', attr: 'homeroom', attrs: ['Room 4', 'Room 7', 'Room 9'], one: 'student', many: 'students' },
    C: { table: 'enrollments', alias: 'e', id: 'enrollment_id', item: 'course', items: ['algebra', 'art', 'biology', 'chorus', 'drawing', 'history', 'robotics', 'botany'],
      amount: 'hours', range: [1, 10], unit: 'hours a week', nullable: 'score', nulls: [60, 70, 75, 80, 85, 90, 95], one: 'enrollment', many: 'enrollments',
      of: (x) => `enrollments in ${x}`, has: 'enrolled in' },
    O: { table: 'absences', alias: 'a', id: 'absence_id', col: 'absence_day', one: 'absence', many: 'absences' },
    notes: { hours: 'hours is class time each week.', score: 'score is the final score, or NULL when it has not been graded yet.' },
  },
  tools: {
    P: { table: 'neighbors', alias: 'n', id: 'neighbor_id', name: 'neighbor_name', attr: 'street', attrs: ['Elm', 'Oak', 'Birch'], one: 'neighbor', many: 'neighbors' },
    C: { table: 'borrows', alias: 'b', id: 'borrow_id', item: 'tool', items: ['ladder', 'drill', 'saw', 'sander', 'rake', 'stapler', 'wheelbarrow', 'tile saw'],
      amount: 'days', range: [1, 14], unit: 'days', nullable: 'deposit', nulls: [5, 10, 20, 25], one: 'borrow', many: 'borrows',
      of: (x) => `borrows of the ${x}`, has: 'made' },
    O: { table: 'requests', alias: 'q', id: 'request_id', col: 'request_day', one: 'request', many: 'requests' },
    notes: { days: 'days is how long the tool was out.', deposit: 'deposit is the deposit in dollars, or NULL when it was waived.' },
  },
  garden: {
    P: { table: 'gardeners', alias: 'g', id: 'gardener_id', name: 'gardener_name', attr: 'plot_row', attrs: ['North', 'Middle', 'South'], one: 'gardener', many: 'gardeners' },
    C: { table: 'harvests', alias: 'h', id: 'harvest_id', item: 'crop', items: ['beans', 'beets', 'carrots', 'kale', 'leeks', 'peas', 'squash', 'tomatoes'],
      amount: 'kilograms', range: [1, 20], unit: 'kilograms', nullable: 'judge_score', nulls: [6, 7, 8, 9, 10], one: 'harvest', many: 'harvests',
      of: (x) => `harvests of ${x}`, has: 'brought in' },
    O: { table: 'waterings', alias: 'w', id: 'watering_id', col: 'watering_day', one: 'watering', many: 'waterings' },
    notes: { kilograms: 'kilograms is the weight of the harvest.', judge_score: 'judge_score is the fair judge\'s score out of 10, or NULL if it was not judged.', plot_row: 'plot_row is which row of plots the gardener has.' },
  },
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- data

// Distinct whole numbers in [lo, hi].
function distinctInts(r, lo, hi, n) {
  const pool = r.shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
  if (pool.length < n) throw new Error('range too small');
  return pool.slice(0, n);
}

// One table, one row per event, with the person's name in it (Monday to Wednesday).
// opts: n, people (how many different names), distinctAmounts, nullable (include the NULL-able column), nullCount
function flat(r, D, { n, people = n, distinctAmounts = true, nullable = false, nullCount = 0 } = {}) {
  const names = r.shuffle(NAMES).slice(0, people);
  const who = Array.from({ length: n }, (_, i) => (i < people ? names[i] : r.pick(names)));
  const amounts = distinctAmounts ? distinctInts(r, D.C.range[0], D.C.range[1], n) : who.map(() => r.int(D.C.range[0], D.C.range[1]));
  const nullAt = new Set(r.shuffle([...Array(n).keys()]).slice(0, nullCount));
  const rows = who.map((name, i) => [100 + i + 1, name, r.pick(D.C.items), amounts[i], ...(nullable ? [nullAt.has(i) ? null : r.pick(D.C.nulls)] : [])]);
  return {
    name: D.C.table,
    columns: [{ name: D.C.id, type: 'int' }, { name: D.P.name, type: 'text' }, { name: D.C.item, type: 'text' }, { name: D.C.amount, type: 'int' },
      ...(nullable ? [{ name: D.C.nullable, type: 'int' }] : [])],
    rows: r.shuffle(rows).sort((a, b) => a[0] - b[0]).map((row, i) => [100 + i + 1, ...row.slice(1)]),
  };
}

function parents(r, D, n) {
  const names = r.shuffle(NAMES).slice(0, n);
  return { name: D.P.table, columns: [{ name: D.P.id, type: 'int' }, { name: D.P.name, type: 'text' }, { name: D.P.attr, type: 'text' }],
    rows: names.map((name, i) => [i + 1, name, r.pick(D.P.attrs)]) };
}

// The child table for joins. `counts` gives how many rows each parent has (0 = none).
function children(r, D, P, counts, { distinctAmounts = false, nullable = false, nullCount = 0, nullFk = 0 } = {}) {
  const fks = P.rows.flatMap((p, i) => Array(counts[i] ?? 0).fill(p[0]));
  const all = r.shuffle([...fks, ...Array(nullFk).fill(null)]);
  const amounts = distinctAmounts ? distinctInts(r, D.C.range[0], D.C.range[1], all.length) : all.map(() => r.int(D.C.range[0], D.C.range[1]));
  const nullAt = new Set(r.shuffle([...Array(all.length).keys()]).slice(0, nullCount));
  return {
    name: D.C.table,
    columns: [{ name: D.C.id, type: 'int' }, { name: D.P.id, type: 'int' }, { name: D.C.item, type: 'text' }, { name: D.C.amount, type: 'int' },
      ...(nullable ? [{ name: D.C.nullable, type: 'int' }] : [])],
    rows: all.map((fk, i) => [100 + i + 1, fk, r.pick(D.C.items), amounts[i], ...(nullable ? [nullAt.has(i) ? null : r.pick(D.C.nulls)] : [])]),
  };
}

function others(r, D, P, counts) {
  const fks = r.shuffle(P.rows.flatMap((p, i) => Array(counts[i] ?? 0).fill(p[0])));
  return { name: D.O.table, columns: [{ name: D.O.id, type: 'int' }, { name: D.P.id, type: 'int' }, { name: D.O.col, type: 'text' }],
    rows: fks.map((fk, i) => [200 + i + 1, fk, r.pick(DAYS)]) };
}

const valuesOf = (t, col) => t.rows.map((row) => row[t.columns.findIndex((c) => c.name === col)]);
const swap = (lines, i, text) => lines.map((l, k) => (k === i ? text : l));
const drop = (lines, i) => lines.filter((_, k) => k !== i);

// ---------- templates, by level (1 Monday … 7 the Sunday capstone)

const T = [];
// since: the first week a template is played (templates added after launch join the rotation then,
// so published puzzles keep theirs).
const add = (level, key, parts, make, { since = 0, day = null } = {}) => T.push({ level, key, parts, make, since, day });

// ===== Monday: one table, SELECT, WHERE, ORDER BY, LIMIT

add(1, 'boundary', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8) });
  const sorted = valuesOf(F, D.C.amount).sort((a, b) => a - b);
  const k = sorted[r.int(2, sorted.length - 3)];
  const { name, amount } = { name: D.P.name, amount: D.C.amount };
  const query = [`SELECT ${name}, ${amount}`, `FROM ${F.name}`, `WHERE ${amount} >= ${k}`, `ORDER BY ${amount} DESC`];
  return {
    tables: [F], query,
    mutations: [
      { name: '> for >=', lines: swap(query, 2, `WHERE ${amount} > ${k}`), why: `with > instead of >=, which leaves out the ${D.C.one} of exactly ${k}` },
      { name: 'ASC for DESC', lines: swap(query, 3, `ORDER BY ${amount} ASC`), why: 'with ASC instead of DESC, smallest first' },
      { name: '< for >=', lines: swap(query, 2, `WHERE ${amount} < ${k}`), why: 'with the comparison turned around (<)' },
      { name: '<= for >=', lines: swap(query, 2, `WHERE ${amount} <= ${k}`), why: 'with <= instead of >=' },
    ],
    moral: 'Check the boundary: > and >= differ by exactly the rows on the line.',
  };
});

add(1, 'top-three', ['rows', 'pick'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8) });
  const { name, amount, id } = { name: D.P.name, amount: D.C.amount, id: D.C.id };
  const query = [`SELECT ${name}, ${amount}`, `FROM ${F.name}`, `ORDER BY ${amount} DESC`, 'LIMIT 3'];
  const asc = swap(query, 2, `ORDER BY ${amount} ASC`);
  return {
    tables: [F], query,
    mutations: [
      { name: 'ASC for DESC', lines: asc, why: 'with ASC: the three smallest' },
      { name: 'sorted by name', lines: swap(query, 2, `ORDER BY ${name}`), why: 'sorting by name: the first three alphabetically' },
      { name: 'sorted by id', lines: swap(query, 2, `ORDER BY ${id} DESC`), why: `sorting by ${id}: the three most recently entered` },
    ],
    pick: {
      ask: `Which query lists the three ${D.C.many} with the smallest ${amount}, smallest first?`,
      right: asc,
      wrong: [
        { name: 'DESC', lines: query, why: 'DESC sorts largest first, so it keeps the three largest' },
        { name: 'sorted by name', lines: swap(asc, 2, `ORDER BY ${name}`), why: 'sorting by name keeps the first three names' },
        { name: 'sorted by id', lines: swap(asc, 2, `ORDER BY ${id}`), why: `sorting by ${id} keeps the first three entered` },
      ],
    },
    moral: 'LIMIT keeps the first rows after sorting, so the sort decides which rows survive.',
  };
});

add(1, 'filter-sort', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8) });
  const items = valuesOf(F, D.C.item);
  const counts = items.reduce((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
  const x = Object.keys(counts).find((k) => counts[k] >= 2) ?? items[0];
  const { name, item } = { name: D.P.name, item: D.C.item };
  const query = [`SELECT ${name}, ${item}`, `FROM ${F.name}`, `WHERE ${item} = '${x}'`, `ORDER BY ${name}`];
  return {
    tables: [F], query,
    mutations: [
      { name: '<> for =', lines: swap(query, 2, `WHERE ${item} <> '${x}'`), why: 'with <> instead of =: every other row' },
      { name: 'no WHERE', lines: drop(query, 2), why: 'without the WHERE line: every row' },
      { name: 'DESC', lines: swap(query, 3, `ORDER BY ${name} DESC`), why: 'with DESC: the same rows, Z to A' },
    ],
    moral: 'WHERE decides which rows; ORDER BY only decides their order.',
  };
});

add(1, 'cap-then-sort', ['rows', 'pick'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8) });
  const sorted = valuesOf(F, D.C.amount).sort((a, b) => a - b);
  const k = sorted[r.int(3, sorted.length - 2)];
  const { name, amount } = { name: D.P.name, amount: D.C.amount };
  const query = [`SELECT ${name}, ${amount}`, `FROM ${F.name}`, `WHERE ${amount} <= ${k}`, `ORDER BY ${amount} DESC`, 'LIMIT 2'];
  return {
    tables: [F], query,
    mutations: [
      { name: '< for <=', lines: swap(query, 2, `WHERE ${amount} < ${k}`), why: `with < instead of <=, which leaves out the ${D.C.one} of exactly ${k}` },
      { name: 'ASC for DESC', lines: swap(query, 3, `ORDER BY ${amount} ASC`), why: 'with ASC: the two smallest' },
      { name: 'no LIMIT', lines: drop(query, 4), why: 'without LIMIT: every row that passes the WHERE' },
      { name: '>= for <=', lines: swap(query, 2, `WHERE ${amount} >= ${k}`), why: 'with the comparison turned around (>=)' },
    ],
    pick: {
      ask: `Which query lists the two largest ${D.C.many} under ${k}, largest first?`,
      right: swap(query, 2, `WHERE ${amount} < ${k}`),
      wrong: [
        { name: '<=', lines: query, why: `<= also keeps a ${D.C.one} of exactly ${k}` },
        { name: 'ASC', lines: swap(swap(query, 2, `WHERE ${amount} < ${k}`), 3, `ORDER BY ${amount} ASC`), why: 'ASC puts the smallest first, so it keeps the two smallest' },
        { name: 'no WHERE', lines: drop(query, 2), why: 'without the WHERE, it keeps the two largest of all' },
      ],
    },
    moral: 'WHERE filters first, ORDER BY sorts what is left, and LIMIT keeps the top of that.',
  };
});

// ===== Tuesday: conditions

add(2, 'and-or', ['count', 'line'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: 8, people: 6 });
  const items = [...new Set(valuesOf(F, D.C.item))];
  const [x, y] = r.shuffle(items);
  const k = r.int(D.C.range[0] + 1, Math.floor((D.C.range[0] + D.C.range[1]) / 2));
  const { name, item, amount } = { name: D.P.name, item: D.C.item, amount: D.C.amount };
  const right = [`SELECT ${name}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE (${item} = '${x}' OR ${item} = '${y}') AND ${amount} > ${k}`];
  const query = swap(right, 2, `WHERE ${item} = '${x}' OR ${item} = '${y}' AND ${amount} > ${k}`);
  return {
    tables: [F], query, right,
    intent: `Meant: ${D.C.of(`${x} or ${y}`)} of more than ${k} ${D.C.unit}.`,
    point: `AND is done before OR, so it reads as "${x}, or else ${y} of more than ${k}": every ${x} row comes back, whatever its ${amount}. Parentheses around the OR fix it.`,
    mutations: [
      { name: 'parenthesized', lines: right, why: 'with parentheses around the OR, as meant' },
      { name: 'all AND', lines: swap(query, 2, `WHERE ${item} = '${x}' AND ${item} = '${y}' AND ${amount} > ${k}`), why: `with AND in place of OR (no row is both ${x} and ${y})` },
      { name: 'all OR', lines: swap(query, 2, `WHERE ${item} = '${x}' OR ${item} = '${y}' OR ${amount} > ${k}`), why: 'with OR in place of AND' },
    ],
    moral: 'AND binds tighter than OR; parentheses say what you mean.',
  };
});

add(2, 'between', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(7, 8) });
  const sorted = valuesOf(F, D.C.amount).sort((a, b) => a - b);
  const i = r.int(1, sorted.length - 4);
  const [lo, hi] = [sorted[i], sorted[i + r.int(2, 3)]];
  const { name, amount } = { name: D.P.name, amount: D.C.amount };
  const query = [`SELECT ${name}, ${amount}`, `FROM ${F.name}`, `WHERE ${amount} BETWEEN ${lo} AND ${hi}`];
  return {
    tables: [F], query,
    mutations: [
      { name: 'strict', lines: swap(query, 2, `WHERE ${amount} > ${lo} AND ${amount} < ${hi}`), why: `if BETWEEN left out both ends (${lo} and ${hi})` },
      { name: 'half-open', lines: swap(query, 2, `WHERE ${amount} >= ${lo} AND ${amount} < ${hi}`), why: `if BETWEEN left out its top end (${hi})` },
      { name: 'low-open', lines: swap(query, 2, `WHERE ${amount} > ${lo} AND ${amount} <= ${hi}`), why: `if BETWEEN left out its bottom end (${lo})` },
    ],
    moral: 'BETWEEN includes both of its ends.',
  };
});

add(2, 'like', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: 8, distinctAmounts: false });
  const items = [...new Set(valuesOf(F, D.C.item))];
  // A pattern whose four readings (starts with, anywhere, ends with, equals) pick out at least three
  // different sets of rows here, so the wrong choices can all differ.
  const vals = valuesOf(F, D.C.item);
  const sets = (f) => [vals.filter((v) => v.startsWith(f)), vals.filter((v) => v.includes(f)), vals.filter((v) => v.endsWith(f)), vals.filter((v) => v === f)].map((x) => x.length);
  const frags = r.shuffle([...new Set(items.flatMap((it) => [1, 2, 3].flatMap((n) => Array.from({ length: it.length - n + 1 }, (_, i) => it.slice(i, i + n)))))]).filter((f) => !/[' ]/.test(f));
  // SQLite's LIKE ignores case and DuckDB's doesn't: use only patterns where that can't matter.
  const caseSafe = (f) => vals.every((v) => v.toLowerCase().includes(f.toLowerCase()) === v.includes(f));
  const p = frags.find((f) => caseSafe(f) && new Set(sets(f)).size >= 3 && sets(f)[0] > 0) ?? frags.find(caseSafe);
  const { name, item } = { name: D.P.name, item: D.C.item };
  const query = [`SELECT ${name}, ${item}`, `FROM ${F.name}`, `WHERE ${item} LIKE '${p}%'`];
  return {
    tables: [F], query,
    mutations: [
      { name: '%p%', lines: swap(query, 2, `WHERE ${item} LIKE '%${p}%'`), why: `with '%${p}%', which finds "${p}" anywhere` },
      { name: '%p', lines: swap(query, 2, `WHERE ${item} LIKE '%${p}'`), why: `with '%${p}', which finds values ending in "${p}"` },
      { name: '= p', lines: swap(query, 2, `WHERE ${item} = '${p}'`), why: `with = '${p}', which needs the whole value to be "${p}"` },
    ],
    moral: "In LIKE, % stands for any run of characters: 'b%' starts with b, '%b%' has a b anywhere.",
  };
});

add(2, 'distinct-in', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: 8, people: 4, distinctAmounts: false });
  const items = [...new Set(valuesOf(F, D.C.item))];
  const [x, y] = r.shuffle(items);
  const { name, item } = { name: D.P.name, item: D.C.item };
  const query = [`SELECT DISTINCT ${name}`, `FROM ${F.name}`, `WHERE ${item} IN ('${x}', '${y}')`];
  return {
    tables: [F], query,
    mutations: [
      { name: 'no DISTINCT', lines: swap(query, 0, `SELECT ${name}`), why: 'without DISTINCT: one row per matching row, so names repeat' },
      { name: 'NOT IN', lines: swap(query, 2, `WHERE ${item} NOT IN ('${x}', '${y}')`), why: 'with NOT IN: the names on the other rows' },
      { name: 'one value', lines: swap(query, 2, `WHERE ${item} IN ('${x}')`), why: `with only '${x}' in the list` },
    ],
    moral: 'DISTINCT removes repeated rows, so it counts people, not their rows.',
  };
});

// ===== Wednesday: NULLs

add(3, 'equals-null', ['count', 'line'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8), nullable: true, nullCount: r.int(2, 3) });
  const { name, item, N } = { name: D.P.name, item: D.C.item, N: D.C.nullable };
  const right = [`SELECT ${name}, ${item}`, `FROM ${F.name}`, `WHERE ${N} IS NULL`];
  const query = swap(right, 2, `WHERE ${N} = NULL`);
  return {
    tables: [F], query, right,
    intent: `Meant: the ${D.C.many} with no ${N.replace(/_/g, ' ')}.`,
    point: `= NULL is never true, not even for a NULL: a comparison with NULL is unknown, so WHERE drops every row. IS NULL is the test for a missing value.`,
    mutations: [
      { name: 'IS NULL', lines: right, why: 'with IS NULL, as meant' },
      { name: 'IS NOT NULL', lines: swap(query, 2, `WHERE ${N} IS NOT NULL`), why: 'with IS NOT NULL: the rows that have a value' },
      { name: 'no WHERE', lines: drop(query, 2), why: 'without the WHERE line: every row' },
    ],
    moral: 'Nothing equals NULL, not even NULL: test for it with IS NULL.',
  };
});

add(3, 'not-equal-null', ['rows', 'line'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 7), nullable: true, nullCount: 2 });
  const vals = valuesOf(F, D.C.nullable).filter((v) => v != null);
  const v = r.pick(vals);
  const { name, N } = { name: D.P.name, N: D.C.nullable };
  const right = [`SELECT ${name}, ${N}`, `FROM ${F.name}`, `WHERE ${N} <> ${v} OR ${N} IS NULL`];
  const query = swap(right, 2, `WHERE ${N} <> ${v}`);
  return {
    tables: [F], query, right,
    intent: `Meant: every ${D.C.one} whose ${N.replace(/_/g, ' ')} is not ${v}, including those with none at all.`,
    point: `For a row where ${N} is NULL, ${N} <> ${v} is unknown, not true, so WHERE drops it. Adding OR ${N} IS NULL keeps those rows.`,
    mutations: [
      { name: 'with IS NULL', lines: right, why: `if the NULL rows counted as "not ${v}"` },
      { name: '= for <>', lines: swap(query, 2, `WHERE ${N} = ${v}`), why: `with = instead of <>: only the ${v}s` },
      { name: 'no WHERE', lines: drop(query, 2), why: 'without the WHERE line: every row' },
    ],
    moral: 'A NULL is neither equal nor unequal to anything: <> quietly drops it.',
  };
});

add(3, 'count-star', ['rows', 'pick'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 8), nullable: true, nullCount: r.int(2, 3), distinctAmounts: false });
  const { N } = { N: D.C.nullable };
  const query = ['SELECT COUNT(*) AS all_rows,', `       COUNT(${N}) AS with_${N}`, `FROM ${F.name}`];
  const ask = (sel) => [`SELECT ${sel} AS without_${N}`, `FROM ${F.name}`];
  return {
    tables: [F], query,
    mutations: [
      { name: 'both COUNT(col)', lines: swap(query, 0, `SELECT COUNT(${N}) AS all_rows,`), why: `if COUNT(*) also skipped the NULLs` },
      { name: 'both COUNT(*)', lines: swap(query, 1, `       COUNT(*) AS with_${N}`), why: `if COUNT(${N}) counted the NULLs too` },
      { name: 'DISTINCT', lines: swap(query, 1, `       COUNT(DISTINCT ${N}) AS with_${N}`), why: `with COUNT(DISTINCT ${N}), which counts different values` },
    ],
    pick: {
      ask: `Which query counts the ${D.C.many} with no ${N.replace(/_/g, ' ')}?`,
      right: [...ask('COUNT(*)'), `WHERE ${N} IS NULL`],
      wrong: [
        { name: '= NULL', lines: [...ask('COUNT(*)'), `WHERE ${N} = NULL`], why: '= NULL is never true, so it counts 0' },
        { name: 'COUNT(col)', lines: ask(`COUNT(${N})`), why: `COUNT(${N}) counts the rows that do have one` },
        { name: 'COUNT(col) IS NULL', lines: [...ask(`COUNT(${N})`), `WHERE ${N} IS NULL`], why: `COUNT(${N}) skips the very NULLs it was asked to count` },
      ],
    },
    moral: 'COUNT(*) counts rows; COUNT(column) counts the values that are not NULL.',
  };
});

add(3, 'average-null', ['rows', 'pick'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(5, 7), nullable: true, nullCount: 2, distinctAmounts: false });
  const { N } = { N: D.C.nullable };
  const query = [`SELECT COUNT(${N}) AS counted,`, `       ROUND(AVG(${N}), 1) AS average_${N}`, `FROM ${F.name}`];
  return {
    tables: [F], query,
    mutations: [
      { name: 'COUNT(*)', lines: swap(query, 0, 'SELECT COUNT(*) AS counted,'), why: 'if the NULL rows were counted too' },
      { name: 'NULL as 0', lines: swap(query, 1, `       ROUND(AVG(COALESCE(${N}, 0)), 1) AS average_${N}`), why: 'if the NULLs were averaged in as 0' },
      { name: 'both', lines: swap(swap(query, 0, 'SELECT COUNT(*) AS counted,'), 1, `       ROUND(AVG(COALESCE(${N}, 0)), 1) AS average_${N}`), why: 'if the NULL rows were counted, as 0' },
    ],
    pick: {
      ask: `Which query gives the average ${N.replace(/_/g, ' ')} with a missing one counted as 0?`,
      right: [`SELECT ROUND(AVG(COALESCE(${N}, 0)), 1) AS average_${N}`, `FROM ${F.name}`],
      wrong: [
        { name: 'AVG', lines: [`SELECT ROUND(AVG(${N}), 1) AS average_${N}`, `FROM ${F.name}`], why: 'AVG skips the NULLs, so it averages only the rows with a value' },
        { name: 'AVG = NULL', lines: [`SELECT ROUND(AVG(${N}), 1) AS average_${N}`, `FROM ${F.name}`, `WHERE ${N} = NULL`], why: 'WHERE = NULL keeps no rows, so the average is NULL' },
        { name: 'MAX', lines: [`SELECT ROUND(SUM(${N}) * 1.0 / COUNT(${N}), 1) AS average_${N}`, `FROM ${F.name}`], why: `COUNT(${N}) skips the NULLs, so this is the plain average again` },
      ],
    },
    moral: 'AVG skips NULLs: it averages the values that are there, not the rows.',
  };
});

add(3, 'not-in-null', ['count', 'rows'], (r, D, opts = {}) => {
  const P = parents(r, D, r.int(5, 6));
  const counts = P.rows.map((_, i) => (i < 2 ? 0 : r.int(1, 2)));
  const C = children(r, D, P, r.shuffle(counts), { nullFk: 1 });
  const { p, c } = { p: D.P, c: D.C };
  const query = [`SELECT ${p.name}`, `FROM ${p.table}`, `WHERE ${p.id} NOT IN (`, `  SELECT ${p.id}`, `  FROM ${c.table}`, ')'];
  return {
    tables: [P, C], notes: [`${c.table}.${p.id} is NULL for a ${c.one} with no ${p.one} on record.`], query,
    mutations: [
      { name: 'NOT EXISTS', lines: [`SELECT ${p.name}`, `FROM ${p.table} AS ${p.alias}`, 'WHERE NOT EXISTS (', '  SELECT 1', `  FROM ${c.table} AS ${c.alias}`, `  WHERE ${c.alias}.${p.id} = ${p.alias}.${p.id}`, ')'],
        why: `with NOT EXISTS, which ignores the NULL: the ${p.many} with no ${c.many}` },
      { name: 'IN', lines: swap(query, 2, `WHERE ${p.id} IN (`), why: `with IN: the ${p.many} who have ${c.many}` },
    ],
    moral: 'NOT IN against a list with a NULL in it returns nothing; NOT EXISTS is the safe way.',
  };
});

// ===== Thursday: joins

function joinBase(r, D, { childless = r.int(1, 2), n = r.int(4, 5), nullable = false } = {}) {
  const P = parents(r, D, n);
  const counts = r.shuffle(P.rows.map((_, i) => (i < childless ? 0 : r.int(1, 2))));
  return { P, C: children(r, D, P, counts, { nullable, distinctAmounts: true }) };
}
const on = (D) => `  ON ${D.C.alias}.${D.P.id} = ${D.P.alias}.${D.P.id}`;

add(4, 'left-join', ['count', 'rows', 'pick'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D);
  const [p, c] = [D.P, D.C];
  const query = [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.item}`, `FROM ${p.table} AS ${p.alias}`, `LEFT JOIN ${c.table} AS ${c.alias}`, on(D)];
  const inner = swap(query, 2, `JOIN ${c.table} AS ${c.alias}`);
  return {
    tables: [P, C], query,
    mutations: [
      { name: 'INNER for LEFT', lines: inner, why: `with an inner JOIN, which drops the ${p.many} with no ${c.many}` },
      { name: 'self-match', lines: swap(query, 3, `  ON ${c.alias}.${p.id} = ${c.alias}.${p.id}`), why: `with the join condition comparing ${c.alias}.${p.id} to itself: every ${p.one} paired with every ${c.one}` },
      { name: 'swapped tables', lines: [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.item}`, `FROM ${c.table} AS ${c.alias}`, `LEFT JOIN ${p.table} AS ${p.alias}`, on(D)], why: `with the tables the other way round: every ${c.one}, so no row for a ${p.one} with none` },
      { name: 'id match', lines: swap(query, 3, `  ON ${c.alias}.${c.id} = ${p.alias}.${p.id}`), why: `matching ${c.id} to ${p.id}, which never match: every ${p.one} with an empty ${c.item}` },
    ],
    pick: {
      ask: `Which query lists only the ${p.many} who have ${c.has} at least one ${c.one}, with each ${c.item.replace(/_/g, ' ')}?`,
      right: inner,
      wrong: [
        { name: 'LEFT', lines: query, why: `LEFT JOIN also keeps the ${p.many} with none, with an empty ${c.item}` },
        { name: 'self-match', lines: swap(inner, 3, `  ON ${c.alias}.${p.id} = ${c.alias}.${p.id}`), why: `a join condition that compares a column to itself pairs every ${p.one} with every ${c.one}` },
        { name: 'id match', lines: swap(inner, 3, `  ON ${c.alias}.${c.id} = ${p.alias}.${p.id}`), why: `matching ${c.id} to ${p.id} compares two numbers that mean different things` },
      ],
    },
    moral: 'A LEFT JOIN keeps every row on the left, with NULLs where nothing matches.',
  };
});

add(4, 'where-undoes-left', ['rows', 'line', 'count-right'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D, { childless: 1 });
  const [p, c] = [D.P, D.C];
  const sorted = valuesOf(C, c.amount).sort((a, b) => a - b);
  const k = sorted[Math.floor(sorted.length / 2)];
  const right = [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.item}, ${c.alias}.${c.amount}`, `FROM ${p.table} AS ${p.alias}`, `LEFT JOIN ${c.table} AS ${c.alias}`, on(D), `  AND ${c.alias}.${c.amount} > ${k}`];
  const query = swap(right, 4, `WHERE ${c.alias}.${c.amount} > ${k}`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: every ${p.one}, with any of their ${c.many} of more than ${k} ${c.unit}; ${p.many} with none are still listed.`,
    point: `The WHERE runs after the join. A ${p.one} with no such ${c.one} has NULL there, and NULL > ${k} is not true, so the LEFT JOIN's extra rows are thrown away. As part of the ON (AND …), the condition only chooses which ${c.many} to attach.`,
    mutations: [
      { name: 'in ON', lines: right, why: 'with the condition in the ON, as meant' },
      { name: 'no filter', lines: drop(query, 4), why: `without the condition: every ${c.one}` },
      { name: '<=', lines: swap(query, 4, `WHERE ${c.alias}.${c.amount} <= ${k}`), why: 'with the comparison turned around' },
    ],
    moral: 'A WHERE on the right table can quietly undo a LEFT JOIN; put the condition in the ON.',
  };
});

add(4, 'self-match', ['count', 'line', 'count-right'], (r, D, opts = {}) => {
  const P = parents(r, D, r.int(3, 4));
  const C = children(r, D, P, P.rows.map(() => r.int(1, 2)), { distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const right = [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.item}`, `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, on(D)];
  const query = swap(right, 3, `  ON ${c.alias}.${p.id} = ${c.alias}.${p.id}`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: each ${c.one}, with the name of the ${p.one} it belongs to.`,
    point: `The ON compares ${c.alias}.${p.id} with itself, which is true for every pair, so every ${p.one} is matched with every ${c.one}. It should compare it with ${p.alias}.${p.id}.`,
    mutations: [
      { name: 'right', lines: right, why: `with the join condition comparing to ${p.alias}.${p.id}, as meant` },
      { name: 'LEFT', lines: swap(right, 2, `LEFT JOIN ${c.table} AS ${c.alias}`), why: 'with a correct LEFT JOIN' },
      { name: 'id match', lines: swap(right, 3, `  ON ${c.alias}.${c.id} = ${p.alias}.${p.id}`), why: `matching ${c.id} to ${p.id}` },
      { name: 'one each', lines: [`SELECT DISTINCT ${p.alias}.${p.name}`, ...right.slice(1)], why: `with SELECT DISTINCT on the name: one row per ${p.one}` },
    ],
    moral: 'A join condition that is always true pairs every row with every row.',
  };
});

add(4, 'inner-drops', ['rows', 'line', 'count-right'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D, { childless: 2 });
  const [p, c] = [D.P, D.C];
  const right = [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.amount}`, `FROM ${p.table} AS ${p.alias}`, `LEFT JOIN ${c.table} AS ${c.alias}`, on(D)];
  const query = swap(right, 2, `JOIN ${c.table} AS ${c.alias}`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: every ${p.one}, with their ${c.many}; a ${p.one} with none is listed once, with an empty ${c.amount}.`,
    point: `An inner JOIN keeps only rows that match, so the ${p.many} with no ${c.many} vanish. LEFT JOIN keeps them, with NULL for ${c.amount}.`,
    mutations: [
      { name: 'LEFT', lines: right, why: 'with LEFT JOIN, as meant' },
      { name: 'swapped', lines: [`SELECT ${p.alias}.${p.name}, ${c.alias}.${c.amount}`, `FROM ${c.table} AS ${c.alias}`, `LEFT JOIN ${p.table} AS ${p.alias}`, on(D)], why: `with the tables the other way round` },
      { name: 'self-match', lines: swap(query, 3, `  ON ${c.alias}.${p.id} = ${c.alias}.${p.id}`), why: 'with the join condition comparing a column to itself' },
      { name: 'id match', lines: swap(right, 3, `  ON ${c.alias}.${c.id} = ${p.alias}.${p.id}`), why: `with LEFT JOIN but matching ${c.id} to ${p.id}, which never match` },
    ],
    moral: 'An inner JOIN drops rows with no match; when "every" is meant, reach for LEFT JOIN.',
  };
});

// ===== Friday: grouping

add(5, 'count-star-left', ['rows', 'line'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D, { childless: r.int(1, 2) });
  const [p, c] = [D.P, D.C];
  const right = [`SELECT ${p.alias}.${p.name},`, `       COUNT(${c.alias}.${c.id}) AS ${c.many.replace(/ /g, '_')}`, `FROM ${p.table} AS ${p.alias}`, `LEFT JOIN ${c.table} AS ${c.alias}`, on(D), `GROUP BY ${p.alias}.${p.name}`];
  const query = swap(right, 1, `       COUNT(*) AS ${c.many.replace(/ /g, '_')}`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: every ${p.one}, with how many ${c.many} each has ${c.has}, including ${p.many} with none.`,
    point: `COUNT(*) counts rows, and the LEFT JOIN gives a ${p.one} with no ${c.many} one row (of NULLs), so they get 1. COUNT(${c.alias}.${c.id}) counts only real ${c.many}, so they get 0.`,
    mutations: [
      { name: 'COUNT(col)', lines: right, why: `with COUNT(${c.alias}.${c.id}), as meant` },
      { name: 'INNER', lines: swap(query, 3, `JOIN ${c.table} AS ${c.alias}`), why: `with an inner JOIN, which drops the ${p.many} with none` },
      { name: 'self-match', lines: swap(query, 4, `  ON ${c.alias}.${p.id} = ${c.alias}.${p.id}`), why: 'with the join condition comparing a column to itself' },
    ],
    moral: 'After a LEFT JOIN, count a column from the right table, not *.',
  };
});

add(5, 'where-having', ['rows', 'pick'], (r, D, opts = {}) => {
  const P = parents(r, D, 3);
  const C = children(r, D, P, P.rows.map(() => r.int(2, 3)));
  const [p, c] = [D.P, D.C];
  const totals = P.rows.map((pr) => C.rows.filter((x) => x[1] === pr[0]).reduce((s, x) => s + x[3], 0)).sort((a, b) => a - b);
  const K = totals[Math.floor(totals.length / 2)];
  const total = `total_${c.amount}`;
  const base = [`SELECT ${p.alias}.${p.name},`, `       SUM(${c.alias}.${c.amount}) AS ${total}`, `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, on(D)];
  const query = [...base, `WHERE ${c.alias}.${c.amount} > ${K}`, `GROUP BY ${p.alias}.${p.name}`];
  const having = [...base, `GROUP BY ${p.alias}.${p.name}`, `HAVING SUM(${c.alias}.${c.amount}) > ${K}`];
  return {
    tables: [P, C], query,
    mutations: [
      { name: 'HAVING', lines: having, why: `with HAVING, which filters the totals: ${p.many} whose ${c.many} add up to more than ${K}` },
      { name: 'no filter', lines: drop(query, 5), why: 'without the WHERE: every total' },
      { name: 'COUNT', lines: swap(query, 1, `       COUNT(*) AS ${total}`), why: 'with COUNT(*) in place of SUM' },
    ],
    pick: {
      ask: `Which query lists the ${p.many} whose ${c.many} add up to more than ${K} ${c.unit}, with their totals?`,
      right: having,
      wrong: [
        { name: 'WHERE', lines: query, why: `WHERE filters single ${c.many} before grouping, so it adds up only the big ones` },
        { name: 'HAVING >=', lines: swap(having, 6, `HAVING SUM(${c.alias}.${c.amount}) >= ${K}`), why: `>= also keeps a total of exactly ${K}` },
        { name: 'HAVING COUNT', lines: swap(having, 6, `HAVING COUNT(*) > ${K}`), why: `HAVING COUNT(*) counts ${c.many}, not ${c.unit}` },
        { name: 'HAVING <', lines: swap(having, 6, `HAVING SUM(${c.alias}.${c.amount}) < ${K}`), why: 'HAVING … < turns the comparison around' },
      ],
    },
    moral: 'WHERE filters rows before grouping; HAVING filters the groups after.',
  };
});

function fanBase(r, D) {
  const P = parents(r, D, r.int(3, 4));
  const counts = P.rows.map(() => r.int(1, 2));
  const C = children(r, D, P, counts);
  const O = others(r, D, P, P.rows.map(() => r.int(1, 2)));
  return { P, C, O };
}
const onO = (D) => `  ON ${D.O.alias}.${D.P.id} = ${D.P.alias}.${D.P.id}`;

add(5, 'fan-out-count', ['rows', 'line'], (r, D, opts = {}) => {
  const { P, C, O } = fanBase(r, D);
  const [p, c, o] = [D.P, D.C, D.O];
  const cn = c.many.replace(/ /g, '_');
  const on2 = o.many.replace(/ /g, '_');
  const right = [`SELECT ${p.alias}.${p.name},`, `       COUNT(DISTINCT ${c.alias}.${c.id}) AS ${cn},`, `       COUNT(DISTINCT ${o.alias}.${o.id}) AS ${on2}`,
    `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, on(D), `JOIN ${o.table} AS ${o.alias}`, onO(D), `GROUP BY ${p.alias}.${p.name}`];
  const query = swap(right, 1, `       COUNT(${c.alias}.${c.id}) AS ${cn},`);
  return {
    tables: [P, C, O], query, right,
    intent: `Meant: each ${p.one}, with how many ${c.many} and how many ${o.many} they have (every ${p.one} here has both).`,
    point: `Joining both tables pairs each of a ${p.one}'s ${c.many} with each of their ${o.many}, so a ${c.one} appears once per ${o.one}. COUNT(DISTINCT …) counts each ${c.one} once.`,
    mutations: [
      { name: 'DISTINCT', lines: right, why: `with COUNT(DISTINCT ${c.alias}.${c.id}), as meant` },
      { name: 'both plain', lines: swap(query, 2, `       COUNT(${o.alias}.${o.id}) AS ${on2}`), why: 'if neither count used DISTINCT' },
      { name: 'COUNT(*)', lines: swap(query, 1, `       COUNT(*) AS ${cn},`), why: 'with COUNT(*), which counts the joined rows' },
    ],
    moral: 'Two joins to one row multiply: each match on one side repeats for every match on the other.',
  };
});

add(5, 'fan-out-sum', ['rows', 'pick'], (r, D, opts = {}) => {
  const { P, C, O } = fanBase(r, D);
  const [p, c, o] = [D.P, D.C, D.O];
  // Two of one person's rows share an amount, so SUM(DISTINCT …) is wrong too.
  const first = C.rows.find((x) => C.rows.filter((y) => y[1] === x[1]).length >= 2);
  if (first) { const twin = C.rows.find((y) => y[1] === first[1] && y !== first); twin[3] = first[3]; }
  const total = `total_${c.amount}`;
  const base = [`SELECT ${p.alias}.${p.name},`, `       SUM(${c.alias}.${c.amount}) AS ${total}`, `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, on(D)];
  const query = [...base, `JOIN ${o.table} AS ${o.alias}`, onO(D), `GROUP BY ${p.alias}.${p.name}`];
  const right = [...base, `GROUP BY ${p.alias}.${p.name}`];
  return {
    tables: [P, C, O], query,
    mutations: [
      { name: 'no fan-out', lines: right, why: `without the join to ${o.table}, which repeats each ${c.one} once per ${o.one}` },
      { name: 'SUM DISTINCT', lines: swap(query, 1, `       SUM(DISTINCT ${c.alias}.${c.amount}) AS ${total}`), why: `with SUM(DISTINCT …), which adds each different ${c.amount} once` },
      { name: 'COUNT', lines: swap(query, 1, `       COUNT(*) AS ${total}`), why: 'with COUNT(*) in place of SUM' },
    ],
    pick: {
      ask: `Which query gives each ${p.one}'s total ${c.amount.replace(/_/g, ' ')}?`,
      right,
      wrong: [
        { name: 'fan-out', lines: query, why: `joining ${o.table} too adds each ${c.one} once per ${o.one}` },
        { name: 'SUM DISTINCT', lines: swap(query, 1, `       SUM(DISTINCT ${c.alias}.${c.amount}) AS ${total}`), why: `SUM(DISTINCT …) adds two ${c.many} of the same ${c.amount} only once` },
        { name: 'COUNT', lines: swap(right, 1, `       COUNT(${c.alias}.${c.amount}) AS ${total}`), why: `COUNT counts the ${c.many} instead of adding them up` },
      ],
    },
    moral: 'A SUM after an extra join adds the same rows more than once.',
  };
});

// ===== Saturday: subqueries and windows

add(6, 'correlated', ['count', 'line', 'rows-right'], (r, D, opts = {}) => {
  const P = parents(r, D, 3);
  const C = children(r, D, P, P.rows.map(() => r.int(2, 3)), { distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const right = [`SELECT ${c.alias}.${c.id}, ${c.alias}.${p.id}, ${c.alias}.${c.amount}`, `FROM ${c.table} AS ${c.alias}`, `WHERE ${c.alias}.${c.amount} > (`,
    `  SELECT AVG(${c.alias}2.${c.amount})`, `  FROM ${c.table} AS ${c.alias}2`, `  WHERE ${c.alias}2.${p.id} = ${c.alias}.${p.id}`, ')'];
  const query = swap(right, 5, `  WHERE ${c.alias}2.${p.id} = ${c.alias}2.${p.id}`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: the ${c.many} larger than that ${p.one}'s own average ${c.one}.`,
    point: `Line 6 compares ${c.alias}2.${p.id} with itself, so the subquery averages every ${c.one}, not just this ${p.one}'s. It should compare with the outer row, ${c.alias}.${p.id}.`,
    mutations: [
      { name: 'correlated', lines: right, why: `with the subquery tied to the outer ${c.one}, as meant` },
      { name: '<', lines: swap(query, 2, `WHERE ${c.alias}.${c.amount} < (`), why: 'with the comparison turned around' },
      { name: '>=', lines: swap(right, 2, `WHERE ${c.alias}.${c.amount} >= (`), why: `with >= and the right subquery` },
      { name: 'right <', lines: swap(right, 2, `WHERE ${c.alias}.${c.amount} < (`), why: `with the right subquery but the comparison turned around` },
    ],
    moral: 'A correlated subquery must point back to the outer row, or it answers a different question.',
  };
});

add(6, 'top-per-group', ['rows', 'line'], (r, D, opts = {}) => {
  const P = parents(r, D, r.int(3, 4));
  const C = children(r, D, P, P.rows.map(() => r.int(2, 3)), { distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const right = ['WITH ranked AS (', `  SELECT ${p.id}, ${c.item}, ${c.amount},`, '         ROW_NUMBER() OVER (', `           PARTITION BY ${p.id}`, `           ORDER BY ${c.amount} DESC`, '         ) AS place',
    `  FROM ${c.table}`, ')', `SELECT ${p.id}, ${c.item}, ${c.amount}`, 'FROM ranked', 'WHERE place = 1'];
  const query = swap(right, 4, `           ORDER BY ${c.amount} ASC`);
  return {
    tables: [P, C], query, right,
    intent: `Meant: each ${p.one}'s largest ${c.one}.`,
    point: `ROW_NUMBER gives place 1 to the first row in the window's order. ORDER BY ${c.amount} ASC puts the smallest first, so it keeps each ${p.one}'s smallest. DESC keeps the largest.`,
    mutations: [
      { name: 'DESC', lines: right, why: 'with DESC, as meant' },
      { name: 'no PARTITION', lines: drop(query, 3), why: `without PARTITION BY: one row in all, the smallest overall` },
      { name: 'place <= 2', lines: swap(query, 10, 'WHERE place <= 2'), why: `with place <= 2: each ${p.one}'s two smallest` },
    ],
    moral: 'For the top row per group, the window\'s ORDER BY decides what "top" means.',
  };
});

add(6, 'ties', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 7), distinctAmounts: true });
  const ai = F.columns.findIndex((x) => x.name === D.C.amount);
  // A tie at third place: the third and fourth largest share a value.
  const order = [...F.rows].sort((a, b) => b[ai] - a[ai]);
  order[3][ai] = order[2][ai];
  const { name, item, amount } = { name: D.P.name, item: D.C.item, amount: D.C.amount };
  const query = ['WITH ranked AS (', `  SELECT ${name}, ${item}, ${amount},`, `         RANK() OVER (ORDER BY ${amount} DESC) AS place`, `  FROM ${F.name}`, ')',
    `SELECT ${name}, ${item}, ${amount}`, 'FROM ranked', 'WHERE place <= 3'];
  return {
    tables: [F], query,
    mutations: [
      { name: 'ROW_NUMBER', lines: swap(query, 2, `         ROW_NUMBER() OVER (ORDER BY ${amount} DESC) AS place`), why: 'with ROW_NUMBER, which breaks the tie and keeps exactly 3', countOnly: true },
      { name: 'DENSE_RANK', lines: swap(query, 2, `         DENSE_RANK() OVER (ORDER BY ${amount} DESC) AS place`), why: 'with DENSE_RANK, which leaves no gap after a tie' },
      { name: 'place < 3', lines: swap(query, 7, 'WHERE place < 3'), why: 'with place < 3' },
      { name: 'place = 3', lines: swap(query, 7, 'WHERE place = 3'), why: 'with place = 3: only the tie' },
      { name: 'ASC', lines: swap(query, 2, `         RANK() OVER (ORDER BY ${amount} ASC) AS place`), why: 'with ASC: the three smallest' },
    ],
    moral: 'With ties, "top 3" can be more than three rows: RANK keeps every tie, ROW_NUMBER picks one.',
  };
});

add(6, 'exists', ['count', 'judge'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D, { childless: 1 });
  const [p, c] = [D.P, D.C];
  const sorted = valuesOf(C, c.amount).sort((a, b) => a - b);
  const k = sorted[Math.floor(sorted.length / 2)];
  const right = [`SELECT ${p.alias}.${p.name}`, `FROM ${p.table} AS ${p.alias}`, 'WHERE EXISTS (', '  SELECT 1', `  FROM ${c.table} AS ${c.alias}`,
    `  WHERE ${c.alias}.${p.id} = ${p.alias}.${p.id}`, `    AND ${c.alias}.${c.amount} > ${k}`, ')'];
  const wrong = swap(right, 5, `  WHERE ${c.alias}.${p.id} = ${c.alias}.${p.id}`);
  const isRight = opts.right;
  return {
    tables: [P, C], query: isRight ? right : wrong, right,
    request: `Asked: the ${p.many} who have at least one ${c.one} of more than ${k} ${c.unit}.`,
    point: `The subquery compares ${c.alias}.${p.id} with itself, so it doesn't look at this ${p.one} at all: if any ${c.one} anywhere is over ${k}, every ${p.one} comes back.`,
    mutations: [
      ...(isRight ? [{ name: 'uncorrelated', lines: wrong, why: 'if the subquery compared a column with itself' }] : [{ name: 'correlated', lines: right, why: `with the subquery tied to each ${p.one}, as asked` }]),
      { name: 'NOT EXISTS', lines: swap(right, 2, 'WHERE NOT EXISTS ('), why: 'with NOT EXISTS' },
      { name: '<=', lines: swap(right, 6, `    AND ${c.alias}.${c.amount} <= ${k}`), why: 'with the comparison turned around' },
    ],
    moral: 'EXISTS is only as good as the condition that ties it to the outer row.',
  };
});

// ----- LAG and LEAD (added 2026-12-05): looking back and ahead within each person's rows

// The id column numbers the rows in the order they happened, so it is the window's time order.
const timeNote = (D) => `${D.C.id} numbers the ${D.C.many} in the order they happened.`;
const lagWindow = (fn, col, part, order, as, indent) => [`${indent}${fn}(${col}) OVER (`, `${indent}  PARTITION BY ${part}`, `${indent}  ORDER BY ${order}`, `${indent}) AS ${as}`];

add(6, 'lag-order', ['count', 'line'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 7), people: 3, distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const { name, id, amount } = { name: p.name, id: c.id, amount: c.amount };
  const prev = `previous_${amount}`;
  const right = ['WITH steps AS (', `  SELECT ${name}, ${id}, ${amount},`, ...lagWindow('LAG', amount, name, id, prev, '         '), `  FROM ${F.name}`, ')',
    `SELECT ${name}, ${id}, ${amount}, ${prev}`, 'FROM steps', `WHERE ${amount} > ${prev}`];
  const query = swap(right, 4, `           ORDER BY ${amount}`);
  return {
    tables: [F], query, right, notes: [timeNote(D)],
    intent: `Meant: the ${c.many} where the ${amount} went up from that ${p.one}'s previous ${c.one}.`,
    point: `The window's ORDER BY decides what "previous" means. ORDER BY ${amount} lines each ${p.one}'s ${c.many} up from smallest to largest, so every one but the smallest looks like a rise. ORDER BY ${id} follows the order they happened.`,
    mutations: [
      { name: 'ORDER BY id', lines: right, why: `with ORDER BY ${id}, as meant` },
      { name: 'no PARTITION', lines: drop(query, 3), why: `without PARTITION BY: every ${c.one} but the smallest overall` },
      { name: 'PARTITION BY item', lines: swap(query, 3, `           PARTITION BY ${c.item}`), why: `with PARTITION BY ${c.item}: each ${c.item}'s ${c.many}, not each ${p.one}'s` },
      { name: '<', lines: swap(query, 10, `WHERE ${amount} < ${prev}`), why: `with the comparison turned around, which is never true once ORDER BY ${amount} puts each one after a smaller one` },
      { name: 'right <', lines: swap(right, 10, `WHERE ${amount} < ${prev}`), why: `with ORDER BY ${id} and the comparison turned around: the drops` },
      { name: 'right no PARTITION', lines: drop(right, 3), why: `with ORDER BY ${id} but no PARTITION BY, so "previous" can be someone else's` },
    ],
    moral: 'LAG looks back in the window\'s order: order by when things happened, not by the value you compare.',
  };
}, { since: 1 });

add(6, 'lag-null', ['count', 'rows'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(6, 7), people: 3, distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const { name, id, amount } = { name: p.name, id: c.id, amount: c.amount };
  const w = lagWindow('LAG', amount, name, id, 'change', '         ');
  const query = ['WITH changes AS (', `  SELECT ${name}, ${id},`, `         ${amount} - ${w[0].trim()}`, ...w.slice(1), `  FROM ${F.name}`, ')',
    `SELECT ${name}, ${id}, change`, 'FROM changes', 'WHERE change <= 0'];
  return {
    tables: [F], query, notes: [timeNote(D), `change is the ${amount} minus that ${p.one}'s previous ${c.one}'s.`],
    mutations: [
      { name: 'COALESCE', lines: swap(query, 10, 'WHERE COALESCE(change, 0) <= 0'), why: `with COALESCE(change, 0), which counts each ${p.one}'s first ${c.one} as no change` },
      { name: '> 0', lines: swap(query, 10, 'WHERE change > 0'), why: 'with > 0: the rises' },
      { name: 'no PARTITION', lines: drop(query, 3), why: `without PARTITION BY, so each ${c.one} is compared with the one before it, whoever's it was` },
      { name: 'LEAD', lines: swap(query, 2, `         ${amount} - LEAD(${amount}) OVER (`), why: `with LEAD, which compares with the next ${c.one} instead` },
    ],
    moral: 'A group\'s first row has nothing before it: LAG gives NULL there, and NULL fails every comparison.',
  };
}, { since: 1 });

add(6, 'filter-before-lag', ['rows', 'pick'], (r, D, opts = {}) => {
  const F = flat(r, D, { n: r.int(7, 8), people: 3, distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const { name, id, item } = { name: p.name, id: c.id, item: c.item };
  // The item that comes up most (the first such, in table order).
  const items = valuesOf(F, item);
  const x = items.reduce((best, v) => (items.filter((y) => y === v).length > items.filter((y) => y === best).length ? v : best), items[0]);
  const prev = `previous_${item}`;
  const query = [`SELECT ${name}, ${id},`, ...lagWindow('LAG', item, name, id, prev, '       '), `FROM ${F.name}`, `WHERE ${item} = '${x}'`];
  const right = ['WITH steps AS (', `  SELECT ${name}, ${id}, ${item},`, ...lagWindow('LAG', item, name, id, prev, '         '), `  FROM ${F.name}`, ')',
    `SELECT ${name}, ${id}, ${prev}`, 'FROM steps', `WHERE ${item} = '${x}'`];
  return {
    tables: [F], query, notes: [timeNote(D)],
    mutations: [
      { name: 'later step', lines: right, why: `with the filter in a later step, so LAG sees every ${c.one}` },
      { name: 'no PARTITION', lines: drop(query, 2), why: `without PARTITION BY: the ${D.C.of(x)} in one line, whoever's they are` },
      { name: 'LEAD', lines: swap(query, 1, `       LEAD(${item}) OVER (`), why: `with LEAD, which looks ahead instead` },
    ],
    pick: {
      ask: `Which query lists the ${D.C.of(x)}, each with the ${item} of that ${p.one}'s previous ${c.one}, whatever it was?`,
      right,
      wrong: [
        { name: 'filter first', lines: query, why: `filtering first means LAG sees only the ${D.C.of(x)}` },
        { name: 'no PARTITION', lines: drop(right, 3), why: `without PARTITION BY, "previous" can be someone else's ${c.one}` },
        { name: 'LEAD', lines: swap(right, 2, `         LEAD(${item}) OVER (`), why: `LEAD gives the next ${c.one}, not the previous one` },
      ],
    },
    moral: 'WHERE runs before the window: filter in a later step if LAG should see every row.',
  };
}, { since: 1 });

// ===== Performance (level 8, added 2026-12-05): same rows, less work
//
// A performance spec has `indexes` ([{ table, columns }], shown with the data) and either or both of:
//   slow, fast   for "tap the slow line": the same lines but one, the same rows, and `slowPlan`, a
//                pattern SQLite's plan for `slow` matches and for `fast` doesn't (SCAN, a temp B-tree).
//   variants     for "which does less work?": [{ lines, why }], the first the one that does least.
// The builder checks every claim: the same rows in SQLite and DuckDB, and in SQLite fewer steps and
// the plan said. Explanations are in words, never step counts, which change with SQLite's version.
// Performance questions open no level of their own in the daily: they are woven into days whose
// theme they fit (`day`), as an extra question.

add(8, 'math-on-column', ['slow-line', 'faster'], (r, D) => {
  const F = flat(r, D, { n: r.int(6, 8), people: 5, distinctAmounts: true });
  const { name, id, amount } = { name: D.P.name, id: D.C.id, amount: D.C.amount };
  const sorted = valuesOf(F, amount).sort((a, b) => a - b);
  const k = sorted[Math.floor(sorted.length / 2)];
  const head = [`SELECT ${id}, ${name}, ${amount}`, `FROM ${F.name}`];
  const fast = [...head, `WHERE ${amount} > ${k}`];
  return {
    tables: [F], indexes: [{ table: F.name, columns: [amount] }],
    slow: [...head, `WHERE ${amount} - ${k} > 0`], fast, culprit: 2, slowPlan: /^SCAN /,
    point: `Arithmetic on the column hides it from the index: SQLite has to work out ${amount} - ${k} for every row. Move the arithmetic to the other side, ${amount} > ${k}, and it searches the index for just those rows.`,
    variants: [
      { lines: fast, why: `searches the index on ${amount} for the rows above ${k}` },
      { lines: [...head, `WHERE ${amount} - ${k} > 0`], why: `works out ${amount} - ${k} for every row, so it reads them all` },
      { lines: [...head, `WHERE ${amount} * 2 > ${2 * k}`], why: `doubles ${amount} for every row, so it reads them all` },
      { lines: [...head, `WHERE ${amount} + 1 > ${k + 1}`], why: `adds 1 to ${amount} for every row, so it reads them all` },
    ],
    moral: 'Keep the column bare in a WHERE: do the arithmetic on the constant, and the index can help.',
  };
}, { day: 1 });

add(8, 'union-all', ['slow-line', 'faster'], (r, D) => {
  const F = flat(r, D, { n: r.int(6, 8), people: 5, distinctAmounts: true });
  const { id, item, amount } = { id: D.C.id, item: D.C.item, amount: D.C.amount };
  const items = [...new Set(valuesOf(F, item))];
  const [x, y] = r.shuffle(items);
  const part = (v) => [`SELECT ${id}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE ${item} = '${v ?? x}'`];
  const slow = [...part(x), 'UNION', ...part(y)];
  return {
    tables: [F], indexes: [{ table: F.name, columns: [item] }],
    slow, fast: swap(slow, 3, 'UNION ALL'), culprit: 3, slowPlan: /UNION\)|TEMP B-TREE/,
    point: `UNION removes duplicate rows, so SQLite compares every row from both halves with the others. There can't be any here: every row has its own ${id}, and no row is both ${x} and ${y}. UNION ALL skips the check.`,
    variants: [
      { lines: [`SELECT ${id}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE ${item} IN ('${x}', '${y}')`], why: `searches the index on ${item} once for each value` },
      { lines: slow, why: 'runs two queries, then sorts and compares their rows to remove duplicates there can\'t be' },
      { lines: [`SELECT ${id}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE TRIM(${item}) IN ('${x}', '${y}')`], why: `works out TRIM(${item}) for every row, so it reads them all (and nothing here has spaces to trim)` },
      { lines: [`SELECT DISTINCT ${id}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE ${item} IN ('${x}', '${y}')`], why: `searches the index, then sorts the rows to remove duplicates there can't be` },
      { lines: [`SELECT ${id}, ${item}, ${amount}`, `FROM ${F.name}`, `WHERE ${item} LIKE '${x}'`, `   OR ${item} LIKE '${y}'`], why: `uses LIKE with no wildcard, which SQLite can't look up in this index (its LIKE ignores case), so it reads every row` },
    ],
    moral: 'UNION pays to remove duplicates; when there can\'t be any, UNION ALL (or IN) skips the work.',
  };
}, { day: 2 });

add(8, 'distinct-join', ['faster'], (r, D) => {
  const P = parents(r, D, r.int(4, 5));
  const C = children(r, D, P, P.rows.map((_, i) => (i === 0 ? 0 : r.int(1, 3))));
  const [p, c] = [D.P, D.C];
  const sel = `SELECT ${p.alias}.${p.id}, ${p.alias}.${p.name}`;
  return {
    tables: [P, C], indexes: [{ table: c.table, columns: [p.id] }],
    variants: [
      { lines: [sel, `FROM ${p.table} AS ${p.alias}`, 'WHERE EXISTS (', '  SELECT 1', `  FROM ${c.table} AS ${c.alias}`, `  WHERE ${c.alias}.${p.id} = ${p.alias}.${p.id}`, ')'],
        why: `stops at each ${p.one}'s first ${c.one} in the index` },
      { lines: [`SELECT DISTINCT ${p.alias}.${p.id}, ${p.alias}.${p.name}`, `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, `  ON ${c.alias}.${p.id} = ${p.alias}.${p.id}`],
        why: `joins every ${c.one}, making a row for each, then throws away the repeats` },
      { lines: [sel, `FROM ${p.table} AS ${p.alias}`, `JOIN ${c.table} AS ${c.alias}`, `  ON ${c.alias}.${p.id} = ${p.alias}.${p.id}`, `GROUP BY ${p.alias}.${p.id}, ${p.alias}.${p.name}`],
        why: `joins every ${c.one}, then groups the repeats back together` },
    ],
    moral: 'To ask "has at least one?", use EXISTS: a join makes a row for every match, and DISTINCT pays to undo it.',
  };
}, { day: 5 });

add(8, 'count-exists', ['faster'], (r, D) => {
  const P = parents(r, D, r.int(4, 5));
  const C = children(r, D, P, P.rows.map((_, i) => (i === 0 ? 0 : r.int(1, 3))), { distinctAmounts: true });
  const [p, c] = [D.P, D.C];
  const sorted = valuesOf(C, c.amount).sort((a, b) => a - b);
  const k = sorted[Math.floor(sorted.length / 3)];
  const sub = (first, end) => [`SELECT ${p.alias}.${p.name}`, `FROM ${p.table} AS ${p.alias}`, first, `  SELECT ${first.includes('EXISTS') ? '1' : 'COUNT(*)'}`, `  FROM ${c.table} AS ${c.alias}`,
    `  WHERE ${c.alias}.${p.id} = ${p.alias}.${p.id}`, `    AND ${c.alias}.${c.amount} > ${k}`, end];
  return {
    tables: [P, C], indexes: [{ table: c.table, columns: [p.id] }],
    variants: [
      { lines: sub('WHERE EXISTS (', ')'), why: `stops at the first matching ${c.one}` },
      { lines: sub('WHERE (', ') > 0'), why: `counts every matching ${c.one}, only to ask whether the count is above 0` },
      { lines: sub('WHERE (', ') >= 1'), why: `counts every matching ${c.one}, only to ask whether the count is at least 1` },
    ],
    moral: '"Is there at least one?" is EXISTS: it stops at the first match, where COUNT(*) counts them all.',
  };
}, { day: 6 });

// ===== Sunday capstone: a query in steps (WITH), with one trap from the week

add(7, 'steps-inner', ['count', 'rows', 'judge'], (r, D, opts = {}) => {
  const { P, C } = joinBase(r, D, { childless: r.int(1, 2) });
  const [p, c] = [D.P, D.C];
  const total = `total_${c.amount}`;
  const right = ['WITH totals AS (', `  SELECT ${p.id},`, `         SUM(${c.amount}) AS ${total}`, `  FROM ${c.table}`, `  GROUP BY ${p.id}`, ')',
    `SELECT ${p.alias}.${p.name}, t.${total}`, `FROM ${p.table} AS ${p.alias}`, 'LEFT JOIN totals AS t', `  ON t.${p.id} = ${p.alias}.${p.id}`];
  const wrong = swap(right, 8, 'JOIN totals AS t');
  const ok = opts.right;
  return {
    tables: [P, C], query: ok ? right : wrong, right,
    request: `Asked: every ${p.one}, with their total ${c.amount.replace(/_/g, ' ')}; a ${p.one} with no ${c.many} is listed with an empty total.`,
    point: `The second step uses an inner JOIN, so the ${p.many} with no ${c.many} (and so no row in totals) drop out. LEFT JOIN keeps them.`,
    mutations: [
      ...(ok ? [{ name: 'INNER', lines: wrong, why: `with an inner JOIN, which drops the ${p.many} with none` }] : [{ name: 'LEFT', lines: right, why: 'with LEFT JOIN, as asked' }]),
      { name: 'COUNT', lines: swap(ok ? right : wrong, 2, `         COUNT(*) AS ${total}`), why: 'with COUNT(*) in place of SUM' },
      { name: 'self-match', lines: swap(ok ? right : wrong, 9, `  ON t.${p.id} = t.${p.id}`), why: 'with the join condition comparing a column to itself' },
    ],
    moral: 'Read every step: a query in steps is only as right as its weakest join.',
  };
});

add(7, 'steps-null', ['count', 'rows', 'judge'], (r, D, opts = {}) => {
  const P = parents(r, D, r.int(3, 4));
  const C = children(r, D, P, P.rows.map(() => r.int(1, 3)), { nullable: true, nullCount: r.int(2, 3) });
  const [p, c] = [D.P, D.C];
  const N = c.nullable;
  const total = `total_${c.amount}`;
  const right = ['WITH plain AS (', `  SELECT ${p.id}, ${c.amount}`, `  FROM ${c.table}`, `  WHERE ${N} IS NULL`, ')',
    `SELECT ${p.id},`, `       SUM(${c.amount}) AS ${total}`, 'FROM plain', `GROUP BY ${p.id}`];
  const wrong = swap(right, 3, `  WHERE ${N} = NULL`);
  const ok = opts.right;
  return {
    tables: [P, C], query: ok ? right : wrong, right,
    request: `Asked: for each ${p.one}, the total ${c.amount.replace(/_/g, ' ')} of their ${c.many} with no ${N.replace(/_/g, ' ')}.`,
    point: `The first step tests ${N} = NULL, which is never true, so the step keeps no rows and the answer is empty. IS NULL finds the missing values.`,
    mutations: [
      ...(ok ? [{ name: '= NULL', lines: wrong, why: 'with = NULL, which keeps nothing' }] : [{ name: 'IS NULL', lines: right, why: 'with IS NULL, as asked' }]),
      { name: 'IS NOT NULL', lines: swap(right, 3, `  WHERE ${N} IS NOT NULL`), why: `with IS NOT NULL: the ${c.many} that do have one` },
      { name: 'no filter', lines: drop(right, 3), why: `without the filter: every ${c.one}` },
    ],
    moral: 'A NULL trap in an early step empties every step after it.',
  };
});

add(7, 'steps-fan-out', ['rows', 'judge'], (r, D, opts = {}) => {
  const { P, C, O } = fanBase(r, D);
  const [p, c, o] = [D.P, D.C, D.O];
  const cn = c.many.replace(/ /g, '_');
  const right = ['WITH activity AS (', `  SELECT ${p.alias}.${p.name}, ${c.alias}.${c.id}, ${o.alias}.${o.id}`, `  FROM ${p.table} AS ${p.alias}`, `  JOIN ${c.table} AS ${c.alias}`,
    `    ON ${c.alias}.${p.id} = ${p.alias}.${p.id}`, `  JOIN ${o.table} AS ${o.alias}`, `    ON ${o.alias}.${p.id} = ${p.alias}.${p.id}`, ')',
    `SELECT ${p.name},`, `       COUNT(DISTINCT ${c.id}) AS ${cn}`, 'FROM activity', `GROUP BY ${p.name}`];
  const wrong = swap(right, 9, `       COUNT(${c.id}) AS ${cn}`);
  const ok = opts.right;
  return {
    tables: [P, C, O], query: ok ? right : wrong, right,
    request: `Asked: for each ${p.one} with both ${c.many} and ${o.many}, how many ${c.many} they have.`,
    point: `The first step pairs every ${c.one} with every ${o.one} of the same ${p.one}, so each ${c.one} appears once per ${o.one}. Counting it plainly counts the repeats; COUNT(DISTINCT …) counts each once.`,
    mutations: [
      ...(ok ? [{ name: 'plain', lines: wrong, why: 'without DISTINCT, which counts the repeats' }] : [{ name: 'DISTINCT', lines: right, why: 'with DISTINCT, as asked' }]),
      { name: 'COUNT other', lines: swap(right, 9, `       COUNT(DISTINCT ${o.id}) AS ${cn}`), why: `counting the ${o.many} instead` },
      { name: 'COUNT(*)', lines: swap(right, 9, `       COUNT(*) AS ${cn}`), why: 'with COUNT(*), which counts the joined rows' },
    ],
    moral: 'When a step joins two lists to one row, count with DISTINCT or you count the pairs.',
  };
});

add(7, 'steps-boundary', ['count', 'rows', 'judge'], (r, D, opts = {}) => {
  const P = parents(r, D, r.int(4, 5));
  const C = children(r, D, P, P.rows.map(() => r.int(1, 3)));
  const [p, c] = [D.P, D.C];
  const totals = P.rows.map((pr) => C.rows.filter((x) => x[1] === pr[0]).reduce((s, x) => s + x[3], 0)).filter((t) => t > 0).sort((a, b) => a - b);
  const K = totals[Math.floor(totals.length / 2)];
  const total = `total_${c.amount}`;
  const right = ['WITH totals AS (', `  SELECT ${p.id},`, `         SUM(${c.amount}) AS ${total}`, `  FROM ${c.table}`, `  GROUP BY ${p.id}`, ')',
    `SELECT ${p.alias}.${p.name}, t.${total}`, `FROM ${p.table} AS ${p.alias}`, 'JOIN totals AS t', `  ON t.${p.id} = ${p.alias}.${p.id}`, `WHERE t.${total} >= ${K}`];
  const wrong = swap(right, 10, `WHERE t.${total} > ${K}`);
  const ok = opts.right;
  return {
    tables: [P, C], query: ok ? right : wrong, right,
    request: `Asked: the ${p.many} whose ${c.many} add up to at least ${K} ${c.unit}, with their totals.`,
    point: `"At least ${K}" includes ${K} itself, but > ${K} leaves out a total of exactly ${K}. It needs >=.`,
    mutations: [
      ...(ok ? [{ name: '>', lines: wrong, why: `with >, which leaves out a total of exactly ${K}` }] : [{ name: '>=', lines: right, why: 'with >=, as asked' }]),
      { name: 'row filter', lines: [...right.slice(0, 3), `  FROM ${c.table}`, `  WHERE ${c.amount} >= ${K}`, ...right.slice(4, 10)], why: `filtering single ${c.many} in the first step instead of the totals` },
      { name: '<', lines: swap(right, 10, `WHERE t.${total} < ${K}`), why: 'with the comparison turned around' },
    ],
    moral: '"At least" means >=: check the boundary in the last step too.',
  };
});

module.exports = { DOMAINS, TEMPLATES: T, NAMES };
