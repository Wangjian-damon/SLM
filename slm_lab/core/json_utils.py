"""Lenient JSON extraction for model outputs.

Local small models rarely emit perfectly clean JSON; the goal here is not to
fake success but to recover the obvious cases (code fences, prose around the
payload, trailing commas) and otherwise report a precise parse error, which the
evaluation layer records as INVALID_JSON.
"""

import json
import re
from typing import Any

_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)
_TRAILING_COMMA_RE = re.compile(r",(\s*[}\]])")


def _balanced_json_candidates(text: str) -> list[str]:
    """Extract balanced {...} / [...] regions, respecting string literals."""
    candidates: list[str] = []
    stack: list[str] = []
    start: int | None = None
    in_string = False
    escaped = False
    for i, ch in enumerate(text):
        if in_string:
            if escaped:  # noqa: SIM102  (flat elif chain reads better than repeated in_string guard)
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch in "{[":
            if not stack:
                start = i
            stack.append("}" if ch == "{" else "]")
        elif ch in "}]" and stack and ch == stack[-1]:
            stack.pop()
            if not stack and start is not None:
                candidates.append(text[start : i + 1])
                start = None
    return candidates


def _try_loads(candidate: str) -> Any | None:
    try:
        return json.loads(candidate)
    except (json.JSONDecodeError, ValueError):
        return None


def parse_json_lenient(text: str) -> tuple[Any | None, str | None]:
    """Parse JSON from model output.

    Returns (value, None) on success, (None, error_message) on failure.
    """
    if not text or not text.strip():
        return None, "empty output"

    attempts: list[str] = [text.strip()]

    fenced = _FENCE_RE.findall(text)
    attempts.extend(fragment.strip() for fragment in fenced)

    attempts.extend(_balanced_json_candidates(text))

    # Trailing-comma cleanup applied to every raw attempt.
    attempts.extend(_TRAILING_COMMA_RE.sub(r"\1", attempt) for attempt in list(attempts))

    for attempt in attempts:
        value = _try_loads(attempt)
        if value is not None:
            return value, None

    return None, "no valid JSON found in output"
