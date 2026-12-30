import React from "react";
import { useTranslation } from "react-i18next";
import { Check, Sprout } from "lucide-react";

export const GROWTH_STAGES = [
  "germination",
  "seedling",
  "vegetative",
  "flowering",
  "fruiting",
  "maturation",
  "harvested",
];

export function CropGrowthTracker({
  currentStage = "seedling",
  onUpdateStage,
  updating = false,
  disabled = false,
}) {
  const { t } = useTranslation();
  const currentIdx = Math.max(0, GROWTH_STAGES.indexOf((currentStage || "seedling").toLowerCase()));
  const nextStage = currentIdx < GROWTH_STAGES.length - 1 ? GROWTH_STAGES[currentIdx + 1] : null;

  return (
    <div className="bg-green-50/70 border border-green-200 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Sprout className="size-5 text-green-700" />
          <h4 className="text-sm font-semibold text-gray-900">
            {t("farms.growth_progress", "Crop Growth Stage Progress")}
          </h4>
        </div>

        {onUpdateStage && nextStage && !disabled && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onUpdateStage(nextStage)}
            style={{ backgroundColor: "#15803d", color: "#ffffff" }}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium hover:opacity-95 disabled:opacity-60"
          >
            {updating
              ? t("farms.updating", "Updating...")
              : `${t("farms.update_stage_to", "Advance to")}: ${t(`farms.stages.${nextStage}`, nextStage)}`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {GROWTH_STAGES.map((stage, idx) => {
          const isCompleted = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const label = t(`farms.stages.${stage}`, stage.charAt(0).toUpperCase() + stage.slice(1));

          return (
            <button
              key={stage}
              type="button"
              disabled={disabled || updating || !onUpdateStage || isCurrent}
              onClick={() => onUpdateStage?.(stage)}
              title={onUpdateStage && !disabled ? label : undefined}
              style={{
                backgroundColor: isCurrent ? "#15803d" : isCompleted ? "#dcfce7" : "#ffffff",
                color: isCurrent ? "#ffffff" : isCompleted ? "#166534" : "#6b7280",
                border: isCurrent
                  ? "2px solid #14532d"
                  : isCompleted
                  ? "1px solid #86efac"
                  : "1px solid #e5e7eb",
              }}
              className="rounded-xl px-2.5 py-2 text-center transition-all disabled:cursor-default flex flex-col items-center justify-center gap-1"
            >
              <div className="flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold">
                {isCompleted ? <Check className="size-3.5" /> : idx + 1}
              </div>
              <span className="text-xs font-medium leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
