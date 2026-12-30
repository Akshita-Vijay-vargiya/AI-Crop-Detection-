import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Calendar,
  Edit2,
  ShieldAlert,
  MessageSquare,
  CheckCircle,
  Archive,
} from "lucide-react";
import { CropGrowthTracker } from "./CropGrowthTracker";

export function CropCycleDetails({
  cycle,
  farm,
  onBack,
  onEdit,
  onUpdateStage,
  onComplete,
  onArchive,
  onAssessRisk,
  onAskAgriMitra,
}) {
  const { t } = useTranslation();
  const [updatingStage, setUpdatingStage] = useState(false);
  const [actionError, setActionError] = useState("");

  if (!cycle) return null;

  const isArchived = cycle.status === "archived";
  const isCompleted = cycle.status === "completed";

  const handleStageUpdate = async (newStage) => {
    setUpdatingStage(true);
    setActionError("");
    try {
      await onUpdateStage(cycle._id, newStage);
    } catch (err) {
      setActionError(err?.message || t("farms.errors.update_stage_failed", "Failed to update growth stage."));
    } finally {
      setUpdatingStage(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:text-green-900"
        >
          <ArrowLeft className="size-4" />
          <span>{t("farms.back_to_farm", "Back to Farm")}</span>
        </button>

        <div className="flex flex-wrap gap-2">
          {!isArchived && (
            <button
              type="button"
              onClick={() => onEdit(cycle)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <Edit2 className="size-3.5" />
              <span>{t("farms.edit", "Edit")}</span>
            </button>
          )}
          {cycle.status === "active" && (
            <button
              type="button"
              onClick={() => onComplete(cycle)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              <CheckCircle className="size-3.5" />
              <span>{t("farms.mark_completed", "Mark Completed")}</span>
            </button>
          )}
          {!isArchived && (
            <button
              type="button"
              onClick={() => onArchive(cycle)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
            >
              <Archive className="size-3.5" />
              <span>{t("farms.archive", "Archive")}</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-md border border-green-100 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{cycle.crop}</h2>
            <p className="text-sm text-gray-600 mt-1">
              {farm?.farm_name} • {[cycle.variety, cycle.season].filter(Boolean).join(" • ") || "—"}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-800 capitalize">
            {t(`farms.cycle_status.${cycle.status}`, cycle.status)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-gray-50">
            <div className="text-xs text-gray-500 mb-1 flex items-center gap-1">
              <Calendar className="size-3.5" />
              <span>{t("farms.fields.sowing_date", "Sowing Date")}</span>
            </div>
            <div className="font-semibold text-gray-900">{cycle.sowing_date || "—"}</div>
          </div>

          <div className="p-3.5 rounded-xl bg-gray-50">
            <div className="text-xs text-gray-500 mb-1">
              {t("farms.fields.expected_harvest_date", "Expected Harvest Date")}
            </div>
            <div className="font-semibold text-gray-900">{cycle.expected_harvest_date || "—"}</div>
          </div>

          <div className="p-3.5 rounded-xl bg-gray-50">
            <div className="text-xs text-gray-500 mb-1">
              {t("farms.fields.actual_harvest_date", "Actual Harvest Date")}
            </div>
            <div className="font-semibold text-gray-900">{cycle.actual_harvest_date || "—"}</div>
          </div>
        </div>

        {cycle.notes && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-sm text-gray-800">
            <span className="font-semibold">{t("farms.fields.notes", "Notes")}: </span>
            {cycle.notes}
          </div>
        )}

        <CropGrowthTracker
          currentStage={cycle.growth_stage}
          onUpdateStage={!isArchived && !isCompleted ? handleStageUpdate : null}
          updating={updatingStage}
          disabled={isArchived || isCompleted}
        />

        <div className="flex flex-wrap gap-3 pt-2">
          {cycle.status === "active" && onAssessRisk && (
            <button
              type="button"
              onClick={() => onAssessRisk(cycle)}
              style={{ backgroundColor: "#15803d", color: "#ffffff" }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium hover:opacity-95"
            >
              <ShieldAlert className="size-4" />
              <span>{t("farms.assess_risk", "Assess Disease Risk")}</span>
            </button>
          )}

          {onAskAgriMitra && (
            <button
              type="button"
              onClick={() => onAskAgriMitra(null)}
              style={{ backgroundColor: "#166534", color: "#ffffff" }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium hover:opacity-95"
            >
              <MessageSquare className="size-4" />
              <span>{t("farms.ask_agrimitra_crop", "Ask AgriMitra about this Crop")}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
