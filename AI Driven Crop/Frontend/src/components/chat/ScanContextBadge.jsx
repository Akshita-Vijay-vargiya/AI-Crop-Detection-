import React from "react";
import { Scan, X } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ScanContextBadge({ scanContext, onClear }) {
  const { t } = useTranslation();

  if (!scanContext) return null;

  const confPct =
    scanContext.confidence <= 1
      ? Math.round(scanContext.confidence * 100)
      : Math.round(scanContext.confidence);

  return (
    <div className="mx-4 mt-3 px-3.5 py-2.5 bg-green-50 border border-green-200 rounded-xl flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="bg-green-600 text-white p-1.5 rounded-lg flex-shrink-0">
          <Scan className="size-4" />
        </div>
        <div className="text-xs sm:text-sm text-green-900 truncate">
          <span className="font-semibold">
            {t("agrimitra.scan_context", "Scan Context")}:
          </span>{" "}
          <span>{scanContext.crop}</span>
          {" • "}
          <span className="font-medium">{scanContext.disease}</span>
          {" • "}
          <span className="text-green-700 font-semibold">{confPct}%</span>
        </div>
      </div>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          className="text-green-700 hover:text-green-900 p-1 rounded"
          aria-label="Clear scan context"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
