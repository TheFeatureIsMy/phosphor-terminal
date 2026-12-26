"""RAG v2 retrieval, PDF/Markdown extraction, and mixed CJK/EN BM25 ranking.

Lightweight, zero-OOM design for cloud containers:
- Pure-Python PDF text extraction via `pypdf` (with UTF-8 fallback)
- Heading-aware, paragraph-preserving overlapping chunking
- True Okapi BM25 ranking over mixed Chinese (CJK unigram+bigram) & English tokens
"""
from __future__ import annotations

import io
import math
import re
from collections import Counter
from typing import Any, TypeVar

T = TypeVar("T")

_STOPWORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "can", "will", "into", "over", "under",
    "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一",
    "一个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着", "没有",
})


def extract_document_text(content: bytes, filename: str) -> tuple[str, str]:
    """Extract readable text from PDF, Markdown, CSV, JSON, or plain text.

    Returns ``(text, parser_engine)``.
    """
    lower_name = (filename or "").lower()
    if lower_name.endswith(".pdf"):
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(content))
            pages: list[str] = []
            for idx, page in enumerate(reader.pages[:120], start=1):
                raw = (page.extract_text() or "").strip()
                if raw:
                    pages.append(f"[Page {idx}]\n{raw}")
            joined = "\n\n".join(pages).strip()
            if joined:
                return joined, "pypdf"
        except Exception:
            pass

    text = content.decode("utf-8", errors="ignore").replace("\r\n", "\n").replace("\r", "\n")
    engine = "markdown" if lower_name.endswith(".md") else "utf8_text"
    return text.strip(), engine


def chunk_document_text(
    text: str,
    *,
    chunk_size: int = 620,
    overlap: int = 100,
    max_chunks: int = 120,
) -> list[str]:
    """Paragraph- and Markdown-heading-aware overlapping chunker.

    Preserves full financial/research prose instead of discarding paragraphs
    that lack specific keywords.
    """
    cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not cleaned:
        return []

    raw_blocks = [b.strip() for b in re.split(r"\n\s*\n+", cleaned) if b.strip()]
    if not raw_blocks:
        return [cleaned[:chunk_size]]

    chunks: list[str] = []
    current_heading = ""
    buffer = ""

    def _flush(buf: str) -> None:
        val = buf.strip()
        if not val:
            return
        if len(val) <= chunk_size:
            chunks.append(val)
            return
        step = max(120, chunk_size - overlap)
        start = 0
        while start < len(val) and len(chunks) < max_chunks:
            piece = val[start : start + chunk_size].strip()
            if piece:
                chunks.append(piece)
            if start + chunk_size >= len(val):
                break
            start += step

    for block in raw_blocks:
        if len(chunks) >= max_chunks:
            break

        # Detect Markdown heading line
        first_line = block.splitlines()[0].strip()
        if re.match(r"^#{1,4}\s+\S+", first_line) and len(block.splitlines()) == 1:
            if buffer:
                _flush(buffer)
                buffer = ""
            current_heading = first_line
            continue

        prefixed = (
            f"{current_heading}\n{block}"
            if current_heading and not buffer and not block.startswith(current_heading)
            else block
        )

        if not buffer:
            buffer = prefixed
        elif len(buffer) + 2 + len(block) <= chunk_size:
            buffer = f"{buffer}\n\n{block}"
        else:
            _flush(buffer)
            # Carry tail overlap into next buffer for context continuity
            tail = buffer[-overlap:].strip() if overlap > 0 and len(buffer) > overlap else ""
            head_prefix = f"{current_heading}\n" if current_heading and not block.startswith(current_heading) else ""
            if tail and len(tail) + len(block) + len(head_prefix) + 2 <= chunk_size:
                buffer = f"{head_prefix}{tail}\n\n{block}"
            else:
                buffer = f"{head_prefix}{block}"

    if buffer and len(chunks) < max_chunks:
        _flush(buffer)

    return chunks[:max_chunks]


def tokenize_mixed(text: str) -> list[str]:
    """Tokenize mixed Chinese (CJK bigrams + short runs + key unigrams) and English/tickers."""
    lower = (text or "").lower()
    tokens: list[str] = []

    # English words, tickers (BTC/USDT, 600519.SH, AAPL), numbers
    for tok in re.findall(r"[a-z0-9_./-]{2,}", lower):
        if tok not in _STOPWORDS:
            tokens.append(tok)
            if "/" in tok:
                for sub in tok.split("/"):
                    if len(sub) >= 2 and sub not in _STOPWORDS:
                        tokens.append(sub)
            elif "." in tok:
                base = tok.split(".")[0]
                if len(base) >= 2 and base not in _STOPWORDS:
                    tokens.append(base)

    # Chinese CJK runs: bigrams + whole short phrases + unigrams for short runs
    for run in re.findall(r"[\u4e00-\u9fff]+", lower):
        if len(run) == 1:
            if run not in _STOPWORDS:
                tokens.append(run)
        elif len(run) == 2:
            if run not in _STOPWORDS:
                tokens.append(run)
        else:
            for i in range(len(run) - 1):
                bg = run[i : i + 2]
                if bg not in _STOPWORDS:
                    tokens.append(bg)
            if len(run) <= 5 and run not in _STOPWORDS:
                tokens.append(run)

    return tokens


def extract_top_keywords(chunk: str, limit: int = 16) -> list[str]:
    """Extract top distinctive terms for chunk metadata storage."""
    counts = Counter(tokenize_mixed(chunk))
    return [tok for tok, _ in counts.most_common(limit)]


def rank_chunks_bm25(
    query: str,
    items: list[tuple[T, str]],
    *,
    top_k: int = 5,
    k1: float = 1.5,
    b: float = 0.75,
) -> list[tuple[T, float]]:
    """Rank candidate ``(item, content)`` pairs using Okapi BM25 + exact-phrase boost.

    Returns ``[(item, normalized_relevance)]`` sorted descending, with relevance in ``(0, 0.99]``.
    """
    q_tokens = tokenize_mixed(query)
    if not q_tokens or not items:
        return []

    unique_q = list(dict.fromkeys(q_tokens))
    q_norm = (query or "").strip().lower()

    doc_tokens: list[list[str]] = []
    doc_freqs: Counter[str] = Counter()
    total_len = 0

    for _, content in items:
        toks = tokenize_mixed(content)
        doc_tokens.append(toks)
        total_len += len(toks)
        for t in set(toks):
            doc_freqs[t] += 1

    n_docs = len(items)
    avgdl = max(1.0, total_len / max(1, n_docs))

    scored: list[tuple[T, float]] = []
    for (item, content), toks in zip(items, doc_tokens):
        if not toks:
            continue
        tf = Counter(toks)
        dl = len(toks)
        content_lower = (content or "").lower()

        bm25_raw = 0.0
        matched_q = 0
        for qt in unique_q:
            f = tf.get(qt, 0)
            if f == 0 and qt in content_lower:
                # Substring fallback for ticker/phrase overlap
                f = 1
            if f > 0:
                matched_q += 1
                df = doc_freqs.get(qt, 0)
                idf = math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
                denom = f + k1 * (1.0 - b + b * (dl / avgdl))
                bm25_raw += idf * ((f * (k1 + 1.0)) / max(denom, 1e-6))

        if matched_q == 0 or bm25_raw <= 0:
            continue

        coverage = matched_q / len(unique_q)
        exact_boost = 0.16 if (len(q_norm) >= 2 and q_norm in content_lower) else 0.0
        bm25_norm = 1.0 - math.exp(-bm25_raw / 3.2)
        score = min(0.99, round(0.62 * bm25_norm + 0.28 * coverage + exact_boost, 4))
        scored.append((item, score))

    scored.sort(key=lambda pair: pair[1], reverse=True)
    return scored[:top_k]


def score_chunk_single(query: str, content: str) -> float:
    """Single-chunk relevance scorer (compatible helper over BM25 tokenizer)."""
    ranked = rank_chunks_bm25(query, [(0, content)], top_k=1)
    return ranked[0][1] if ranked else 0.0
