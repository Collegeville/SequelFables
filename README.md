# SequelFables

Read the query, predict the rows. A daily SQL puzzle: one small invented database, one query, and two or three questions about what it really returns. Part of the Fables family, built on [FablesCore](https://github.com/Collegeville/FablesCore).

AI writes SQL quickly, and much of it is almost right. SequelFables keeps the skill of reading a query and knowing which rows come back, how many, and whether it answers the question that was asked. The traps are the classic ones: a join that quietly duplicates rows, NULLs dropping out of a filter, a GROUP BY that counts the wrong thing.

**The name:** SEQUEL was SQL's original name at IBM in the 1970s, before a trademark clash shortened it. It also hints that every day is the next instalment.

> **Spoiler notice:** the puzzles and their answers are open content, and you're welcome to browse them. Reading ahead will spoil your own fun, so play first: [play SequelFables](https://collegeville.github.io/SequelFables/).

> **Grading:** because every answer is public, use puzzle results for grading with caution.

## How it plays

Each day shows one to three small tables (every row, with missing values as a gray `NULL`) and one query, with two or three linked questions answered in turn (the core's a, b, c parts). Parts b and c say above the data whether their tables are the ones in the part before ("Same tables as part a."), and if not, which ones changed. Every answer is a tap, with two tries each, and every puzzle ends with a one-line moral.

| Question | Asks |
| --- | --- |
| How many rows? | Pick the number of rows the query returns. |
| Which rows? | Pick its result from three or four small tables. The question says whether order matters. |
| Tap the line | Given what the query was *meant* to do, in plain words, tap the line that keeps it from doing that. |
| Which query? | Given a question in plain words, pick the query that answers it from three or four that look alike. |
| Which query made this? | Given a result, pick the query that returned it from three or four that look alike: reading data someone else's SQL produced and working back to the query. |
| Tap the slow line | Performance: the query returns the right rows, with the indexes listed. Tap the line that makes the database do more work than it needs to. |
| Which does less work? | Performance: three or four queries return the same rows. Pick the one that does the least work. |
| Does it answer? | An AI assistant wrote a query for a request: tap the line that is off, or "It answers the request" (Saturday and the capstone; about one in five is right as written). |

## The weekly ramp

| Day | Theme | Typical traps |
| --- | --- | --- |
| Monday | One table: SELECT, WHERE, ORDER BY, LIMIT | `>` or `>=`, ORDER BY direction, LIMIT after sorting |
| Tuesday | Conditions | AND before OR, BETWEEN's ends, LIKE patterns, IN, DISTINCT |
| Wednesday | NULLs | `= NULL` or `IS NULL`, `<>` dropping NULLs, `NOT IN` with a NULL, `COUNT(*)` or `COUNT(col)`, AVG skipping NULLs |
| Thursday | Joins | INNER or LEFT JOIN, rows that vanish, a WHERE on the right table undoing a LEFT JOIN, a join condition that is always true |
| Friday | Grouping | WHERE or HAVING, COUNT(*) after a LEFT JOIN, counts and sums inflated by a second join |
| Saturday | Subqueries and windows | correlated subqueries, EXISTS, the top row per group with ROW_NUMBER, ties with RANK; from 2026-12-07, LAG and LEAD: a window ordered by the value instead of by time, the NULL on each group's first row, and a WHERE that runs before the window |
| Sunday capstone | A query in steps (WITH) | one hidden trap from the week, in a query that looks reasonable |

## Nothing is asserted: every result is computed

`tools/scenarios.js` holds the templates: each draws a small database from one of six invented datasets (a bakery's orders, library loans, bike rentals, class enrollments, a tool lending shelf, a community garden) and writes the query, what it was meant to do, and the plausible mistakes. `tools/build-bank.js` runs every query, right and wrong, through `tools/run_sql.py`, and nothing in an answer or explanation is worked out by hand:

- **Two engines:** every query runs in **SQLite** (Python's `sqlite3`) and in **DuckDB**, and a result is used only when both agree. This keeps the puzzles to standard SQL that behaves the same in common databases. It catches real differences: `7 / 2` is 3 in SQLite and 3.5 in DuckDB, and SQLite's LIKE ignores case while DuckDB's doesn't.
- **Wrong answers come from real wrong queries:** each wrong count or result table is the actual output of a mistaken query (INNER for LEFT, `=` for `IS`, a dropped parenthesis, a join condition comparing a column with itself, WHERE for HAVING). The bank keeps the name of each mistake and the query itself, so explanations can say "this is what you'd get if…" and the tests can run it again.
- **Every choice is different:** no two results, counts or queries in a question are the same, and none equals the right one.
- **Which query made this?** The answer is the only choice that returns the result shown, in both engines. It opens a day only in place of a "how many" or "which rows" question (its result would answer those), on days that go on to tap a line. Its choices then leave out every mistake that shows the fixed line, or differs only on the culprit line, so nothing gives the fix away. From Monday 2026-12-07 it opens Friday's `count-star-left` and Saturday's `top-per-group` and `lag-order` days; the other templates' mistakes are mostly the fix itself.
- **Tap-the-line answers are checked:** fixing the tapped line gives what was meant, and no other line's fix does. For every other line the builder tries the usual small changes (each comparison flipped, AND for OR, LEFT JOIN for JOIN, IS NULL, DISTINCT, a column pointed at another table, the line deleted), and runs each one.
- **Order:** results are compared as unordered sets of rows unless the query ends with ORDER BY. A sorted query is used only when its sort key has no ties (checked on the result before LIMIT), so its order is fully determined.

Each explanation quotes what was run, for example "Run: as written it returns 2 rows; with the fix, 4 rows."

## Performance: checked in SQLite, and said so

From Monday 2026-12-07, two days a week end with a performance question on the day's dataset, on a theme the day fits (even weeks Monday and Saturday, odd weeks Tuesday and Saturday, on days with at most two questions of their own); Unlimited has them as their own level, Bonus (shown as "Performance · Bonus"). Skills in Stats tracks them as their own concept.

| Day | Template | Lesson |
| --- | --- | --- |
| Monday | `math-on-column` | `quantity - 5 > 0` hides the column from its index; `quantity > 5` searches it |
| Tuesday | `union-all` | UNION pays to remove duplicates there can't be; UNION ALL skips the work (tap the slow line only) |
| Saturday | `count-exists` | `(SELECT COUNT(*) …) > 0` counts every match; EXISTS stops at the first |

Speed isn't a result two engines can agree on, so these claims are checked differently, and the game says how:

- **Same rows, in both engines:** every query compared returns the same rows in SQLite and DuckDB, with the indexes listed (created in both).
- **Less work, in SQLite:** the query said to do less work runs at most 85% of the other's virtual-machine steps (counted by a progress handler), and for "tap the slow line" SQLite's plan for the slow query shows the step the explanation names (a full SCAN, a temporary B-tree for UNION) and the fix's plan doesn't. No other line's usual change keeps the rows and speeds it up. DuckDB uses its indexes only for point lookups, so it can't back these claims.
- **Words, not numbers:** explanations say what SQLite does ("reads every row", "stops at the first match"), never step counts or plan text, which change between SQLite versions. The tests check them again on CI's older SQLite.
- **What CI ruled out (2026-12-05):** DISTINCT over a join against EXISTS passed on the SQLite the bank was built with (3.54) but not on CI's (3.45): there DISTINCT took 71 steps to EXISTS's 65. Its plans differed only in a word, a sign the claim was SQLite's choice, not the query's, so it was dropped, as were "which does less work?" for UNION: on tables this small, a full scan (TRIM, LIKE) costs about what two index lookups do. The bar for the claims kept was then set from evidence: the Test workflow runs `tools/perf-margins.js` on CI's SQLite before the tests, and every comparison asked does at least 1.22 times the work on 3.45 (EXISTS against COUNT(*) is the closest: 3.45 runs both as correlated subqueries, but EXISTS stops at the first match) and 1.81 times on 3.54. Run it after any change to a performance template, here and on a branch push, before it reaches main.
- **What the spike ruled out:** a correlated subquery per row is folklore-slow, but in SQLite with an index it did about half the work of the GROUP BY join it was meant to lose to. Patterns like that, where the answer depends on the database, aren't asked.

## Clarity rules

Enforced by the builder and the tests (from ScaleFables issues #5 and #24):

- **The data is always shown:** every table the query reads and every row (at most eight), with NULL shown as a gray NULL, never as an empty cell.
- **The intent is stated** in plain words for any question about whether a query is right ("Meant: every customer, with how many orders each has placed, including customers with none").
- **Order is stated:** a "which rows" question says whether order matters.
- **No undefined terms:** column names are readable (`customer_name`, not `cn`), and every column whose meaning isn't obvious has a one-line note (quantity, late_fee, rating and so on).
- **Keywords in capitals, one clause per line,** so "tap the line" is unambiguous.

## The bank

`node tools/build-bank.js` (about 10 seconds) writes `puzzles/bank.js`: daily puzzles from launch day through 13 full weeks (94 days, through 2027-03-07), and 178 Unlimited questions: 15 for each day of the week, then 5 "Which query made this?" for each day, then 6 for each Saturday LAG/LEAD template, then 20 Performance (5 per template and question type), all added after the first edition so its numbers stay as they were. Templates added after launch carry a `since` week and join the daily rotation then, so a published day keeps its template. The spec asked for four weeks and about 60; the extra matches the family's standards (13 weeks of runway and at least 100 Unlimited puzzles), and costs nothing since every puzzle is generated and checked. The game launched on Friday 2026-12-04, so its first week is that Friday, Saturday and the Sunday capstone; full weeks follow from Monday 2026-12-07.

Puzzle versions go up only when a puzzle's content changes, and `test/fixtures/bank-v1.json` pins every published puzzle: the daily puzzles played so far (re-pinned to 2026-12-04 and 05 when "Which query made this?" changed days not yet published) and the first edition's 105 Unlimited puzzles, so later additions can never change a published puzzle. Unlimited has a level picker from Monday to the Sunday capstone, and Skills in Stats tracks each theme.

The builder needs DuckDB for Python once: `python3 -m pip install duckdb`.

## Preview

In GitHub Desktop, choose **Repository > Show in Finder** and double-click `index.html`. Add `?date=2026-12-07` to the address for a Monday, `?date=2026-12-10` for a Thursday (joins), or `?date=2026-12-13` for a Sunday capstone.

## Publishing and FablesCore

As for ScaleFables: `.github/workflows/publish.yml` installs DuckDB, tests, builds `dist/` with only daily puzzles through today, and deploys to GitHub Pages every day and on every push to `main` (one-time setup: **Settings > Pages**, source **GitHub Actions**). The `fables-core` folder is FablesCore, kept current by the **Update FablesCore** workflow (one-time setup: **Settings > Actions > General**, allow Actions to create pull requests).

## Tests

`npm test` (Node 20 or later, python3 and DuckDB): the runner keeps only results both engines agree on and refuses a sort with ties; the committed bank is what the builder makes; the published puzzles are unchanged; the bank passes the core checks with the weekly ramp; every answer and every wrong choice is run again in both engines and matches; every tap-the-line answer is the only line whose fix works; every performance claim (the same rows in both engines, clearly less work in SQLite, no other line's change does it) and where performance questions fall; the clarity rules above; and the published site holds only puzzles through today.

## Icon

Two options, both in the family style:

- **A, in use (`icon.json`):** a small table, three rows under a header, with one row in amber.
- **B (`tools/icon-option-b/`):** four rows go in, and an arrow points to the one amber row that comes out.

To switch to B, copy `tools/icon-option-b/icon.json` over `icon.json`, change `"out"` back to `"icons"`, and run `npm run icon`.

## Phases

- **Phase 1 (this version):** the seven daily themes, 13 weeks of daily puzzles after launch week, and 178 Unlimited questions: the first edition's 105, and the "Which query made this?", LAG/LEAD and performance questions added since.
- **Phase 2 (later, as pools):** writing queries (pick the missing clause), INSERT, UPDATE and DELETE with a forgotten WHERE, transactions, indexes and "why is this query slow", and dialect differences called out explicitly.

## License

Code is under the [MIT License](LICENSE). Puzzles, documents and other content are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see [LICENSE-CONTENT](LICENSE-CONTENT). The footer of every page says which covers what: "© 2026 Michael A. Heroux. Code under MIT, content under CC BY 4.0."

## Image policy

No photos or likenesses of any real person, living or dead, appear in this repo or on anything built from it. All images are created together with Claude, so Michael A. Heroux owns them and they are licensed CC BY 4.0. The only exception is Michael himself: his standard professional portrait and an occasional informal photo. Any other exception needs Michael's explicit approval for that specific case. Future contributors, including AI coding sessions, must follow this policy. The datasets use invented first names only, and no real companies or people.
