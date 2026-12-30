import React from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

export function SourceReferences({ sources = [] }) {
  const { t } = useTranslation();

  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-green-100">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-green-800 mb-1.5">
        <BookOpen className="size-3.5" />
        <span>{t("agrimitra.sources", "Verified Sources")}</span>
      </div>
      <ul className="space-y-1">
        {sources.map((src, idx) => (
          <li key={idx} className="text-xs text-gray-600 flex items-center gap-1.5 flex-wrap">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-600" />
            <span className="font-medium text-gray-800">{src.source_name}</span>
            {(src.crop || src.disease) && (
              <span className="text-gray-500">
                ({[src.crop, src.disease].filter(Boolean).join(" - ")})
              </span>
            )}
            {src.source_url && (
              <a
                href={src.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-green-700 hover:underline"
              >
                <span>Link</span>
                <ExternalLink className="size-3" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
