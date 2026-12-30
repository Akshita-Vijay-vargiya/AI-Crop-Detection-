from datetime import datetime, timezone
from bson.objectid import ObjectId
from pymongo import ASCENDING, DESCENDING


class RiskAssessmentModel:
    """MongoDB persistence for disease risk assessments in `risk_assessments`."""

    def __init__(self, db):
        self.collection = db["risk_assessments"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
            self.collection.create_index([("crop", ASCENDING), ("city", ASCENDING), ("created_at", DESCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "city": doc.get("city"),
            "crop": doc.get("crop"),
            "overall_risk_level": doc.get("overall_risk_level", "INSUFFICIENT_DATA"),
            "disease_risks": doc.get("disease_risks", []),
            "weather_snapshot": doc.get("weather_snapshot"),
            "engine_version": doc.get("engine_version"),
            "disclaimer": doc.get("disclaimer"),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
        }

    def create_assessment(self, user_id, assessment_data):
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": ObjectId(str(user_id)),
            "city": assessment_data.get("city"),
            "crop": assessment_data.get("crop"),
            "overall_risk_level": assessment_data.get("overall_risk_level", "INSUFFICIENT_DATA"),
            "disease_risks": assessment_data.get("disease_risks", []),
            "weather_snapshot": assessment_data.get("weather_snapshot"),
            "engine_version": assessment_data.get("engine_version"),
            "disclaimer": assessment_data.get("disclaimer"),
            "created_at": now,
        }
        result = self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return self._serialize(doc)

    def get_user_assessments(self, user_id, page=1, limit=20):
        query = {"user_id": ObjectId(str(user_id))}
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        items = [self._serialize(doc) for doc in cursor]
        return items, total

    def get_assessment_by_id(self, assessment_id, user_id):
        doc = self.collection.find_one({
            "_id": ObjectId(str(assessment_id)),
            "user_id": ObjectId(str(user_id)),
        })
        return self._serialize(doc)
