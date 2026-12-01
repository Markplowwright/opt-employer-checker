"""Check the format-2 build against golden_lookups.json. Usage: python3 check_golden.py <index.ndjson.gz>
Exit code 1 if any expectation breaks, so a workflow can fail the build."""
import collections
import json
import os
import sys

from build_shards_v2 import add_brands, regroup
from normalize_v2 import canon_key


def check(index_path, golden_path=None):
    golden_path = golden_path or os.path.join(os.path.dirname(os.path.abspath(__file__)), "golden_lookups.json")
    golden = {k: v for k, v in json.load(open(golden_path, encoding="utf-8")).items() if not k.startswith("_")}
    stats = collections.Counter()
    entries, dba = regroup(index_path, stats)
    legal = set(entries)
    add_brands(entries, dba, stats)
    bad = []
    for name, want in golden.items():
        key = canon_key(name)
        got = "none" if key not in entries else ("legal" if key in legal else "brand")
        if got != want:
            bad.append((name, want, got))
    return bad, len(golden), stats


if __name__ == "__main__":
    bad, n, stats = check(sys.argv[1])
    print("golden lookups: %d checked, %d wrong; brand entries %d; blocked %s" % (n, len(bad), stats["brand_entries"], dict(stats["brand_blocked"])))
    for name, want, got in bad:
        print("  WRONG: %s expected %s got %s" % (name, want, got))
    sys.exit(1 if bad else 0)
