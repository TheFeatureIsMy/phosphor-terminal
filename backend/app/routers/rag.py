from __future__ import annotations

from datetime import datetime, timezone
import hashlib
from typing import Any

from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id
from app.models.ai import GeneratedStrategyArtifact, KnowledgeChunk, KnowledgeDocument
from app.services.code_safety import scan_strategy_code
from app.services.rag_retrieval import (
    chunk_document_text,
    extract_document_text,
    extract_top_keywords,
    rank_chunks_bm25,
    score_chunk_single,
)
from app.services.rag_service import parse_pdf_content, generate_strategy

router = APIRouter(prefix="/rag", tags=["rag"])


class GenerateRequest(BaseModel):
    prompt: str
    risk_level: str = "medium"
    market: str = "crypto"


class SearchRequest(BaseModel):
    query: str
    top_k: int = Field(default=5, ge=1, le=20)


class CreateNoteRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    content: str = Field(..., min_length=5, max_length=80000)
    category: str = Field(default="playbook", max_length=40)


class SyncReflectionsRequest(BaseModel):
    limit: int = Field(default=15, ge=1, le=50)


def _parse_tenant_id(tenant_raw: str | None) -> int | None:
    try:
        return int(tenant_raw) if tenant_raw is not None else None
    except (TypeError, ValueError):
        return None


def _extract_chunks(text: str) -> list[str]:
    return chunk_document_text(text)


def _extract_upload_text(content: bytes, filename: str) -> str:
    text, _ = extract_document_text(content, filename)
    return text


def _score_chunk(query: str, content: str) -> float:
    return score_chunk_single(query, content)


def _persist_document_chunks(
    db: Session,
    *,
    tenant_id: int | None,
    filename: str,
    content_type: str,
    text: str,
    raw_bytes: bytes | None = None,
) -> tuple[KnowledgeDocument, list[str], bool]:
    payload_bytes = raw_bytes if raw_bytes is not None else text.encode("utf-8")
    content_hash = hashlib.sha256(payload_bytes).hexdigest()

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
        return existing, [], True

    chunks = chunk_document_text(text)
    if not chunks and text.strip():
        chunks = [text.strip()[:620]]

    document = KnowledgeDocument(
        tenant_id=tenant_id,
        filename=filename,
        content_hash=content_hash,
        content_type=content_type,
        chunk_count=len(chunks),
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    for idx, chunk in enumerate(chunks):
        keywords = extract_top_keywords(chunk, limit=16)
        db.add(
            KnowledgeChunk(
                tenant_id=tenant_id,
                document_id=document.id,
                chunk_index=idx,
                content=chunk,
                keywords=keywords,
            )
        )
    db.commit()
    return document, chunks, False


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    content = await file.read()
    text, parser_engine = extract_document_text(content, file.filename)
    if not text.strip():
        raise HTTPException(400, "Unable to extract readable text from uploaded file")

    tenant_id = _parse_tenant_id(tenant_raw)
    document, chunks, duplicate = _persist_document_chunks(
        db,
        tenant_id=tenant_id,
        filename=file.filename,
        content_type=file.content_type or ("application/pdf" if file.filename.lower().endswith(".pdf") else "text/plain"),
        text=text,
        raw_bytes=content,
    )
    if duplicate:
        return {
            "doc_id": document.id,
            "filename": document.filename,
            "concepts_extracted": document.chunk_count,
            "chunks_created": document.chunk_count,
            "parser_engine": parser_engine,
            "persisted": True,
            "duplicate": True,
        }

    result = parse_pdf_content(text, file.filename)
    result.update(
        {
            "doc_id": document.id,
            "chunks_created": len(chunks),
            "parser_engine": parser_engine,
            "persisted": True,
        }
    )
    return result


@router.post("/notes")
def create_note(
    body: CreateNoteRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Create a private Markdown trading playbook, discipline, or research note directly in RAG."""
    tenant_id = _parse_tenant_id(tenant_raw)
    clean_title = body.title.strip().replace("/", "-")
    clean_cat = (body.category or "playbook").strip().lower() or "playbook"
    filename = f"[{clean_cat}] {clean_title}.md"
    full_text = f"# {clean_title}\n\n{body.content.strip()}"

    document, chunks, duplicate = _persist_document_chunks(
        db,
        tenant_id=tenant_id,
        filename=filename,
        content_type="text/markdown",
        text=full_text,
    )
    return {
        "doc_id": document.id,
        "filename": document.filename,
        "category": clean_cat,
        "chunks_created": document.chunk_count if duplicate else len(chunks),
        "duplicate": duplicate,
        "persisted": True,
    }


@router.post("/sync-reflections")
def sync_research_reflections(
    body: SyncReflectionsRequest | None = None,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Sync recent AI ResearchReport verdicts & risk warnings into tenant RAG memory."""
    from app.models.research_v2 import ResearchReport as ResearchReportModel

    req = body or SyncReflectionsRequest()
    tenant_id = _parse_tenant_id(tenant_raw)

    report_q = db.query(ResearchReportModel)
    if hasattr(ResearchReportModel, "tenant_id"):
        if tenant_id is None:
            report_q = report_q.filter(ResearchReportModel.tenant_id.is_(None))
        else:
            report_q = report_q.filter(ResearchReportModel.tenant_id == tenant_id)
    reports = report_q.order_by(ResearchReportModel.created_at.desc()).limit(req.limit).all()

    if not reports:
        return {
            "synced": 0,
            "doc_id": None,
            "filename": None,
            "message": "暂无可同步的历史投研报告",
        }

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filename = f"[reflection] 投研复盘沉淀_{today}.md"
    sections = [f"# 投研决策与复盘知识沉淀 ({today})"]
    for r in reports:
        dt = r.created_at.strftime("%Y-%m-%d") if r.created_at else today
        conf = round(float(r.confidence or 0.0) * 100) if float(r.confidence or 0.0) <= 1.0 else round(float(r.confidence or 0.0))
        sections.append(
            f"## {r.symbol} · {dt} · {r.rating} ({r.direction}, 置信度 {conf}%)\n"
            f"核心结论：{(r.summary or '无').strip()}\n"
            f"风控警示：{(r.risk_warning or '无').strip()}"
        )
    full_text = "\n\n".join(sections)

    # Replace same-day reflection document for this tenant to prevent clutter
    old_q = db.query(KnowledgeDocument).filter(KnowledgeDocument.filename == filename)
    old_q = (
        old_q.filter(KnowledgeDocument.tenant_id.is_(None))
        if tenant_id is None
        else old_q.filter(KnowledgeDocument.tenant_id == tenant_id)
    )
    for old_doc in old_q.all():
        db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == old_doc.id).delete(synchronize_session=False)
        db.delete(old_doc)
    db.commit()

    document, chunks, _ = _persist_document_chunks(
        db,
        tenant_id=tenant_id,
        filename=filename,
        content_type="text/markdown",
        text=full_text,
    )
    return {
        "synced": len(reports),
        "doc_id": document.id,
        "filename": document.filename,
        "chunks_created": len(chunks),
        "persisted": True,
    }


@router.delete("/knowledge/{doc_id}")
def delete_knowledge_document(
    doc_id: int,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Delete a knowledge document and all of its chunks (tenant-isolated)."""
    tenant_id = _parse_tenant_id(tenant_raw)
    query = db.query(KnowledgeDocument).filter(KnowledgeDocument.id == doc_id)
    query = (
        query.filter(KnowledgeDocument.tenant_id.is_(None))
        if tenant_id is None
        else query.filter(KnowledgeDocument.tenant_id == tenant_id)
    )
    doc = query.first()
    if doc is None:
        raise HTTPException(404, "Knowledge document not found")

    chunks_deleted = (
        db.query(KnowledgeChunk)
        .filter(KnowledgeChunk.document_id == doc.id)
        .delete(synchronize_session=False)
    )
    db.delete(doc)
    db.commit()
    return {
        "deleted": True,
        "doc_id": doc_id,
        "filename": doc.filename,
        "chunks_deleted": int(chunks_deleted or 0),
    }


@router.post("/search")
def search(
    body: SearchRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = _parse_tenant_id(tenant_raw)
    doc_query = db.query(KnowledgeDocument)
    chunk_query = db.query(KnowledgeChunk)
    if tenant_id is None:
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id.is_(None))
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id.is_(None))
    else:
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id == tenant_id)
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id == tenant_id)

    documents = {doc.id: doc for doc in doc_query.all()}
    chunks = chunk_query.order_by(KnowledgeChunk.created_at.desc()).limit(800).all()
    ranked = rank_chunks_bm25(
        body.query,
        [(ch, ch.content) for ch in chunks],
        top_k=body.top_k,
    )
    results = []
    for chunk, score in ranked:
        document = documents.get(chunk.document_id)
        results.append(
            {
                "doc_id": chunk.document_id,
                "filename": document.filename if document else "unknown",
                "content": chunk.content[:550],
                "relevance": round(score, 3),
                "persisted": True,
            }
        )
    return {
        "results": results,
        "total": len(results),
        "retrieval_engine": "bm25_cjk_hybrid",
    }


@router.post("/generate")
async def generate(
    body: GenerateRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if not body.prompt.strip():
        raise HTTPException(400, "Prompt is required")

    tenant_id = _parse_tenant_id(tenant_raw)
    chunk_query = db.query(KnowledgeChunk)
    doc_query = db.query(KnowledgeDocument)
    if tenant_id is None:
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id.is_(None))
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id.is_(None))
    else:
        chunk_query = chunk_query.filter(KnowledgeChunk.tenant_id == tenant_id)
        doc_query = doc_query.filter(KnowledgeDocument.tenant_id == tenant_id)

    db_chunks = chunk_query.order_by(KnowledgeChunk.created_at.desc()).limit(600).all()
    docs = {doc.id: doc for doc in doc_query.all()}
    ranked = rank_chunks_bm25(
        body.prompt,
        [(ch, ch.content) for ch in db_chunks],
        top_k=5,
    )
    context_chunks: list[dict[str, Any]] = []
    for chunk, score in ranked:
        document = docs.get(chunk.document_id)
        context_chunks.append(
            {
                "doc_id": chunk.document_id,
                "filename": document.filename if document else "unknown",
                "content": chunk.content[:550],
                "relevance": round(score, 3),
                "persisted": True,
            }
        )

    result = await generate_strategy(
        body.prompt,
        body.risk_level,
        body.market,
        context=context_chunks or None,
        tenant_id=tenant_id,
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
        "retrieval_engine": "bm25_cjk_hybrid",
    }


@router.get("/knowledge")
def get_knowledge(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = _parse_tenant_id(tenant_raw)
    query = db.query(KnowledgeDocument)
    query = (
        query.filter(KnowledgeDocument.tenant_id.is_(None))
        if tenant_id is None
        else query.filter(KnowledgeDocument.tenant_id == tenant_id)
    )
    documents = query.order_by(KnowledgeDocument.created_at.desc()).all()

    previews: dict[int, str] = {}
    if documents:
        doc_ids = [d.id for d in documents]
        first_chunks = (
            db.query(KnowledgeChunk)
            .filter(
                KnowledgeChunk.document_id.in_(doc_ids),
                KnowledgeChunk.chunk_index == 0,
            )
            .all()
        )
        for ch in first_chunks:
            previews[ch.document_id] = (ch.content or "").replace("\n", " ").strip()[:180]

    return {
        "engine": "rag_v2_bm25_cjk",
        "documents": [
            {
                "id": doc.id,
                "filename": doc.filename,
                "content_type": doc.content_type,
                "concepts": doc.chunk_count,
                "chunks": doc.chunk_count,
                "preview": previews.get(doc.id, ""),
                "created_at": doc.created_at,
                "persisted": True,
            }
            for doc in documents
        ]
        if documents
        else [],
    }
