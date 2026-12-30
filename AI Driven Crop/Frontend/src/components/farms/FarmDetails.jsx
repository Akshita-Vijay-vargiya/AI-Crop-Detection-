import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  MapPin,
  Droplets,
  Layers,
  Plus,
  Edit2,
  Archive,
  Loader2,
  Calendar,
} from "lucide-react";
import {
  addCropCycle,
  archiveCropCycle,
  getCropCycleById,
  getFarmCrops,
  updateCropCycle,
} from "../../services/farmService";
import { CropCycleCard } from "./CropCycleCard";
import { CropCycleForm } from "./CropCycleForm";
import { CropCycleDetails } from "./CropCycleDetails";

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString();
}

export function FarmDetails({
  farm,
  onBack,
  onEditFarm,
  onArchiveFarm,
  onAssessRisk,
  onAskAgriMitra,
  onDataChanged,
  onUnauthorized,
}) {
  const { t } = useTranslation();
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [showCropForm, setShowCropForm] = useState(false);
  const [editingCycle, setEditingCycle] = useState(null);
  const [submittingCycle, setSubmittingCycle] = useState(false);
  const [selectedCycle, setSelectedCycle] = useState(null);

  const isFarmArchived = farm?.status === "archived";

  const loadCycles = useCallback(async () => {
    if (!farm?._id) return;
    setLoading(true);
    setError("");
    try {
      const data = await getFarmCrops(farm._id, { page: 1, limit: 50 });
      setCycles(data.crop_cycles || []);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized?.();
        return;
      }
      setError(err.message || t("farms.errors.load_cycles_failed", "Failed to load crop cycles."));
    } finally {
      setLoading(false);
    }
  }, [farm?._id, onUnauthorized, t]);

  useEffect(() => {
    loadCycles();
  }, [loadCycles]);

  const handleSaveCycle = async (payload) => {
    setSubmittingCycle(true);
    setSuccessMsg("");
    try {
      if (editingCycle) {
        const res = await updateCropCycle(editingCycle._id, payload);
        if (selectedCycle && selectedCycle._id === editingCycle._id) {
          setSelectedCycle(res.crop_cycle);
        }
        setSuccessMsg(t("farms.success.cycle_updated", "Crop cycle updated successfully."));
      } else {
        await addCropCycle(farm._id, payload);
        setSuccessMsg(t("farms.success.cycle_added", "Crop cycle added to farm."));
      }
      setShowCropForm(false);
      setEditingCycle(null);
      await loadCycles();
      onDataChanged?.();
    } finally {
      setSubmittingCycle(false);
    }
  };

  const handleViewCycle = async (cycle) => {
    try {
      const res = await getCropCycleById(cycle._id);
      setSelectedCycle(res.crop_cycle || cycle);
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized?.();
        return;
      }
      setSelectedCycle(cycle);
    }
  };

  const handleUpdateStage = async (cycleId, newStage) => {
    const res = await updateCropCycle(cycleId, { growth_stage: newStage });
    setSelectedCycle(res.crop_cycle);
    setSuccessMsg(t("farms.success.stage_updated", "Growth stage updated."));
    await loadCycles();
    onDataChanged?.();
  };

  const handleCompleteCycle = async (cycle) => {
    const today = new Date().toISOString().slice(0, 10);
    try {
      const res = await updateCropCycle(cycle._id, {
        status: "completed",
        growth_stage: "harvested",
        actual_harvest_date: today >= (cycle.sowing_date || "") ? today : cycle.sowing_date,
      });
      setSelectedCycle(res.crop_cycle);
      setSuccessMsg(t("farms.success.cycle_completed", "Crop cycle marked as completed."));
      await loadCycles();
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleArchiveCycle = async (cycle) => {
    const confirmed = window.confirm(
      t("farms.confirm_archive_cycle", "Archive this crop cycle? Historical records will be preserved.")
    );
    if (!confirmed) return;
    try {
      await archiveCropCycle(cycle._id);
      if (selectedCycle?._id === cycle._id) setSelectedCycle(null);
      setSuccessMsg(t("farms.success.cycle_archived", "Crop cycle archived."));
      await loadCycles();
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAssessCycleRisk = (cycle) => {
    const city = (farm?.location?.city || "").trim();
    onAssessRisk?.({
      city,
      crop: cycle.crop,
      farmName: farm?.farm_name,
      needsCityPrompt: !city,
    });
  };

  if (selectedCycle) {
    return (
      <CropCycleDetails
        cycle={selectedCycle}
        farm={farm}
        onBack={() => setSelectedCycle(null)}
        onEdit={(c) => {
          setEditingCycle(c);
          setShowCropForm(true);
          setSelectedCycle(null);
        }}
        onUpdateStage={handleUpdateStage}
        onComplete={handleCompleteCycle}
        onArchive={handleArchiveCycle}
        onAssessRisk={handleAssessCycleRisk}
        onAskAgriMitra={onAskAgriMitra}
      />
    );
  }

  const activeCycles = cycles.filter((c) => c.status === "active");
  const completedCycles = cycles.filter((c) => c.status === "completed");
  const archivedCycles = cycles.filter((c) => c.status === "archived");

  const loc = farm?.location || {};
  const locationText = [loc.village, loc.district, loc.state, loc.city].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:text-green-900"
        >
          <ArrowLeft className="size-4" />
          <span>{t("farms.back_to_farms", "Back to My Farms")}</span>
        </button>

        <div className="flex flex-wrap gap-2">
          {!isFarmArchived && (
            <>
              <button
                type="button"
                onClick={() => onEditFarm(farm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Edit2 className="size-3.5" />
                <span>{t("farms.edit_farm", "Edit Farm")}</span>
              </button>
              <button
                type="button"
                onClick={() => onArchiveFarm(farm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
              >
                <Archive className="size-3.5" />
                <span>{t("farms.archive_farm", "Archive Farm")}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Farm Overview Card */}
      <div className="bg-white rounded-2xl shadow-md border border-green-100 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{farm.farm_name}</h2>
            <p className="text-sm text-gray-600 flex items-center gap-1.5 mt-1">
              <MapPin className="size-4 text-green-700 flex-shrink-0" />
              <span>{locationText}</span>
            </p>
          </div>
          <span
            style={{
              backgroundColor: isFarmArchived ? "#f3f4f6" : "#dcfce7",
              color: isFarmArchived ? "#4b5563" : "#166534",
            }}
            className="px-3 py-1 rounded-full text-xs font-semibold capitalize"
          >
            {t(`farms.status.${farm.status}`, farm.status)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-green-50/70">
            <div className="text-xs text-gray-500 mb-1">{t("farms.fields.area", "Area")}</div>
            <div className="font-semibold text-gray-900">
              {farm.area} {t(`farms.units.${farm.area_unit}`, farm.area_unit)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-green-50/70">
            <div className="text-xs text-gray-500 mb-1 flex items-center gap-1">
              <Layers className="size-3.5" />
              <span>{t("farms.fields.soil_type_short", "Soil Type")}</span>
            </div>
            <div className="font-semibold text-gray-900">{farm.soil_type || "—"}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-green-50/70">
            <div className="text-xs text-gray-500 mb-1 flex items-center gap-1">
              <Droplets className="size-3.5" />
              <span>{t("farms.fields.irrigation_short", "Irrigation")}</span>
            </div>
            <div className="font-semibold text-gray-900">{farm.irrigation_type || "—"}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-green-50/70">
            <div className="text-xs text-gray-500 mb-1 flex items-center gap-1">
              <Calendar className="size-3.5" />
              <span>{t("farms.created_date", "Created")}</span>
            </div>
            <div className="font-semibold text-gray-900">{formatDate(farm.created_at)}</div>
          </div>
        </div>

        {farm.description && (
          <p className="text-sm text-gray-600 mt-4">{farm.description}</p>
        )}
      </div>

      {successMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
          {successMsg}
        </div>
      )}
      {error && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Add / Edit Crop Cycle Form */}
      {showCropForm && (
        <CropCycleForm
          initialCycle={editingCycle}
          onSubmit={handleSaveCycle}
          onCancel={() => {
            setShowCropForm(false);
            setEditingCycle(null);
          }}
          submitting={submittingCycle}
        />
      )}

      {/* Crop Management Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-gray-900">
          {t("farms.crop_management", "Crop Management")}
        </h3>
        {!isFarmArchived && !showCropForm && (
          <button
            type="button"
            onClick={() => {
              setEditingCycle(null);
              setShowCropForm(true);
            }}
            style={{ backgroundColor: "#15803d", color: "#ffffff" }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium hover:opacity-95 shadow-sm"
          >
            <Plus className="size-4" />
            <span>{t("farms.add_crop", "Add Crop")}</span>
          </button>
        )}
      </div>

      {isFarmArchived && (
        <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-700">
          {t(
            "farms.archived_farm_notice",
            "This farm is archived. New crop cycles cannot be added, while historical crop records remain available below."
          )}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl p-10 flex items-center justify-center gap-2 text-green-700">
          <Loader2 className="size-5 animate-spin" />
          <span>{t("farms.loading_crops", "Loading crop cycles...")}</span>
        </div>
      ) : cycles.length === 0 ? (
        <div className="bg-white rounded-2xl border border-green-100 p-10 text-center text-sm text-gray-500">
          {t("farms.no_crops", "No crop cycles recorded on this farm yet.")}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Active Crops */}
          <section>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-green-800 mb-3">
              {t("farms.sections.active_crops", "Active Crops")} ({activeCycles.length})
            </h4>
            {activeCycles.length === 0 ? (
              <p className="text-sm text-gray-500">{t("farms.no_active_crops", "No active crops.")}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeCycles.map((cycle) => (
                  <CropCycleCard
                    key={cycle._id}
                    cycle={cycle}
                    onView={handleViewCycle}
                    onEdit={(c) => {
                      setEditingCycle(c);
                      setShowCropForm(true);
                    }}
                    onArchive={handleArchiveCycle}
                    onAssessRisk={handleAssessCycleRisk}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Completed Crops */}
          {completedCycles.length > 0 && (
            <section>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-blue-800 mb-3">
                {t("farms.sections.completed_crops", "Completed Crops")} ({completedCycles.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {completedCycles.map((cycle) => (
                  <CropCycleCard
                    key={cycle._id}
                    cycle={cycle}
                    onView={handleViewCycle}
                    onEdit={(c) => {
                      setEditingCycle(c);
                      setShowCropForm(true);
                    }}
                    onArchive={handleArchiveCycle}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Archived Crops */}
          {archivedCycles.length > 0 && (
            <section>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-gray-600 mb-3">
                {t("farms.sections.archived_crops", "Archived Crops")} ({archivedCycles.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {archivedCycles.map((cycle) => (
                  <CropCycleCard key={cycle._id} cycle={cycle} onView={handleViewCycle} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
