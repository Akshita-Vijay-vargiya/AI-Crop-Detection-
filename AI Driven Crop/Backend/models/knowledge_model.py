import hashlib
from datetime import datetime, timezone
from pymongo import ASCENDING, DESCENDING


class KnowledgeModel:
    """MongoDB persistence for verified agricultural knowledge_chunks."""

    def __init__(self, db):
        self.collection = db["knowledge_chunks"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("crop", ASCENDING), ("disease", ASCENDING), ("language", ASCENDING)])
            self.collection.create_index([("verified", ASCENDING)])
            self.collection.create_index([("created_at", DESCENDING)])
            self.collection.create_index([("chunk_key", ASCENDING)], unique=True, sparse=True)
        except Exception:
            pass

    @staticmethod
    def build_chunk_key(crop, disease, language, content):
        digest = hashlib.sha256(
            f"{crop.strip().lower()}|{disease.strip().lower()}|{language.strip().lower()}|{content.strip()}".encode("utf-8")
        ).hexdigest()
        return digest

    @staticmethod
    def serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "crop": doc.get("crop", "General"),
            "disease": doc.get("disease", "General"),
            "language": doc.get("language", "en"),
            "content": doc.get("content", ""),
            "source_name": doc.get("source_name", ""),
            "source_url": doc.get("source_url", ""),
            "verified": bool(doc.get("verified", False)),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
            "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
        }

    def upsert_chunk(
        self,
        crop,
        disease,
        language,
        content,
        source_name,
        source_url,
        verified,
        embedding,
    ):
        now = datetime.now(timezone.utc)
        chunk_key = self.build_chunk_key(crop, disease, language, content)
        existing = self.collection.find_one({"chunk_key": chunk_key})

        payload = {
            "crop": crop.strip(),
            "disease": disease.strip(),
            "language": language.strip().lower(),
            "content": content.strip(),
            "source_name": source_name.strip(),
            "source_url": source_url.strip() if source_url else "",
            "verified": bool(verified),
            "embedding": embedding,
            "chunk_key": chunk_key,
            "updated_at": now,
        }

        if existing:
            self.collection.update_one({"_id": existing["_id"]}, {"$set": payload})
            return "updated", str(existing["_id"])

        payload["created_at"] = now
        result = self.collection.insert_one(payload)
        return "inserted", str(result.inserted_id)

    def find_verified_chunks(self, crop=None, disease=None, language=None, limit=100):
        query = {"verified": True}
        if crop:
            query["crop"] = {"$regex": f"^{crop.strip()}$", "$options": "i"}
        if disease:
            query["disease"] = {"$regex": disease.strip(), "$options": "i"}
        if language:
            query["language"] = language.strip().lower()
        return list(self.collection.find(query).limit(limit))
