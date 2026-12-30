import React from "react";
import { useTranslation } from "react-i18next";
import { Calendar, Eye, Edit2, Archive, ShieldAlert, Sprout } from "lucide-react";

const STATUS_BADGE = {
  active: { bg: "#dcfce7", text: "#166534", border: "#86efac" },
  completed: { bg: "#dbeafe", text: "#1e40af", border: "#93c5fd" },
  archived: { bg: "#f3f4f6", text: "#4b5563", border: "#d1d5db" },
};

export function CropCycleCard({
  cycle,
  onView,
  onEdit,
  onArchive,
  onAssessRisk,
}) {
  const { t } = useTranslation();
  const status = cycle.status || "active";
  const badge = STATUS_BADGE[status] || STATUS_BADGE.active;

  return (
    <div className="bg-white rounded-2xl border border-green-100 shadow-sm p-5 flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-start justify-between gap-3 mb-2">
          <div>
            <h4 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Sprout className="size-4 text-green-700" />
              <span>{cycle.crop}</span>
            </h4>
            <p className="text-xs text-gray-500">
              {[cycle.variety, cycle.season].filter(Boolean).join(" • ") || "—"}
            </p>
          </div>
          <span
            style={{
              backgroundColor: badge.bg,
              color: badge.text,
              border: `1px solid ${badge.border}`,
            }}
            className="px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize"
          >
            {t(`farms.cycle_status.${status}`, status)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 mt-3">
          <div className="flex items-center gap-1.5">
            <Calendar className="size-3.5 text-gray-400" />
            <span>
              {t("farms.fields.sowing_date", "Sowing")}: {cycle.sowing_date || "—"}
            </span>
          </div>
          <div>
            {t("farms.fields.expected_harvest_short", "Harvest")}:{" "}
            {cycle.actual_harvest_date || cycle.expected_harvest_date || "—"}
          </div>
          <div className="col-span-2">
            <span className="text-gray-500">{t("farms.fields.growth_stage", "Growth Stage")}: </span>
            <span className="font-semibold text-green-800">
              {t(`farms.stages.${cycle.growth_stage}`, cycle.growth_stage || "—")}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
        <button
          type="button"
          onClick={() => onView(cycle)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-50 text-green-800 hover:bg-green-100 text-xs font-medium"
        >
          <Eye className="size-3.5" />
          <span>{t("farms.view_crop", "View Details")}</span>
        </button>

        {status === "active" && onAssessRisk && (
          <button
            type="button"
            onClick={() => onAssessRisk(cycle)}
            style={{ backgroundColor: "#15803d", color: "#ffffff" }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-95"
          >
            <ShieldAlert className="size-3.5" />
            <span>{t("farms.assess_risk", "Assess Disease Risk")}</span>
          </button>
        )}

        {status !== "archived" && (
          <>
            <button
              type="button"
              onClick={() => onEdit(cycle)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs"
            >
              <Edit2 className="size-3.5" />
              <span>{t("farms.edit", "Edit")}</span>
            </button>
            <button
              type="button"
              onClick={() => onArchive(cycle)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs"
            >
              <Archive className="size-3.5" />
              <span>{t("farms.archive", "Archive")}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
