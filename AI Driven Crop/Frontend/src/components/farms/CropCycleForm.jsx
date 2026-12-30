import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Loader2 } from "lucide-react";
import { GROWTH_STAGES } from "./CropGrowthTracker";

const COMMON_CROPS = [
  "Potato",
  "Rice",
  "Wheat",
  "Corn",
  "Tomato",
  "Cotton",
  "Bell Pepper",
  "Soybean",
  "Onion",
  "Sugarcane",
  "Mustard",
  "Chickpea",
];

export function CropCycleForm({ initialCycle = null, onSubmit, onCancel, submitting = false }) {
  const { t } = useTranslation();
  const isEdit = Boolean(initialCycle?._id);

  const [form, setForm] = useState({
    crop: initialCycle?.crop || "",
    variety: initialCycle?.variety || "",
    season: initialCycle?.season || "",
    sowing_date: initialCycle?.sowing_date || "",
    expected_harvest_date: initialCycle?.expected_harvest_date || "",
    actual_harvest_date: initialCycle?.actual_harvest_date || "",
    growth_stage: initialCycle?.growth_stage || "seedling",
    status: initialCycle?.status || "active",
    notes: initialCycle?.notes || "",
  });

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: "" }));
  };

  const validate = () => {
    const next = {};
    if (!isEdit && !form.crop.trim()) {
      next.crop = t("farms.validation.crop_required", "Crop name is required.");
    }
    if (!isEdit && !form.sowing_date) {
      next.sowing_date = t("farms.validation.sowing_required", "Sowing date is required.");
    }
    if (form.sowing_date && form.expected_harvest_date && form.expected_harvest_date < form.sowing_date) {
      next.expected_harvest_date = t(
        "farms.validation.harvest_before_sowing",
        "Expected harvest date cannot be earlier than sowing date."
      );
    }
    if (form.sowing_date && form.actual_harvest_date && form.actual_harvest_date < form.sowing_date) {
      next.actual_harvest_date = t(
        "farms.validation.actual_before_sowing",
        "Actual harvest date cannot be earlier than sowing date."
      );
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !validate()) return;
    setSubmitError("");

    const payload = isEdit
      ? {
          variety: form.variety.trim() || null,
          expected_harvest_date: form.expected_harvest_date || null,
          actual_harvest_date: form.actual_harvest_date || null,
          growth_stage: form.growth_stage,
          status: form.status,
          notes: form.notes.trim() || null,
        }
      : {
          crop: form.crop.trim(),
          variety: form.variety.trim() || null,
          season: form.season.trim() || null,
          sowing_date: form.sowing_date,
          expected_harvest_date: form.expected_harvest_date || null,
          growth_stage: form.growth_stage,
          notes: form.notes.trim() || null,
        };

    try {
      await onSubmit(payload);
    } catch (err) {
      setSubmitError(err?.message || t("farms.errors.save_cycle_failed", "Failed to save crop cycle."));
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-green-100 p-6">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-lg font-bold text-gray-900">
          {isEdit ? t("farms.edit_crop", "Update Crop Cycle") : t("farms.add_crop", "Add Crop to Farm")}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg"
          aria-label={t("farms.close", "Close")}
        >
          <X className="size-5" />
        </button>
      </div>

      {submitError && (
        <div role="alert" className="mb-4 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cycle_crop" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.crop_name", "Crop Name")} *
            </label>
            <input
              id="cycle_crop"
              list="common-crop-suggestions"
              type="text"
              disabled={isEdit}
              value={form.crop}
              onChange={handleChange("crop")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.crop_name", "Enter or select a crop (e.g., Tomato)")}
            />
            <datalist id="common-crop-suggestions">
              {COMMON_CROPS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {errors.crop && <p className="text-xs text-red-600 mt-1">{errors.crop}</p>}
          </div>

          <div>
            <label htmlFor="cycle_variety" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.variety", "Variety (Optional)")}
            </label>
            <input
              id="cycle_variety"
              type="text"
              value={form.variety}
              onChange={handleChange("variety")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.variety", "e.g., Pusa Ruby, Sharbati")}
            />
          </div>

          {!isEdit && (
            <div>
              <label htmlFor="cycle_season" className="block text-sm font-medium text-gray-700 mb-1">
                {t("farms.fields.season", "Season (Optional)")}
              </label>
              <input
                id="cycle_season"
                type="text"
                value={form.season}
                onChange={handleChange("season")}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
                placeholder={t("farms.placeholders.season", "e.g., Kharif, Rabi, Zaid")}
              />
            </div>
          )}

          <div>
            <label htmlFor="cycle_stage" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.growth_stage", "Growth Stage")} *
            </label>
            <select
              id="cycle_stage"
              value={form.growth_stage}
              onChange={handleChange("growth_stage")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-green-600"
            >
              {GROWTH_STAGES.map((st) => (
                <option key={st} value={st}>
                  {t(`farms.stages.${st}`, st.charAt(0).toUpperCase() + st.slice(1))}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sowing_date" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.sowing_date", "Sowing Date")} *
            </label>
            <input
              id="sowing_date"
              type="date"
              disabled={isEdit}
              value={form.sowing_date}
              onChange={handleChange("sowing_date")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.sowing_date && <p className="text-xs text-red-600 mt-1">{errors.sowing_date}</p>}
          </div>

          <div>
            <label htmlFor="expected_harvest_date" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.expected_harvest_date", "Expected Harvest Date (Optional)")}
            </label>
            <input
              id="expected_harvest_date"
              type="date"
              value={form.expected_harvest_date}
              onChange={handleChange("expected_harvest_date")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.expected_harvest_date && (
              <p className="text-xs text-red-600 mt-1">{errors.expected_harvest_date}</p>
            )}
          </div>

          {isEdit && (
            <>
              <div>
                <label htmlFor="actual_harvest_date" className="block text-sm font-medium text-gray-700 mb-1">
                  {t("farms.fields.actual_harvest_date", "Actual Harvest Date (Optional)")}
                </label>
                <input
                  id="actual_harvest_date"
                  type="date"
                  value={form.actual_harvest_date}
                  onChange={handleChange("actual_harvest_date")}
                  className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
                />
                {errors.actual_harvest_date && (
                  <p className="text-xs text-red-600 mt-1">{errors.actual_harvest_date}</p>
                )}
              </div>

              <div>
                <label htmlFor="cycle_status" className="block text-sm font-medium text-gray-700 mb-1">
                  {t("farms.fields.status", "Status")}
                </label>
                <select
                  id="cycle_status"
                  value={form.status}
                  onChange={handleChange("status")}
                  className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-green-600"
                >
                  <option value="active">{t("farms.cycle_status.active", "Active")}</option>
                  <option value="completed">{t("farms.cycle_status.completed", "Completed")}</option>
                  <option value="archived">{t("farms.cycle_status.archived", "Archived")}</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div>
          <label htmlFor="cycle_notes" className="block text-sm font-medium text-gray-700 mb-1">
            {t("farms.fields.notes", "Notes (Optional)")}
          </label>
          <textarea
            id="cycle_notes"
            rows={2}
            value={form.notes}
            onChange={handleChange("notes")}
            className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2 rounded-xl border border-gray-300 text-sm text-gray-700 hover:bg-gray-50"
          >
            {t("farms.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={submitting}
            style={{ backgroundColor: "#15803d", color: "#ffffff" }}
            className="px-5 py-2 rounded-xl text-sm font-medium hover:opacity-95 disabled:opacity-60 inline-flex items-center gap-2"
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            <span>
              {isEdit ? t("farms.save_changes", "Save Changes") : t("farms.add_crop_btn", "Add Crop Cycle")}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
