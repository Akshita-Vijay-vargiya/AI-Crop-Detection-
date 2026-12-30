from datetime import datetime, timezone
from bson.objectid import ObjectId
from pymongo import ASCENDING, DESCENDING


class ConversationModel:
    """MongoDB persistence for AgriMitra chat conversations."""

    def __init__(self, db):
        self.collection = db["conversations"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
            self.collection.create_index([("created_at", DESCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "title": doc.get("title", "New AgriMitra Chat"),
            "language": doc.get("language", "en"),
            "context_scan_id": str(doc["context_scan_id"]) if doc.get("context_scan_id") else None,
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
            "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
        }

    def create_conversation(self, user_id, title="New AgriMitra Chat", language="en", context_scan_id=None):
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": ObjectId(user_id),
            "title": title,
            "language": language,
            "context_scan_id": ObjectId(context_scan_id) if context_scan_id else None,
            "created_at": now,
            "updated_at": now,
        }
        result = self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return self._serialize(doc)

    def get_user_conversations(self, user_id, page=1, limit=20):
        query = {"user_id": ObjectId(user_id)}
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("updated_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        items = [self._serialize(doc) for doc in cursor]
        return items, total

    def get_conversation_by_id(self, conversation_id, user_id):
        doc = self.collection.find_one({
            "_id": ObjectId(conversation_id),
            "user_id": ObjectId(user_id),
        })
        return self._serialize(doc)

    def update_conversation(self, conversation_id, user_id, title=None, language=None):
        updates = {"updated_at": datetime.now(timezone.utc)}
        if title:
            updates["title"] = title
        if language:
            updates["language"] = language
        result = self.collection.update_one(
            {"_id": ObjectId(conversation_id), "user_id": ObjectId(user_id)},
            {"$set": updates},
        )
        return result.matched_count > 0

    def delete_conversation(self, conversation_id, user_id):
        result = self.collection.delete_one({
            "_id": ObjectId(conversation_id),
            "user_id": ObjectId(user_id),
        })
        return result.deleted_count > 0
