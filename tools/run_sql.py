#!/usr/bin/env python3
"""Runs SQL in two engines, SQLite and DuckDB, and reports whether they agree.

Reads a JSON list of small databases on stdin, each with the queries to run against it:
  [{"tables": [{"name", "columns": [{"name", "type"}], "rows": [[...]]}],
    "queries": [{"key", "sql", "ordered": false, "compare": "rows" | "count"}]}, ...]
and writes {key: {"ok", "columns", "rows", "error"}} to stdout. Each database is created once in
each engine, and every query runs against both.

Column types are "int", "text" or "real". A query's result is kept only when both engines run it
and return the same columns and the same rows: in order when it is "ordered" (the query has ORDER
BY), otherwise as an unordered multiset. "compare": "count" checks only the columns and the number
of rows, for a query whose rows depend on how an engine breaks a tie (ROW_NUMBER over equal values).
Numbers compare by value (4 == 4.0), rounded to 9 places. The rows reported are SQLite's.
"""
import json
import sqlite3
import sys

try:
    import duckdb
except ImportError:  # pragma: no cover
    sys.stderr.write("SequelFables needs DuckDB for Python: python3 -m pip install duckdb\n")
    sys.exit(2)

TYPES = {"int": ("INTEGER", "INTEGER"), "text": ("TEXT", "VARCHAR"), "real": ("REAL", "DOUBLE")}


def create(conn, tables, engine):
    for t in tables:
        cols = ", ".join(f'{c["name"]} {TYPES[c["type"]][0 if engine == "sqlite" else 1]}' for c in t["columns"])
        conn.execute(f'CREATE TABLE {t["name"]} ({cols})')
        if t["rows"]:
            marks = ", ".join("?" for _ in t["columns"])
            conn.executemany(f'INSERT INTO {t["name"]} VALUES ({marks})', [tuple(r) for r in t["rows"]])


def plain(v):
    """A value as JSON can carry it: int, float, str or None."""
    if v is None or isinstance(v, (str, bool)):
        return v
    if isinstance(v, int):
        return v
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    return f


def connect(engine, tables):
    conn = sqlite3.connect(":memory:") if engine == "sqlite" else duckdb.connect(":memory:")
    create(conn, tables, engine)
    return conn


def run(conn, sql):
    cur = conn.execute(sql)
    columns = [d[0].lower() for d in cur.description]
    rows = [[plain(v) for v in r] for r in cur.fetchall()]
    return {"columns": columns, "rows": rows}


def key_of(v):
    if v is None:
        return (0, 0, "")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return (1, round(float(v), 9), "")
    return (2, 0, str(v))


def same(a, b, ordered, compare="rows"):
    if a["columns"] != b["columns"] or len(a["rows"]) != len(b["rows"]):
        return False
    if compare == "count":
        return True
    ka = [tuple(key_of(v) for v in r) for r in a["rows"]]
    kb = [tuple(key_of(v) for v in r) for r in b["rows"]]
    return ka == kb if ordered else sorted(ka) == sorted(kb)


def main():
    out = {}
    for db in json.load(sys.stdin):
        conns = {e: connect(e, db["tables"]) for e in ("sqlite", "duckdb")}
        for q in db["queries"]:
            res = {}
            for engine, conn in conns.items():
                try:
                    res[engine] = run(conn, q["sql"])
                except Exception as e:  # a query that fails in either engine is reported, not kept
                    res[engine] = {"error": f"{engine}: {e}".splitlines()[0]}
            a, b = res["sqlite"], res["duckdb"]
            if "error" in a or "error" in b:
                out[q["key"]] = {"ok": False, "error": a.get("error") or b.get("error")}
                continue
            agree = same(a, b, q.get("ordered", False), q.get("compare", "rows"))
            out[q["key"]] = {"ok": agree, "columns": a["columns"], "rows": a["rows"],
                             **({} if agree else {"error": "SQLite and DuckDB disagree", "duckdb": b["rows"]})}
        for conn in conns.values():
            conn.close()
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
