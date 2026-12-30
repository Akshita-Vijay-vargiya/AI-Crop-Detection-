import React from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import { useTranslation } from "react-i18next";

export function FeedbackActions({ messageId, currentFeedback, onFeedback }) {
  const { t } = useTranslation();

  return (
    <div className="mt-2.5 flex items-center gap-2 text-xs text-gray-500">
      <span>{t("agrimitra.was_helpful", "Helpful?")}</span>
      <button
        type="button"
        onClick={() => onFeedback(messageId, "helpful")}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors ${
          currentFeedback === "helpful"
            ? "bg-green-100 border-green-400 text-green-800 font-medium"
            : "bg-white border-gray-200 hover:bg-green-50 text-gray-600"
        }`}
      >
        <ThumbsUp className="size-3.5" />
        <span>{t("agrimitra.helpful", "Helpful")}</span>
      </button>
      <button
        type="button"
        onClick={() => onFeedback(messageId, "not_helpful")}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors ${
          currentFeedback === "not_helpful"
            ? "bg-red-50 border-red-300 text-red-700 font-medium"
            : "bg-white border-gray-200 hover:bg-red-50 text-gray-600"
        }`}
      >
        <ThumbsDown className="size-3.5" />
        <span>{t("agrimitra.not_helpful", "Not Helpful")}</span>
      </button>
    </div>
  );
}
