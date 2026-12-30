import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ShieldAlert,
  MapPin,
  Sprout,
  Thermometer,
  Droplets,
  CloudRain,
  Wind,
  ExternalLink,
  History,
  Eye,
  ArrowLeft,
  MessageSquare,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  assessRisk,
  getRiskAssessmentById,
  getRiskHistory,
} from "../services/riskService";
import {
  localizeCrop,
  localizeDisease,
  localizeGuidance,
  localizeReason,
} from "../utils/riskLocalization";

const SUPPORTED_CROPS = [
  { value: "Potato", key: "potato" },
  { value: "Rice", key: "rice" },
  { value: "Wheat", key: "wheat" },
  { value: "Corn", key: "corn" },
  { value: "Tomato", key: "tomato" },
  { value: "Cotton", key: "cotton" },
  { value: "Bell Pepper", key: "bell_pepper" },
];

const RISK_STYLES = {
  LOW: {
    bg: "#dcfce7",
    text: "#166534",
    border: "#86efac",
    Icon: CheckCircle2,
  },
  MODERATE: {
    bg: "#fef3c7",
    text: "#92400e",
    border: "#fcd34d",
    Icon: AlertTriangle,
  },
  HIGH: {
    bg: "#fee2e2",
    text: "#991b1b",
    border: "#fca5a5",
    Icon: ShieldAlert,
  },
  INSUFFICIENT_DATA: {
    bg: "#f3f4f6",
    text: "#374151",
    border: "#d1d5db",
    Icon: HelpCircle,
  },
};

function RiskBadge({ level, t }) {
  const cfg = RISK_STYLES[level] || RISK_STYLES.INSUFFICIENT_DATA;
  const Icon = cfg.Icon;
  const labelKey = `risk.levels.${level}`;
  return (
    <span
      style={{
        backgroundColor: cfg.bg,
        color: cfg.text,
        border: `1px solid ${cfg.border}`,
      }}
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
    >
      <Icon className="size-3.5" />
      <span>{t(labelKey, level)}</span>
    </span>
  );
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function DiseaseRisk({ onNavigate, onAskAgriMitra, prefill = null, onClearPrefill }) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language || "en";

  const [city, setCity] = useState("Indore");
  const [crop, setCrop] = useState("Tomato");
  const [prefillNotice, setPrefillNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [assessing, setAssessing] = useState(false);

  const [activeAssessment, setActiveAssessment] = useState(null);
  const [isViewingHistoryDetail, setIsViewingHistoryDetail] = useState(false);

  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  const loadHistory = useCallback(
    async (page = 1) => {
      setHistoryLoading(true);
      setHistoryError("");
      try {
        const data = await getRiskHistory(page, 20);
        setHistory(data.assessments || []);
        setPagination(data.pagination || { page, limit: 20, total: 0, pages: 1 });
      } catch (err) {
        if (err.status === 401) {
          onNavigate?.("login");
          return;
        }
        setHistoryError(err.message || t("risk.history_error", "Failed to load history."));
      } finally {
        setHistoryLoading(false);
      }
    },
    [onNavigate, t]
  );

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.needsCityPrompt || !prefill.city) {
      setCity("");
      setPrefillNotice(
        t(
          "risk.prefill_city_prompt",
          "Your selected farm does not have a saved city. Please enter a city below before assessing risk."
        )
      );
    } else {
      setCity(prefill.city);
      setPrefillNotice("");
    }
    if (prefill.crop) {
      const matched = SUPPORTED_CROPS.find(
        (c) => c.value.toLowerCase() === String(prefill.crop).trim().toLowerCase()
      );
      if (matched) {
        setCrop(matched.value);
      } else {
        setPrefillNotice(
          t(
            "risk.prefill_unsupported_crop",
            "The selected farm crop is not yet supported by Disease Risk Advisory. Choose one of the supported crops below."
          )
        );
      }
    }
    onClearPrefill?.();
  }, [prefill, onClearPrefill, t]);

  const handleAssess = async (e) => {
    e.preventDefault();
    if (assessing) return;

    const trimmedCity = city.trim();
    if (!trimmedCity) {
      setFormError(t("risk.errors.city_required", "Please enter a city name."));
      return;
    }
    if (!crop) {
      setFormError(t("risk.errors.crop_required", "Please select a supported crop."));
      return;
    }

    setFormError("");
    setAssessing(true);
    try {
      const data = await assessRisk(trimmedCity, crop);
      setActiveAssessment(data);
      setIsViewingHistoryDetail(false);
      await loadHistory(1);
    } catch (err) {
      if (err.status === 401) {
        onNavigate?.("login");
        return;
      }
      setFormError(err.message || t("risk.errors.assess_failed", "Could not complete risk assessment."));
    } finally {
      setAssessing(false);
    }
  };

  const handleViewDetails = async (id) => {
    setDetailLoading(true);
    setFormError("");
    try {
      const data = await getRiskAssessmentById(id);
      if (data?.assessment) {
        setActiveAssessment(data.assessment);
        setIsViewingHistoryDetail(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      if (err.status === 401) {
        onNavigate?.("login");
        return;
      }
      setHistoryError(err.message || t("risk.errors.detail_failed", "Failed to load assessment details."));
    } finally {
      setDetailLoading(false);
    }
  };

  const snapshot = activeAssessment?.weather_snapshot;
  const diseaseRisks = activeAssessment?.disease_risks || [];

  return (
    <div className="min-h-screen py-10 bg-gradient-to-b from-green-50 to-white">
      <div className="container mx-auto px-4 max-w-6xl">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-3">
            <div
              style={{ backgroundColor: "#15803d", color: "#ffffff" }}
              className="p-2.5 rounded-xl shadow-sm"
            >
              <ShieldAlert className="size-6" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
              {t("risk.title", "Disease Risk Advisory")}
            </h1>
          </div>
          <p className="text-gray-600 text-base sm:text-lg mb-3">
            {t(
              "risk.subtitle",
              "Understand weather conditions that may increase the risk of crop diseases and take preventive action early."
            )}
          </p>
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900">
            <AlertTriangle className="size-4 flex-shrink-0 text-amber-600" />
            <span>
              {t(
                "risk.disclaimer",
                "Weather-based risk estimate only. This is not a confirmed crop disease diagnosis."
              )}
            </span>
          </div>
        </div>

        {/* Crop & Location Form */}
        <form
          onSubmit={handleAssess}
          className="bg-white rounded-2xl shadow-md border border-green-100 p-6 mb-8"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label
                htmlFor="risk-city"
                className="block text-sm font-medium text-gray-700 mb-1.5"
              >
                {t("risk.city_label", "City / Location")}
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2.5 bg-white focus-within:ring-2 focus-within:ring-green-600">
                <MapPin className="size-4 text-gray-500 flex-shrink-0" />
                <input
                  id="risk-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t("risk.city_placeholder", "Enter city (e.g., Indore)")}
                  className="w-full outline-none text-sm text-gray-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="risk-crop"
                className="block text-sm font-medium text-gray-700 mb-1.5"
              >
                {t("risk.crop_label", "Crop")}
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2.5 bg-white focus-within:ring-2 focus-within:ring-green-600">
                <Sprout className="size-4 text-green-700 flex-shrink-0" />
                <select
                  id="risk-crop"
                  value={crop}
                  onChange={(e) => setCrop(e.target.value)}
                  className="w-full outline-none text-sm text-gray-900 bg-transparent cursor-pointer"
                >
                  {SUPPORTED_CROPS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {t(`weather.crops.${item.key}`, item.value)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={assessing}
              style={{ backgroundColor: "#15803d", color: "#ffffff" }}
              className="px-6 py-2.5 rounded-xl font-medium text-sm hover:opacity-95 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2 shadow-sm"
            >
              {assessing && <Loader2 className="size-4 animate-spin" />}
              <span>
                {assessing
                  ? t("risk.assessing", "Assessing Risk...")
                  : t("risk.assess_button", "Assess Risk")}
              </span>
            </button>
          </div>

          {prefillNotice && (
            <div className="mt-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
              {prefillNotice}
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mt-4 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {formError}
            </div>
          )}
        </form>

        {/* Active Assessment View */}
        {(detailLoading || activeAssessment) && (
          <div className="space-y-6 mb-10">
            {isViewingHistoryDetail && (
              <button
                type="button"
                onClick={() => {
                  setIsViewingHistoryDetail(false);
                  setActiveAssessment(null);
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:text-green-900"
              >
                <ArrowLeft className="size-4" />
                <span>{t("risk.back_to_history", "Back to History")}</span>
              </button>
            )}

            {detailLoading ? (
              <div className="bg-white rounded-2xl shadow-md p-8 flex items-center justify-center gap-2 text-green-700">
                <Loader2 className="size-5 animate-spin" />
                <span>{t("risk.loading_details", "Loading assessment details...")}</span>
              </div>
            ) : (
              activeAssessment && (
                <>
                  {/* Overall Risk Card + Weather Snapshot */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 bg-white rounded-2xl shadow-md border border-green-100 p-6">
                      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                        <div>
                          <div className="text-xs uppercase tracking-wider text-gray-500 mb-1">
                            {t("risk.overall_risk_title", "Overall Weather-Based Risk")}
                          </div>
                          <h2 className="text-2xl font-bold text-gray-900">
                            {localizeCrop(activeAssessment.crop, t)} — {activeAssessment.city}
                          </h2>
                          <p className="text-xs text-gray-500 mt-1">
                            {t("risk.assessed_at", "Assessed at")}:{" "}
                            {formatDateTime(
                              activeAssessment.assessed_at || activeAssessment.created_at
                            )}
                            {activeAssessment.engine_version &&
                              ` • v${activeAssessment.engine_version}`}
                          </p>
                        </div>
                        <RiskBadge level={activeAssessment.overall_risk_level} t={t} />
                      </div>

                      {activeAssessment.overall_risk_level === "INSUFFICIENT_DATA" && (
                        <div className="mb-4 p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-700">
                          {t(
                            "risk.insufficient_notice",
                            "Reliable weather or rule data was unavailable for this assessment. This does not mean low risk."
                          )}
                        </div>
                      )}

                      {onAskAgriMitra && (
                        <button
                          type="button"
                          onClick={() => onAskAgriMitra(null)}
                          style={{ backgroundColor: "#166534", color: "#ffffff" }}
                          className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium hover:opacity-95 transition-opacity"
                        >
                          <MessageSquare className="size-4" />
                          <span>
                            {t("risk.ask_agrimitra", "Ask AgriMitra about this risk")}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Weather Snapshot Card */}
                    <div className="bg-white rounded-2xl shadow-md border border-blue-100 p-6">
                      <h3 className="text-base font-semibold text-gray-900 mb-4">
                        {t("risk.weather_snapshot", "Weather Snapshot")}
                      </h3>
                      {snapshot ? (
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div className="p-3 rounded-xl bg-blue-50">
                            <div className="flex items-center gap-1.5 text-xs text-blue-700 mb-1">
                              <Thermometer className="size-3.5" />
                              <span>{t("risk.temperature", "Temperature")}</span>
                            </div>
                            <div className="font-semibold text-gray-900">
                              {snapshot.temperature_c !== null &&
                              snapshot.temperature_c !== undefined
                                ? `${snapshot.temperature_c} °C`
                                : "—"}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-blue-50">
                            <div className="flex items-center gap-1.5 text-xs text-blue-700 mb-1">
                              <Droplets className="size-3.5" />
                              <span>{t("risk.humidity", "Humidity")}</span>
                            </div>
                            <div className="font-semibold text-gray-900">
                              {snapshot.relative_humidity_pct !== null &&
                              snapshot.relative_humidity_pct !== undefined
                                ? `${snapshot.relative_humidity_pct}%`
                                : "—"}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-blue-50">
                            <div className="flex items-center gap-1.5 text-xs text-blue-700 mb-1">
                              <CloudRain className="size-3.5" />
                              <span>{t("risk.rain_prob", "Rain Probability")}</span>
                            </div>
                            <div className="font-semibold text-gray-900">
                              {snapshot.precipitation_probability_pct !== null &&
                              snapshot.precipitation_probability_pct !== undefined
                                ? `${snapshot.precipitation_probability_pct}%`
                                : "—"}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-blue-50">
                            <div className="flex items-center gap-1.5 text-xs text-blue-700 mb-1">
                              <Wind className="size-3.5" />
                              <span>{t("risk.wind", "Wind Speed")}</span>
                            </div>
                            <div className="font-semibold text-gray-900">
                              {snapshot.wind_speed_ms !== null &&
                              snapshot.wind_speed_ms !== undefined
                                ? `${snapshot.wind_speed_ms} m/s`
                                : "—"}
                            </div>
                          </div>

                          {snapshot.precipitation_mm_3h !== null &&
                            snapshot.precipitation_mm_3h !== undefined && (
                              <div className="col-span-2 p-3 rounded-xl bg-blue-50 flex items-center justify-between">
                                <span className="text-xs text-blue-700">
                                  {t("risk.rain_volume", "Measured Rain (3h)")}
                                </span>
                                <span className="font-semibold text-gray-900">
                                  {snapshot.precipitation_mm_3h} mm
                                </span>
                              </div>
                            )}
                        </div>
                      ) : (
                        <p className="text-sm text-gray-500">
                          {t("risk.no_weather_snapshot", "Weather snapshot unavailable.")}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Disease-wise Risk Cards */}
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">
                      {t("risk.disease_breakdown", "Disease-wise Risk Assessment")}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {diseaseRisks.map((item, idx) => {
                        const isInsufficient = item.risk_level === "INSUFFICIENT_DATA";
                        return (
                          <div
                            key={`${item.disease}-${idx}`}
                            className="bg-white rounded-2xl shadow-md border border-green-100 p-6 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-3 mb-3">
                                <div>
                                  <h4 className="text-lg font-semibold text-gray-900">
                                    {localizeDisease(item.disease, currentLang)}
                                  </h4>
                                  {item.rule_version && (
                                    <span className="text-xs text-gray-400">
                                      {t("risk.rule_version", "Rule")}: {item.rule_version}
                                    </span>
                                  )}
                                </div>
                                <RiskBadge level={item.risk_level} t={t} />
                              </div>

                              {item.recent_matching_scans_count > 0 && (
                                <div className="mb-3 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-xs text-green-800">
                                  {t("risk.recent_scans_note", "Recent matching farmer scans (14d)")}:{" "}
                                  <strong>{item.recent_matching_scans_count}</strong>
                                </div>
                              )}

                              {item.reasons?.length > 0 && (
                                <div className="mb-4">
                                  <div className="text-xs font-semibold uppercase text-gray-500 mb-1.5">
                                    {t("risk.reasons", "Contributing Factors")}
                                  </div>
                                  <ul className="space-y-1 text-sm text-gray-700 list-disc pl-5">
                                    {item.reasons.map((r, i) => (
                                      <li key={i}>{localizeReason(r, currentLang)}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {isInsufficient ? (
                                <p className="text-sm text-gray-600 bg-gray-50 rounded-xl p-3 border border-gray-200">
                                  {t(
                                    "risk.insufficient_card_msg",
                                    "Reliable weather or rule data is unavailable for this disease. Consult a local KVK for field-specific advice."
                                  )}
                                </p>
                              ) : (
                                item.preventive_guidance?.length > 0 && (
                                  <div className="mb-4">
                                    <div className="text-xs font-semibold uppercase text-gray-500 mb-1.5">
                                      {t("risk.preventive_guidance", "Preventive Guidance")}
                                    </div>
                                    <ul className="space-y-1 text-sm text-gray-700 list-disc pl-5">
                                      {item.preventive_guidance.map((g, i) => (
                                        <li key={i}>{localizeGuidance(g, currentLang)}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )
                              )}
                            </div>

                            {item.source_references?.length > 0 && (
                              <div className="pt-3 mt-2 border-t border-gray-100">
                                <div className="text-xs font-semibold text-gray-500 mb-1">
                                  {t("risk.sources", "Sources")}
                                </div>
                                <div className="flex flex-wrap gap-3">
                                  {item.source_references.map((src, sIdx) => (
                                    <a
                                      key={sIdx}
                                      href={src.source_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs text-green-700 hover:underline"
                                    >
                                      <span>{src.source_name}</span>
                                      <ExternalLink className="size-3" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        )}

        {/* Assessment History */}
        <div className="bg-white rounded-2xl shadow-md border border-green-100 p-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <History className="size-5 text-green-700" />
              <h2 className="text-lg font-semibold text-gray-900">
                {t("risk.history_title", "Assessment History")}
              </h2>
            </div>
            <span className="text-xs text-gray-500">
              {t("risk.total_records", "Total")}: {pagination.total}
            </span>
          </div>

          {historyLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-green-700 text-sm">
              <Loader2 className="size-4 animate-spin" />
              <span>{t("risk.loading_history", "Loading assessment history...")}</span>
            </div>
          ) : historyError ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {historyError}
            </div>
          ) : history.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-500">
              {t(
                "risk.no_history",
                "No risk assessments yet. Select a city and crop above to run your first assessment."
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-gray-200 text-xs uppercase text-gray-500">
                      <th className="py-3 pr-4">{t("risk.col_date", "Date")}</th>
                      <th className="py-3 pr-4">{t("risk.col_crop", "Crop")}</th>
                      <th className="py-3 pr-4">{t("risk.col_city", "City")}</th>
                      <th className="py-3 pr-4">{t("risk.col_level", "Risk Level")}</th>
                      <th className="py-3 text-right">{t("risk.col_action", "Action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => (
                      <tr key={item._id} className="border-b border-gray-100 hover:bg-green-50/40">
                        <td className="py-3 pr-4 text-gray-600 whitespace-nowrap">
                          {formatDateTime(item.created_at)}
                        </td>
                        <td className="py-3 pr-4 font-medium text-gray-900">
                          {localizeCrop(item.crop, t)}
                        </td>
                        <td className="py-3 pr-4 text-gray-700">{item.city}</td>
                        <td className="py-3 pr-4">
                          <RiskBadge level={item.overall_risk_level} t={t} />
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleViewDetails(item._id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-50 text-green-800 hover:bg-green-100 text-xs font-medium"
                          >
                            <Eye className="size-3.5" />
                            <span>{t("risk.view_details", "View Details")}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pagination.pages > 1 && (
                <div className="mt-4 flex items-center justify-between text-xs text-gray-600">
                  <span>
                    {t("risk.page_info", "Page")} {pagination.page} / {pagination.pages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pagination.page <= 1}
                      onClick={() => loadHistory(pagination.page - 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="size-3.5" />
                      <span>{t("risk.prev", "Previous")}</span>
                    </button>
                    <button
                      type="button"
                      disabled={pagination.page >= pagination.pages}
                      onClick={() => loadHistory(pagination.page + 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40"
                    >
                      <span>{t("risk.next", "Next")}</span>
                      <ChevronRight className="size-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
