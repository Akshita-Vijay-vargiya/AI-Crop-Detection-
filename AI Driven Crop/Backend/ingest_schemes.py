"""
Curated Government Schemes Ingestion Utility.

Reads `Backend/scheme_data/curated_schemes.json` and upserts verified
Central & State schemes into MongoDB `government_schemes` without duplicates.
"""

import json
import os
from dotenv import load_dotenv
from pymongo import MongoClient

from models.scheme_model import GovernmentSchemeModel

load_dotenv()

DEFAULT_SCHEMES_FILE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "scheme_data",
    "curated_schemes.json",
)


def ingest_schemes(db, schemes):
    model = GovernmentSchemeModel(db)
    stats = {"inserted": 0, "updated": 0}
    for item in schemes:
        action, _ = model.upsert_scheme(item)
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

    with open(DEFAULT_SCHEMES_FILE, "r", encoding="utf-8") as f:
        schemes = json.load(f)

    stats = ingest_schemes(db, schemes)
    print("Government schemes ingestion complete:", stats)


if __name__ == "__main__":
    main()
