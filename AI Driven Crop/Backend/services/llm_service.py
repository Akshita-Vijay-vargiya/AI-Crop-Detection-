import os
import logging
from openai import OpenAI

logger = logging.getLogger(__name__)


def _is_placeholder(key):
    return not key or "..." in key or "your-" in key.lower() or "aapki-" in key.lower()


class LLMService:
    """Calls OpenAI, Google Gemini, or Groq (OpenAI-compatible) for grounded AgriMitra responses."""

    def __init__(self):
        self.timeout = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "25"))
        self.provider, self.api_key, self.base_url, self.model = self._resolve_provider()

    @staticmethod
    def _resolve_provider():
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not _is_placeholder(gemini_key):
            return (
                "gemini",
                gemini_key,
                "https://generativelanguage.googleapis.com/v1beta/openai/",
                os.getenv("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite").strip(),
            )

        groq_key = os.getenv("GROQ_API_KEY", "").strip()
        if not _is_placeholder(groq_key):
            return (
                "groq",
                groq_key,
                "https://api.groq.com/openai/v1",
                os.getenv("GROQ_CHAT_MODEL", "llama-3.3-70b-versatile").strip(),
            )

        openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        if not _is_placeholder(openai_key):
            return (
                "openai",
                openai_key,
                None,
                os.getenv("OPENAI_CHAT_MODEL", "gpt-4o-mini").strip(),
            )

        return None, "", None, ""

    def is_configured(self):
        return bool(self.api_key)

    def generate_answer(self, messages):
        if not self.is_configured():
            return None, "AI API key not configured. Add GEMINI_API_KEY, GROQ_API_KEY, or OPENAI_API_KEY in Backend/.env."
        try:
            kwargs = {"api_key": self.api_key, "timeout": self.timeout}
            if self.base_url:
                kwargs["base_url"] = self.base_url
            client = OpenAI(**kwargs)
            response = client.chat.completions.create(
                model=self.model,
                messages=messages,
                temperature=0.2,
                max_tokens=700,
            )
            text = (response.choices[0].message.content or "").strip()
            if not text:
                return None, "AI provider returned an empty response."
            return text, None
        except Exception as exc:
            logger.warning("LLM generation failed (%s): %s", self.provider, type(exc).__name__)
            return None, f"AI provider unavailable ({type(exc).__name__}). Please check your API key."
