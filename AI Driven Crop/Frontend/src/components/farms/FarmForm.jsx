import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Loader2 } from "lucide-react";

export function FarmForm({ initialFarm = null, onSubmit, onCancel, submitting = false }) {
  const { t } = useTranslation();
  const isEdit = Boolean(initialFarm?._id);

  const [form, setForm] = useState({
    farm_name: initialFarm?.farm_name || "",
    village: initialFarm?.location?.village || "",
    district: initialFarm?.location?.district || "",
    state: initialFarm?.location?.state || "",
    city: initialFarm?.location?.city || "",
    postal_code: initialFarm?.location?.postal_code || "",
    area: initialFarm?.area !== undefined && initialFarm?.area !== null ? String(initialFarm.area) : "",
    area_unit: initialFarm?.area_unit || "acres",
    soil_type: initialFarm?.soil_type || "",
    irrigation_type: initialFarm?.irrigation_type || "",
    description: initialFarm?.description || "",
  });

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const validate = () => {
    const next = {};
    if (!form.farm_name.trim()) next.farm_name = t("farms.validation.farm_name_required", "Farm name is required.");
    if (!form.village.trim()) next.village = t("farms.validation.village_required", "Village is required.");
    if (!form.district.trim()) next.district = t("farms.validation.district_required", "District is required.");
    if (!form.state.trim()) next.state = t("farms.validation.state_required", "State is required.");

    const areaNum = Number(form.area);
    if (!form.area.trim() || Number.isNaN(areaNum) || areaNum <= 0) {
      next.area = t("farms.validation.area_positive", "Area must be greater than zero.");
    }

    if (!["acres", "hectares"].includes(form.area_unit)) {
      next.area_unit = t("farms.validation.area_unit_invalid", "Area unit must be Acres or Hectares.");
    }

    const postal = form.postal_code.trim();
    if (postal && !/^[A-Za-z0-9\-\s]{4,10}$/.test(postal)) {
      next.postal_code = t("farms.validation.postal_invalid", "Postal code must be 4-10 alphanumeric characters.");
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !validate()) return;
    setSubmitError("");

    const payload = {
      farm_name: form.farm_name.trim(),
      location: {
        village: form.village.trim(),
        district: form.district.trim(),
        state: form.state.trim(),
        city: form.city.trim(),
        postal_code: form.postal_code.trim(),
      },
      area: Number(form.area),
      area_unit: form.area_unit,
      soil_type: form.soil_type.trim() || null,
      irrigation_type: form.irrigation_type.trim() || null,
      description: form.description.trim() || null,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setSubmitError(err?.message || t("farms.errors.save_farm_failed", "Failed to save farm."));
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-green-100 p-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-900">
          {isEdit ? t("farms.edit_farm", "Edit Farm") : t("farms.add_farm", "Add New Farm")}
        </h2>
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
            <label htmlFor="farm_name" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.farm_name", "Farm Name")} *
            </label>
            <input
              id="farm_name"
              type="text"
              value={form.farm_name}
              onChange={handleChange("farm_name")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.farm_name", "e.g., Green Valley Plot")}
            />
            {errors.farm_name && <p className="text-xs text-red-600 mt-1">{errors.farm_name}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="farm_area" className="block text-sm font-medium text-gray-700 mb-1">
                {t("farms.fields.area", "Area")} *
              </label>
              <input
                id="farm_area"
                type="number"
                step="0.01"
                min="0.01"
                value={form.area}
                onChange={handleChange("area")}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
                placeholder="5.5"
              />
              {errors.area && <p className="text-xs text-red-600 mt-1">{errors.area}</p>}
            </div>

            <div>
              <label htmlFor="area_unit" className="block text-sm font-medium text-gray-700 mb-1">
                {t("farms.fields.area_unit", "Unit")} *
              </label>
              <select
                id="area_unit"
                value={form.area_unit}
                onChange={handleChange("area_unit")}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-green-600"
              >
                <option value="acres">{t("farms.units.acres", "Acres")}</option>
                <option value="hectares">{t("farms.units.hectares", "Hectares")}</option>
              </select>
              {errors.area_unit && <p className="text-xs text-red-600 mt-1">{errors.area_unit}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="village" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.village", "Village")} *
            </label>
            <input
              id="village"
              type="text"
              value={form.village}
              onChange={handleChange("village")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.village && <p className="text-xs text-red-600 mt-1">{errors.village}</p>}
          </div>

          <div>
            <label htmlFor="district" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.district", "District")} *
            </label>
            <input
              id="district"
              type="text"
              value={form.district}
              onChange={handleChange("district")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.district && <p className="text-xs text-red-600 mt-1">{errors.district}</p>}
          </div>

          <div>
            <label htmlFor="state" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.state", "State")} *
            </label>
            <input
              id="state"
              type="text"
              value={form.state}
              onChange={handleChange("state")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.state && <p className="text-xs text-red-600 mt-1">{errors.state}</p>}
          </div>

          <div>
            <label htmlFor="city" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.city", "City (Optional)")}
            </label>
            <input
              id="city"
              type="text"
              value={form.city}
              onChange={handleChange("city")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.city", "e.g., Indore")}
            />
          </div>

          <div>
            <label htmlFor="postal_code" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.postal_code", "Postal Code (Optional)")}
            </label>
            <input
              id="postal_code"
              type="text"
              value={form.postal_code}
              onChange={handleChange("postal_code")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
            />
            {errors.postal_code && <p className="text-xs text-red-600 mt-1">{errors.postal_code}</p>}
          </div>

          <div>
            <label htmlFor="soil_type" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.soil_type", "Soil Type (Optional)")}
            </label>
            <input
              id="soil_type"
              type="text"
              value={form.soil_type}
              onChange={handleChange("soil_type")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.soil_type", "e.g., Black Cotton, Loamy")}
            />
          </div>

          <div>
            <label htmlFor="irrigation_type" className="block text-sm font-medium text-gray-700 mb-1">
              {t("farms.fields.irrigation_type", "Irrigation Type (Optional)")}
            </label>
            <input
              id="irrigation_type"
              type="text"
              value={form.irrigation_type}
              onChange={handleChange("irrigation_type")}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-600"
              placeholder={t("farms.placeholders.irrigation_type", "e.g., Drip, Sprinkler, Canal")}
            />
          </div>
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">
            {t("farms.fields.description", "Description (Optional)")}
          </label>
          <textarea
            id="description"
            rows={2}
            value={form.description}
            onChange={handleChange("description")}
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
              {isEdit ? t("farms.save_changes", "Save Changes") : t("farms.create_farm_btn", "Create Farm")}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
