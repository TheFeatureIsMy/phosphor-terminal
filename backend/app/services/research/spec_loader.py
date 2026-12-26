"""Declarative Markdown spec loader for Research Agents & Skills (TradingAgents 2026 pattern)."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

SPECS_ROOT = Path(__file__).resolve().parent / "specs"


@dataclass(frozen=True)
class AgentSpec:
    name: str
    label: str
    description: str
    tier: str
    tools: list[str]
    steps: int
    instructions: str


@dataclass(frozen=True)
class SkillSpec:
    name: str
    description: str
    markets: list[str]
    instructions: str


def _parse_frontmatter(text: str) -> tuple[dict[str, str], str]:
    m = re.match(r"^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$", text.strip())
    if not m:
        return {}, text.strip()
    meta: dict[str, str] = {}
    for line in m.group(1).splitlines():
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        meta[k.strip()] = v.strip()
    return meta, m.group(2).strip()


def _parse_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    inner = raw.strip().lstrip("[").rstrip("]")
    return [item.strip().strip("'\"") for item in inner.split(",") if item.strip()]


def load_agent_specs() -> dict[str, AgentSpec]:
    agents_dir = SPECS_ROOT / "agents"
    specs: dict[str, AgentSpec] = {}
    if not agents_dir.is_dir():
        return specs
    for md in sorted(agents_dir.glob("*.md")):
        meta, body = _parse_frontmatter(md.read_text(encoding="utf-8"))
        name = meta.get("name") or md.stem
        specs[name] = AgentSpec(
            name=name,
            label=meta.get("label") or name,
            description=meta.get("description") or "",
            tier=meta.get("tier") or "fast",
            tools=_parse_list(meta.get("tools")),
            steps=max(1, int(meta.get("steps") or "4")),
            instructions=body,
        )
    return specs


def load_skill_specs() -> dict[str, SkillSpec]:
    skills_dir = SPECS_ROOT / "skills"
    specs: dict[str, SkillSpec] = {}
    if not skills_dir.is_dir():
        return specs
    for md in sorted(skills_dir.glob("*/SKILL.md")):
        meta, body = _parse_frontmatter(md.read_text(encoding="utf-8"))
        name = meta.get("name") or md.parent.name
        specs[name] = SkillSpec(
            name=name,
            description=meta.get("description") or "",
            markets=_parse_list(meta.get("markets")) or ["all"],
            instructions=body,
        )
    return specs


def select_skills_for_market(market: str) -> list[SkillSpec]:
    """Return applicable Research Skills for the target market (always includes full-analysis & thesis-review)."""
    all_skills = load_skill_specs()
    mkt = (market or "crypto").strip().lower()
    selected: list[SkillSpec] = []
    for name in ("full-analysis", "thesis-review"):
        if name in all_skills:
            selected.append(all_skills[name])
    for skill in all_skills.values():
        if skill in selected:
            continue
        if mkt in skill.markets:
            selected.append(skill)
    return selected
