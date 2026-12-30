import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Tractor,
  Plus,
  MapPin,
  Layers,
  Droplets,
  Eye,
  Edit2,
  Archive,
  Sprout,
  CheckCircle2,
  Loader2,
  History,
} from "lucide-react";
import {
  archiveFarm,
  createFarm,
  getFarmById,
  getFarmCrops,
  getFarms,
  updateFarm,
} from "../services/farmService";
import { FarmForm } from "../components/farms/FarmForm";
import { FarmDetails } from "../components/farms/FarmDetails";

const HECTARES_TO_ACRES = 2.47105;

export function FarmManagement({ onNavigate, onOpenDiseaseRisk, onAskAgriMitra }) {
  const { t } = useTranslation();

  const [farms, setFarms] = useState([]);
  const [cyclesByFarm, setCyclesByFarm] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editingFarm, setEditingFarm] = useState(null);
  const [submittingFarm, setSubmittingFarm] = useState(false);
  const [selectedFarm, setSelectedFarm] = useState(null);

  const loadAllFarmData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getFarms({ page: 1, limit: 50 });
      const farmList = res.farms || [];
      setFarms(farmList);

      const cycleEntries = await Promise.all(
        farmList.map(async (f) => {
          try {
            const cRes = await getFarmCrops(f._id, { page: 1, limit: 50 });
            return [f._id, cRes.crop_cycles || []];
          } catch {
            return [f._id, []];
          }
        })
      );
      setCyclesByFarm(Object.fromEntries(cycleEntries));
    } catch (err) {
      if (err.status === 401) {
        onNavigate?.("login");
        return;
      }
      setError(err.message || t("farms.errors.load_farms_failed", "Failed to load farms."));
    } finally {
      setLoading(false);
    }
  }, [onNavigate, t]);

  useEffect(() => {
    loadAllFarmData();
  }, [loadAllFarmData]);

  const summary = useMemo(() => {
    const activeFarmsList = farms.filter((f) => f.status !== "archived");
    let totalAcres = 0;
    let rawAcres = 0;
    let rawHectares = 0;

    for (const f of farms) {
      const areaVal = Number(f.area) || 0;
      if (f.area_unit === "hectares") {
        rawHectares += areaVal;
        totalAcres += areaVal * HECTARES_TO_ACRES;
      } else {
        rawAcres += areaVal;
        totalAcres += areaVal;
      }
    }

    const allCycles = Object.values(cyclesByFarm).flat();
    const activeCyclesCount = allCycles.filter((c) => c.status === "active").length;
    const completedCyclesCount = allCycles.filter((c) => c.status === "completed").length;

    return {
      totalFarms: farms.length,
      activeFarms: activeFarmsList.length,
      totalAcres: Math.round(totalAcres * 100) / 100,
      rawAcres: Math.round(rawAcres * 100) / 100,
      rawHectares: Math.round(rawHectares * 100) / 100,
      activeCyclesCount,
      completedCyclesCount,
    };
  }, [farms, cyclesByFarm]);

  const historicalCycles = useMemo(() => {
    const farmNameMap = Object.fromEntries(farms.map((f) => [f._id, f.farm_name]));
    return Object.values(cyclesByFarm)
      .flat()
      .filter((c) => c.status === "completed" || c.status === "archived")
      .map((c) => ({ ...c, farm_name: farmNameMap[c.farm_id] || "—" }))
      .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
  }, [farms, cyclesByFarm]);

  const filteredFarms = useMemo(() => {
    if (statusFilter === "all") return farms;
    return farms.filter((f) => f.status === statusFilter);
  }, [farms, statusFilter]);

  const handleSaveFarm = async (payload) => {
    setSubmittingFarm(true);
    setSuccessMsg("");
    try {
      if (editingFarm) {
        const res = await updateFarm(editingFarm._id, payload);
        if (selectedFarm?._id === editingFarm._id) {
          setSelectedFarm(res.farm);
        }
        setSuccessMsg(t("farms.success.farm_updated", "Farm updated successfully."));
      } else {
        await createFarm(payload);
        setSuccessMsg(t("farms.success.farm_created", "Farm created successfully."));
      }
      setShowForm(false);
      setEditingFarm(null);
      await loadAllFarmData();
    } finally {
      setSubmittingFarm(false);
    }
  };

  const handleArchiveFarm = async (farm) => {
    const confirmed = window.confirm(
      t(
        "farms.confirm_archive_farm",
        "Archive this farm? Its historical crop cycles will be preserved, and new crops cannot be added."
      )
    );
    if (!confirmed) return;
    try {
      const res = await archiveFarm(farm._id);
      if (selectedFarm?._id === farm._id) {
        setSelectedFarm(res.farm);
      }
      setSuccessMsg(t("farms.success.farm_archived", "Farm archived successfully."));
      await loadAllFarmData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleViewFarm = async (farm) => {
    try {
      const res = await getFarmById(farm._id);
      setSelectedFarm(res.farm || farm);
    } catch (err) {
      if (err.status === 401) {
        onNavigate?.("login");
        return;
      }
      setSelectedFarm(farm);
    }
  };

  const unitBreakdown = [
    summary.rawAcres > 0 ? `${summary.rawAcres} ${t("farms.units.acres", "Acres")}` : null,
    summary.rawHectares > 0 ? `${summary.rawHectares} ${t("farms.units.hectares", "Hectares")}` : null,
  ]
    .filter(Boolean)
    .join(" + ");

  return (
    <div className="min-h-screen py-10 bg-gradient-to-b from-green-50 to-white">
      <div className="container mx-auto px-4 max-w-6xl">
        {/* Page Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div
                style={{ backgroundColor: "#15803d", color: "#ffffff" }}
                className="p-2.5 rounded-xl shadow-sm"
              >
                <Tractor className="size-6" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
                {t("farms.title", "My Farms")}
              </h1>
            </div>
            <p className="text-gray-600 text-base">
              {t(
                "farms.subtitle",
                "Manage your farms, monitor crop growth and keep track of your farming activities."
              )}
            </p>
          </div>

          {!selectedFarm && !showForm && (
            <button
              type="button"
              onClick={() => {
                setEditingFarm(null);
                setShowForm(true);
              }}
              style={{
                backgroundColor: "#15803d",
                color: "#ffffff",
                padding: "10px 20px",
                borderRadius: "12px",
              }}
              className="inline-flex items-center gap-2 text-sm font-medium hover:opacity-95 shadow-sm"
            >
              <Plus className="size-4" />
              <span>{t("farms.add_farm", "Add New Farm")}</span>
            </button>
          )}
        </div>

        {successMsg && (
          <div className="mb-6 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
            {successMsg}
          </div>
        )}
        {error && (
          <div role="alert" className="mb-6 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {showForm && (
          <div className="mb-8">
            <FarmForm
              initialFarm={editingFarm}
              onSubmit={handleSaveFarm}
              onCancel={() => {
                setShowForm(false);
                setEditingFarm(null);
              }}
              submitting={submittingFarm}
            />
          </div>
        )}

        {selectedFarm ? (
          <FarmDetails
            farm={selectedFarm}
            onBack={() => setSelectedFarm(null)}
            onEditFarm={(f) => {
              setEditingFarm(f);
              setShowForm(true);
            }}
            onArchiveFarm={handleArchiveFarm}
            onAssessRisk={onOpenDiseaseRisk}
            onAskAgriMitra={onAskAgriMitra}
            onDataChanged={loadAllFarmData}
            onUnauthorized={() => onNavigate?.("login")}
          />
        ) : (
          <>
            {/* Summary Cards */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                gap: "16px",
              }}
              className="mb-8"
            >
              <div style={{ padding: "20px", borderRadius: "16px" }} className="bg-white shadow-sm border border-green-100">
                <div className="text-xs text-gray-500 mb-1">{t("farms.summary.total_farms", "Total Farms")}</div>
                <div className="text-2xl font-bold text-gray-900">{summary.totalFarms}</div>
              </div>
              <div style={{ padding: "20px", borderRadius: "16px" }} className="bg-white shadow-sm border border-green-100">
                <div className="text-xs text-gray-500 mb-1">{t("farms.summary.active_farms", "Active Farms")}</div>
                <div className="text-2xl font-bold text-green-700">{summary.activeFarms}</div>
              </div>
              <div style={{ padding: "20px", borderRadius: "16px" }} className="bg-white shadow-sm border border-green-100">
                <div className="text-xs text-gray-500 mb-1">{t("farms.summary.total_area", "Total Land Area")}</div>
                <div className="text-2xl font-bold text-gray-900">
                  {summary.totalAcres} <span className="text-sm font-medium text-gray-600">{t("farms.units.acres", "Acres")}</span>
                </div>
                {unitBreakdown && <div className="text-[11px] text-gray-500 mt-0.5">{unitBreakdown}</div>}
              </div>
              <div style={{ padding: "20px", borderRadius: "16px" }} className="bg-white shadow-sm border border-green-100">
                <div className="text-xs text-gray-500 mb-1">{t("farms.summary.active_cycles", "Active Crop Cycles")}</div>
                <div className="text-2xl font-bold text-green-700">{summary.activeCyclesCount}</div>
              </div>
              <div style={{ padding: "20px", borderRadius: "16px" }} className="bg-white shadow-sm border border-green-100">
                <div className="text-xs text-gray-500 mb-1">{t("farms.summary.completed_cycles", "Completed Crop Cycles")}</div>
                <div className="text-2xl font-bold text-blue-700">{summary.completedCyclesCount}</div>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2 mb-6">
              {[
                { id: "all", label: t("farms.filters.all", "All Farms") },
                { id: "active", label: t("farms.filters.active", "Active Farms") },
                { id: "archived", label: t("farms.filters.archived", "Archived Farms") },
              ].map((tab) => {
                const isActive = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    style={{
                      backgroundColor: isActive ? "#15803d" : "#ffffff",
                      color: isActive ? "#ffffff" : "#374151",
                      border: isActive ? "1px solid #15803d" : "1px solid #d1d5db",
                    }}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors"
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Farms List */}
            {loading ? (
              <div className="bg-white rounded-2xl p-12 flex items-center justify-center gap-2 text-green-700">
                <Loader2 className="size-5 animate-spin" />
                <span>{t("farms.loading", "Loading farms...")}</span>
              </div>
            ) : filteredFarms.length === 0 ? (
              <div className="bg-white rounded-2xl border border-green-100 p-12 text-center">
                <Tractor className="size-10 text-green-600 mx-auto mb-3" />
                <p className="text-gray-600 text-sm sm:text-base mb-4">
                  {statusFilter === "all"
                    ? t("farms.empty_state", "No farms added yet. Add your first farm to start managing your crops.")
                    : t("farms.empty_filtered", "No farms match the selected filter.")}
                </p>
                {statusFilter === "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFarm(null);
                      setShowForm(true);
                    }}
                    style={{
                      backgroundColor: "#15803d",
                      color: "#ffffff",
                      padding: "10px 22px",
                      borderRadius: "12px",
                    }}
                    className="inline-flex items-center gap-2 text-sm font-medium hover:opacity-95 shadow-sm"
                  >
                    <Plus className="size-4" />
                    <span>{t("farms.add_farm", "Add New Farm")}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
                {filteredFarms.map((farm) => {
                  const isArchived = farm.status === "archived";
                  const loc = farm.location || {};
                  const cycleCount = (cyclesByFarm[farm._id] || []).length;

                  return (
                    <div
                      key={farm._id}
                      className="bg-white rounded-2xl shadow-md border border-green-100 p-6 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <h3 className="text-lg font-bold text-gray-900">{farm.farm_name}</h3>
                          <span
                            style={{
                              backgroundColor: isArchived ? "#f3f4f6" : "#dcfce7",
                              color: isArchived ? "#4b5563" : "#166534",
                            }}
                            className="px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize flex-shrink-0"
                          >
                            {t(`farms.status.${farm.status}`, farm.status)}
                          </span>
                        </div>

                        <p className="text-xs text-gray-600 flex items-center gap-1.5 mb-3">
                          <MapPin className="size-3.5 text-green-700 flex-shrink-0" />
                          <span>{[loc.village, loc.district, loc.state].filter(Boolean).join(", ")}</span>
                        </p>

                        <div className="grid grid-cols-2 gap-2 text-xs text-gray-700">
                          <div className="p-2.5 rounded-lg bg-green-50/70">
                            <span className="text-gray-500 block">{t("farms.fields.area", "Area")}</span>
                            <span className="font-semibold">
                              {farm.area} {t(`farms.units.${farm.area_unit}`, farm.area_unit)}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-green-50/70">
                            <span className="text-gray-500 block">{t("farms.crop_cycles", "Crop Cycles")}</span>
                            <span className="font-semibold flex items-center gap-1">
                              <Sprout className="size-3 text-green-700" />
                              {cycleCount}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-gray-50">
                            <span className="text-gray-500 flex items-center gap-1">
                              <Layers className="size-3" />
                              {t("farms.fields.soil_type_short", "Soil")}
                            </span>
                            <span className="font-medium">{farm.soil_type || "—"}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-gray-50">
                            <span className="text-gray-500 flex items-center gap-1">
                              <Droplets className="size-3" />
                              {t("farms.fields.irrigation_short", "Irrigation")}
                            </span>
                            <span className="font-medium">{farm.irrigation_type || "—"}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => handleViewFarm(farm)}
                          style={{ backgroundColor: "#15803d", color: "#ffffff" }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-95"
                        >
                          <Eye className="size-3.5" />
                          <span>{t("farms.view_details", "View Details")}</span>
                        </button>
                        {!isArchived && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFarm(farm);
                                setShowForm(true);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs"
                            >
                              <Edit2 className="size-3.5" />
                              <span>{t("farms.edit", "Edit")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchiveFarm(farm)}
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
                })}
              </div>
            )}

            {/* Crop Cycle History Section (across all farms including archived) */}
            <div className="bg-white rounded-2xl shadow-md border border-green-100 p-6">
              <div className="flex items-center gap-2 mb-4">
                <History className="size-5 text-green-700" />
                <h2 className="text-lg font-semibold text-gray-900">
                  {t("farms.history_title", "Crop Cycle History")}
                </h2>
              </div>

              {historicalCycles.length === 0 ? (
                <p className="text-sm text-gray-500">
                  {t("farms.no_history", "No completed or archived crop cycles yet.")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-gray-200 text-xs uppercase text-gray-500">
                        <th className="py-3 pr-4">{t("farms.fields.crop_name", "Crop")}</th>
                        <th className="py-3 pr-4">{t("farms.fields.farm_name", "Farm")}</th>
                        <th className="py-3 pr-4">{t("farms.fields.sowing_date", "Sowing Date")}</th>
                        <th className="py-3 pr-4">{t("farms.fields.actual_harvest_short", "Harvest Date")}</th>
                        <th className="py-3 pr-4">{t("farms.fields.growth_stage", "Stage")}</th>
                        <th className="py-3">{t("farms.fields.status", "Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historicalCycles.map((c) => (
                        <tr key={c._id} className="border-b border-gray-100">
                          <td className="py-3 pr-4 font-medium text-gray-900">{c.crop}</td>
                          <td className="py-3 pr-4 text-gray-700">{c.farm_name}</td>
                          <td className="py-3 pr-4 text-gray-600">{c.sowing_date || "—"}</td>
                          <td className="py-3 pr-4 text-gray-600">
                            {c.actual_harvest_date || c.expected_harvest_date || "—"}
                          </td>
                          <td className="py-3 pr-4 text-gray-700">
                            {t(`farms.stages.${c.growth_stage}`, c.growth_stage || "—")}
                          </td>
                          <td className="py-3">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 capitalize">
                              {c.status === "completed" && <CheckCircle2 className="size-3 text-blue-600" />}
                              {t(`farms.cycle_status.${c.status}`, c.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
