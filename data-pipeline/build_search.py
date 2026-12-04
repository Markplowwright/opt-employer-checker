"""Build the data for the search page: one row per company, E-Verify and H-1B together.

Why chunks: a search should download about 100 KB, not the whole dataset. Rows are sorted by
normalized key and cut into fixed-size chunks. A small fence index lists the first key of each
chunk, so a prefix like "equinox" needs the fence plus one to three chunks.

Inputs : index.ndjson.gz (E-Verify, from build_index.py), h1b.json + h1b_meta.json (from fetch_h1b.py)
Output : <out>/search/<data_date>/index.json   (the fence)
         <out>/search/<data_date>/cNNN.json    (arrays of rows)
         <out>/search/<data_date>/s/<ST>-<page>.json   (browse by state: enrolled employers only, most H-1B first,
                                                          STATE_PAGE_ROWS rows per page; counts are listed in index.json "states")

Keys are the format-2 (rule E) keys the extension and the hash shards use, built with the same code
(regroup and h1b_v2 from build_shards_v2). Brand (doing-business-as) entries are NOT rows: search shows
exact legal-name keys only. The union is used so a company that sponsors H-1Bs but is missing from
E-Verify still appears.

Row (JSON array), see ROW_FIELDS:
  key, display name, E-Verify records, E-Verify records open, largest size code, states (up to 6),
  latest enrollment year, H-1B approvals in the last full fiscal year, H-1B approvals in the
  current (partial) fiscal year, staffing hint (0/1), approvals in any earlier year (0/1)
E-Verify status is derived by the page: 0 records = not found, any open = enrolled, else ended.

Usage: python build_search.py <build_dir> <h1b_dir> <out_dir> [rows_per_chunk]
"""
import bisect
import json
import os
import sys

from normalize_v2 import canon_key

ROWS_PER_CHUNK = 3000
STATE_PAGE_ROWS = 500
MAX_STATES = 6
ROW_FIELDS = ["key", "name", "ev_total", "ev_open", "size", "states",
              "enrolled_year", "h1b_full", "h1b_partial", "staffing", "h1b_earlier", "dba", "legal_key"]


def row_from_entry(key, e, full_fy, partial_fy):
    """One search row from a format-2 entry {"n", "r": [records], "f"?, "h"?: {fy: [approved, denied, new]}}."""
    recs = e.get("r") or []
    open_n = sum(1 for r in recs if "t" not in r or r.get("u"))
    sizes = [r["z"] for r in recs if r.get("z")]
    states = sorted({s for r in recs for s in (r.get("s") or "").split(",") if s})
    years = [int(r["e"][:4]) for r in recs if r.get("e")]
    h = e.get("h") or {}
    return [key, e["n"], len(recs), open_n,
            max(sizes) if sizes else "",              # size codes a..j sort in size order
            ",".join(states[:MAX_STATES]), max(years) if years else 0,
            (h.get(str(full_fy)) or [0])[0], (h.get(str(partial_fy)) or [0])[0],
            1 if e.get("f") else 0,
            1 if any(v[0] > 0 for fy, v in h.items() if int(fy) < full_fy) else 0]   # approvals in an earlier year (amber H-1B chip when the latest full year has none)


def rows_from_entries(entries, full_fy, partial_fy):
    """Sorted rows. A legal employer's row lists up to two of its "doing business as" names (field dba).
    Each brand (DBA) entry also becomes a row: it is the legal employer's row under the brand's key, so a search for
    the brand finds the employer. Its legal_key says which employer the details come from. A brand whose legal
    employer is missing is skipped."""
    legal = {k: row_from_entry(k, e, full_fy, partial_fy) for k, e in entries.items() if not e.get("b")}
    brands = {}                                       # legal key -> [brand text]
    brand_rows = []
    for k, e in entries.items():
        if not e.get("b"):
            continue
        names = {r.get("n") for r in (e.get("r") or []) if r.get("n")}
        lkeys = {canon_key(n) for n in names}
        if len(lkeys) != 1 or next(iter(lkeys)) not in legal:
            continue
        lk = next(iter(lkeys))
        base = legal[lk]
        brands.setdefault(lk, []).append(e["n"])
        brand_rows.append(base[:11] + [e["n"], lk])
        brand_rows[-1][0] = k
        brand_rows[-1][1] = base[1]
    rows = []
    for k, r in legal.items():
        rows.append(r + [", ".join(sorted(brands.get(k, []))[:2]), ""])
    rows.extend(brand_rows)
    rows.sort(key=lambda r: r[0])
    return rows


def chunk_rows(rows, per_chunk=ROWS_PER_CHUNK):
    return [rows[i:i + per_chunk] for i in range(0, len(rows), per_chunk)]


def fence_for(chunks):
    """List of {f, first, n}: file name, first key, row count. Keys are ASCII, so Python and JS sort alike."""
    return [{"f": "c%03d.json" % i, "first": c[0][0], "n": len(c)} for i, c in enumerate(chunks)]


def chunks_for_prefix(fence, prefix):
    """Indexes of chunks that can hold keys starting with prefix. Same algorithm the page uses."""
    firsts = [f["first"] for f in fence]
    i = max(0, bisect.bisect_right(firsts, prefix) - 1)
    out = [i]
    j = i + 1
    while j < len(fence) and fence[j]["first"].startswith(prefix):
        out.append(j)
        j += 1
    return out


def state_rows(rows):
    """{state code: rows} for employers with an open enrollment, most H-1B approvals first, then by key.
    An employer lists up to MAX_STATES states, so it can appear under several."""
    by_state = {}
    for r in rows:
        if r[3] > 0 and not (len(r) > 12 and r[12]):      # a brand row repeats its legal employer: listed once, under the legal name
            for st in r[5].split(","):
                if st:
                    by_state.setdefault(st, []).append(r)
    for lst in by_state.values():
        lst.sort(key=lambda r: (-r[7], -r[8], r[0]))     # r[7] last full year, r[8] current partial year
    return by_state


def write_states(rows, d, page_rows=STATE_PAGE_ROWS):
    """Write <d>/s/<ST>-<n>.json pages. Returns {state: {"enrolled": count, "pages": n}} for index.json."""
    sd = os.path.join(d, "s")
    os.makedirs(sd, exist_ok=True)
    info = {}
    for st, lst in sorted(state_rows(rows).items()):
        pages = [lst[i:i + page_rows] for i in range(0, len(lst), page_rows)]
        for n, pg in enumerate(pages):
            with open(os.path.join(sd, "%s-%d.json" % (st, n)), "wb") as f:
                f.write(json.dumps(pg, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
        info[st] = {"enrolled": len(lst), "pages": len(pages)}
    return info


def write_search(rows, out_dir, build_meta, h1b_meta, full_fy, partial_fy, per_chunk=ROWS_PER_CHUNK):
    data_date = build_meta["data_date"]
    d = os.path.join(out_dir, "search", data_date)
    os.makedirs(d, exist_ok=True)
    chunks = chunk_rows(rows, per_chunk)
    fence = fence_for(chunks)
    total = 0
    for i, c in enumerate(chunks):
        data = json.dumps(c, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        total += len(data)
        with open(os.path.join(d, fence[i]["f"]), "wb") as f:
            f.write(data)
    states = write_states(rows, d)
    index = {
        "data_date": data_date, "states": states, "state_page_rows": STATE_PAGE_ROWS, "built": build_meta.get("built"),
        "rows": len(rows), "chunks": fence, "row_fields": ROW_FIELDS,
        "h1b_full_fy": full_fy, "h1b_partial_fy": partial_fy,
        "h1b_built": h1b_meta.get("built"),
        "size_codes": build_meta.get("ndjson", {}).get("size_codes"),
        "coverage_note": build_meta.get("coverage_note"),
        "raw_bytes": total,
    }
    with open(os.path.join(d, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, separators=(",", ":"), ensure_ascii=False)
    return index


def main(build_dir, h1b_dir, out_dir, per_chunk=ROWS_PER_CHUNK):
    import collections
    from build_shards_v2 import add_brands, h1b_v2, regroup      # same keys as the extension's shards
    with open(os.path.join(build_dir, "meta.json"), encoding="utf-8") as f:
        build_meta = json.load(f)
    with open(os.path.join(h1b_dir, "h1b_meta.json"), encoding="utf-8") as f:
        h1b_meta = json.load(f)
    stats = collections.Counter()
    entries, _dba = regroup(os.path.join(build_dir, "index.ndjson.gz"), stats)
    n_ev = len(entries)
    add_brands(entries, _dba, stats)       # the guarded "doing business as" keys, exactly as the lookup shards have them
    with open(os.path.join(h1b_dir, "h1b.json"), encoding="utf-8") as f:
        merged = h1b_v2(json.load(f))
    for key, h in merged.items():
        e = entries.get(key)
        if e is None:
            e = entries[key] = {"n": h["name"], "r": []}
        e["h"] = h["h"]
        if h.get("staffing") and not e.get("f"):
            e["f"] = list(h["staffing"])
    partial_fy = max(h1b_meta["years_fetched"])
    full_fy = partial_fy - 1
    rows = rows_from_entries(entries, full_fy, partial_fy)
    index = write_search(rows, out_dir, build_meta, h1b_meta, full_fy, partial_fy, per_chunk)
    print("rows:", index["rows"], "chunks:", len(index["chunks"]),
          "raw MB:", round(index["raw_bytes"] / 1e6, 1),
          "| E-Verify keys:", n_ev, "H-1B keys:", len(merged))
    return index


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]) if len(sys.argv) == 5 else ROWS_PER_CHUNK)
