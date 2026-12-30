import re
import time
from collections import defaultdict, deque
from threading import Lock
from bson.objectid import ObjectId

SUPPORTED_LANGUAGES = {"en", "hi", "mr", "gu", "pa", "ta"}
ALLOWED_FEEDBACK = {"helpful", "not_helpful"}
MAX_MESSAGE_LENGTH = 2000
MAX_TITLE_LENGTH = 120

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(your\s+)?(system|safety)\s+(prompt|rules)", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api\s+key|secrets?)", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(in\s+)?developer\s+mode", re.IGNORECASE),
]


def is_valid_object_id(value):
    """Return True if value is a valid MongoDB ObjectId string."""
    if not value or not isinstance(value, str):
        return False
    return ObjectId.is_valid(value.strip())


def validate_language(lang, default="en"):
    """Validate and normalize language code against supported languages."""
    if lang is None or str(lang).strip() == "":
        return default, None
    normalized = str(lang).strip().lower().split("-")[0]
    if normalized not in SUPPORTED_LANGUAGES:
        return None, f"Unsupported language '{lang}'. Supported: {', '.join(sorted(SUPPORTED_LANGUAGES))}"
    return normalized, None


def validate_message_content(content, max_length=MAX_MESSAGE_LENGTH):
    """Validate chat message text is non-empty and within length limits."""
    if not isinstance(content, str):
        return None, "Message content must be a string"
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", content).strip()
    if not cleaned:
        return None, "Message content cannot be empty"
    if len(cleaned) > max_length:
        return None, f"Message exceeds maximum length of {max_length} characters"
    return cleaned, None


def validate_title(title, default="New AgriMitra Chat"):
    """Validate optional conversation title."""
    if title is None:
        return default, None
    if not isinstance(title, str):
        return None, "Title must be a string"
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", title).strip()
    if not cleaned:
        return default, None
    return cleaned[:MAX_TITLE_LENGTH], None


def validate_feedback(feedback):
    """Validate feedback value ('helpful' or 'not_helpful')."""
    if not isinstance(feedback, str):
        return None, "Feedback must be 'helpful' or 'not_helpful'"
    normalized = feedback.strip().lower()
    if normalized not in ALLOWED_FEEDBACK:
        return None, "Feedback must be 'helpful' or 'not_helpful'"
    return normalized, None


def validate_pagination(page_raw, limit_raw, default_limit=20, max_limit=50):
    """Parse and clamp pagination query parameters."""
    try:
        page = int(page_raw) if page_raw is not None else 1
        limit = int(limit_raw) if limit_raw is not None else default_limit
    except (ValueError, TypeError):
        return None, None, "Invalid pagination parameters"
    page = max(1, page)
    limit = max(1, min(limit, max_limit))
    return page, limit, None


def is_prompt_injection_attempt(text):
    """Detect common prompt-injection phrases attempting to override system rules."""
    if not text:
        return False
    return any(pattern.search(text) for pattern in _INJECTION_PATTERNS)


class RateLimiter:
    """Thread-safe sliding-window per-key rate limiter."""

    def __init__(self, max_requests=30, window_seconds=60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key):
        now = time.time()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[str(key)]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - q[0])))
                return False, retry_after
            q.append(now)
            return True, 0
