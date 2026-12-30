import React from "react";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

export function SuggestedQuestions({ suggestions = [], onSelect, disabled = false }) {
  const { t } = useTranslation();

  if (!suggestions.length) return null;

  return (
    <div className="px-4 py-2.5 border-t border-green-100 bg-green-50/40">
      <div className="flex items-center gap-1.5 text-xs font-medium text-green-800 mb-2">
        <Sparkles className="size-3.5" />
        <span>{t("agrimitra.suggested_questions", "Suggested Questions")}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((question, idx) => (
          <button
            key={idx}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(question)}
            className="text-xs sm:text-sm px-3 py-1.5 rounded-full bg-white border border-green-200 text-green-800 hover:bg-green-100 hover:border-green-300 transition-colors disabled:opacity-50 text-left"
          >
            {question}
          </button>
        ))}
      </div>
    </div>
  );
}
