from datetime import datetime, timezone
from bson.objectid import ObjectId
from pymongo import ASCENDING, DESCENDING


class MessageModel:
    """MongoDB persistence for AgriMitra chat messages and feedback."""

    def __init__(self, db):
        self.collection = db["messages"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING)])
            self.collection.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "conversation_id": str(doc["conversation_id"]),
            "user_id": str(doc["user_id"]),
            "role": doc.get("role"),
            "content": doc.get("content", ""),
            "language": doc.get("language", "en"),
            "sources": doc.get("sources", []),
            "feedback": doc.get("feedback"),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
        }

    def create_message(self, conversation_id, user_id, role, content, language="en", sources=None):
        now = datetime.now(timezone.utc)
        doc = {
            "conversation_id": ObjectId(conversation_id),
            "user_id": ObjectId(user_id),
            "role": role,
            "content": content,
            "language": language,
            "sources": sources or [],
            "feedback": None,
            "created_at": now,
        }
        result = self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return self._serialize(doc)

    def get_messages(self, conversation_id, user_id, page=1, limit=50):
        query = {
            "conversation_id": ObjectId(conversation_id),
            "user_id": ObjectId(user_id),
        }
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("created_at", ASCENDING)
            .skip(skip)
            .limit(limit)
        )
        items = [self._serialize(doc) for doc in cursor]
        return items, total

    def get_recent_context(self, conversation_id, user_id, limit=8):
        cursor = (
            self.collection.find({
                "conversation_id": ObjectId(conversation_id),
                "user_id": ObjectId(user_id),
            })
            .sort("created_at", DESCENDING)
            .limit(limit)
        )
        docs = list(cursor)
        docs.reverse()
        return [self._serialize(doc) for doc in docs]

    def set_feedback(self, message_id, user_id, feedback):
        result = self.collection.find_one_and_update(
            {"_id": ObjectId(message_id), "user_id": ObjectId(user_id)},
            {"$set": {"feedback": feedback}},
            return_document=True,
        )
        return self._serialize(result)

    def delete_by_conversation(self, conversation_id, user_id):
        result = self.collection.delete_many({
            "conversation_id": ObjectId(conversation_id),
            "user_id": ObjectId(user_id),
        })
        return result.deleted_count
