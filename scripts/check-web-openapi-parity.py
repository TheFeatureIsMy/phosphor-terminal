#!/usr/bin/env python3
"""Verify that every /api/* and /auth/* route called in web/src exists in FastAPI OpenAPI."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def _normalize_web_path(p: str) -> str:
    p = p.split("?", 1)[0]
    p = re.sub(r"\$\{(?:qs|query|params)\}$", "", p)
    p = p.rstrip("/") or "/"
    p = re.sub(r"\$\{[^}]+\}", "{param}", p)
    return p


def _spec_to_regex(spec_path: str) -> re.Pattern[str]:
    norm = spec_path.rstrip("/") or "/"
    parts = norm.split("/")
    regex_parts = ["([^/]+)" if (part.startswith("{") and part.endswith("}")) else re.escape(part) for part in parts]
    return re.compile("^" + "/".join(regex_parts) + "$")


def _web_matches_spec(web_norm: str, spec_regexes: list[tuple[str, re.Pattern[str]]]) -> bool:
    web_parts = web_norm.split("/")
    for spec_path, rx in spec_regexes:
        if rx.match(web_norm):
            return True
        spec_parts = (spec_path.rstrip("/") or "/").split("/")
        if len(spec_parts) != len(web_parts):
            continue
        if all(
            wp == sp or wp == "{param}" or (sp.startswith("{") and sp.endswith("}"))
            for wp, sp in zip(web_parts, spec_parts)
        ):
            return True
    return False


def main() -> int:
    openapi = app.openapi()
    spec_paths = list(openapi.get("paths", {}).keys())
    spec_regexes = [(p, _spec_to_regex(p)) for p in spec_paths]

    web_src = ROOT / "web" / "src"
    pattern = re.compile(r'["\'`](/(?:api|auth)/[a-zA-Z0-9_/${}.?=&-]+)["\'`]')
    unmatched: list[tuple[str, str]] = []
    checked = 0

    for f in sorted(web_src.rglob("*.ts*")):
        if f.name.endswith(".d.ts"):
            continue
        text = f.read_text(encoding="utf-8", errors="ignore")
        for m in pattern.finditer(text):
            raw = m.group(1)
            norm = _normalize_web_path(raw)
            if norm in ("/api", "/auth"):
                continue
            if "/stream" in norm or "/ws" in norm:
                continue
            checked += 1
            if not _web_matches_spec(norm, spec_regexes):
                unmatched.append((str(f.relative_to(ROOT)), norm))

    if unmatched:
        print(f"Unmatched web endpoints ({len(unmatched)}):")
        for file_rel, route in unmatched:
            print(f"  {file_rel}: {route}")
        return 1

    print(f"OpenAPI parity OK: {checked} endpoint references verified, Unmatched = 0")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
