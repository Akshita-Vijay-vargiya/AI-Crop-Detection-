import apiClient from "./apiClient";

function extractErrorMessage(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

export async function assessRisk(city, crop) {
  try {
    const res = await apiClient.post("/risk/assess", { city, crop });
    return res.data;
  } catch (err) {
    const error = new Error(extractErrorMessage(err, "Failed to assess disease risk."));
    error.status = err?.response?.status;
    throw error;
  }
}

export async function getRiskHistory(page = 1, limit = 20) {
  try {
    const res = await apiClient.get("/risk/history", {
      params: { page, limit },
    });
    return res.data;
  } catch (err) {
    const error = new Error(extractErrorMessage(err, "Failed to load risk assessment history."));
    error.status = err?.response?.status;
    throw error;
  }
}

export async function getRiskAssessmentById(id) {
  try {
    const res = await apiClient.get(`/risk/history/${id}`);
    return res.data;
  } catch (err) {
    const error = new Error(extractErrorMessage(err, "Failed to load assessment details."));
    error.status = err?.response?.status;
    throw error;
  }
}
