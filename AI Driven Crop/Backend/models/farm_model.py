from datetime import datetime, timezone
from bson.objectid import ObjectId
from pymongo import ASCENDING, DESCENDING


class FarmModel:
    """MongoDB persistence for farmer `farms` collection."""

    def __init__(self, db):
        self.collection = db["farms"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
            self.collection.create_index([("user_id", ASCENDING), ("status", ASCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "farm_name": doc.get("farm_name"),
            "location": doc.get("location", {}),
            "area": doc.get("area"),
            "area_unit": doc.get("area_unit"),
            "soil_type": doc.get("soil_type"),
            "irrigation_type": doc.get("irrigation_type"),
            "description": doc.get("description"),
            "status": doc.get("status", "active"),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
            "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
        }

    def create_farm(self, user_id, data):
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": ObjectId(str(user_id)),
            "farm_name": data["farm_name"],
            "location": data["location"],
            "area": data["area"],
            "area_unit": data["area_unit"],
            "soil_type": data.get("soil_type"),
            "irrigation_type": data.get("irrigation_type"),
            "description": data.get("description"),
            "status": "active",
            "created_at": now,
            "updated_at": now,
        }
        result = self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return self._serialize(doc)

    def get_user_farms(self, user_id, status=None, page=1, limit=20):
        query = {"user_id": ObjectId(str(user_id))}
        if status in ("active", "archived"):
            query["status"] = status
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        return [self._serialize(doc) for doc in cursor], total

    def get_farm_by_id(self, farm_id, user_id):
        doc = self.collection.find_one({
            "_id": ObjectId(str(farm_id)),
            "user_id": ObjectId(str(user_id)),
        })
        return self._serialize(doc)

    def update_farm(self, farm_id, user_id, updates):
        payload = {**updates, "updated_at": datetime.now(timezone.utc)}
        doc = self.collection.find_one_and_update(
            {"_id": ObjectId(str(farm_id)), "user_id": ObjectId(str(user_id))},
            {"$set": payload},
            return_document=True,
        )
        return self._serialize(doc)

    def archive_farm(self, farm_id, user_id):
        return self.update_farm(farm_id, user_id, {"status": "archived"})


class CropCycleModel:
    """MongoDB persistence for `crop_cycles` linked to farms via `farm_id`."""

    def __init__(self, db):
        self.collection = db["crop_cycles"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("farm_id", ASCENDING)])
            self.collection.create_index([("user_id", ASCENDING), ("status", ASCENDING)])
            self.collection.create_index([("farm_id", ASCENDING), ("created_at", DESCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "farm_id": str(doc["farm_id"]),
            "crop": doc.get("crop"),
            "variety": doc.get("variety"),
            "season": doc.get("season"),
            "sowing_date": doc.get("sowing_date"),
            "expected_harvest_date": doc.get("expected_harvest_date"),
            "actual_harvest_date": doc.get("actual_harvest_date"),
            "growth_stage": doc.get("growth_stage"),
            "status": doc.get("status", "active"),
            "notes": doc.get("notes"),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
            "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
        }

    def create_cycle(self, user_id, farm_id, data):
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": ObjectId(str(user_id)),
            "farm_id": ObjectId(str(farm_id)),
            "crop": data["crop"],
            "variety": data.get("variety"),
            "season": data.get("season"),
            "sowing_date": data["sowing_date"],
            "expected_harvest_date": data.get("expected_harvest_date"),
            "actual_harvest_date": data.get("actual_harvest_date"),
            "growth_stage": data["growth_stage"],
            "status": "active",
            "notes": data.get("notes"),
            "created_at": now,
            "updated_at": now,
        }
        result = self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return self._serialize(doc)

    def get_farm_cycles(self, user_id, farm_id, status=None, page=1, limit=20):
        query = {
            "user_id": ObjectId(str(user_id)),
            "farm_id": ObjectId(str(farm_id)),
        }
        if status in ("active", "completed", "archived"):
            query["status"] = status
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        return [self._serialize(doc) for doc in cursor], total

    def get_cycle_by_id(self, cycle_id, user_id):
        doc = self.collection.find_one({
            "_id": ObjectId(str(cycle_id)),
            "user_id": ObjectId(str(user_id)),
        })
        return self._serialize(doc)

    def update_cycle(self, cycle_id, user_id, updates):
        payload = {**updates, "updated_at": datetime.now(timezone.utc)}
        doc = self.collection.find_one_and_update(
            {"_id": ObjectId(str(cycle_id)), "user_id": ObjectId(str(user_id))},
            {"$set": payload},
            return_document=True,
        )
        return self._serialize(doc)

    def archive_cycle(self, cycle_id, user_id):
        return self.update_cycle(cycle_id, user_id, {"status": "archived"})
