// SequelFables: read the query, predict the rows. Built on FablesCore: this file supplies the
// settings, the drawing of each question (the data, the query, the result tables) and the checker.
// Every result in the bank was computed by running the query in SQLite and DuckDB
// (tools/build-bank.js); nothing here works anything out.

(function () {
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  // The kinds answered by tapping a line of the query.
  const TAPPABLE = new Set(['line', 'judge', 'slow-line']);

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'onclick') node.addEventListener('click', v);
      else if (k === 'disabled') node.disabled = true;
      else node.setAttribute(k, v);
    }
    for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c);
    return node;
  }

  // ---------- SQL, lightly highlighted: keywords, strings, numbers and NULL

  const KEYWORDS = new Set(['SELECT', 'DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'AS', 'ON', 'JOIN', 'LEFT', 'INNER', 'GROUP', 'BY', 'HAVING',
    'ORDER', 'ASC', 'DESC', 'LIMIT', 'BETWEEN', 'LIKE', 'EXISTS', 'WITH', 'OVER', 'PARTITION', 'COUNT', 'SUM', 'AVG', 'ROUND', 'COALESCE', 'RANK', 'DENSE_RANK', 'ROW_NUMBER', 'LAG', 'LEAD', 'MAX', 'MIN', 'UNION', 'ALL', 'TRIM', 'LOWER']);
  function sqlLine(text) {
    const out = [];
    const re = /('[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([^'A-Za-z0-9_]+)/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[1]) out.push(el('span', { class: 'sq-str' }, m[1]));
      else if (m[2]) out.push(el('span', { class: 'sq-num' }, m[2]));
      else if (m[3] && KEYWORDS.has(m[3])) out.push(el('span', { class: m[3] === 'NULL' ? 'sq-kw sq-nullkw' : 'sq-kw' }, m[3]));
      else out.push(m[0]);
    }
    return out;
  }

  function queryBlock(lines, { play = null, puzzle = null, highlight = null } = {}) {
    if (play) {
      // Tap the line: every line is a button, numbered.
      return el('ol', { class: 'cf-lines sq-query', 'aria-label': 'The query, one button per line' }, lines.map((text, i) => {
        const tried = play.answers.includes(i);
        const reveal = play.done && i === puzzle.answer;
        return el('li', {}, el('button', {
          type: 'button',
          class: `cf-line${reveal ? ' is-answer' : tried ? ' tried' : ''}`,
          disabled: play.done || tried,
          'aria-label': `Line ${i + 1}: ${text.trim()}${reveal ? ', the answer' : tried ? ', already tried' : ''}`,
          onclick: () => play.submit(i),
        }, sqlLine(text)));
      }));
    }
    return el('ol', { class: 'cf-lines static sq-query', 'aria-label': 'The query', tabindex: '0' },
      lines.map((text, i) => el('li', {}, el('span', { class: `cf-line${i === highlight ? ' sq-hl' : ''}` }, sqlLine(text)))));
  }

  // ---------- tables: every row shown, and NULL as a gray NULL, never an empty cell

  const cell = (v) => (v === null ? el('span', { class: 'sq-null' }, 'NULL') : typeof v === 'number' && !Number.isInteger(v) ? String(Math.round(v * 100) / 100) : String(v));
  const said = (v) => (v === null ? 'NULL' : String(v));

  function dataTable({ name, columns, rows }, { caption = name, small = false } = {}) {
    return el('div', { class: `sq-table-wrap${small ? ' small' : ''}`, tabindex: '0', role: 'region', 'aria-label': caption || 'Result' },
      el('table', { class: 'sq-table' },
        caption && el('caption', {}, caption),
        // A long column name may break after an underscore on a narrow screen.
        el('thead', {}, el('tr', {}, columns.map((c) => el('th', { scope: 'col' }, c.split('_').flatMap((w, i) => (i ? ['_', el('wbr'), w] : [w])))))),
        el('tbody', {}, rows.length
          ? rows.map((r) => el('tr', {}, r.map((v) => el('td', { class: typeof v === 'number' ? 'num' : null }, cell(v)))))
          : el('tr', {}, el('td', { class: 'sq-empty', colspan: String(columns.length) }, 'no rows')))));
  }

  function contextFor(puzzle, play) {
    const c = puzzle.context;
    const parts = [el('div', { class: 'sq-data' }, c.tables.map((t) => dataTable(t)))];
    // Parts b and c: whether the tables are the ones in the part before (issue #3).
    if (c.sameAs) parts.unshift(el('p', { class: 'sq-same' }, c.sameAs));
    if (c.notes?.length) parts.push(el('ul', { class: 'sq-notes' }, c.notes.map((n) => el('li', {}, n))));
    // Performance questions: the indexes that exist, part of the data.
    if (c.indexes?.length) parts.push(el('p', { class: 'sq-indexes' }, el('strong', {}, c.indexes.length === 1 ? 'Index: ' : 'Indexes: '), c.indexes.map((ix, i) => [i ? ', ' : '', el('code', {}, ix)])));
    if (c.intent) parts.push(el('p', { class: 'sq-intent' }, c.intent));
    // Which query made this? The result is shown, and the queries are the choices.
    if (c.result) parts.push(el('div', { class: 'sq-data sq-result' }, dataTable({ name: 'Result', ...c.result })));
    if (c.query) {
      const tappable = TAPPABLE.has(puzzle.kind);
      parts.push(queryBlock(c.query, tappable ? { play, puzzle } : { highlight: c.highlight ?? null }));
      if (c.highlight != null) parts.push(el('p', { class: 'sq-fixnote' }, `Line ${c.highlight + 1} is the fix.`));
    }
    return parts;
  }

  // ---------- choices

  function option(i, puzzle, play, content, label, extra = '') {
    const tried = play.answers.includes(i);
    const reveal = play.done && i === puzzle.answer;
    return el('li', {}, el('button', {
      type: 'button',
      class: `cf-option sq-option${extra}${reveal ? ' is-answer' : tried ? ' tried' : ''}`,
      disabled: play.done || tried,
      'aria-label': `${label}${reveal ? ', the answer' : tried ? ', already tried' : ''}`,
      onclick: () => play.submit(i),
    }, content));
  }

  const resultWords = (ch) => (ch.rows.length
    ? `${ch.rows.length} ${ch.rows.length === 1 ? 'row' : 'rows'}: ${ch.rows.map((r) => r.map(said).join(', ')).join('; ')}`
    : 'no rows');

  function choicesFor(puzzle, play) {
    const k = puzzle.kind;
    if (k === 'line' || k === 'slow-line') return [];
    if (k === 'judge') {
      const tried = play.answers.includes(-1);
      const reveal = play.done && puzzle.answer === -1;
      return [el('button', {
        type: 'button',
        class: `fables-button secondary sq-fine${reveal ? ' is-answer' : tried ? ' tried' : ''}`,
        disabled: play.done || tried,
        onclick: () => play.submit(-1),
      }, puzzle.choices[0].label)];
    }
    if (k === 'count') {
      return [el('ul', { class: 'cf-options sq-counts', 'aria-label': 'Choices' },
        puzzle.choices.map((ch, i) => option(i, puzzle, play, el('span', { class: 'sq-count' }, ch.label), `${ch.label} ${ch.label === '1' ? 'row' : 'rows'}`)))];
    }
    if (k === 'rows') {
      return [el('ul', { class: 'cf-options sq-results', 'aria-label': 'Choices' },
        puzzle.choices.map((ch, i) => option(i, puzzle, play,
          [el('span', { class: 'cf-letter' }, LETTERS[i]), dataTable(ch, { caption: null, small: true })],
          `Result ${LETTERS[i]}, ${resultWords(ch)}`)))];
    }
    if (k === 'pick' || k === 'source' || k === 'faster') {
      return [el('ul', { class: 'cf-options sq-picks', 'aria-label': 'Choices' },
        puzzle.choices.map((ch, i) => option(i, puzzle, play,
          [el('span', { class: 'cf-letter' }, LETTERS[i]), el('pre', { class: 'sq-choice-query' }, ch.lines.map((l, j) => [j ? '\n' : '', ...sqlLine(l)]))],
          `Query ${LETTERS[i]}: ${ch.lines.map((l) => l.trim()).join(' ')}`)))];
    }
    return [];
  }

  function fixNote(puzzle, play) {
    if (!play.done || !puzzle.fix) return null;
    return el('p', { class: 'cf-fix' }, `Fix: line ${puzzle.fix.line + 1} becomes `, el('code', {}, puzzle.fix.text.trim()));
  }

  Fables.start({
    game: {
      id: 'sequelfables',
      name: 'SequelFables',
      tagline: 'Read the query, predict the rows',
      icon: 'icons/icon.svg',
      color: '#0369a1',
      colorDark: '#7dd3fc',
      year: 2026,
      maxAttempts: 2,
      url: 'https://collegeville.github.io/SequelFables/',
      feedbackUrl: 'https://github.com/Collegeville/SequelFables/issues/new?title=Puzzle%20{id}%20({serial})', // problem reports, from every puzzle
      version: window.SEQUELFABLES_BANK.version, // stamped by the publish; none when opened from disk
      levelLabels: { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday capstone', 8: 'Bonus' },
      conceptLabels: {
        basics: 'SELECT, WHERE, ORDER BY',
        conditions: 'Conditions',
        nulls: 'NULLs',
        joins: 'Joins',
        grouping: 'Grouping',
        subqueries: 'Subqueries and windows',
        capstone: 'Queries in steps',
        performance: 'Performance',
      },
      help: `
        <h2>How to play</h2>
        <p>Each day brings one small database (every table and every row is shown) and one query, with two or three questions about it, answered in turn:</p>
        <ul>
          <li><strong>How many rows?</strong> Pick the number of rows the query returns.</li>
          <li><strong>Which rows?</strong> Pick the result it returns. The question says whether order matters.</li>
          <li><strong>Tap the line:</strong> you're told what the query was meant to do. Tap the line that keeps it from doing that.</li>
          <li><strong>Which query?</strong> Pick the query that answers a question in plain words.</li>
          <li><strong>Which query made this?</strong> You see a result: pick the query that returned it.</li>
          <li><strong>Does it answer?</strong> An AI assistant wrote a query for a request. Tap the line that is off, or tap <em>It answers the request</em>.</li>
        </ul>
        <p>Some days end with a performance question. The rows are already right; the question is how much work it takes to get them, with the indexes listed:</p>
        <ul>
          <li><strong>Tap the slow line:</strong> tap the line that makes the database do more work than it needs to.</li>
          <li><strong>Which does less work?</strong> Every query returns the same rows. Pick the one that does the least work.</li>
        </ul>
        <p>Performance claims are checked in SQLite: the queries are run, and the one said to do less work runs clearly fewer steps, with the plan the explanation describes. Other databases plan in their own ways, so these are habits that usually pay, not laws.</p>
        <p>Every answer is a tap, and you get two tries. <span class="sq-null">NULL</span> marks a missing value.</p>
        <p>The queries are standard SQL. Every result, right and wrong, was computed by running the query in two databases, SQLite and DuckDB, which had to agree. Each wrong choice is what a real mistaken query returns.</p>
        <p>The week climbs: Monday is one table with SELECT, WHERE, ORDER BY and LIMIT; Tuesday adds conditions; Wednesday NULLs; Thursday joins; Friday grouping; Saturday subqueries and window functions. Sunday's capstone is a query in steps (WITH) with one trap from the week.</p>
        <p>The puzzles and their answers are open content, and you're welcome to browse them; reading ahead will spoil your own fun. Because the answers are public, use puzzle results for grading with caution.</p>`,
      about: `
        <h2>Why these puzzles</h2>
        <p>SequelFables is a daily puzzle about reading SQL: which rows a query really returns, how many, and whether it answers the question that was asked. SEQUEL was SQL's first name, at IBM in the 1970s.</p>
        <h2>Why now</h2>
        <p>AI writes SQL quickly, and much of it is almost right. A join that quietly duplicates rows, a NULL that drops out of a filter, or a count of the wrong thing all run without an error and return a believable answer. Someone still has to read the query and know what it does.</p>
        <p>A query that runs is not a query that's right.</p>
        <h2>What you'll learn</h2>
        <ol>
          <li><strong>Filters and boundaries:</strong> &gt; or &gt;=, BETWEEN's ends, AND before OR, and LIMIT after sorting.</li>
          <li><strong>NULLs:</strong> why = NULL is never true, what COUNT and AVG skip, and how NOT IN goes wrong.</li>
          <li><strong>Joins:</strong> rows that vanish, rows that multiply, and a WHERE that undoes a LEFT JOIN.</li>
          <li><strong>Grouping:</strong> WHERE or HAVING, and totals inflated by a join.</li>
          <li><strong>Performance:</strong> keeping a column bare so an index can help, UNION ALL when there are no duplicates to remove, and EXISTS for "at least one".</li>
          <li><strong>Subqueries and windows:</strong> correlation, the top row per group, ties, and looking back or ahead with LAG and LEAD.</li>
        </ol>`,
    },

    bank: window.SEQUELFABLES_BANK,
    // Skills in Stats: each question's theme (the day's), named as in Unlimited.
    conceptOf: (p, day) => p.concept ?? day?.concepts?.[0] ?? null,

    render(puzzle, area, play) {
      area.append(...contextFor(puzzle, play), el('p', { class: 'sq-prompt' }, puzzle.prompt), ...choicesFor(puzzle, play), ...[fixNote(puzzle, play)].filter(Boolean));
    },

    check(puzzle, answer) {
      if (answer === puzzle.answer) return { correct: true, mark: 'hit' };
      // Tapping the line next to the culprit is close.
      const lines = TAPPABLE.has(puzzle.kind);
      return { correct: false, mark: lines && answer >= 0 && puzzle.answer >= 0 && Math.abs(answer - puzzle.answer) === 1 ? 'near' : 'miss' };
    },
  });
})();
