"""
Knowledge Base Ingestion Utility for AgriMitra RAG.

Reads verified agricultural documents, splits large texts into overlapping chunks,
generates embeddings (when OPENAI_API_KEY is configured), and upserts them into
MongoDB `knowledge_chunks` without creating duplicates.
"""

import json
import os
from dotenv import load_dotenv
from pymongo import MongoClient

from models.knowledge_model import KnowledgeModel
from services.embedding_service import EmbeddingService

load_dotenv()

DEFAULT_KNOWLEDGE_FILE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "knowledge_data",
    "verified_agri_knowledge.json",
)


def chunk_text(text, max_chars=700, overlap=100):
    """Split long agricultural documents into smaller overlapping chunks."""
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    chunks = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + max_chars)
        if end < len(cleaned):
            split_at = cleaned.rfind(". ", start, end)
            if split_at > start + 100:
                end = split_at + 1
        chunks.append(cleaned[start:end].strip())
        if end >= len(cleaned):
            break
        start = max(start + 1, end - overlap)
    return chunks


def ingest_documents(db, documents, embedding_service=None):
    """Ingest a list of verified agricultural documents into `knowledge_chunks`."""
    knowledge = KnowledgeModel(db)
    embedder = embedding_service or EmbeddingService()
    stats = {"inserted": 0, "updated": 0, "skipped_unverified": 0, "embeddings_generated": 0}

    for doc in documents:
        if not doc.get("verified", False):
            stats["skipped_unverified"] += 1
            continue

        crop = doc.get("crop", "General")
        disease = doc.get("disease", "General")
        language = doc.get("language", "en")
        source_name = doc.get("source_name", "").strip()
        source_url = doc.get("source_url", "").strip()
        if not source_name:
            stats["skipped_unverified"] += 1
            continue

        for chunk in chunk_text(doc.get("content", "")):
            embedding = None
            if embedder.is_configured():
                embed_input = f"Crop: {crop}\nDisease: {disease}\nSource: {source_name}\n{chunk}"
                embedding, _ = embedder.embed_text(embed_input)
                if embedding is not None:
                    stats["embeddings_generated"] += 1

            action, _ = knowledge.upsert_chunk(
                crop=crop,
                disease=disease,
                language=language,
                content=chunk,
                source_name=source_name,
                source_url=source_url,
                verified=True,
                embedding=embedding,
            )
            stats[action] += 1

    return stats


def main():
    mongo_uri = os.getenv("MONGO_URI", "mongodb://localhost:27017/ai_crop_detection")
    if mongo_uri.startswith("mongodb+srv://"):
        try:
            import dns.resolver
            resolver = dns.resolver.Resolver()
            resolver.nameservers = list(dict.fromkeys(list(resolver.nameservers) + ["8.8.8.8", "1.1.1.1"]))
            dns.resolver.default_resolver = resolver
        except Exception:
            pass
    client = MongoClient(mongo_uri)
    db = client.get_default_database(default="ai_crop_detection")

    with open(DEFAULT_KNOWLEDGE_FILE, "r", encoding="utf-8") as f:
        documents = json.load(f)

    stats = ingest_documents(db, documents)
    print("AgriMitra knowledge ingestion complete:", stats)


if __name__ == "__main__":
    main()
