"""Deterministic text normalization shared by evaluators and routing."""

import unicodedata
from typing import Any


def normalize_text(value: Any, normalizers: list[str]) -> str:
    text = str(value)
    if "unicode" in normalizers:
        text = unicodedata.normalize("NFKC", text)
    if "whitespace" in normalizers:
        text = " ".join(text.split())
    return text.strip()
