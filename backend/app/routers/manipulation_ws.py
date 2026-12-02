"""WebSocket route for Manipulation Radar real-time events."""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.security.ws_auth import authenticate_websocket
from app.services.manipulation.pubsub import subscribe, unsubscribe

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v2/manipulation", tags=["manipulation-radar-ws"])


def _snapshot_payload(tenant_id: int | None = None, db: object | None = None) -> dict:
    """Build WS initial snapshot combining DB-persisted active cases with in-memory fallback."""
    try:
        from app.database import SessionLocal
        from app.routers.manipulation import _get_case_repo

        merged_cases: list[dict] = []
        seen_ids: set[str] = set()

        own_session = db is None
        session = db if db is not None else SessionLocal()
        try:
            db_repo = _get_case_repo(db=session, tenant_id=tenant_id)
            for item in db_repo.get_radar_overview().get("active_cases", []):
                cid = str(item.get("id") or "")
                if cid and cid not in seen_ids:
                    seen_ids.add(cid)
                    merged_cases.append(item)
        except Exception as db_exc:
            logger.debug("DB snapshot lookup skipped: %s", db_exc)
        finally:
            if own_session and hasattr(session, "close"):
                session.close()

        mem_repo = _get_case_repo()
        for item in mem_repo.get_radar_overview().get("active_cases", []):
            cid = str(item.get("id") or "")
            if cid and cid not in seen_ids:
                seen_ids.add(cid)
                merged_cases.append(item)

        return {
            "type": "snapshot",
            "ts": datetime.now(timezone.utc).isoformat(),
            "active_cases": merged_cases,
        }
    except Exception as exc:
        logger.warning("Snapshot build failed: %s", exc)
        return {"type": "snapshot", "ts": datetime.now(timezone.utc).isoformat(), "active_cases": []}


@router.websocket("/stream")
async def manipulation_stream(websocket: WebSocket) -> None:
    ctx = await authenticate_websocket(websocket)
    if ctx is None:
        return
    await websocket.accept()
    queue = subscribe()
    try:
        tenant_id = ctx.get("tenant_id") if isinstance(ctx, dict) else None
        await websocket.send_json(_snapshot_payload(tenant_id=tenant_id))
        while True:
            try:
                msg = await asyncio.wait_for(queue.get(), timeout=30.0)
                await websocket.send_json(msg)
            except asyncio.TimeoutError:
                await websocket.send_json({
                    "type": "heartbeat",
                    "ts": datetime.now(timezone.utc).isoformat(),
                })
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.exception("Manipulation WS error: %s", exc)
    finally:
        unsubscribe(queue)
