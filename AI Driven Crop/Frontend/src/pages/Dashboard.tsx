import {
  Scan,
  AlertTriangle,
  CheckCircle,
  TrendingUp,
  Cloud,
  DollarSign,
  Calendar,
  Eye,
  Leaf,
  LogOut,
  MessageSquare,
  ShieldAlert,
  Tractor,
  Landmark,
  X,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import apiClient from "../services/apiClient";
import { getRiskHistory } from "../services/riskService";
import { getFarmCrops, getFarms } from "../services/farmService";
import { getSchemes, getBookmarkedSchemes, getApplications } from "../services/schemeService";
import { localizeCrop } from "../utils/riskLocalization";

interface DashboardProps {
  onNavigate: (page: string) => void;
  onAskAgriMitra?: (scanId?: string | null) => void;
}

interface User {
  _id: string;
  name: string;
  email: string;
  role: string;
}

interface DashboardStats {
  stats: {
    totalScans: number;
    diseasesDetected: number;
    healthyCrops: number;
    accuracyRate: number;
  };
  recentDetections: any[];
  diseaseData: any[];
  monthlyData: any[];
}

export function Dashboard({ onNavigate, onAskAgriMitra }: DashboardProps) {
  const { t } = useTranslation();
  const [user, setUser] = useState<User | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardStats | null>(null);
  const [latestRisk, setLatestRisk] = useState<any>(null);
  const [schemesSummary, setSchemesSummary] = useState<{
    total: number;
    saved: number;
    applications: number;
  }>({ total: 0, saved: 0, applications: 0 });
  const [allScansOpen, setAllScansOpen] = useState(false);
  const [allScans, setAllScans] = useState<any[]>([]);
  const [allScansLoading, setAllScansLoading] = useState(false);
  const [allScansError, setAllScansError] = useState("");
  const [allScansPage, setAllScansPage] = useState(1);
  const [allScansTotalPages, setAllScansTotalPages] = useState(1);
  const [allScansTotal, setAllScansTotal] = useState(0);

  const loadAllScans = async (page = 1) => {
    setAllScansOpen(true);
    setAllScansLoading(true);
    setAllScansError("");
    try {
      const res = await apiClient.get("/dashboard/scans", { params: { page, limit: 20 } });
      setAllScans(res.data?.scans || []);
      setAllScansPage(res.data?.pagination?.page || page);
      setAllScansTotalPages(res.data?.pagination?.pages || 1);
      setAllScansTotal(res.data?.pagination?.total || 0);
    } catch (err: any) {
      console.error("Failed to load all scans:", err);
      const status = err?.response?.status;
      setAllScansError(
        status === 404
          ? "Backend endpoint /api/dashboard/scans not found. Please stop any old Python backend process and restart run.py."
          : err?.response?.data?.error || err?.message || "Failed to load scan history."
      );
      setAllScans(recentDetections);
      setAllScansTotal(stats.totalScans || recentDetections.length);
    } finally {
      setAllScansLoading(false);
    }
  };
  const [farmOverview, setFarmOverview] = useState<{
    loading: boolean;
    error: string;
    totalFarms: number;
    activeCycles: number;
    totalAcres: number;
    recentFarms: any[];
  }>({
    loading: true,
    error: "",
    totalFarms: 0,
    activeCycles: 0,
    totalAcres: 0,
    recentFarms: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) {
      setUser(null); // guest mode
      setLoading(false);
      setFarmOverview((prev) => ({ ...prev, loading: false }));
      return;
    }
    
    // Fetch user, stats, risk history, and farm overview
    Promise.all([
      apiClient.get("/auth/me"),
      apiClient.get("/dashboard/stats"),
      getRiskHistory(1, 1).catch(() => null),
      getSchemes({ page: 1, limit: 1 }).catch(() => null),
      getBookmarkedSchemes().catch(() => null),
      getApplications(1, 1).catch(() => null),
    ])
      .then(([userRes, statsRes, riskRes, schemesRes, bookmarksRes, appsRes]) => {
        setUser(userRes.data.user || userRes.data);
        setDashboardData(statsRes.data);
        if (riskRes?.assessments?.length) {
          setLatestRisk(riskRes.assessments[0]);
        }
        setSchemesSummary({
          total: schemesRes?.pagination?.total || 0,
          saved: bookmarksRes?.bookmarks?.length || 0,
          applications: appsRes?.pagination?.total || 0,
        });
      })
      .catch((err) => {
        console.error("Error fetching dashboard data:", err);
      })
      .finally(() => {
        setLoading(false);
      });

    (async () => {
      try {
        const farmsRes = await getFarms({ page: 1, limit: 50 });
        const farmList = farmsRes.farms || [];
        let totalAcres = 0;
        for (const f of farmList) {
          const area = Number(f.area) || 0;
          totalAcres += f.area_unit === "hectares" ? area * 2.47105 : area;
        }
        const cycleLists = await Promise.all(
          farmList.map((f: any) =>
            getFarmCrops(f._id, { status: "active", page: 1, limit: 50 })
              .then((r) => r.crop_cycles || [])
              .catch(() => [])
          )
        );
        const activeCycles = cycleLists.reduce((acc, list) => acc + list.length, 0);
        const recentFarms = [...farmList]
          .sort(
            (a, b) =>
              new Date(b.updated_at || b.created_at || 0).getTime() -
              new Date(a.updated_at || a.created_at || 0).getTime()
          )
          .slice(0, 3);

        setFarmOverview({
          loading: false,
          error: "",
          totalFarms: farmList.length,
          activeCycles,
          totalAcres: Math.round(totalAcres * 100) / 100,
          recentFarms,
        });
      } catch (err: any) {
        setFarmOverview((prev) => ({
          ...prev,
          loading: false,
          error: err?.message || "Failed to load farm overview",
        }));
      }
    })();
  }, []);

  const logout = () => {
    localStorage.removeItem("token");
    sessionStorage.removeItem("token");
    onNavigate("login");
  };

  const tips = [
    t("dashboard.tip_1"),
    t("dashboard.tip_2"),
    t("dashboard.tip_3"),
    t("dashboard.tip_4"),
  ];

  const defaultStats = [
    {
      label: t("dashboard.total_scans"),
      value: dashboardData?.stats.totalScans.toString() || "0",
      change: "+0%",
      icon: Scan,
      bgColor: "bg-blue-50",
      textColor: "text-blue-600",
    },
    {
      label: t("dashboard.diseases_detected"),
      value: dashboardData?.stats.diseasesDetected.toString() || "0",
      change: "-0%",
      icon: AlertTriangle,
      bgColor: "bg-red-50",
      textColor: "text-red-600",
    },
    {
      label: t("dashboard.healthy_crops"),
      value: dashboardData?.stats.healthyCrops.toString() || "0",
      change: "+0%",
      icon: CheckCircle,
      bgColor: "bg-green-50",
      textColor: "text-green-600",
    },
    {
      label: t("dashboard.accuracy_rate"),
      value: `${dashboardData?.stats.accuracyRate || 0}%`,
      change: "+0%",
      icon: TrendingUp,
      bgColor: "bg-purple-50",
      textColor: "text-purple-600",
    },
  ];

  const recentDetections = dashboardData?.recentDetections || [];
  const diseaseData = dashboardData?.diseaseData || [];
  const monthlyData = dashboardData?.monthlyData || [];

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "High":
        return "bg-red-100 text-red-700";
      case "Medium":
        return "bg-yellow-100 text-yellow-700";
      case "Low":
        return "bg-green-100 text-green-700";
      default:
        return "bg-gray-100 text-gray-700";
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12 bg-gradient-to-b from-green-50 to-white">
      <div className="container mx-auto px-4">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h1 className="text-gray-900 mb-2">
                {user ? t("dashboard.welcome", { name: user.name }) : t("dashboard.title")}
              </h1>
              <p className="text-xl text-gray-600">
                {user
                  ? t("dashboard.role_insights", { role: user.role })
                  : t("dashboard.guest_insights")}
              </p>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
            >
              <LogOut className="size-5" />
              {t("header.logout", "Logout")}
            </button>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {defaultStats.map((stat, index) => {
              const Icon = stat.icon;
              return (
                <div
                  key={index}
                  className="bg-white rounded-xl shadow-lg p-6 hover:shadow-xl transition-all transform hover:-translate-y-1"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className={`${stat.bgColor} p-3 rounded-lg`}>
                      <Icon className={`size-6 ${stat.textColor}`} />
                    </div>
                    <span
                      className={`text-sm ${
                        stat.change.startsWith("+") ? "text-green-600" : "text-red-600"
                      }`}
                    >
                      {stat.change}
                    </span>
                  </div>
                  <div className="text-3xl text-gray-900 mb-1">{stat.value}</div>
                  <div className="text-sm text-gray-600">{stat.label}</div>
                </div>
              );
            })}
          </div>

          {/* Quick Actions */}
          <div className="bg-gradient-to-br from-green-600 to-green-800 rounded-xl shadow-xl p-8 mb-8 text-white">
            <h2 className="mb-6">{t("dashboard.quick_actions")}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                onClick={() => onNavigate("detect")}
                className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg p-6 hover:bg-white/20 transition-all text-left group"
              >
                <Scan className="size-8 mb-3 group-hover:scale-110 transition-transform" />
                <div className="mb-2">{t("dashboard.new_detection")}</div>
                <div className="text-sm text-green-100">{t("dashboard.upload_crop_image")}</div>
              </button>
              <button
                onClick={() => (onAskAgriMitra ? onAskAgriMitra(null) : onNavigate("agrimitra"))}
                className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg p-6 hover:bg-white/20 transition-all text-left group"
              >
                <MessageSquare className="size-8 mb-3 group-hover:scale-110 transition-transform" />
                <div className="mb-2">{t("dashboard.ask_agrimitra", "Ask AgriMitra AI")}</div>
                <div className="text-sm text-green-100">{t("dashboard.ask_agrimitra_desc", "Chat with AI farmer assistant")}</div>
              </button>
              <button
                onClick={() => onNavigate("weather")}
                className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg p-6 hover:bg-white/20 transition-all text-left group"
              >
                <Cloud className="size-8 mb-3 group-hover:scale-110 transition-transform" />
                <div className="mb-2">{t("dashboard.check_weather")}</div>
                <div className="text-sm text-green-100">{t("dashboard.view_forecast")}</div>
              </button>
              <button
                onClick={() => onNavigate("mandi")}
                className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg p-6 hover:bg-white/20 transition-all text-left group"
              >
                <DollarSign className="size-8 mb-3 group-hover:scale-110 transition-transform" />
                <div className="mb-2">{t("dashboard.market_prices")}</div>
                <div className="text-sm text-green-100">{t("dashboard.view_mandi_rates")}</div>
              </button>
            </div>
          </div>

          {/* Recent Detections */}
<div className="lg:col-span-2 bg-white rounded-xl shadow-lg p-6 mb-8">
  <div className="flex items-center justify-between mb-6">
    <h2 className="text-gray-900">{t("dashboard.recent_detections")}</h2>
    <button
      type="button"
      onClick={() => loadAllScans(1)}
      className="text-sm text-green-600 hover:text-green-700 font-medium cursor-pointer"
    >
      {t("dashboard.view_all")}
    </button>
  </div>
  <div className="space-y-4">
    {recentDetections.length === 0 ? (
      <div className="text-center py-8 text-gray-500">
        {t("dashboard.no_recent")}
      </div>
    ) : (
      recentDetections.map((detection) => (
      <div
        key={detection.id}
        className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
      >
        {/* Icon */}
        <div className="w-12 h-12 bg-gradient-to-br from-green-100 to-green-200 rounded-lg flex items-center justify-center flex-shrink-0">
          <Leaf className="size-6 text-green-600" />
        </div>

        {/* Disease + Crop Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-gray-900">{detection.disease}</span>
            {detection.severity !== "None" && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${getSeverityColor(
                  detection.severity
                )}`}
              >
                {detection.severity}
              </span>
            )}
          </div>
          <div className="text-sm text-gray-600">
            {detection.crop} • {detection.confidence}% {t("dashboard.confidence")}
          </div>
        </div>

        {/* Date */}
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Calendar className="size-4" />
          <span>
            {(() => {
              const d = new Date(detection.date);
              return isNaN(d.getTime()) 
                ? detection.date 
                : d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            })()}
          </span>
        </div>

        {/* Action button */}
        <button
          type="button"
          onClick={() => onAskAgriMitra?.(detection.id)}
          className="px-3 py-1.5 bg-green-600 text-white text-xs rounded-lg hover:bg-green-700 transition-colors flex items-center gap-1.5"
          title={t("results.ask_agrimitra", "Ask AgriMitra About This Result")}
        >
          <MessageSquare className="size-3.5" />
          <span className="hidden sm:inline">{t("nav.agrimitra", "AgriMitra")}</span>
        </button>
        <button className="p-2 hover:bg-white rounded-lg transition-colors">
          <Eye className="size-5 text-gray-600" />
        </button>
      </div>
    )))}
  </div>
</div>
          {/* Farm Overview Widget */}
          <div className="bg-white rounded-xl shadow-lg border border-green-100 p-6 mb-8">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-3">
                <div
                  style={{ backgroundColor: "#dcfce7", color: "#15803d" }}
                  className="p-3 rounded-xl"
                >
                  <Tractor className="size-6" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    {t("dashboard.farm_overview_title", "Farm Overview")}
                  </h2>
                  <p className="text-xs text-gray-500">
                    {t("dashboard.farm_overview_subtitle", "Live summary from your saved farms and crop cycles")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("farms")}
                style={{ backgroundColor: "#15803d", color: "#ffffff" }}
                className="px-5 py-2.5 rounded-lg text-sm font-medium hover:opacity-95 transition-opacity"
              >
                {t("dashboard.manage_farms_btn", "Manage My Farms")}
              </button>
            </div>

            {farmOverview.loading ? (
              <p className="text-sm text-gray-500">{t("farms.loading", "Loading farms...")}</p>
            ) : farmOverview.error ? (
              <p className="text-sm text-red-600">{farmOverview.error}</p>
            ) : farmOverview.totalFarms === 0 ? (
              <p className="text-sm text-gray-500">
                {t("farms.empty_state", "No farms added yet. Add your first farm to start managing your crops.")}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-green-50/70">
                    <div className="text-xs text-gray-600">{t("farms.summary.total_farms", "Total Farms")}</div>
                    <div className="text-2xl font-bold text-gray-900">{farmOverview.totalFarms}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-green-50/70">
                    <div className="text-xs text-gray-600">{t("farms.summary.active_cycles", "Active Crop Cycles")}</div>
                    <div className="text-2xl font-bold text-green-700">{farmOverview.activeCycles}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-green-50/70">
                    <div className="text-xs text-gray-600">{t("farms.summary.total_area", "Total Land Area")}</div>
                    <div className="text-2xl font-bold text-gray-900">
                      {farmOverview.totalAcres} <span className="text-sm font-medium text-gray-600">{t("farms.units.acres", "Acres")}</span>
                    </div>
                  </div>
                </div>

                {farmOverview.recentFarms.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold uppercase text-gray-500 mb-2">
                      {t("dashboard.recently_updated_farms", "Recently Updated Farms")}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {farmOverview.recentFarms.map((rf) => (
                        <span
                          key={rf._id}
                          className="px-3 py-1.5 rounded-lg bg-gray-50 border border-gray-200 text-xs text-gray-800"
                        >
                          <strong>{rf.farm_name}</strong> ({rf.area} {t(`farms.units.${rf.area_unit}`, rf.area_unit)})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Disease Risk Advisory Entry Card */}
          <div className="bg-white rounded-xl shadow-lg border border-green-100 p-6 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                style={{ backgroundColor: "#dcfce7", color: "#15803d" }}
                className="p-3 rounded-xl flex-shrink-0"
              >
                <ShieldAlert className="size-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t("dashboard.risk_card_title", "Disease Risk Advisory")}
                </h2>
                <p className="text-sm text-gray-600 mt-1">
                  {t(
                    "dashboard.risk_card_desc",
                    "Check weather-driven crop disease risk and preventive guidance for your city and crop."
                  )}
                </p>
                {latestRisk && (
                  <p className="text-xs text-green-800 mt-2 font-medium">
                    {t("dashboard.last_risk_label", "Last saved assessment")}: {localizeCrop(latestRisk.crop, t)} ({latestRisk.city}) — {t(`risk.levels.${latestRisk.overall_risk_level}`, latestRisk.overall_risk_level)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("risk")}
              style={{ backgroundColor: "#15803d", color: "#ffffff" }}
              className="px-5 py-2.5 rounded-lg text-sm font-medium hover:opacity-95 transition-opacity flex-shrink-0"
            >
              {t("dashboard.open_risk_btn", "Check Disease Risk")}
            </button>
          </div>

          {/* Government Schemes for Farmers Widget */}
          <div className="bg-white rounded-xl shadow-lg border border-green-100 p-6 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                style={{ backgroundColor: "#dcfce7", color: "#15803d" }}
                className="p-3 rounded-xl flex-shrink-0"
              >
                <Landmark className="size-6" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t("dashboard.schemes_card_title", "Government Schemes for Farmers")}
                </h2>
                <p className="text-sm text-gray-600 mt-1">
                  {t(
                    "dashboard.schemes_card_desc",
                    "Explore verified central and state agricultural schemes, check eligibility, and track your applications."
                  )}
                </p>
                <div className="flex flex-wrap gap-3 text-xs text-green-800 mt-2 font-medium">
                  <span>
                    {t("dashboard.schemes_relevant", "Available Schemes")}: {schemesSummary.total}
                  </span>
                  <span>•</span>
                  <span>
                    {t("dashboard.schemes_saved", "Saved Schemes")}: {schemesSummary.saved}
                  </span>
                  <span>•</span>
                  <span>
                    {t("dashboard.schemes_apps", "My Applications")}: {schemesSummary.applications}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("schemes")}
              style={{ backgroundColor: "#15803d", color: "#ffffff" }}
              className="px-5 py-2.5 rounded-lg text-sm font-medium hover:opacity-95 transition-opacity flex-shrink-0"
            >
              {t("dashboard.explore_schemes_btn", "Explore Government Schemes")}
            </button>
          </div>

          {/* Weather Widget */}
          <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl shadow-lg p-6 text-white mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Cloud className="size-5" />
              <h3>{t("dashboard.current_weather")}</h3>
            </div>
            <div className="text-5xl mb-2">28°</div>
            <div className="text-blue-100 mb-4">{t("dashboard.partly_cloudy")}</div>
            <div className="space-y-2 mb-4">
              <div className="flex justify-between text-sm">
                <span className="text-blue-100">{t("dashboard.humidity")}</span>
                <span>65%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-blue-100">{t("dashboard.wind")}</span>
                <span>12 km/h</span>
              </div>
            </div>
            <button
              onClick={() => onNavigate("weather")}
              className="w-full py-2 bg-white/20 backdrop-blur-sm rounded-lg hover:bg-white/30 transition-colors"
            >
              {t("dashboard.view_full_forecast")}
            </button>
          </div>

          {/* Charts Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
            {/* Disease Frequency Pie Chart */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h2 className="text-gray-900 mb-6">{t("dashboard.disease_distribution")}</h2>
              {diseaseData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-gray-500">
                  {t("dashboard.no_data")}
                </div>
              ) : (
                <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={diseaseData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) =>
                        `${name} ${(percent * 100).toFixed(0)}%`
                      }
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {diseaseData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              )}
            </div>

            {/* Monthly Scans Line Chart */}
            <div className="bg-white rounded-xl shadow-lg p-6">
              <h2 className="text-gray-900 mb-6">{t("dashboard.monthly_scan_activity")}</h2>
              {monthlyData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-gray-500">
                  {t("dashboard.no_data")}
                </div>
              ) : (
                <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="month" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#fff",
                        border: "1px solid #e5e7eb",
                        borderRadius: "8px",
                      }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="scans"
                      stroke="#10b981"
                      strokeWidth={3}
                      dot={{ fill: "#10b981", r: 5 }}
                      name="Scans"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              )}
            </div>
          </div>

          {/* Tips of the Day */}
          <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-xl shadow-lg p-8 border border-amber-200">
            <h2 className="text-gray-900 mb-6">{t("dashboard.farming_tips")}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tips.map((tip, index) => (
                <div
                  key={index}
                  className="flex items-start gap-3 bg-white rounded-lg p-4"
                >
                  <div className="bg-amber-100 p-2 rounded-lg flex-shrink-0">
                    <CheckCircle className="size-5 text-amber-600" />
                  </div>
                  <p className="text-gray-700">{tip}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* All Scans History Modal */}
      {allScansOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 50,
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "16px",
              maxWidth: "760px",
              width: "100%",
              maxHeight: "86vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.15)",
            }}
          >
            <div
              style={{
                padding: "18px 22px",
                borderBottom: "1px solid #e5e7eb",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#111827", margin: 0 }}>
                  {t("dashboard.recent_detections")} ({allScansTotal})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAllScansOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer", padding: "4px" }}
              >
                <X className="size-5 text-gray-500" />
              </button>
            </div>

            <div style={{ padding: "18px 22px", overflowY: "auto", flex: 1 }}>
              {allScansError && (
                <div
                  style={{
                    backgroundColor: "#fef2f2",
                    border: "1px solid #fca5a5",
                    color: "#991b1b",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    marginBottom: "12px",
                  }}
                >
                  {allScansError}
                </div>
              )}
              {allScansLoading ? (
                <div className="text-center py-8 text-gray-500">{t("common.loading", "Loading...")}</div>
              ) : allScans.length === 0 ? (
                <div className="text-center py-8 text-gray-500">{t("dashboard.no_recent")}</div>
              ) : (
                <div className="space-y-3">
                  {allScans.map((detection) => (
                    <div
                      key={detection.id}
                      className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <div className="w-10 h-10 bg-gradient-to-br from-green-100 to-green-200 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Leaf className="size-5 text-green-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-gray-900 font-medium">{detection.disease}</span>
                          {detection.severity !== "None" && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs ${getSeverityColor(
                                detection.severity
                              )}`}
                            >
                              {detection.severity}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-gray-600">
                          {detection.crop} • {detection.confidence}% {t("dashboard.confidence")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500 whitespace-nowrap">
                        <Calendar className="size-4" />
                        <span>
                          {(() => {
                            const d = new Date(detection.date);
                            return isNaN(d.getTime())
                              ? detection.date
                              : d.toLocaleDateString() +
                                  " " +
                                  d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                          })()}
                        </span>
                      </div>
                      {onAskAgriMitra && (
                        <button
                          type="button"
                          onClick={() => {
                            setAllScansOpen(false);
                            onAskAgriMitra(detection.id);
                          }}
                          title={t("dashboard.ask_agrimitra", "Ask AgriMitra AI")}
                          style={{ backgroundColor: "#15803d", color: "#ffffff" }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-95 transition-opacity flex items-center gap-1.5 flex-shrink-0"
                        >
                          <MessageSquare className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {allScansTotalPages > 1 && (
              <div
                style={{
                  padding: "12px 22px",
                  borderTop: "1px solid #e5e7eb",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <button
                  type="button"
                  disabled={allScansPage <= 1 || allScansLoading}
                  onClick={() => loadAllScans(allScansPage - 1)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    backgroundColor: "#ffffff",
                    fontSize: "13px",
                    cursor: allScansPage <= 1 ? "not-allowed" : "pointer",
                    opacity: allScansPage <= 1 ? 0.5 : 1,
                  }}
                >
                  {t("schemes.prev", "Previous")}
                </button>
                <span style={{ fontSize: "13px", fontWeight: 600 }}>
                  {allScansPage} / {allScansTotalPages}
                </span>
                <button
                  type="button"
                  disabled={allScansPage >= allScansTotalPages || allScansLoading}
                  onClick={() => loadAllScans(allScansPage + 1)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    backgroundColor: "#ffffff",
                    fontSize: "13px",
                    cursor: allScansPage >= allScansTotalPages ? "not-allowed" : "pointer",
                    opacity: allScansPage >= allScansTotalPages ? 0.5 : 1,
                  }}
                >
                  {t("schemes.next", "Next")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}