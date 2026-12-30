"""
Transparent rule-based recommendation & preliminary eligibility engine
for AgriCare AI Government Schemes & Subsidies.

Rules:
- No fabricated AI recommendations or arbitrary eligibility percentages.
- Excludes archived or unverified schemes from strong recommendations.
- Returns MORE_INFORMATION_REQUIRED when required criteria are missing.
- Returns SCHEME_INFORMATION_UNVERIFIED when scheme verification_status != 'verified'.
"""

from bson.objectid import ObjectId


def load_user_farm_context(db, user_id):
    """Safely read authenticated user's active farms and crop cycles (owner-scoped)."""
    if db is None or not user_id or not ObjectId.is_valid(str(user_id)):
        return {}
    uid = ObjectId(str(user_id))
    farms = list(db["farms"].find({"user_id": uid, "status": "active"}))
    cycles = list(db["crop_cycles"].find({"user_id": uid, "status": "active"}))

    states = [f.get("location", {}).get("state") for f in farms if f.get("location", {}).get("state")]
    districts = [f.get("location", {}).get("district") for f in farms if f.get("location", {}).get("district")]
    crops = [c.get("crop") for c in cycles if c.get("crop")]
    seasons = [c.get("season") for c in cycles if c.get("season")]

    return {
        "state": states[0] if states else None,
        "district": districts[0] if districts else None,
        "crops": sorted(set(crops)),
        "season": seasons[0] if seasons else None,
        "farm_count": len(farms),
    }


def evaluate_scheme_recommendations(schemes, profile):
    """Evaluate all schemes against farmer profile and return explainable results."""
    state = (profile.get("state") or "").strip()
    crops = [c.strip().lower() for c in (profile.get("crops") or []) if isinstance(c, str) and c.strip()]
    owned_land = profile.get("owned_land")
    season = (profile.get("season") or "").strip().lower()

    recommendations = []

    for scheme in schemes:
        if scheme.get("verification_status") != "verified":
            continue

        criteria = scheme.get("eligibility_criteria") or {}
        scheme_states = [s.lower() for s in (criteria.get("states") or [scheme.get("state", "")]) if s]
        scheme_crops = [c.lower() for c in (scheme.get("supported_crops") or []) if c]
        requires_ownership = bool(criteria.get("requires_land_ownership", False))
        scheme_seasons = [s.lower() for s in (criteria.get("seasons") or []) if s]

        reasons = []
        missing = []
        mismatched = False

        # 1. State applicability check
        if "all india" in scheme_states:
            reasons.append("Central / All-India applicability.")
        elif not state:
            missing.append("state")
        elif state.lower() in scheme_states:
            reasons.append(f"Applicable in your state ({state}).")
        else:
            mismatched = True
            reasons.append(f"Applicable only in {scheme.get('state')}, not {state}.")

        # 2. Land ownership check (when required by scheme)
        if requires_ownership:
            if owned_land is None:
                missing.append("land_ownership")
            elif owned_land is True:
                reasons.append("Landholding ownership requirement matched.")
            else:
                mismatched = True
                reasons.append("Scheme requires cultivable land ownership in farmer's name.")

        # 3. Crop applicability check
        if "all" in scheme_crops:
            reasons.append("Supports all agricultural crops.")
        elif not crops:
            missing.append("crops")
        elif any(c in scheme_crops for c in crops):
            matched_crops = [c for c in crops if c in scheme_crops]
            reasons.append(f"Supports your crop(s): {', '.join(matched_crops)}.")
        else:
            mismatched = True
            reasons.append(
                f"Your crop(s) did not match listed supported crops ({', '.join(scheme.get('supported_crops') or [])})."
            )

        # 4. Season check (optional)
        if scheme_seasons and season:
            if season in scheme_seasons:
                reasons.append(f"Applicable for {season} season.")
            else:
                reasons.append(f"Typically seasonal for {', '.join(criteria.get('seasons', []))}.")

        if mismatched:
            match_status = "NOT_CURRENTLY_MATCHING"
        elif missing:
            match_status = "MORE_INFORMATION_REQUIRED"
            reasons.append(f"Missing details to confirm relevance: {', '.join(missing)}.")
        else:
            match_status = "POTENTIALLY_RELEVANT"

        recommendations.append({
            "scheme": scheme,
            "match_status": match_status,
            "reasons": reasons,
            "missing_fields": missing,
            "official_source_url": scheme.get("official_source_url"),
            "last_verified_at": scheme.get("last_verified_at"),
        })

    order = {
        "POTENTIALLY_RELEVANT": 0,
        "MORE_INFORMATION_REQUIRED": 1,
        "NOT_CURRENTLY_MATCHING": 2,
    }
    recommendations.sort(key=lambda r: order.get(r["match_status"], 3))
    return recommendations


def check_scheme_eligibility(scheme, answers):
    """Evaluate a single scheme's verified eligibility questions."""
    if not scheme or scheme.get("verification_status") != "verified":
        return {
            "result": "SCHEME_INFORMATION_UNVERIFIED",
            "matched_conditions": [],
            "missing_conditions": [],
            "unmatched_conditions": [],
            "official_source_url": scheme.get("official_source_url") if scheme else None,
            "last_verified_at": scheme.get("last_verified_at") if scheme else None,
            "disclaimer": (
                "AgriCare AI provides preliminary guidance only. "
                "Always verify eligibility on the official government department portal."
            ),
        }

    criteria = scheme.get("eligibility_criteria") or {}
    questions = criteria.get("questions") or []
    answers = answers if isinstance(answers, dict) else {}

    matched = []
    missing = []
    unmatched = []

    for q in questions:
        key = q["key"]
        label = q["label"]
        expected = q.get("expected")
        val = answers.get(key)

        if val is None or val == "":
            missing.append(label)
        elif expected is not None:
            if isinstance(expected, bool):
                parsed = val if isinstance(val, bool) else str(val).strip().lower() in ("true", "yes", "1")
                if parsed == expected:
                    matched.append(label)
                else:
                    unmatched.append(label)
            elif val == expected:
                matched.append(label)
            else:
                unmatched.append(label)
        else:
            matched.append(label)

    if unmatched:
        status = "DOES_NOT_APPEAR_TO_MATCH"
    elif missing:
        status = "MORE_INFORMATION_REQUIRED"
    else:
        status = "LIKELY_MATCH"

    return {
        "result": status,
        "matched_conditions": matched,
        "missing_conditions": missing,
        "unmatched_conditions": unmatched,
        "official_source_url": scheme.get("official_source_url"),
        "last_verified_at": scheme.get("last_verified_at"),
        "disclaimer": (
            "AgriCare AI provides preliminary eligibility guidance for informational purposes. "
            "Final eligibility, benefits and application approval are determined by the concerned government department."
        ),
    }
