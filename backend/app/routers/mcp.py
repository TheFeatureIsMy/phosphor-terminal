"""MCP (Model Context Protocol) API — status, audit logs, token management, and JSON-RPC 2.0 tool server."""
import time
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id, parse_tenant_int
from app.schemas.mcp import (
    McpAuditLogView,
    McpStatusView,
    McpTokenRotateRequest,
    McpTokenRotateResponse,
)
from app.services.binance_agent import BinanceAgentClient
from app.services.mcp_service import McpService
from app.services.research.tool_registry import ResearchToolRegistry, mcp_tools_list

router = APIRouter(prefix="/api/mcp", tags=["mcp"])


class McpJsonRpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: str | int | None = 1
    method: str
    params: dict[str, Any] | None = None


@router.get("/tools")
def list_mcp_tools():
    """List all AlphaLoop research/signal/radar/factor/RAG tools exposed over MCP."""
    return {"tools": mcp_tools_list()}


@router.post("/rpc")
async def mcp_json_rpc(
    body: McpJsonRpcRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Standard MCP JSON-RPC 2.0 endpoint (initialize, tools/list, tools/call)."""
    tenant_id = parse_tenant_int(tenant_raw)
    mcp_svc = McpService(db)
    method = body.method
    params = body.params or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": body.id,
            "result": {
                "protocolVersion": "2025-03-26",
                "serverInfo": {"name": "alphaloop-quant-mcp", "version": "3.0.0"},
                "capabilities": {"tools": {"listChanged": False}},
            },
        }

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": body.id,
            "result": {"tools": mcp_tools_list()},
        }

    if method == "tools/call":
        tool_name = str(params.get("name") or "").strip()
        arguments = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        start = time.monotonic()
        reg = ResearchToolRegistry(db, tenant_id=tenant_id)
        out = await reg.execute(tool_name, arguments, agent="mcp_client")
        latency_ms = int((time.monotonic() - start) * 1000)
        is_err = "error" in out and "data" not in out
        mcp_svc.log_access(
            tool_name=tool_name or "unknown",
            caller_token_hash=f"tenant:{tenant_id or 0}",
            request_payload=arguments,
            response_status=400 if is_err else 200,
            response_summary=str(out.get("summary") or out.get("error") or "")[:240],
            latency_ms=latency_ms,
        )
        db.commit()
        import json

        return {
            "jsonrpc": "2.0",
            "id": body.id,
            "result": {
                "content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)}],
                "isError": is_err,
            },
        }

    return {
        "jsonrpc": "2.0",
        "id": body.id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


@router.get("/binance/quote")
async def binance_agent_quote():
    """Official Binance MCP quote. No local API key is attached."""
    return await BinanceAgentClient().btc_quote()


@router.get("/status", response_model=McpStatusView)
def get_mcp_status(db: Session = Depends(get_db)):
    svc = McpService(db)
    return svc.get_status()


@router.get("/audit-logs", response_model=list[McpAuditLogView])
def list_audit_logs(
    tool_name: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    svc = McpService(db)
    return svc.list_audit_logs(limit=limit, offset=offset, tool_name=tool_name)


@router.post("/rotate-token", response_model=McpTokenRotateResponse)
def rotate_token(body: McpTokenRotateRequest, db: Session = Depends(get_db)):
    svc = McpService(db)
    result = svc.rotate_token(reason=body.reason)
    db.commit()
    return result
