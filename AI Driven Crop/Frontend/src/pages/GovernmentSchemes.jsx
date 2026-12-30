import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Landmark,
  Search,
  Filter,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ExternalLink,
  ClipboardList,
  FileCheck2,
  Sparkles,
  Plus,
  Trash2,
  X,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Phone,
  Building2,
} from "lucide-react";
import {
  getSchemes,
  getSchemeById,
  getSchemeRecommendations,
  checkSchemeEligibility,
  bookmarkScheme,
  getBookmarkedSchemes,
  removeBookmark,
  createApplication,
  getApplications,
  updateApplication,
  deleteApplication,
} from "../services/schemeService";

const TRACKER_STATUSES = [
  "INTERESTED",
  "PLANNING",
  "DOCUMENTS_PENDING",
  "APPLIED",
  "APPROVED",
  "REJECTED",
  "NEEDS_CORRECTION",
];

const DOC_CHECKLIST_STORAGE_KEY = "agricare_scheme_doc_checklist_v1";

function formatDate(val) {
  if (!val) return "—";
  try {
    return new Date(val).toLocaleDateString();
  } catch {
    return String(val);
  }
}

export function GovernmentSchemes() {
  const { t, i18n } = useTranslation();
  const isHindi = i18n.language === "hi";

  const [activeTab, setActiveTab] = useState("discover");
  const [schemes, setSchemes] = useState([]);
  const [allSchemesForDropdown, setAllSchemesForDropdown] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 6, total: 0, pages: 1 });
  const [loadingSchemes, setLoadingSchemes] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [cropFilter, setCropFilter] = useState("all");

  // Saved & Applications
  const [bookmarks, setBookmarks] = useState([]);
  const [applications, setApplications] = useState([]);
  const [actionMsg, setActionMsg] = useState("");

  // Detail Modal
  const [selectedScheme, setSelectedScheme] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Recommendations
  const [useFarmData, setUseFarmData] = useState(false);
  const [recProfile, setRecProfile] = useState({
    state: "Madhya Pradesh",
    crop: "",
    is_landholding_farmer: true,
    is_pm_kisan_registered: false,
    needs_machinery_subsidy: false,
  });
  const [recommendations, setRecommendations] = useState([]);
  const [usedFarmDataResult, setUsedFarmDataResult] = useState(false);
  const [loadingRecs, setLoadingRecs] = useState(false);

  // Eligibility Checker
  const [eligSchemeId, setEligSchemeId] = useState("");
  const [eligAnswers, setEligAnswers] = useState({});
  const [eligResult, setEligResult] = useState(null);
  const [loadingElig, setLoadingElig] = useState(false);

  // Application Tracker Form
  const [appForm, setAppForm] = useState({
    scheme_id: "",
    application_status: "INTERESTED",
    application_reference: "",
    notes: "",
    applied_at: "",
  });
  const [savingApp, setSavingApp] = useState(false);

  // Document Checklist (local browser state only - never sensitive numbers)
  const [docSchemeId, setDocSchemeId] = useState("");
  const [checkedDocs, setCheckedDocs] = useState(() => {
    try {
      const saved = localStorage.getItem(DOC_CHECKLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map((b) => b.scheme_id)),
    [bookmarks]
  );

  const levelLabel = (lvl) =>
    lvl === "central"
      ? t("schemes.level_central", "Central")
      : lvl === "state"
      ? t("schemes.level_state", "State")
      : lvl;

  const stateLabel = (st) => {
    const map = {
      "All India": t("schemes.state_all_india", "All India"),
      "Madhya Pradesh": t("schemes.state_mp", "Madhya Pradesh"),
      Maharashtra: t("schemes.state_mh", "Maharashtra"),
      Gujarat: t("schemes.state_gj", "Gujarat"),
      Punjab: t("schemes.state_pb", "Punjab"),
      "Tamil Nadu": t("schemes.state_tn", "Tamil Nadu"),
      Other: t("schemes.state_other", "Other State"),
    };
    return map[st] || st;
  };

  const categoryLabel = (cat) => {
    const map = {
      "Financial Assistance": t("schemes.cat_financial", "Financial Assistance"),
      "Crop Insurance": t("schemes.cat_insurance", "Crop Insurance"),
      Procurement: t("schemes.cat_procurement", "Procurement"),
      "Procurement Support": t("schemes.cat_procurement", "Procurement Support"),
      "Machinery Subsidy": t("schemes.cat_machinery", "Machinery Subsidy"),
      "Farm Equipment Subsidy": t("schemes.cat_machinery", "Farm Equipment Subsidy"),
      "Land & Revenue Services": t("schemes.cat_revenue", "Land & Revenue Services"),
      "Other Agriculture Services": t("schemes.cat_revenue", "Other Agriculture Services"),
      "Scheme Discovery Portal": t("schemes.cat_discovery", "Scheme Discovery Portal"),
    };
    return map[cat] || cat;
  };

  const trackerStatusLabel = (st) => t(`schemes.status_${st}`, st);
  const matchStatusLabel = (st) => t(`schemes.match_${st}`, st);

  const totalSchemesDisplay =
    allSchemesForDropdown.length > 0 ? allSchemesForDropdown.length : pagination.total || 0;
  const centralCount = useMemo(
    () =>
      (allSchemesForDropdown.length > 0 ? allSchemesForDropdown : schemes).filter(
        (s) => s.scheme_level === "central"
      ).length,
    [allSchemesForDropdown, schemes]
  );
  const stateCount = useMemo(
    () =>
      (allSchemesForDropdown.length > 0 ? allSchemesForDropdown : schemes).filter(
        (s) => s.scheme_level === "state"
      ).length,
    [allSchemesForDropdown, schemes]
  );

  async function loadCatalogue(page = 1) {
    setLoadingSchemes(true);
    setErrorMsg("");
    try {
      const data = await getSchemes({
        page,
        limit: 6,
        search: search.trim() || undefined,
        scheme_level: levelFilter,
        state: stateFilter,
        category: categoryFilter,
        scheme_type: typeFilter,
        crop: cropFilter,
      });
      setSchemes(data.schemes || []);
      setPagination(data.pagination || { page: 1, limit: 6, total: 0, pages: 1 });
    } catch (err) {
      setErrorMsg(err.message || "Failed to load schemes.");
    } finally {
      setLoadingSchemes(false);
    }
  }

  async function loadInitialSideData() {
    try {
      const [allRes, bmRes, appRes] = await Promise.all([
        getSchemes({ page: 1, limit: 50 }).catch(() => ({ schemes: [] })),
        getBookmarkedSchemes().catch(() => ({ bookmarks: [] })),
        getApplications(1, 50).catch(() => ({ applications: [] })),
      ]);
      const allList = allRes?.schemes || [];
      setAllSchemesForDropdown(allList);
      if (allList.length > 0) {
        setEligSchemeId((prev) => prev || allList[0]._id);
        setAppForm((prev) => (prev.scheme_id ? prev : { ...prev, scheme_id: allList[0]._id }));
        setDocSchemeId((prev) => prev || allList[0]._id);
      }
      setBookmarks(bmRes?.bookmarks || []);
      setApplications(appRes?.applications || []);
    } catch {
      // handled per call
    }
  }

  useEffect(() => {
    loadInitialSideData();
  }, []);

  useEffect(() => {
    loadCatalogue(1);
  }, [levelFilter, stateFilter, categoryFilter, typeFilter, cropFilter]);

  function showToast(msg) {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(""), 3500);
  }

  async function handleOpenDetail(schemeId) {
    setLoadingDetail(true);
    try {
      const res = await getSchemeById(schemeId);
      setSelectedScheme(res.scheme);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleToggleBookmark(schemeId) {
    try {
      if (bookmarkedIds.has(schemeId)) {
        await removeBookmark(schemeId);
        setBookmarks((prev) => prev.filter((b) => b.scheme_id !== schemeId));
        showToast(t("schemes.msg_bookmark_removed", "Removed from Saved Schemes."));
      } else {
        await bookmarkScheme(schemeId);
        const bmRes = await getBookmarkedSchemes();
        setBookmarks(bmRes.bookmarks || []);
        showToast(t("schemes.msg_bookmark_added", "Scheme saved."));
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleFetchRecommendations(e) {
    e?.preventDefault();
    setLoadingRecs(true);
    setErrorMsg("");
    try {
      const res = await getSchemeRecommendations({
        use_farm_data: useFarmData,
        profile: recProfile,
      });
      setRecommendations(res.recommendations || []);
      setUsedFarmDataResult(Boolean(res.used_farm_data));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingRecs(false);
    }
  }

  const selectedEligScheme = useMemo(
    () => allSchemesForDropdown.find((s) => s._id === eligSchemeId) || null,
    [allSchemesForDropdown, eligSchemeId]
  );

  async function handleCheckEligibility(e) {
    e.preventDefault();
    if (!eligSchemeId) return;
    setLoadingElig(true);
    setErrorMsg("");
    try {
      const res = await checkSchemeEligibility({
        scheme_id: eligSchemeId,
        answers: eligAnswers,
      });
      setEligResult(res);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingElig(false);
    }
  }

  async function handleCreateApplication(e) {
    e.preventDefault();
    if (!appForm.scheme_id) return;
    setSavingApp(true);
    setErrorMsg("");
    try {
      await createApplication(appForm);
      const appRes = await getApplications(1, 50);
      setApplications(appRes.applications || []);
      setAppForm((prev) => ({
        ...prev,
        application_reference: "",
        notes: "",
        applied_at: "",
      }));
      showToast(t("schemes.msg_app_added", "Application added to your personal tracker."));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSavingApp(false);
    }
  }

  async function handleUpdateAppStatus(appId, newStatus) {
    try {
      await updateApplication(appId, { application_status: newStatus });
      setApplications((prev) =>
        prev.map((a) => (a._id === appId ? { ...a, application_status: newStatus } : a))
      );
      showToast(t("schemes.msg_app_updated", "Application status updated."));
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteApp(appId) {
    try {
      await deleteApplication(appId);
      setApplications((prev) => prev.filter((a) => a._id !== appId));
      showToast(t("schemes.msg_app_deleted", "Application entry removed."));
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  function handleToggleDoc(schemeId, docLabel) {
    const key = `${schemeId}::${docLabel}`;
    setCheckedDocs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(DOC_CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  const selectedDocScheme = useMemo(
    () => allSchemesForDropdown.find((s) => s._id === docSchemeId) || null,
    [allSchemesForDropdown, docSchemeId]
  );

  function jumpToEligibility(schemeId) {
    setEligSchemeId(schemeId);
    setEligAnswers({});
    setEligResult(null);
    setSelectedScheme(null);
    setActiveTab("eligibility");
  }

  function jumpToTracker(schemeId) {
    setAppForm((prev) => ({ ...prev, scheme_id: schemeId }));
    setSelectedScheme(null);
    setActiveTab("applications");
  }

  function statusBadgeStyle(status) {
    const s = String(status || "").toUpperCase();
    if (s === "POTENTIALLY_RELEVANT" || s === "LIKELY_MATCH" || s === "APPROVED") {
      return { backgroundColor: "#dcfce7", color: "#166534", border: "1px solid #86efac" };
    }
    if (s === "NOT_CURRENTLY_MATCHING" || s === "DOES_NOT_APPEAR_TO_MATCH" || s === "REJECTED") {
      return { backgroundColor: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" };
    }
    return { backgroundColor: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d" };
  }

  const cardStyle = {
    backgroundColor: "#ffffff",
    borderRadius: "14px",
    border: "1px solid #e5e7eb",
    padding: "18px",
    boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
  };

  const tabButtonStyle = (isActive) => ({
    padding: "8px 14px",
    borderRadius: "9999px",
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
    border: isActive ? "1px solid #15803d" : "1px solid #d1d5db",
    backgroundColor: isActive ? "#15803d" : "#ffffff",
    color: isActive ? "#ffffff" : "#374151",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  });

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f0fdf4", padding: "24px 16px 48px" }}>
      <div style={{ maxWidth: "1200px", margin: "0 auto" }}>
        {/* Page Header */}
        <div style={{ marginBottom: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                backgroundColor: "#15803d",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h1 style={{ fontSize: "24px", fontWeight: 700, color: "#14532d", margin: 0 }}>
                {t("schemes.title", "Government Schemes & Subsidies")}
              </h1>
              <p style={{ fontSize: "14px", color: "#4b5563", margin: "2px 0 0" }}>
                {t(
                  "schemes.subtitle",
                  "Discover verified central & state agricultural schemes, check general eligibility, and organize your applications."
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Official Disclaimer Banner */}
        <div
          style={{
            backgroundColor: "#fffbeb",
            border: "1px solid #fcd34d",
            borderRadius: "12px",
            padding: "12px 16px",
            display: "flex",
            alignItems: "flex-start",
            gap: "10px",
            marginBottom: "20px",
            fontSize: "13px",
            color: "#78350f",
          }}
        >
          <ShieldAlert className="w-5 h-5 shrink-0" style={{ marginTop: "1px", color: "#d97706" }} />
          <div>
            <strong>{t("schemes.disclaimer_title", "Advisory Notice:")}</strong>{" "}
            {t(
              "schemes.disclaimer",
              "AgriCare AI provides curated government scheme information and self-assessment tools from official portals for guidance only. Eligibility, benefit amounts, deadlines, and application approvals are determined exclusively by the respective government authorities."
            )}
          </div>
        </div>

        {/* Feedback / Error Banners */}
        {errorMsg && (
          <div
            style={{
              backgroundColor: "#fef2f2",
              border: "1px solid #fca5a5",
              color: "#991b1b",
              padding: "10px 14px",
              borderRadius: "10px",
              marginBottom: "16px",
              fontSize: "13px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg("")} style={{ background: "none", border: "none", cursor: "pointer" }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {actionMsg && (
          <div
            style={{
              backgroundColor: "#ecfdf5",
              border: "1px solid #6ee7b7",
              color: "#065f46",
              padding: "10px 14px",
              borderRadius: "10px",
              marginBottom: "16px",
              fontSize: "13px",
              fontWeight: 500,
            }}
          >
            {actionMsg}
          </div>
        )}

        {/* Section 1: Overview Cards (5 real summary metrics) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
            marginBottom: "22px",
          }}
        >
          <div style={cardStyle}>
            <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600 }}>
              {t("schemes.kpi_total", "Verified Schemes")}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#14532d", marginTop: "4px" }}>
              {totalSchemesDisplay}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600 }}>
              {t("schemes.kpi_central", "Central / National")}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#1d4ed8", marginTop: "4px" }}>
              {centralCount}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600 }}>
              {t("schemes.kpi_state", "State Schemes")}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#047857", marginTop: "4px" }}>
              {stateCount}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600 }}>
              {t("schemes.kpi_saved", "Saved Schemes")}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#b45309", marginTop: "4px" }}>
              {bookmarks.length}
            </div>
          </div>
          <div style={cardStyle}>
            <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600 }}>
              {t("schemes.kpi_applications", "Tracked Applications")}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#6d28d9", marginTop: "4px" }}>
              {applications.length}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "22px" }}>
          <button style={tabButtonStyle(activeTab === "discover")} onClick={() => setActiveTab("discover")}>
            <Search className="w-4 h-4" />
            {t("schemes.tab_discover", "Discover Schemes")}
          </button>
          <button style={tabButtonStyle(activeTab === "recommended")} onClick={() => setActiveTab("recommended")}>
            <Sparkles className="w-4 h-4" />
            {t("schemes.tab_recommended", "Recommended For You")}
          </button>
          <button style={tabButtonStyle(activeTab === "eligibility")} onClick={() => setActiveTab("eligibility")}>
            <CheckCircle2 className="w-4 h-4" />
            {t("schemes.tab_eligibility", "Eligibility Checker")}
          </button>
          <button style={tabButtonStyle(activeTab === "saved")} onClick={() => setActiveTab("saved")}>
            <Bookmark className="w-4 h-4" />
            {t("schemes.tab_saved", "Saved Schemes")} ({bookmarks.length})
          </button>
          <button style={tabButtonStyle(activeTab === "applications")} onClick={() => setActiveTab("applications")}>
            <ClipboardList className="w-4 h-4" />
            {t("schemes.tab_applications", "My Applications")} ({applications.length})
          </button>
          <button style={tabButtonStyle(activeTab === "documents")} onClick={() => setActiveTab("documents")}>
            <FileCheck2 className="w-4 h-4" />
            {t("schemes.tab_documents", "Required Documents")}
          </button>
        </div>

        {/* TAB 1: DISCOVER SCHEMES + SUBSIDIES & BENEFITS */}
        {activeTab === "discover" && (
          <div>
            {/* Search & Filters */}
            <div style={{ ...cardStyle, marginBottom: "18px" }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadCatalogue(1);
                }}
                style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}
              >
                <div style={{ flex: "1 1 260px", position: "relative" }}>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("schemes.search_placeholder", "Search schemes by name, department, or keyword...")}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid #d1d5db",
                      fontSize: "14px",
                    }}
                  />
                </div>
                <button
                  type="submit"
                  style={{
                    padding: "9px 18px",
                    borderRadius: "8px",
                    backgroundColor: "#15803d",
                    color: "#ffffff",
                    border: "none",
                    fontWeight: 600,
                    fontSize: "14px",
                    cursor: "pointer",
                  }}
                >
                  {t("schemes.search_btn", "Search")}
                </button>
              </form>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "10px",
                  alignItems: "center",
                }}
              >
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                >
                  <option value="all">{t("schemes.filter_all_levels", "All Levels")}</option>
                  <option value="central">{t("schemes.level_central", "Central")}</option>
                  <option value="state">{t("schemes.level_state", "State")}</option>
                </select>

                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                >
                  <option value="all">{t("schemes.filter_all_states", "All States")}</option>
                  <option value="All India">{t("schemes.state_all_india", "All India")}</option>
                  <option value="Madhya Pradesh">{t("schemes.state_mp", "Madhya Pradesh")}</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                >
                  <option value="all">{t("schemes.filter_all_categories", "All Categories")}</option>
                  <option value="Financial Assistance">{t("schemes.cat_financial", "Financial Assistance")}</option>
                  <option value="Crop Insurance">{t("schemes.cat_insurance", "Crop Insurance")}</option>
                  <option value="Procurement">{t("schemes.cat_procurement", "Procurement")}</option>
                  <option value="Machinery Subsidy">{t("schemes.cat_machinery", "Machinery Subsidy")}</option>
                  <option value="Land & Revenue Services">{t("schemes.cat_revenue", "Land & Revenue Services")}</option>
                  <option value="Scheme Discovery Portal">{t("schemes.cat_discovery", "Scheme Discovery Portal")}</option>
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                >
                  <option value="all">{t("schemes.filter_all_types", "All Types")}</option>
                  <option value="scheme">{t("schemes.type_scheme", "Scheme")}</option>
                  <option value="service">{t("schemes.type_service", "Government Service")}</option>
                </select>

                <select
                  value={cropFilter}
                  onChange={(e) => setCropFilter(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                >
                  <option value="all">{t("schemes.filter_all_crops", "All Crops")}</option>
                  <option value="Wheat">{t("schemes.crop_wheat", "Wheat")}</option>
                  <option value="Rice">{t("schemes.crop_rice", "Rice")}</option>
                  <option value="Potato">{t("schemes.crop_potato", "Potato")}</option>
                  <option value="Tomato">{t("schemes.crop_tomato", "Tomato")}</option>
                  <option value="Corn">{t("schemes.crop_corn", "Corn")}</option>
                  <option value="Cotton">{t("schemes.crop_cotton", "Cotton")}</option>
                  <option value="Soybean">{t("schemes.crop_soybean", "Soybean")}</option>
                  <option value="Gram">{t("schemes.crop_gram", "Gram")}</option>
                </select>
              </div>
            </div>

            {/* Schemes Grid */}
            {loadingSchemes ? (
              <div style={{ ...cardStyle, textAlign: "center", padding: "36px", color: "#6b7280" }}>
                {t("schemes.loading", "Loading verified government schemes...")}
              </div>
            ) : schemes.length === 0 ? (
              <div style={{ ...cardStyle, textAlign: "center", padding: "36px", color: "#6b7280" }}>
                {t("schemes.no_results", "No schemes matched your current filters.")}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))",
                  gap: "16px",
                }}
              >
                {schemes.map((scheme) => {
                  const isSaved = bookmarkedIds.has(scheme._id);
                  return (
                    <div
                      key={scheme._id}
                      style={{
                        ...cardStyle,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: "9999px",
                                backgroundColor: scheme.scheme_level === "central" ? "#dbeafe" : "#d1fae5",
                                color: scheme.scheme_level === "central" ? "#1e40af" : "#065f46",
                                textTransform: "uppercase",
                              }}
                            >
                              {levelLabel(scheme.scheme_level)}
                            </span>
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 600,
                                padding: "2px 8px",
                                borderRadius: "9999px",
                                backgroundColor: "#f3f4f6",
                                color: "#374151",
                              }}
                            >
                              {stateLabel(scheme.state)}
                            </span>
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 600,
                                padding: "2px 8px",
                                borderRadius: "9999px",
                                backgroundColor: "#ecfdf5",
                                color: "#047857",
                              }}
                            >
                              {categoryLabel(scheme.category)}
                            </span>
                          </div>
                          <button
                            onClick={() => handleToggleBookmark(scheme._id)}
                            title={isSaved ? "Remove bookmark" : "Save scheme"}
                            style={{
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              color: isSaved ? "#15803d" : "#9ca3af",
                              padding: "2px",
                            }}
                          >
                            {isSaved ? <BookmarkCheck className="w-5 h-5" /> : <Bookmark className="w-5 h-5" />}
                          </button>
                        </div>

                        <h3 style={{ fontSize: "17px", fontWeight: 700, color: "#111827", margin: "0 0 6px" }}>
                          {scheme.scheme_name}
                        </h3>
                        <p style={{ fontSize: "13px", color: "#4b5563", margin: "0 0 10px", lineHeight: 1.5 }}>
                          {isHindi && scheme.short_description_hi
                            ? scheme.short_description_hi
                            : scheme.short_description}
                        </p>

                        {/* Subsidies & Benefits Box */}
                        <div
                          style={{
                            backgroundColor: "#f8fafc",
                            borderRadius: "8px",
                            padding: "10px",
                            border: "1px solid #e2e8f0",
                            fontSize: "12px",
                            color: "#334155",
                          }}
                        >
                          <strong style={{ color: "#0f172a" }}>
                            {t("schemes.benefit_label", "Subsidies & Benefits:")}
                          </strong>{" "}
                          {isHindi && scheme.benefit_description_hi
                            ? scheme.benefit_description_hi
                            : scheme.benefit_description}
                        </div>
                      </div>

                      <div>
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#6b7280",
                            marginBottom: "10px",
                            display: "flex",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "4px",
                          }}
                        >
                          <span>
                            {t("schemes.verified_on", "Verified:")} {formatDate(scheme.last_verified_at)}
                          </span>
                          <a
                            href={scheme.official_source_url}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: "#15803d", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "3px" }}
                          >
                            {t("schemes.official_portal", "Official Portal")}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          <button
                            onClick={() => handleOpenDetail(scheme._id)}
                            style={{
                              flex: "1 1 auto",
                              padding: "7px 10px",
                              borderRadius: "8px",
                              backgroundColor: "#15803d",
                              color: "#ffffff",
                              border: "none",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {t("schemes.view_details", "View Details")}
                          </button>
                          <button
                            onClick={() => jumpToEligibility(scheme._id)}
                            style={{
                              flex: "1 1 auto",
                              padding: "7px 10px",
                              borderRadius: "8px",
                              backgroundColor: "#f0fdf4",
                              color: "#15803d",
                              border: "1px solid #86efac",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {t("schemes.check_eligibility", "Check Eligibility")}
                          </button>
                          <button
                            onClick={() => jumpToTracker(scheme._id)}
                            style={{
                              padding: "7px 10px",
                              borderRadius: "8px",
                              backgroundColor: "#ffffff",
                              color: "#374151",
                              border: "1px solid #d1d5db",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {t("schemes.track_btn", "Track")}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {pagination.pages > 1 && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: "12px",
                  marginTop: "20px",
                }}
              >
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => loadCatalogue(pagination.page - 1)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    backgroundColor: "#ffffff",
                    cursor: pagination.page <= 1 ? "not-allowed" : "pointer",
                    opacity: pagination.page <= 1 ? 0.5 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "13px",
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                  {t("schemes.prev", "Previous")}
                </button>
                <span style={{ fontSize: "13px", color: "#374151", fontWeight: 600 }}>
                  {pagination.page} / {pagination.pages}
                </span>
                <button
                  disabled={pagination.page >= pagination.pages}
                  onClick={() => loadCatalogue(pagination.page + 1)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "8px",
                    border: "1px solid #d1d5db",
                    backgroundColor: "#ffffff",
                    cursor: pagination.page >= pagination.pages ? "not-allowed" : "pointer",
                    opacity: pagination.page >= pagination.pages ? 0.5 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "13px",
                  }}
                >
                  {t("schemes.next", "Next")}
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RECOMMENDED FOR YOU */}
        {activeTab === "recommended" && (
          <div style={{ display: "grid", gap: "18px" }}>
            <div style={cardStyle}>
              <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#14532d", margin: "0 0 6px" }}>
                {t("schemes.rec_heading", "Personalized Scheme Recommendations")}
              </h2>
              <p style={{ fontSize: "13px", color: "#4b5563", margin: "0 0 14px" }}>
                {t(
                  "schemes.rec_desc",
                  "Answer a few optional profile questions or consent to use your Farm Management profile to see potentially relevant schemes."
                )}
              </p>

              <form onSubmit={handleFetchRecommendations} style={{ display: "grid", gap: "12px" }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "10px 12px",
                    backgroundColor: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#14532d",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={useFarmData}
                    onChange={(e) => setUseFarmData(e.target.checked)}
                  />
                  {t(
                    "schemes.use_farm_toggle",
                    "Use my Farm Management profile (state, crops, land area) to enrich recommendations"
                  )}
                </label>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "12px",
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      {t("schemes.field_state", "State")}
                    </label>
                    <select
                      value={recProfile.state}
                      onChange={(e) => setRecProfile((p) => ({ ...p, state: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                    >
                      <option value="Madhya Pradesh">{t("schemes.state_mp", "Madhya Pradesh")}</option>
                      <option value="Maharashtra">{t("schemes.state_mh", "Maharashtra")}</option>
                      <option value="Gujarat">{t("schemes.state_gj", "Gujarat")}</option>
                      <option value="Punjab">{t("schemes.state_pb", "Punjab")}</option>
                      <option value="Tamil Nadu">{t("schemes.state_tn", "Tamil Nadu")}</option>
                      <option value="Other">{t("schemes.state_other", "Other State")}</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                      {t("schemes.field_crop", "Primary Crop (optional)")}
                    </label>
                    <input
                      type="text"
                      value={recProfile.crop}
                      onChange={(e) => setRecProfile((p) => ({ ...p, crop: e.target.value }))}
                      placeholder="e.g. Wheat, Rice, Tomato"
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", fontSize: "13px" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <input
                      type="checkbox"
                      checked={recProfile.is_landholding_farmer}
                      onChange={(e) =>
                        setRecProfile((p) => ({ ...p, is_landholding_farmer: e.target.checked }))
                      }
                    />
                    {t("schemes.q_landholding", "I hold cultivable agricultural land")}
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <input
                      type="checkbox"
                      checked={recProfile.is_pm_kisan_registered}
                      onChange={(e) =>
                        setRecProfile((p) => ({ ...p, is_pm_kisan_registered: e.target.checked }))
                      }
                    />
                    {t("schemes.q_pmkisan", "Registered under PM-KISAN")}
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <input
                      type="checkbox"
                      checked={recProfile.needs_machinery_subsidy}
                      onChange={(e) =>
                        setRecProfile((p) => ({ ...p, needs_machinery_subsidy: e.target.checked }))
                      }
                    />
                    {t("schemes.q_machinery", "Looking for agricultural machinery subsidy")}
                  </label>
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={loadingRecs}
                    style={{
                      padding: "9px 18px",
                      borderRadius: "8px",
                      backgroundColor: "#15803d",
                      color: "#ffffff",
                      border: "none",
                      fontWeight: 600,
                      fontSize: "14px",
                      cursor: "pointer",
                    }}
                  >
                    {loadingRecs
                      ? t("schemes.loading_recs", "Analyzing...")
                      : t("schemes.get_recs_btn", "Get Recommendations")}
                  </button>
                </div>
              </form>
            </div>

            {recommendations.length > 0 && (
              <div style={{ display: "grid", gap: "12px" }}>
                {usedFarmDataResult && (
                  <div style={{ fontSize: "12px", color: "#15803d", fontWeight: 600 }}>
                    ✓ {t("schemes.farm_data_used", "Enriched with your Farm Management profile.")}
                  </div>
                )}
                {recommendations.map((rec) => (
                  <div key={rec.scheme._id} style={cardStyle}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                      <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>{rec.scheme.scheme_name}</h3>
                      <span
                        style={{
                          ...statusBadgeStyle(rec.match_status),
                          fontSize: "11px",
                          fontWeight: 700,
                          padding: "3px 10px",
                          borderRadius: "9999px",
                        }}
                      >
                        {matchStatusLabel(rec.match_status)}
                      </span>
                    </div>
                    <ul style={{ margin: "0 0 10px", paddingLeft: "18px", fontSize: "13px", color: "#374151" }}>
                      {(rec.reasons || []).map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                    {rec.missing_fields?.length > 0 && (
                      <div style={{ fontSize: "12px", color: "#92400e", marginBottom: "8px" }}>
                        {t("schemes.missing_info", "Additional information helpful:")}{" "}
                        {rec.missing_fields.join(", ")}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                      <button
                        onClick={() => handleOpenDetail(rec.scheme._id)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "8px",
                          backgroundColor: "#15803d",
                          color: "#ffffff",
                          border: "none",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {t("schemes.view_details", "View Details")}
                      </button>
                      <button
                        onClick={() => jumpToEligibility(rec.scheme._id)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "8px",
                          backgroundColor: "#f0fdf4",
                          color: "#15803d",
                          border: "1px solid #86efac",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {t("schemes.check_eligibility", "Check Eligibility")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DYNAMIC ELIGIBILITY CHECKER */}
        {activeTab === "eligibility" && (
          <div style={cardStyle}>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#14532d", margin: "0 0 6px" }}>
              {t("schemes.elig_heading", "Self-Assessment Eligibility Checker")}
            </h2>
            <p style={{ fontSize: "13px", color: "#4b5563", margin: "0 0 16px" }}>
              {t(
                "schemes.elig_desc",
                "Select a verified scheme and answer its specific criteria questions. Official eligibility is always confirmed by the government portal."
              )}
            </p>

            <form onSubmit={handleCheckEligibility} style={{ display: "grid", gap: "14px", maxWidth: "680px" }}>
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "5px" }}>
                  {t("schemes.select_scheme", "Select Scheme")}
                </label>
                <select
                  value={eligSchemeId}
                  onChange={(e) => {
                    setEligSchemeId(e.target.value);
                    setEligAnswers({});
                    setEligResult(null);
                  }}
                  style={{ width: "100%", padding: "9px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "14px" }}
                >
                  {allSchemesForDropdown.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.scheme_name} ({stateLabel(s.state)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "5px" }}>
                  {t("schemes.field_state", "Your State")}
                </label>
                <input
                  type="text"
                  value={eligAnswers.state || ""}
                  onChange={(e) => setEligAnswers((a) => ({ ...a, state: e.target.value }))}
                  placeholder="e.g. Madhya Pradesh"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                />
              </div>

              {(selectedEligScheme?.eligibility_criteria?.questions || []).map((q) => (
                <div
                  key={q.key}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: "#f9fafb",
                    border: "1px solid #e5e7eb",
                  }}
                >
                  <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px", color: "#111827" }}>
                    {isHindi && q.label_hi ? q.label_hi : q.label}
                  </div>
                  <div style={{ display: "flex", gap: "16px", fontSize: "13px" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                      <input
                        type="radio"
                        name={`elig_${q.key}`}
                        checked={eligAnswers[q.key] === true}
                        onChange={() => setEligAnswers((a) => ({ ...a, [q.key]: true }))}
                      />
                      {t("schemes.yes", "Yes")}
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                      <input
                        type="radio"
                        name={`elig_${q.key}`}
                        checked={eligAnswers[q.key] === false}
                        onChange={() => setEligAnswers((a) => ({ ...a, [q.key]: false }))}
                      />
                      {t("schemes.no", "No")}
                    </label>
                  </div>
                </div>
              ))}

              <div>
                <button
                  type="submit"
                  disabled={loadingElig}
                  style={{
                    padding: "9px 18px",
                    borderRadius: "8px",
                    backgroundColor: "#15803d",
                    color: "#ffffff",
                    border: "none",
                    fontWeight: 600,
                    fontSize: "14px",
                    cursor: "pointer",
                  }}
                >
                  {loadingElig
                    ? t("schemes.checking", "Checking...")
                    : t("schemes.check_btn", "Check Eligibility")}
                </button>
              </div>
            </form>

            {eligResult && (
              <div
                style={{
                  marginTop: "20px",
                  padding: "16px",
                  borderRadius: "12px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #cbd5e1",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "15px", fontWeight: 700 }}>{eligResult.scheme_name}</span>
                  <span
                    style={{
                      ...statusBadgeStyle(eligResult.result),
                      fontSize: "12px",
                      fontWeight: 700,
                      padding: "3px 10px",
                      borderRadius: "9999px",
                    }}
                  >
                    {matchStatusLabel(eligResult.result)}
                  </span>
                </div>

                {eligResult.matched_conditions?.length > 0 && (
                  <div style={{ fontSize: "13px", color: "#166534", marginBottom: "6px" }}>
                    <strong>{t("schemes.matched", "Matched:")}</strong>{" "}
                    {eligResult.matched_conditions.join(" • ")}
                  </div>
                )}
                {eligResult.unmatched_conditions?.length > 0 && (
                  <div style={{ fontSize: "13px", color: "#991b1b", marginBottom: "6px" }}>
                    <strong>{t("schemes.unmatched", "Not Matching:")}</strong>{" "}
                    {eligResult.unmatched_conditions.join(" • ")}
                  </div>
                )}
                {eligResult.missing_conditions?.length > 0 && (
                  <div style={{ fontSize: "13px", color: "#92400e", marginBottom: "6px" }}>
                    <strong>{t("schemes.missing_answers", "Missing Info:")}</strong>{" "}
                    {eligResult.missing_conditions.join(" • ")}
                  </div>
                )}

                <div style={{ fontSize: "12px", color: "#475569", marginTop: "8px" }}>
                  {eligResult.disclaimer}{" "}
                  {eligResult.official_source_url && (
                    <a
                      href={eligResult.official_source_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: "#15803d", fontWeight: 600 }}
                    >
                      {t("schemes.official_portal", "Official Portal")} →
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SAVED SCHEMES */}
        {activeTab === "saved" && (
          <div style={{ display: "grid", gap: "14px" }}>
            {bookmarks.length === 0 ? (
              <div style={{ ...cardStyle, textAlign: "center", padding: "36px", color: "#6b7280" }}>
                {t("schemes.no_saved", "No saved schemes yet. Bookmark schemes from Discover Schemes to keep them handy.")}
              </div>
            ) : (
              bookmarks.map((bm) => (
                <div
                  key={bm._id}
                  style={{
                    ...cardStyle,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 4px" }}>
                      {bm.scheme?.scheme_name || "Saved Scheme"}
                    </h3>
                    <div style={{ fontSize: "13px", color: "#4b5563" }}>
                      {categoryLabel(bm.scheme?.category)} • {stateLabel(bm.scheme?.state)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      onClick={() => handleOpenDetail(bm.scheme_id)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        backgroundColor: "#15803d",
                        color: "#ffffff",
                        border: "none",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {t("schemes.view_details", "View Details")}
                    </button>
                    <button
                      onClick={() => jumpToTracker(bm.scheme_id)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        backgroundColor: "#f0fdf4",
                        color: "#15803d",
                        border: "1px solid #86efac",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {t("schemes.track_btn", "Track")}
                    </button>
                    <button
                      onClick={() => handleToggleBookmark(bm.scheme_id)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        backgroundColor: "#fef2f2",
                        color: "#991b1b",
                        border: "1px solid #fca5a5",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {t("schemes.remove", "Remove")}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 5: MY APPLICATIONS TRACKER (FARMER-MAINTAINED) */}
        {activeTab === "applications" && (
          <div style={{ display: "grid", gap: "18px" }}>
            <div style={cardStyle}>
              <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#14532d", margin: "0 0 4px" }}>
                {t("schemes.app_heading", "My Applications Tracker")}
              </h2>
              <p style={{ fontSize: "13px", color: "#4b5563", margin: "0 0 14px" }}>
                {t(
                  "schemes.app_desc",
                  "Personal tracking log maintained by you. AgriCare AI does not submit applications or sync live status with government portals."
                )}
              </p>

              <form
                onSubmit={handleCreateApplication}
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "12px",
                  alignItems: "end",
                }}
              >
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                    {t("schemes.select_scheme", "Select Scheme")}
                  </label>
                  <select
                    value={appForm.scheme_id}
                    onChange={(e) => setAppForm((p) => ({ ...p, scheme_id: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                  >
                    {allSchemesForDropdown.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.scheme_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                    {t("schemes.app_status", "Status")}
                  </label>
                  <select
                    value={appForm.application_status}
                    onChange={(e) => setAppForm((p) => ({ ...p, application_status: e.target.value }))}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                  >
                    {TRACKER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {trackerStatusLabel(st)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                    {t("schemes.app_ref", "Reference ID (optional)")}
                  </label>
                  <input
                    type="text"
                    value={appForm.application_reference}
                    onChange={(e) => setAppForm((p) => ({ ...p, application_reference: e.target.value }))}
                    placeholder="e.g. CSC-2026-01"
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                    {t("schemes.app_notes", "Notes (optional)")}
                  </label>
                  <input
                    type="text"
                    value={appForm.notes}
                    onChange={(e) => setAppForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="e.g. Applied at CSC"
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "13px" }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingApp}
                  style={{
                    padding: "9px 14px",
                    borderRadius: "8px",
                    backgroundColor: "#15803d",
                    color: "#ffffff",
                    border: "none",
                    fontWeight: 600,
                    fontSize: "13px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                  }}
                >
                  <Plus className="w-4 h-4" />
                  {t("schemes.add_tracker", "Add Entry")}
                </button>
              </form>
            </div>

            {applications.length === 0 ? (
              <div style={{ ...cardStyle, textAlign: "center", padding: "32px", color: "#6b7280" }}>
                {t("schemes.no_apps", "No applications tracked yet.")}
              </div>
            ) : (
              <div style={{ display: "grid", gap: "10px" }}>
                {applications.map((item) => (
                  <div
                    key={item._id}
                    style={{
                      ...cardStyle,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "15px", fontWeight: 700, color: "#111827" }}>
                        {item.scheme_name || "Scheme"}
                      </div>
                      <div style={{ fontSize: "12px", color: "#4b5563", marginTop: "3px" }}>
                        {item.application_reference && (
                          <span>
                            {t("schemes.ref_label", "Ref:")} {item.application_reference} •{" "}
                          </span>
                        )}
                        {item.notes || t("schemes.no_notes", "No notes added")}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <select
                        value={item.application_status}
                        onChange={(e) => handleUpdateAppStatus(item._id, e.target.value)}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "8px",
                          border: "1px solid #d1d5db",
                          fontSize: "12px",
                          fontWeight: 600,
                        }}
                      >
                        {TRACKER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {trackerStatusLabel(st)}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleDeleteApp(item._id)}
                        title="Delete entry"
                        style={{
                          padding: "6px 8px",
                          borderRadius: "8px",
                          backgroundColor: "#fef2f2",
                          color: "#991b1b",
                          border: "1px solid #fca5a5",
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: REQUIRED DOCUMENTS CHECKLIST */}
        {activeTab === "documents" && (
          <div style={cardStyle}>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#14532d", margin: "0 0 6px" }}>
              {t("schemes.docs_heading", "Required Documents Checklist")}
            </h2>
            <p style={{ fontSize: "13px", color: "#4b5563", margin: "0 0 12px" }}>
              {t(
                "schemes.docs_privacy",
                "Privacy reminder: Never upload or enter Aadhaar numbers, bank account numbers, or OTPs into AgriCare AI. Use this checklist only to prepare documents for official government portals."
              )}
            </p>

            <div style={{ maxWidth: "460px", marginBottom: "16px" }}>
              <select
                value={docSchemeId}
                onChange={(e) => setDocSchemeId(e.target.value)}
                style={{ width: "100%", padding: "9px 10px", borderRadius: "8px", border: "1px solid #d1d5db", fontSize: "14px" }}
              >
                {allSchemesForDropdown.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.scheme_name}
                  </option>
                ))}
              </select>
            </div>

            {selectedDocScheme && (
              <div style={{ display: "grid", gap: "8px" }}>
                {(isHindi && selectedDocScheme.required_documents_hi?.length
                  ? selectedDocScheme.required_documents_hi
                  : selectedDocScheme.required_documents || []
                ).map((docLabel, idx) => {
                  const key = `${selectedDocScheme._id}::${docLabel}`;
                  const checked = Boolean(checkedDocs[key]);
                  return (
                    <label
                      key={idx}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: "1px solid #e5e7eb",
                        backgroundColor: checked ? "#f0fdf4" : "#ffffff",
                        cursor: "pointer",
                        fontSize: "14px",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleDoc(selectedDocScheme._id, docLabel)}
                      />
                      <span style={{ textDecoration: checked ? "line-through" : "none", color: checked ? "#166534" : "#111827" }}>
                        {docLabel}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* SCHEME DETAIL MODAL */}
      {(selectedScheme || loadingDetail) && (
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
              maxWidth: "680px",
              width: "100%",
              maxHeight: "88vh",
              overflowY: "auto",
              padding: "24px",
              position: "relative",
            }}
          >
            {loadingDetail ? (
              <div style={{ textAlign: "center", padding: "32px" }}>
                {t("schemes.loading", "Loading details...")}
              </div>
            ) : (
              selectedScheme && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "12px" }}>
                    <div>
                      <h2 style={{ fontSize: "20px", fontWeight: 700, color: "#14532d", margin: "0 0 4px" }}>
                        {selectedScheme.official_scheme_name || selectedScheme.scheme_name}
                      </h2>
                      <div style={{ fontSize: "12px", color: "#4b5563", display: "flex", alignItems: "center", gap: "6px" }}>
                        <Building2 className="w-3.5 h-3.5" />
                        {selectedScheme.department} • {selectedScheme.state}
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedScheme(null)}
                      style={{ background: "none", border: "none", cursor: "pointer", padding: "4px" }}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <p style={{ fontSize: "14px", color: "#374151", lineHeight: 1.6, marginBottom: "14px" }}>
                    {isHindi && selectedScheme.detailed_description_hi
                      ? selectedScheme.detailed_description_hi
                      : selectedScheme.detailed_description || selectedScheme.short_description}
                  </p>

                  <div style={{ display: "grid", gap: "10px", fontSize: "13px", marginBottom: "16px" }}>
                    <div style={{ backgroundColor: "#f0fdf4", padding: "10px 12px", borderRadius: "8px" }}>
                      <strong>{t("schemes.benefit_label", "Subsidies & Benefits:")}</strong>{" "}
                      {isHindi && selectedScheme.benefit_description_hi
                        ? selectedScheme.benefit_description_hi
                        : selectedScheme.benefit_description}
                    </div>
                    <div>
                      <strong>{t("schemes.eligibility_summary", "Eligibility Summary:")}</strong>{" "}
                      {(isHindi && selectedScheme.eligibility_criteria?.summary_hi
                        ? selectedScheme.eligibility_criteria.summary_hi
                        : selectedScheme.eligibility_criteria?.summary) || "Verify on official portal."}
                    </div>
                    <div>
                      <strong>{t("schemes.application_process", "How to Apply:")}</strong>{" "}
                      {isHindi && selectedScheme.application_process_hi
                        ? selectedScheme.application_process_hi
                        : selectedScheme.application_process}
                    </div>
                    {selectedScheme.helpline && (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Phone className="w-3.5 h-3.5 text-green-700" />
                        <strong>{t("schemes.helpline", "Official Helpline:")}</strong> {selectedScheme.helpline}
                      </div>
                    )}
                    <div>
                      <strong>{t("schemes.docs_heading", "Required Documents:")}</strong>
                      <ul style={{ margin: "4px 0 0", paddingLeft: "18px" }}>
                        {(isHindi && selectedScheme.required_documents_hi?.length
                          ? selectedScheme.required_documents_hi
                          : selectedScheme.required_documents || []
                        ).map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #e5e7eb", paddingTop: "14px" }}>
                    <a
                      href={selectedScheme.official_source_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        color: "#15803d",
                        fontWeight: 700,
                        fontSize: "13px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      {t("schemes.visit_official", "Visit Official Government Portal")}
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => jumpToEligibility(selectedScheme._id)}
                        style={{
                          padding: "8px 14px",
                          borderRadius: "8px",
                          backgroundColor: "#f0fdf4",
                          color: "#15803d",
                          border: "1px solid #86efac",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                      >
                        {t("schemes.check_eligibility", "Check Eligibility")}
                      </button>
                      <button
                        onClick={() => jumpToTracker(selectedScheme._id)}
                        style={{
                          padding: "8px 14px",
                          borderRadius: "8px",
                          backgroundColor: "#15803d",
                          color: "#ffffff",
                          border: "none",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                      >
                        {t("schemes.track_btn", "Track Application")}
                      </button>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export default GovernmentSchemes;
