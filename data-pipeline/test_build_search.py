import json
import random
import string

import build_search as bs


def entry(name, recs, h=None, f=None, b=None):
    e = {"n": name, "r": recs}
    if h:
        e["h"] = h
    if f:
        e["f"] = f
    if b:
        e["b"] = 1
    return e


H = {"2025": [10, 1, 5], "2026": [1, 0, 1]}     # [approved, denied, new]
HOLD = {"2019": [3, 0, 1], "2025": [0, 2, 0]}   # approvals before the latest full year, none in it


def test_row_open_ended_and_unclear():
    row = bs.row_from_entry("acme", entry("Acme Inc", [
        {"e": "2020-01-02", "z": "c", "s": "NY,CA"},
        {"e": "2024-05-06", "t": "2025-01-01", "z": "e", "s": "TX"},
        {"e": "2022-03-03", "t": "2021-01-01", "u": 1, "z": "b"},   # dashboard says Open but a past end date exists
    ]), 2025, 2026)
    assert row[0] == "acme" and row[2] == 3 and row[3] == 2
    assert row[4] == "e" and row[5] == "CA,NY,TX" and row[6] == 2024 and row[9] == 0


def test_rows_cover_ev_only_h1b_only_and_both_and_skip_brands():
    entries = {"both": entry("Both Inc", [{"e": "2020-01-01"}], h=H),
               "evonly": entry("EV Only", [{"e": "2019-01-01", "t": "2020-01-01"}], f=["staffing"]),
               "h1bonly": entry("H1B ONLY LLC", [], h=H, f=["consulting"]),
               "somebrand": entry("Some Brand", [{"e": "2020-01-01", "n": "Legal Co"}], b=True)}
    rows = {r[0]: r for r in bs.rows_from_entries(entries, 2025, 2026)}
    assert set(rows) == {"both", "evonly", "h1bonly"}            # the brand entry is not a row
    assert rows["both"][7] == 10 and rows["both"][8] == 1       # approvals are the first number
    assert rows["evonly"][7] == 0 and rows["evonly"][9] == 1
    assert rows["h1bonly"][2] == 0 and rows["h1bonly"][3] == 0   # E-Verify: not found
    assert rows["h1bonly"][9] == 1
    assert rows["both"][10] == 0                                 # no approvals before FY2025


def test_earlier_year_flag():
    row = bs.row_from_entry("old co", entry("Old Co", [], h=HOLD), 2025, 2026)
    assert row[7] == 0 and row[10] == 1
    assert bs.row_from_entry("new co", entry("New Co", [], h=H), 2025, 2026)[10] == 0


def test_rows_sorted_and_keys_ascii():
    entries = {k: entry(k, [{"e": "2020-01-01"}]) for k in ["zeta", "alpha 2", "alpha"]}
    keys = [r[0] for r in bs.rows_from_entries(entries, 2025, 2026)]
    assert keys == sorted(keys) == ["alpha", "alpha 2", "zeta"]
    assert all(k.isascii() for k in keys)


def _fake_rows(n, seed=1):
    rnd = random.Random(seed)
    keys = set()
    while len(keys) < n:
        keys.add("".join(rnd.choice(string.ascii_lowercase + "  0") for _ in range(rnd.randint(2, 9))).strip() or "x")
    return [[k, k.title(), 1, 1, "a", "NY", 2020, 0, 0, 0, 0] for k in sorted(keys)]


def test_chunks_cover_all_rows_and_never_split_a_key():
    rows = _fake_rows(2500)
    chunks = bs.chunk_rows(rows, 400)
    assert sum(len(c) for c in chunks) == len(rows)
    assert [r for c in chunks for r in c] == rows
    fence = bs.fence_for(chunks)
    assert fence[0]["f"] == "c000.json" and fence[-1]["n"] == len(chunks[-1])


def test_prefix_lookup_matches_brute_force():
    rows = _fake_rows(3000, seed=7)
    chunks = bs.chunk_rows(rows, 250)
    fence = bs.fence_for(chunks)
    rnd = random.Random(3)
    prefixes = {"", "a", "ab", "zz", "0", " "} | {r[0][:rnd.randint(1, 4)] for r in rnd.sample(rows, 200)}
    for p in prefixes:
        want = {r[0] for r in rows if r[0].startswith(p)}
        got = {r[0] for i in bs.chunks_for_prefix(fence, p) for r in chunks[i] if r[0].startswith(p)}
        assert got == want, p


def test_write_search_files_and_determinism(tmp_path):
    rows = _fake_rows(700)
    meta = {"data_date": "2026-11-13", "built": "x", "ndjson": {"size_codes": {"a": "1 to 4"}}}
    a = bs.write_search(rows, str(tmp_path / "a"), meta, {"built": "h"}, 2025, 2026, per_chunk=300)
    bs.write_search(rows, str(tmp_path / "b"), meta, {"built": "h"}, 2025, 2026, per_chunk=300)
    assert a["rows"] == 700 and len(a["chunks"]) == 3 and a["row_fields"] == bs.ROW_FIELDS
    d1, d2 = tmp_path / "a/search/2026-11-13", tmp_path / "b/search/2026-11-13"
    assert (d1 / "c001.json").read_bytes() == (d2 / "c001.json").read_bytes()
    assert json.loads((d1 / "c000.json").read_text())[0][0] == rows[0][0]


def test_state_files_only_enrolled_sorted_by_h1b_then_key(tmp_path):
    entries = {
        "alpha": entry("Alpha", [{"e": "2020-01-01", "s": "NJ,NY"}], h={"2025": [5, 0, 0]}),
        "bravo": entry("Bravo", [{"e": "2020-01-01", "s": "NJ"}], h={"2025": [50, 0, 0]}),
        "charlie": entry("Charlie", [{"e": "2020-01-01", "s": "NJ"}]),            # no H-1B: after the others, by key
        "delta": entry("Delta", [{"e": "2020-01-01", "t": "2021-01-01", "s": "NJ"}], h={"2025": [99, 0, 0]}),  # ended: not listed
        "echo": entry("Echo", [], h={"2025": [7, 0, 0]}),                          # H-1B only: no state, not listed
        "pr co": entry("PR Co", [{"e": "2022-01-01", "s": "PR"}]),
    }
    rows = bs.rows_from_entries(entries, 2025, 2026)
    by = bs.state_rows(rows)
    assert [r[0] for r in by["NJ"]] == ["bravo", "alpha", "charlie"]
    assert [r[0] for r in by["NY"]] == ["alpha"]
    assert [r[0] for r in by["PR"]] == ["pr co"]                                # territories work the same way
    assert "delta" not in {r[0] for lst in by.values() for r in lst}


def test_write_states_pages_and_counts(tmp_path):
    rows = [["k%04d" % i, "N%d" % i, 1, 1, "a", "TX", 2020, i % 7, 0, 0, 0] for i in range(1205)]
    info = bs.write_states(rows, str(tmp_path), page_rows=500)
    assert info == {"TX": {"enrolled": 1205, "pages": 3}}
    pages = [json.load(open(tmp_path / "s" / ("TX-%d.json" % n))) for n in range(3)]
    assert [len(p) for p in pages] == [500, 500, 205]
    flat = [r for p in pages for r in p]
    assert [r[7] for r in flat] == sorted((r[7] for r in flat), reverse=True)    # most approvals first across pages


def test_brand_names_become_rows_of_their_legal_employer():
    entries = {"rising tides solutions": entry("Rising Tides Solutions LLC", [{"e": "2013-12-04", "z": "d", "s": "VA"}], h=H, f=["consulting"]),
               "rts labs": entry("RTS Labs", [{"e": "2013-12-04", "z": "d", "s": "VA", "n": "Rising Tides Solutions LLC"}], b=True),
               "orphan brand": entry("Orphan Brand", [{"e": "2020-01-01", "n": "Nobody Inc"}], b=True)}
    rows = {r[0]: r for r in bs.rows_from_entries(entries, 2025, 2026)}
    assert set(rows) == {"rising tides solutions", "rts labs"}          # a brand with no legal employer is skipped
    legal, brand = rows["rising tides solutions"], rows["rts labs"]
    assert legal[11] == "RTS Labs" and legal[12] == ""                  # the legal row shows its brand
    assert brand[1] == "Rising Tides Solutions LLC" and brand[11] == "RTS Labs"
    assert brand[12] == "rising tides solutions"                        # details come from the legal employer
    assert brand[7:11] == legal[7:11] and brand[9] == 1                 # same H-1B numbers and staffing flag
    states = bs.state_rows(list(rows.values()))
    assert [r[0] for r in states["VA"]] == ["rising tides solutions"]  # listed once in a state, not twice
