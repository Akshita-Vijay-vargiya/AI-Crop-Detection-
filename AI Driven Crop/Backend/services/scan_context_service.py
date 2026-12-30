from bson.objectid import ObjectId
from utils.validators import is_valid_object_id


def get_authorized_scan(db, scan_id, user_id):
    """Fetch a scan document only if it belongs to the authenticated user."""
    if not is_valid_object_id(scan_id):
        return None, "Invalid scan_id format", 400

    scan_doc = db["scans"].find_one({"_id": ObjectId(scan_id)})
    if not scan_doc:
        return None, "Scan not found", 404

    owner_id = str(scan_doc.get("user_id")) if scan_doc.get("user_id") else None
    if owner_id != str(user_id):
        return None, "Unauthorized access to scan", 403

    ts = scan_doc.get("timestamp")
    return {
        "scan_id": str(scan_doc["_id"]),
        "crop": scan_doc.get("crop", "Unknown"),
        "disease": scan_doc.get("disease", "Unknown"),
        "severity": scan_doc.get("severity", "Unknown"),
        "confidence": float(scan_doc.get("confidence", 0.0)),
        "timestamp": ts.isoformat() + "Z" if ts else None,
    }, None, 200
