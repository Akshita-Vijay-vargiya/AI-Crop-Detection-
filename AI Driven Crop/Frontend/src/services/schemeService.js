import apiClient from "./apiClient";

function normalizeApiError(err, fallbackMessage) {
  const status = err?.response?.status;
  const serverMsg = err?.response?.data?.error || err?.response?.data?.message;

  let message = serverMsg || err?.message || fallbackMessage;
  if (!err?.response) {
    message = "Network error. Please check your connection and try again.";
  } else if (status === 401) {
    message = "Your session has expired. Please sign in again.";
  }

  const error = new Error(message);
  error.status = status;
  return error;
}

export async function getSchemes(filters = {}) {
  try {
    const params = {};
    if (filters.page) params.page = filters.page;
    if (filters.limit) params.limit = filters.limit;
    if (filters.search) params.search = filters.search;
    if (filters.scheme_level && filters.scheme_level !== "all") params.scheme_level = filters.scheme_level;
    if (filters.state && filters.state !== "all") params.state = filters.state;
    if (filters.category && filters.category !== "all") params.category = filters.category;
    if (filters.scheme_type && filters.scheme_type !== "all") params.scheme_type = filters.scheme_type;
    if (filters.crop && filters.crop !== "all") params.crop = filters.crop;
    if (filters.application_status && filters.application_status !== "all") {
      params.application_status = filters.application_status;
    }

    const res = await apiClient.get("/schemes", { params });
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load government schemes.");
  }
}

export async function getSchemeById(id) {
  try {
    const res = await apiClient.get(`/schemes/${id}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load scheme details.");
  }
}

export async function getSchemeRecommendations(payload = {}) {
  try {
    const res = await apiClient.post("/schemes/recommendations", payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to generate scheme recommendations.");
  }
}

export async function checkSchemeEligibility(payload) {
  try {
    const res = await apiClient.post("/schemes/check-eligibility", payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to check scheme eligibility.");
  }
}

export async function bookmarkScheme(schemeId) {
  try {
    const res = await apiClient.post("/schemes/bookmarks", { scheme_id: schemeId });
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to save scheme.");
  }
}

export async function getBookmarkedSchemes() {
  try {
    const res = await apiClient.get("/schemes/bookmarks");
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load saved schemes.");
  }
}

export async function removeBookmark(schemeId) {
  try {
    const res = await apiClient.delete(`/schemes/bookmarks/${schemeId}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to remove saved scheme.");
  }
}

export async function createApplication(payload) {
  try {
    const res = await apiClient.post("/schemes/applications", payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to add application tracker entry.");
  }
}

export async function getApplications(page = 1, limit = 50) {
  try {
    const res = await apiClient.get("/schemes/applications", { params: { page, limit } });
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load tracked applications.");
  }
}

export async function updateApplication(id, payload) {
  try {
    const res = await apiClient.put(`/schemes/applications/${id}`, payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to update application tracker.");
  }
}

export async function deleteApplication(id) {
  try {
    const res = await apiClient.delete(`/schemes/applications/${id}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to delete application tracker entry.");
  }
}
