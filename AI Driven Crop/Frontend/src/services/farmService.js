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

export async function createFarm(payload) {
  try {
    const res = await apiClient.post("/farms", payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to create farm.");
  }
}

export async function getFarms({ status, page = 1, limit = 50 } = {}) {
  try {
    const params = { page, limit };
    if (status && status !== "all") params.status = status;
    const res = await apiClient.get("/farms", { params });
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load farms.");
  }
}

export async function getFarmById(farmId) {
  try {
    const res = await apiClient.get(`/farms/${farmId}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load farm details.");
  }
}

export async function updateFarm(farmId, payload) {
  try {
    const res = await apiClient.put(`/farms/${farmId}`, payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to update farm.");
  }
}

export async function archiveFarm(farmId) {
  try {
    const res = await apiClient.delete(`/farms/${farmId}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to archive farm.");
  }
}

export async function addCropCycle(farmId, payload) {
  try {
    const res = await apiClient.post(`/farms/${farmId}/crops`, payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to add crop cycle.");
  }
}

export async function getFarmCrops(farmId, { status, page = 1, limit = 50 } = {}) {
  try {
    const params = { page, limit };
    if (status && status !== "all") params.status = status;
    const res = await apiClient.get(`/farms/${farmId}/crops`, { params });
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load farm crop cycles.");
  }
}

export async function getCropCycleById(cycleId) {
  try {
    const res = await apiClient.get(`/crop-cycles/${cycleId}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to load crop cycle details.");
  }
}

export async function updateCropCycle(cycleId, payload) {
  try {
    const res = await apiClient.put(`/crop-cycles/${cycleId}`, payload);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to update crop cycle.");
  }
}

export async function archiveCropCycle(cycleId) {
  try {
    const res = await apiClient.delete(`/crop-cycles/${cycleId}`);
    return res.data;
  } catch (err) {
    throw normalizeApiError(err, "Failed to archive crop cycle.");
  }
}
