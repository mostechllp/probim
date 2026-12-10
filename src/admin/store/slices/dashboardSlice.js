// src/admin/store/slices/dashboardSlice.js

import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import apiClient from "../../../utils/apiClient";

export const fetchDashboard = createAsyncThunk(
  "dashboard/fetchDashboard",
  async (_, { rejectWithValue }) => {
    try {
      const res = await apiClient.get("/admin/dashboard");
      
      const responseData = res.data?.data?.data || res.data?.data || res.data || {};
      
      return {
        stats: {
          today: {
            punched_in: responseData.today_status?.punched_in || 0,
            on_time: responseData.today_status?.["On time"] || 0,
            late: responseData.today_status?.Late || 0,
            absent: responseData.today_status?.Absent || 0,
            wfh: responseData.today_status?.WFH || 0,
            leave: responseData.today_status?.Leave || 0,
          },
          project_stats: responseData.project_stats || null,
        },
        charts: {
          today_status: responseData.today_status || null,
          weekly_attendance: responseData.weekly_attendance || null,
          avg_punch_time: responseData.avg_punch_time || null,
          recent_punches: responseData.recent_punches || null,
          punch_distribution: responseData.punch_distribution || null,
          project_allocation: responseData.project_allocation || null,
          project_hours: responseData.project_hours || null,
          project_stats: responseData.project_stats || null,
          project_time_cost: responseData.project_time_cost || null,
        },
        recent_data: responseData.recent_data || null,
        metadata: responseData.metadata || null,
      };
    } catch (err) {
      console.error("Dashboard fetch error:", err);
      return rejectWithValue(err.response?.data || "Error fetching dashboard");
    }
  }
);

// ─── Fetch Project Time & Cost Report ──────────────────────────────────
// ─── Fetch Project Time & Cost Report ──────────────────────────────────
export const fetchProjectTimeCost = createAsyncThunk(
  "dashboard/fetchProjectTimeCost",
  async ({ month, year } = {}, { rejectWithValue }) => {
    try {
      const params = new URLSearchParams();
      if (month) params.append("month", month);
      if (year) params.append("year", year);

      const url = `/admin/reports/project-cost-time${params.toString() ? "?" + params.toString() : ""}`;
      const res = await apiClient.get(url);

      // Unwrap: { status, message, data: { period, summary, projects } }
      const payload = res.data?.data ?? res.data ?? {};
      const projects = Array.isArray(payload.projects) ? payload.projects : [];

      // Normalise every project row so the chart can read either
      // `total_hours/total_cost` OR `actual_*` keys without breaking.
      const normalisedProjects = projects.map((p) => {
        const hours = Number(p.total_hours ?? p.actual_time_logged_hours ?? 0);
        const cost = Number(p.total_cost ?? p.actual_cost ?? 0);
        const budget = Number(p.budget ?? p.planned_total_cost ?? 0);
        const plannedHours = Number(
          p.planned_total_hours ?? p.planned_hours ?? 0,
        );

        return {
          // ── identity
          id: p.id ?? p.project_id,
          project_id: p.id ?? p.project_id,
          name: p.name ?? p.project_name ?? "Unnamed Project",
          project_name: p.name ?? p.project_name ?? "Unnamed Project",

          // ── API-shaped (kept verbatim)
          total_hours: hours,
          total_cost: cost,
          budget,
          variance: Number(p.variance ?? budget - cost),
          currency: p.currency ?? "AED",
          employees_count: p.employees_count ?? (p.employees?.length || 0),
          employees: Array.isArray(p.employees) ? p.employees : [],
          daily_hours: Array.isArray(p.daily_hours) ? p.daily_hours : [],

          // ── Chart-shaped aliases
          actual_time_logged_hours: hours,
          actual_cost: cost,
          planned_total_hours: plannedHours,
          planned_total_cost: budget,
          employee_breakdown: Array.isArray(p.employees) ? p.employees : [],
        };
      });

      return {
        period: payload.period ?? null,
        summary: payload.summary ?? null,
        projects: normalisedProjects,
      };
    } catch (err) {
      console.error("Fetch project time & cost error:", err);
      return rejectWithValue(
        err.response?.data || "Error fetching project time & cost",
      );
    }
  },
);

// ─── Fetch Monthly Hours by Project ──────────────────────────────────
export const fetchMonthlyHoursByProject = createAsyncThunk(
  "dashboard/fetchMonthlyHoursByProject",
  async ({ projectId } = {}, { rejectWithValue }) => {
    try {
      const params = new URLSearchParams();
      if (projectId) params.append('project_id', projectId);
      
      const url = `/admin/project-assignments/monthly-hours${params.toString() ? '?' + params.toString() : ''}`;

      
      const res = await apiClient.get(url);
      
      return res.data?.data || res.data || [];
    } catch (err) {
      console.error("Fetch monthly hours error:", err);
      return rejectWithValue(err.response?.data || "Error fetching monthly hours");
    }
  }
);

// ─── Fetch Employee Details by ID ────────────────────────────────────
export const fetchEmployeeDetails = createAsyncThunk(
  "dashboard/fetchEmployeeDetails",
  async (employeeId, { rejectWithValue }) => {
    try {
      const res = await apiClient.get(`/admin/employees/${employeeId}`);
      return res.data?.data || res.data;
    } catch (err) {
      return rejectWithValue(err.response?.data || "Error fetching employee details");
    }
  }
);

const dashboardSlice = createSlice({
  name: "dashboard",
  initialState: {
    stats: null,
    charts: {
      today_status: null,
      weekly_attendance: null,
      avg_punch_time: null,
      recent_punches: null,
      punch_distribution: null,
      project_allocation: null,
      project_hours: null,
      project_stats: null,
      project_time_cost: null,
    },
    recentData: null,
    metadata: null,
    loading: false,
    error: null,
    monthlyHours: {
      data: [],
      loading: false,
      error: null,
    },
    employeeDetails: {},
    projectTimeCost: {
  data: { period: null, summary: null, projects: [] },  // ← was `null`
  loading: false,
  error: null,
},
  },
  reducers: {
    clearDashboardError: (state) => {
      state.error = null;
    },
    clearMonthlyHours: (state) => {
      state.monthlyHours.data = [];
      state.monthlyHours.error = null;
    },
    clearProjectTimeCost: (state) => {
  state.projectTimeCost.data = { period: null, summary: null, projects: [] };
  state.projectTimeCost.error = null;
},
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDashboard.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDashboard.fulfilled, (state, action) => {
        state.loading = false;
        state.stats = action.payload.stats || null;
        state.charts = action.payload.charts || null;
        state.recentData = action.payload.recent_data || null;
        state.metadata = action.payload.metadata || null;
      })
      .addCase(fetchDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || "Failed to fetch dashboard data";
      })
      .addCase(fetchProjectTimeCost.pending, (state) => {
        state.projectTimeCost.loading = true;
        state.projectTimeCost.error = null;
      })
      .addCase(fetchProjectTimeCost.fulfilled, (state, action) => {
        state.projectTimeCost.loading = false;
        state.projectTimeCost.data = action.payload;
        state.projectTimeCost.error = null;
        // Also update charts with the data
        if (state.charts) {
          state.charts.project_time_cost = action.payload?.projects || [];
        }
      })
      .addCase(fetchProjectTimeCost.rejected, (state, action) => {
        state.projectTimeCost.loading = false;
        state.projectTimeCost.error = action.payload || "Failed to fetch project time & cost";
      })
      .addCase(fetchMonthlyHoursByProject.pending, (state) => {
        state.monthlyHours.loading = true;
        state.monthlyHours.error = null;
      })
      .addCase(fetchMonthlyHoursByProject.fulfilled, (state, action) => {
        state.monthlyHours.loading = false;
        state.monthlyHours.data = action.payload || [];
      })
      .addCase(fetchMonthlyHoursByProject.rejected, (state, action) => {
        state.monthlyHours.loading = false;
        state.monthlyHours.error = action.payload || "Failed to fetch monthly hours";
      })
      .addCase(fetchEmployeeDetails.fulfilled, (state, action) => {
        const employee = action.payload;
        if (employee && employee.id) {
          state.employeeDetails[employee.id] = employee;
        }
      });
  },
});

// ─── Selectors ──────────────────────────────────────────────────────────
export const selectDashboardStats = (state) => state.dashboard.stats;
export const selectDashboardCharts = (state) => state.dashboard.charts;
export const selectDashboardRecentData = (state) => state.dashboard.recentData;
export const selectDashboardLoading = (state) => state.dashboard.loading;
export const selectDashboardError = (state) => state.dashboard.error;
export const selectMonthlyHours = (state) => state.dashboard.monthlyHours;
export const selectEmployeeDetails = (state) => state.dashboard.employeeDetails;
export const selectProjectTimeCost = (state) => state.dashboard.projectTimeCost;

export const { clearDashboardError, clearMonthlyHours, clearProjectTimeCost } = dashboardSlice.actions;
export default dashboardSlice.reducer;