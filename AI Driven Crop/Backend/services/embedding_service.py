import os
import logging
from openai import OpenAI

logger = logging.getLogger(__name__)


def _is_placeholder(key):
    return not key or "..." in key or "your-" in key.lower() or "aapki-" in key.lower()


class EmbeddingService:
    """Generates multilingual vector embeddings using Gemini or OpenAI."""

    def __init__(self):
        self.timeout = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "15"))
        self.provider, self.api_key, self.base_url, self.model = self._resolve_provider()

    @staticmethod
    def _resolve_provider():
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not _is_placeholder(gemini_key):
            return (
                "gemini",
                gemini_key,
                "https://generativelanguage.googleapis.com/v1beta/openai/",
                os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001").strip(),
            )

        openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        if not _is_placeholder(openai_key):
            return (
                "openai",
                openai_key,
                None,
                os.getenv("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small").strip(),
            )

        return None, "", None, ""

    def is_configured(self):
        return bool(self.api_key)

    def embed_text(self, text):
        if not self.is_configured():
            return None, "No embedding API key configured"
        try:
            kwargs = {"api_key": self.api_key, "timeout": self.timeout}
            if self.base_url:
                kwargs["base_url"] = self.base_url
            client = OpenAI(**kwargs)
            response = client.embeddings.create(model=self.model, input=text)
            return response.data[0].embedding, None
        except Exception as exc:
            logger.warning("Embedding generation failed (%s): %s", self.provider, type(exc).__name__)
            return None, f"Embedding provider error: {type(exc).__name__}"
