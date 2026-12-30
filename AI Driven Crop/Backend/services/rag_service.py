import math
import os
import re
import logging
from pymongo.errors import OperationFailure

logger = logging.getLogger(__name__)

_STOPWORDS = {
    "what", "is", "are", "the", "a", "an", "in", "on", "of", "for", "to", "how",
    "can", "i", "my", "why", "do", "does", "with", "and", "or", "this", "that",
    "about", "please", "explain", "tell", "me", "kya", "hai", "kaise", "mera",
}


def _cosine_similarity(vec_a, vec_b):
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _tokenize(text):
    return {
        tok for tok in re.findall(r"[a-zA-Z0-9\u0900-\u0DFF]+", (text or "").lower())
        if len(tok) > 1 and tok not in _STOPWORDS
    }


class RAGService:
    """Retrieves verified agricultural knowledge chunks via Atlas Vector Search or documented fallback."""

    def __init__(self, db):
        self.collection = db["knowledge_chunks"]
        self.index_name = os.getenv("MONGO_VECTOR_INDEX", "knowledge_vector_index").strip()

    @staticmethod
    def _format_chunk(doc, score=0.0):
        return {
            "id": str(doc.get("_id", "")),
            "crop": doc.get("crop", "General"),
            "disease": doc.get("disease", "General"),
            "language": doc.get("language", "en"),
            "content": doc.get("content", ""),
            "source_name": doc.get("source_name", ""),
            "source_url": doc.get("source_url", ""),
            "verified": bool(doc.get("verified", False)),
            "score": round(float(score), 4),
        }

    @staticmethod
    def _dedup_sources(chunks):
        seen = set()
        sources = []
        for ch in chunks:
            key = (ch.get("source_name"), ch.get("source_url"), ch.get("crop"), ch.get("disease"))
            if key in seen:
                continue
            seen.add(key)
            sources.append({
                "source_name": ch.get("source_name", ""),
                "source_url": ch.get("source_url", ""),
                "crop": ch.get("crop", "General"),
                "disease": ch.get("disease", "General"),
            })
        return sources

    def _build_metadata_filter(self, crop=None, disease=None):
        flt = {"verified": {"$eq": True}}
        if crop:
            flt["crop"] = {"$eq": crop}
        if disease:
            flt["disease"] = {"$eq": disease}
        return flt

    def _atlas_vector_search(self, query_embedding, top_k=4, crop=None, disease=None):
        pipeline = [
            {
                "$vectorSearch": {
                    "index": self.index_name,
                    "path": "embedding",
                    "queryVector": query_embedding,
                    "numCandidates": max(40, top_k * 10),
                    "limit": top_k,
                    "filter": self._build_metadata_filter(crop=crop, disease=disease),
                }
            },
            {
                "$project": {
                    "crop": 1,
                    "disease": 1,
                    "language": 1,
                    "content": 1,
                    "source_name": 1,
                    "source_url": 1,
                    "verified": 1,
                    "score": {"$meta": "vectorSearchScore"},
                }
            },
        ]
        return list(self.collection.aggregate(pipeline))

    def retrieve(self, query_text, query_embedding=None, crop=None, disease=None, top_k=4):
        """
        Retrieve verified knowledge chunks.
        1. Attempts MongoDB Atlas $vectorSearch when query_embedding is present.
        2. Falls back explicitly to cosine similarity over stored embeddings or keyword overlap,
           and reports the exact retrieval_mode.
        """
        atlas_note = None

        if query_embedding:
            try:
                docs = self._atlas_vector_search(query_embedding, top_k=top_k, crop=crop, disease=disease)
                if not docs and (crop or disease):
                    docs = self._atlas_vector_search(query_embedding, top_k=top_k)
                if docs:
                    chunks = [self._format_chunk(d, d.get("score", 0.0)) for d in docs]
                    return {
                        "chunks": chunks,
                        "sources": self._dedup_sources(chunks),
                        "retrieval_mode": "atlas_vector_search",
                        "vector_search_note": None,
                    }
            except OperationFailure as exc:
                atlas_note = (
                    f"MongoDB Atlas Vector Search index '{self.index_name}' is not active; "
                    "using documented cosine/keyword fallback."
                )
                logger.info("Atlas $vectorSearch unavailable (%s); using fallback.", exc.code)
            except Exception as exc:
                atlas_note = f"Vector search unavailable ({type(exc).__name__}); using fallback."
                logger.info("Vector search fallback triggered: %s", type(exc).__name__)

        # Load verified chunks with optional crop/disease metadata filtering
        base_query = {"verified": True}
        filtered_docs = []
        if crop or disease:
            meta_query = dict(base_query)
            if crop:
                meta_query["crop"] = {"$regex": f"^{re.escape(crop.strip())}$", "$options": "i"}
            if disease:
                meta_query["disease"] = {"$regex": re.escape(disease.strip()), "$options": "i"}
            filtered_docs = list(self.collection.find(meta_query).limit(100))

        candidate_docs = filtered_docs if filtered_docs else list(self.collection.find(base_query).limit(200))
        if not candidate_docs:
            return {
                "chunks": [],
                "sources": [],
                "retrieval_mode": "none",
                "vector_search_note": atlas_note or "No verified knowledge_chunks found in MongoDB.",
            }

        # Cosine similarity fallback when embeddings exist
        if query_embedding and any(isinstance(d.get("embedding"), list) and d["embedding"] for d in candidate_docs):
            scored = []
            for doc in candidate_docs:
                emb = doc.get("embedding")
                if isinstance(emb, list) and emb:
                    sim = _cosine_similarity(query_embedding, emb)
                    if sim >= 0.25:
                        scored.append((sim, doc))
            scored.sort(key=lambda item: item[0], reverse=True)
            top = scored[:top_k]
            chunks = [self._format_chunk(doc, score) for score, doc in top]
            return {
                "chunks": chunks,
                "sources": self._dedup_sources(chunks),
                "retrieval_mode": "cosine_fallback",
                "vector_search_note": atlas_note or "Using cosine similarity fallback over stored embeddings.",
            }

        # Keyword overlap fallback when embeddings are unavailable
        q_tokens = _tokenize(query_text)
        if crop:
            q_tokens.update(_tokenize(crop))
        if disease:
            q_tokens.update(_tokenize(disease))

        scored_kw = []
        for doc in candidate_docs:
            doc_tokens = _tokenize(
                f"{doc.get('crop', '')} {doc.get('disease', '')} {doc.get('content', '')}"
            )
            overlap = len(q_tokens.intersection(doc_tokens))
            if overlap > 0:
                score = overlap / max(1, len(q_tokens))
                scored_kw.append((score, doc))

        scored_kw.sort(key=lambda item: item[0], reverse=True)
        chunks = [self._format_chunk(doc, score) for score, doc in scored_kw[:top_k]]
        return {
            "chunks": chunks,
            "sources": self._dedup_sources(chunks),
            "retrieval_mode": "keyword_fallback" if chunks else "none",
            "vector_search_note": atlas_note or "Using verified keyword fallback (embeddings unavailable).",
        }
