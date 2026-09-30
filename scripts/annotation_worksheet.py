"""Annotation worksheet: collected router traffic -> calibration dataset.

Closes the traffic-collection loop (the v3 generalization test established
that fitted knobs must be refit on the deployment distribution):

    export: router_requests (SQLite, collected by serving) -> worksheet JSONL.
            Each line carries the question and the serving decision under
            "suggested" — MODEL OUTPUT, a starting point for the annotator,
            never golden truth. The annotator fills "expected".

    build:  an annotated worksheet (expected filled) -> versioned dataset
            JSON with the same checks as the hand-authored sets: required
            fields, verbatim entity values, unique inputs, distribution
            report. Hard-fails on violations; nothing is silently fixed.

Example:
    uv run python scripts/annotation_worksheet.py export --limit 200
    # ... human annotates data/annotations/worksheet-*.jsonl ...
    uv run python scripts/annotation_worksheet.py build \\
        --worksheet data/annotations/worksheet-*.jsonl \\
        --version v4
"""

import argparse
import glob
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository  # noqa: E402
from slm_lab.adapters.storage.sqlite.db import Database  # noqa: E402
from slm_lab.adapters.storage.sqlite.router_log import SqliteRouterLog  # noqa: E402
from slm_lab.config import load_settings  # noqa: E402

REQUIRED_FIELDS = ("intent", "domain", "stage", "entities", "candidate_tools")
ENTITY_KEYS_DOC = (
    "company/period/time/amount/document/team/meeting/location/seats/"
    "plan_change/duration/position/discount/tax_rate/billing_day"
)


def _log() -> SqliteRouterLog:
    settings = load_settings()
    return SqliteRouterLog(Database(settings.db_path))


def cmd_export(args: argparse.Namespace) -> int:
    settings = load_settings()
    out_dir = settings.data_dir / "annotations"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"worksheet-{time.strftime('%Y%m%d-%H%M%S')}.jsonl"
    records = _log().list_recent(limit=args.limit)
    if not records:
        print("no router traffic collected yet; nothing to export")
        return 0
    seen: set[str] = set()
    written = 0
    with out_path.open("w", encoding="utf-8") as handle:
        for record in records:
            if record.input in seen:
                continue  # repeated question: one worksheet line per unique input
            seen.add(record.input)
            line = {
                "input": record.input,
                "suggested": record.decision,  # model output — NOT golden truth
                "expected": {},
            }
            handle.write(json.dumps(line, ensure_ascii=False) + "\n")
            written += 1
    print(f"worksheet: {out_path} ({written} unique of {len(records)} requests)")
    print("annotate by filling 'expected' with the golden router output:")
    print('  {"intent": ..., "domain": ..., "stage": ..., '
          '"entities": {...}, "candidate_tools": [...]}')
    print(f"entity key vocabulary (documented): {ENTITY_KEYS_DOC}")
    return 0


def cmd_build(args: argparse.Namespace) -> int:

    worksheet_paths = sorted(glob.glob(args.worksheet))
    if not worksheet_paths:
        raise SystemExit(f"no worksheet files match: {args.worksheet}")
    cases: list[dict] = []
    seen_inputs: set[str] = set()
    errors: list[str] = []
    for path_str in worksheet_paths:
        path = Path(path_str)
        for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            item = json.loads(line)
            expected = item.get("expected") or {}
            missing = [f for f in REQUIRED_FIELDS if f not in expected]
            if missing:
                errors.append(f"{path.name}:{line_no}: expected missing {missing}")
                continue
            if item["input"] in seen_inputs:
                errors.append(f"{path.name}:{line_no}: duplicate input")
                continue
            seen_inputs.add(item["input"])
            non_verbatim = [
                (k, v)
                for k, v in (expected.get("entities") or {}).items()
                if str(v) not in item["input"]
            ]
            if non_verbatim:
                errors.append(
                    f"{path.name}:{line_no}: entity values must be verbatim "
                    f"substrings of the input: {non_verbatim}"
                )
            unknown_keys = set(expected.get("entities") or {}) - set(
                re.findall(r"[a-z_]+", ENTITY_KEYS_DOC)
            )
            if unknown_keys:
                errors.append(
                    f"{path.name}:{line_no}: entity keys outside documented "
                    f"vocabulary: {sorted(unknown_keys)}"
                )
            cases.append(
                {
                    "id": f"{args.case_prefix}-{len(cases) + 1:03d}",
                    "input": item["input"],
                    "expected": expected,
                    "metadata": {"source": "annotated-traffic"},
                    "tags": [
                        f"intent:{expected['intent']}",
                        f"domain:{expected['domain']}",
                    ],
                }
            )
    if errors:
        print(f"VALIDATION FAILED ({len(errors)} problems):")
        for error in errors[:20]:
            print(f"  - {error}")
        return 1

    intents: dict[str, int] = {}
    for case in cases:
        intents[case["expected"]["intent"]] = intents.get(case["expected"]["intent"], 0) + 1
    dataset = {
        "id": args.dataset_id,
        "name": args.name,
        "version": args.version,
        "task_type": "semantic_routing",
        "synthetic": False,
        "description": (
            f"Annotated deployment traffic ({len(cases)} unique questions, "
            "human-verified). Collected via router serving "
            f"(log_requests) and annotated from a worksheet. {args.notes}"
        ),
        "cases": cases,
    }
    settings = load_settings()
    out_path = settings.datasets_dir / args.dataset_id / f"{args.version}.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(dataset, ensure_ascii=False, indent=1), encoding="utf-8")
    # validate through the actual repository
    loaded = DatasetFileRepository(settings.datasets_dir).get(args.dataset_id, args.version)
    print(f"dataset OK: {loaded.id}@{loaded.version}, {len(loaded.cases)} cases")
    print(f"intent distribution: {intents}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    export = sub.add_parser("export", help="router_requests -> worksheet JSONL")
    export.add_argument("--limit", type=int, default=500)
    export.set_defaults(func=cmd_export)

    build = sub.add_parser("build", help="annotated worksheet -> dataset version")
    build.add_argument("--worksheet", required=True, help="glob, e.g. data/annotations/*.jsonl")
    build.add_argument("--dataset-id", default="enterprise-navigator-semantic-router-v1")
    build.add_argument("--version", required=True)
    build.add_argument("--name", default="Enterprise Navigator Semantic Router Benchmark v1")
    build.add_argument("--case-prefix", default="sr4")
    build.add_argument("--notes", default="")
    build.set_defaults(func=cmd_build)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
