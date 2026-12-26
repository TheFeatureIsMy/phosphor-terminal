"""Tests for GET /api/system/release-status observability endpoint."""
from __future__ import annotations

import json


def test_release_status_defaults_cleanly_without_state_file(client, monkeypatch, tmp_path):
    monkeypatch.setenv("RELEASE_STATUS_FILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("APP_RELEASE_IMAGE", "ghcr.io/demo/backend:sha-abc12345")

    resp = client.get("/api/system/release-status")
    assert resp.status_code == 200
    body = resp.json()
    assert body["state"] == "healthy"
    assert body["backend_tag"] == "sha-abc12345"
    assert body["progress_pct"] == 100
    assert body["history"] == []


def test_release_status_reads_deploy_progress_and_history(client, monkeypatch, tmp_path):
    state_file = tmp_path / "release-status.json"
    state_file.write_text(
        json.dumps(
            {
                "state": "rolled_back",
                "phase": "rolled_back",
                "progress_pct": 100,
                "message": "新版本验收失败，已自动回滚并恢复旧版本运行",
                "target_image": "ghcr.io/demo/backend:sha-bad99999",
                "active_image": "ghcr.io/demo/backend:sha-good1111",
                "previous_image": "ghcr.io/demo/backend:sha-good1111",
                "started_at": "2026-12-26T15:00:00Z",
                "updated_at": "2026-12-26T15:01:20Z",
                "finished_at": "2026-12-26T15:01:20Z",
                "history": [
                    {
                        "state": "rolled_back",
                        "target_image": "ghcr.io/demo/backend:sha-bad99999",
                        "active_image": "ghcr.io/demo/backend:sha-good1111",
                        "finished_at": "2026-12-26T15:01:20Z",
                        "message": "自动回滚成功",
                    }
                ],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("RELEASE_STATUS_FILE", str(state_file))

    resp = client.get("/api/system/release-status")
    assert resp.status_code == 200
    body = resp.json()
    assert body["state"] == "rolled_back"
    assert body["backend_tag"] == "sha-good1111"
    assert len(body["history"]) == 1
    assert body["history"][0]["state"] == "rolled_back"
