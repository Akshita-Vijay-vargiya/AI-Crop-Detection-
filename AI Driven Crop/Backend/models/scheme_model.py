from datetime import datetime, timezone
from bson.objectid import ObjectId
from pymongo import ASCENDING, DESCENDING


ALLOWED_TRACKER_STATUSES = {
    "INTERESTED",
    "PLANNING",
    "DOCUMENTS_PENDING",
    "APPLIED",
    "APPROVED",
    "REJECTED",
    "NEEDS_CORRECTION",
}


class GovernmentSchemeModel:
    """MongoDB persistence for curated `government_schemes` catalogue."""

    def __init__(self, db):
        self.collection = db["government_schemes"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("scheme_level", ASCENDING), ("state", ASCENDING), ("category", ASCENDING)])
            self.collection.create_index([("verification_status", ASCENDING), ("last_verified_at", DESCENDING)])
            self.collection.create_index([("scheme_slug", ASCENDING)], unique=True, sparse=True)
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "scheme_slug": doc.get("scheme_slug"),
            "scheme_name": doc.get("scheme_name"),
            "official_scheme_name": doc.get("official_scheme_name"),
            "short_description": doc.get("short_description"),
            "short_description_hi": doc.get("short_description_hi"),
            "detailed_description": doc.get("detailed_description"),
            "detailed_description_hi": doc.get("detailed_description_hi"),
            "scheme_level": doc.get("scheme_level"),
            "state": doc.get("state"),
            "department": doc.get("department"),
            "category": doc.get("category"),
            "scheme_type": doc.get("scheme_type"),
            "benefit_description": doc.get("benefit_description"),
            "benefit_description_hi": doc.get("benefit_description_hi"),
            "eligibility_criteria": doc.get("eligibility_criteria", {}),
            "supported_crops": doc.get("supported_crops", []),
            "applicable_landholding": doc.get("applicable_landholding"),
            "required_documents": doc.get("required_documents", []),
            "required_documents_hi": doc.get("required_documents_hi", []),
            "application_process": doc.get("application_process"),
            "application_process_hi": doc.get("application_process_hi"),
            "application_url": doc.get("application_url"),
            "official_source_url": doc.get("official_source_url"),
            "helpline": doc.get("helpline"),
            "application_status": doc.get("application_status"),
            "effective_from": doc.get("effective_from"),
            "effective_until": doc.get("effective_until"),
            "last_verified_at": (
                doc["last_verified_at"].isoformat()
                if hasattr(doc.get("last_verified_at"), "isoformat")
                else doc.get("last_verified_at")
            ),
            "verification_status": doc.get("verification_status", "needs_verification"),
            "created_at": doc["created_at"].isoformat() if hasattr(doc.get("created_at"), "isoformat") else None,
            "updated_at": doc["updated_at"].isoformat() if hasattr(doc.get("updated_at"), "isoformat") else None,
        }

    def upsert_scheme(self, data):
        now = datetime.now(timezone.utc)
        slug = data.get("scheme_slug") or data["scheme_name"].lower().replace(" ", "-")
        existing = self.collection.find_one({"scheme_slug": slug})

        payload = {
            **data,
            "scheme_slug": slug,
            "updated_at": now,
        }
        if existing:
            self.collection.update_one({"_id": existing["_id"]}, {"$set": payload})
            return "updated", str(existing["_id"])

        payload["created_at"] = now
        res = self.collection.insert_one(payload)
        return "inserted", str(res.inserted_id)

    def create_scheme(self, data):
        now = datetime.now(timezone.utc)
        doc = {**data, "created_at": now, "updated_at": now}
        res = self.collection.insert_one(doc)
        doc["_id"] = res.inserted_id
        return self._serialize(doc)

    def update_scheme(self, scheme_id, updates):
        payload = {**updates, "updated_at": datetime.now(timezone.utc)}
        doc = self.collection.find_one_and_update(
            {"_id": ObjectId(str(scheme_id))},
            {"$set": payload},
            return_document=True,
        )
        return self._serialize(doc)

    def list_schemes(self, filters=None, page=1, limit=20):
        filters = filters or {}
        query = {"verification_status": {"$ne": "archived"}}

        if filters.get("scheme_level"):
            query["scheme_level"] = filters["scheme_level"].strip().lower()
        if filters.get("state"):
            st = filters["state"].strip()
            query["$or"] = [
                {"state": {"$regex": f"^{st}$", "$options": "i"}},
                {"state": "All India"},
            ]
        if filters.get("category"):
            query["category"] = {"$regex": f"^{filters['category'].strip()}$", "$options": "i"}
        if filters.get("scheme_type"):
            query["scheme_type"] = filters["scheme_type"].strip().lower()
        if filters.get("application_status"):
            query["application_status"] = filters["application_status"].strip().lower()
        if filters.get("crop"):
            crop = filters["crop"].strip()
            query["supported_crops"] = {"$in": [crop, "All"]}
        if filters.get("search"):
            s = filters["search"].strip()
            search_clause = [
                {"scheme_name": {"$regex": s, "$options": "i"}},
                {"official_scheme_name": {"$regex": s, "$options": "i"}},
                {"short_description": {"$regex": s, "$options": "i"}},
                {"department": {"$regex": s, "$options": "i"}},
            ]
            if "$or" in query:
                query = {"$and": [query, {"$or": search_clause}]}
            else:
                query["$or"] = search_clause

        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("last_verified_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        return [self._serialize(doc) for doc in cursor], total

    def get_all_active_schemes(self):
        cursor = self.collection.find({"verification_status": {"$ne": "archived"}})
        return [self._serialize(doc) for doc in cursor]

    def get_scheme_by_id(self, scheme_id):
        doc = self.collection.find_one({"_id": ObjectId(str(scheme_id))})
        return self._serialize(doc)


class SchemeBookmarkModel:
    """MongoDB persistence for user `scheme_bookmarks`."""

    def __init__(self, db):
        self.collection = db["scheme_bookmarks"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("scheme_id", ASCENDING)], unique=True)
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "scheme_id": str(doc["scheme_id"]),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
        }

    def add_bookmark(self, user_id, scheme_id):
        uid = ObjectId(str(user_id))
        sid = ObjectId(str(scheme_id))
        existing = self.collection.find_one({"user_id": uid, "scheme_id": sid})
        if existing:
            return self._serialize(existing), True

        doc = {"user_id": uid, "scheme_id": sid, "created_at": datetime.now(timezone.utc)}
        res = self.collection.insert_one(doc)
        doc["_id"] = res.inserted_id
        return self._serialize(doc), False

    def get_user_bookmarks(self, user_id):
        cursor = self.collection.find({"user_id": ObjectId(str(user_id))}).sort("created_at", DESCENDING)
        return [self._serialize(doc) for doc in cursor]

    def remove_bookmark(self, user_id, scheme_id):
        res = self.collection.delete_one({
            "user_id": ObjectId(str(user_id)),
            "scheme_id": ObjectId(str(scheme_id)),
        })
        return res.deleted_count > 0


class SchemeApplicationModel:
    """MongoDB persistence for farmer-maintained `scheme_application_tracker`."""

    def __init__(self, db):
        self.collection = db["scheme_application_tracker"]
        self._ensure_indexes()

    def _ensure_indexes(self):
        try:
            self.collection.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
            self.collection.create_index([("user_id", ASCENDING), ("scheme_id", ASCENDING)])
        except Exception:
            pass

    @staticmethod
    def _serialize(doc):
        if not doc:
            return None
        return {
            "_id": str(doc["_id"]),
            "user_id": str(doc["user_id"]),
            "scheme_id": str(doc["scheme_id"]),
            "application_status": doc.get("application_status", "INTERESTED"),
            "application_reference": doc.get("application_reference"),
            "notes": doc.get("notes"),
            "applied_at": doc.get("applied_at"),
            "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
            "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
        }

    def create_application(self, user_id, scheme_id, data):
        now = datetime.now(timezone.utc)
        doc = {
            "user_id": ObjectId(str(user_id)),
            "scheme_id": ObjectId(str(scheme_id)),
            "application_status": data["application_status"],
            "application_reference": data.get("application_reference"),
            "notes": data.get("notes"),
            "applied_at": data.get("applied_at"),
            "created_at": now,
            "updated_at": now,
        }
        res = self.collection.insert_one(doc)
        doc["_id"] = res.inserted_id
        return self._serialize(doc)

    def get_user_applications(self, user_id, page=1, limit=20):
        query = {"user_id": ObjectId(str(user_id))}
        total = self.collection.count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            self.collection.find(query)
            .sort("updated_at", DESCENDING)
            .skip(skip)
            .limit(limit)
        )
        return [self._serialize(doc) for doc in cursor], total

    def get_application_by_id(self, application_id, user_id):
        doc = self.collection.find_one({
            "_id": ObjectId(str(application_id)),
            "user_id": ObjectId(str(user_id)),
        })
        return self._serialize(doc)

    def update_application(self, application_id, user_id, updates):
        payload = {**updates, "updated_at": datetime.now(timezone.utc)}
        doc = self.collection.find_one_and_update(
            {"_id": ObjectId(str(application_id)), "user_id": ObjectId(str(user_id))},
            {"$set": payload},
            return_document=True,
        )
        return self._serialize(doc)

    def delete_application(self, application_id, user_id):
        res = self.collection.delete_one({
            "_id": ObjectId(str(application_id)),
            "user_id": ObjectId(str(user_id)),
        })
        return res.deleted_count > 0
