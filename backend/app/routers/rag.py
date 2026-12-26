from __future__ import annotations
import hashlib
from typing import Any

from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id
from app.models.ai import GeneratedStrategyArtifact, KnowledgeChunk, KnowledgeDocument
from app.services.code_safety import scan_strategy_code
from app.services.rag_service import parse_pdf_content, generate_strategy

router = APIRouter(prefix="/rag", tags=["rag"])


class GenerateRequest(BaseModel):
    prompt: str
    risk_level: str = "medium"
    market: str = "crypto"


class SearchRequest(BaseModel):
    query: str
    top_k: int = 5


def _extract_chunks(text: str) -> list[str]:
    lines = [
        line.strip()
        for line in text.splitlines()
        if len(line.strip()) > 20
        and any(keyword in line.lower() for keyword in ["strategy", "trading", "signal", "indicator", "risk", "position", "策略", "交易", "信号", "风险"])
    ]
    if lines:
        return lines[:80]

    compact = " ".join(text.split())
    return [compact[idx : idx + 800] for idx in range(0, min(len(compact), 8000), 800) if compact[idx : idx + 800]]


def _extract_upload_text(content: bytes, filename: str) -> str:
    """Extract readable text from PDF (via pypdf when available) or UTF-8 text/Markdown."""
    if filename.lower().endswith(".pdf"):
        try:
            import io
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(content))
            pages = [p.extract_text() or "" for p in reader.pages[:80]]
            joined = "\n".join(pages).strip()
            if joined:
                return joined
        except Exception:
            pass
    return content.decode("utf-8", errors="ignore")


def _tokenize_mixed(text: str) -> set[str]:
    """Tokenize both English words and Chinese CJK bigrams so Chinese RAG queries match accurately."""
    import re

    lower = text.lower()
    en_tokens = set(re.findall(r"[a-z0-9_./-]{2,}", lower))
    cjk_runs = re.findall(r"[\u4e00-\u9fff]+", lower)
    cjk_tokens: set[str] = set()
    for run in cjk_runs:
        if len(run) <= 2:
            cjk_tokens.add(run)
        else:
            for i in range(len(run) - 1):
                cjk_tokens.add(run[i : i + 2])
            if len(run) <= 6:
                cjk_tokens.add(run)
    return en_tokens | cjk_tokens


def _score_chunk(query: str, content: str) -> float:
    q_tokens = _tokenize_mixed(query)
    if not q_tokens:
        return 0.0
    content_lower = content.lower()
    c_tokens = _tokenize_mixed(content_lower)
    hits = sum(1 for tok in q_tokens if tok in c_tokens or tok in content_lower)
    if not hits:
        return 0.0
    coverage = hits / len(q_tokens)
    exact_bonus = 0.15 if query.strip().lower() in content_lower else 0.0
    return min(0.99, round(coverage * 0.8 + 0.15 + exact_bonus, 4))


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    content = await file.read()
    text = _extract_upload_text(content, file.filename)
    content_hash = hashlib.sha256(content).hexdigest()
    try:
        tenant_id = int(tenant_raw) if tenant_raw is not None else None
    except (TypeError, ValueError):
        tenant_id = None
    existing_query = db.query(KnowledgeDocument).filter(
        KnowledgeDocument.content_hash == content_hash
    )
    existing_query = (
        existing_query.filter(KnowledgeDocument.tenant_id.is_(None))
        if tenant_id is None
        else existing_query.filter(KnowledgeDocument.tenant_id == tenant_id)
    )
    existing = existing_query.first()
    if existing:
        return {
            "doc_id": existing.id,
            "filename": existing.filename,
            "concepts_extracted": existing.chunk_count,
            "chunks_created": existing.chunk_count,
            "persisted": True,
            "duplicate": True,
        }

    result = parse_pdf_content(text, file.filename)
    chunks = _extract_chunks(text)
    document = KnowledgeDocument(
        tenant_id=tenant_id,
        filename=file.filename,
        content_hash=content_hash,
        content_type=file.content_type or "text/plain",
        chunk_count=len(chunks),
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    for idx, chunk in enumerate(chunks):
        keywords = [word.strip(".,:;()[]{}").lower() for word in chunk.split()[:16]]
        db.add(KnowledgeChunk(
            tenant_id=tenant_id, document_id=document.id,
            chunk_index=idx, content=chunk, keywords=keywords,
        ))
    db.commit()

    result.update({"doc_id": document.id, "chunks_created": len(chunks), "persisted": True})
    return result


@router.post("/search")
def search(
    body: SearchRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    try:
        tenant_id = int(tenant_raw) if tenant_raw is not None else None
    except (TypeError, ValueError):
        tenant_id = None
    doc_query = db.query(KnowledgeDocument)
    chunk_query = db.query(KnowledgeChunk)
    if tenant_id is None:
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id.is_(None))
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id.is_(None))
    else:
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id == tenant_id)
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id == tenant_id)
    documents = {doc.id: doc for doc in doc_query.all()}
    chunks = chunk_query.order_by(KnowledgeChunk.created_at.desc()).limit(500).all()
    results = []
    for chunk in chunks:
        score = _score_chunk(body.query, chunk.content)
        if score <= 0:
            continue
        document = documents.get(chunk.document_id)
        results.append(
            {
                "doc_id": chunk.document_id,
                "filename": document.filename if document else "unknown",
                "content": chunk.content[:500],
                "relevance": round(score, 3),
                "persisted": True,
            }
        )
    results.sort(key=lambda item: item["relevance"], reverse=True)
    results = results[: body.top_k]
    return {"results": results, "total": len(results)}


@router.post("/generate")
async def generate(
    body: GenerateRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if not body.prompt.strip():
        raise HTTPException(400, "Prompt is required")

    try:
        tenant_id = int(tenant_raw) if tenant_raw is not None else None
    except (TypeError, ValueError):
        tenant_id = None

    context_chunks: list[dict[str, Any]] = []
    chunk_query = db.query(KnowledgeChunk)
    doc_query = db.query(KnowledgeDocument)
    if tenant_id is None:
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id.is_(None))
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id.is_(None))
    else:
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id == tenant_id)
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id == tenant_id)
    db_chunks = chunk_query.order_by(KnowledgeChunk.created_at.desc()).limit(300).all()
    docs = {doc.id: doc for doc in doc_query.all()}
    for chunk in db_chunks:
        score = _score_chunk(body.prompt, chunk.content)
        if score <= 0:
            continue
        document = docs.get(chunk.document_id)
        context_chunks.append({
            "doc_id": chunk.document_id,
            "filename": document.filename if document else "unknown",
            "content": chunk.content[:500],
            "relevance": round(score, 3),
            "persisted": True,
        })
    context_chunks.sort(key=lambda x: x["relevance"], reverse=True)
    context_chunks = context_chunks[:5]

    result = await generate_strategy(
        body.prompt, body.risk_level, body.market,
        context=context_chunks or None, tenant_id=tenant_id,
    )

    scan = scan_strategy_code(result["code"])
    artifact = GeneratedStrategyArtifact(
        tenant_id=tenant_id,
        prompt=body.prompt,
        risk_level=body.risk_level,
        market=body.market,
        strategy_name=result["strategy"]["name"],
        strategy_type=result["strategy"]["type"],
        code=result["code"],
        safety_status=scan["status"],
        safety_findings=scan["findings"],
    )
    db.add(artifact)
    db.commit()
    db.refresh(artifact)

    return {
        "id": artifact.id,
        "strategy": result["strategy"],
        "code": artifact.code,
        "safety_status": artifact.safety_status,
        "safety_findings": artifact.safety_findings,
        "explanation": result["explanation"],
        "context_used": result["context_used"],
    }


@router.get("/knowledge")
def get_knowledge(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    try:
        tenant_id = int(tenant_raw) if tenant_raw is not None else None
    except (TypeError, ValueError):
        tenant_id = None
    query = db.query(KnowledgeDocument)
    query = (
        query.filter(KnowledgeDocument.tenant_id.is_(None))
        if tenant_id is None
        else query.filter(KnowledgeDocument.tenant_id == tenant_id)
    )
    documents = query.order_by(KnowledgeDocument.created_at.desc()).all()
    return {
        "documents": [
            {
                "id": doc.id,
                "filename": doc.filename,
                "concepts": doc.chunk_count,
                "chunks": doc.chunk_count,
                "created_at": doc.created_at,
                "persisted": True,
            }
            for doc in documents
        ] if documents else []
    }
