// src/admin/store/slices/subscriptionSlice.js
import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";

/* ---------------- static seed data ---------------- */
const STATIC_PLANS = [
  {
    id: "plan-basic",
    name: "Basic Plan",
    description: "Suitable for small businesses.",
    price: 49,
    currency: "INR",
    interval: "Monthly",
    billingCycle: "Monthly",
    billingUnit: "employee",
    status: "Active",
    subscriberCount: 42,
    features: [
      "Employee management",
      "Employee profile",
      "Attendance management",
      "Check-in / Check-out",
      "Leave management",
      "Basic attendance reports",
      "Admin dashboard",
    ],
  },
  {
    id: "plan-standard",
    name: "Standard Plan",
    description: "Suitable for growing companies.",
    price: 99,
    currency: "INR",
    interval: "Monthly",
    billingCycle: "Monthly",
    billingUnit: "employee",
    status: "Active",
    subscriberCount: 87,
    features: [
      "Everything in Basic",
      "Shift management",
      "Late arrival tracking",
      "Overtime calculation",
      "Monthly attendance reports",
      "Leave approval workflow",
      "Holiday management",
      "Department management",
      "Employee self-service portal",
    ],
  },
  {
    id: "plan-premium",
    name: "Premium Plan",
    description: "Suitable for medium and large companies.",
    price: 149,
    currency: "INR",
    interval: "Monthly",
    billingCycle: "Monthly",
    billingUnit: "employee",
    status: "Active",
    recommended: true,
    subscriberCount: 120,
    features: [
      "Everything in Standard",
      "Payroll management",
      "Salary slip generation",
      "Salary calculation",
      "Performance management",
      "Task management",
      "Expense management",
      "Advanced reports",
      "Document management",
      "Role-based access",
      "Automated notifications",
    ],
  },
  {
    id: "plan-enterprise",
    name: "Enterprise Plan",
    description: "Suitable for large organizations.",
    price: 0,
    priceLabel: "Custom Pricing",
    currency: "INR",
    interval: "Monthly",
    billingCycle: "Monthly",
    billingUnit: "employee",
    status: "Active",
    subscriberCount: 0,
    features: [
      "Everything in Premium",
      "Multiple branch management",
      "Custom HRMS modules",
      "Advanced access permissions",
      "API integration",
      "Custom reports",
      "Dedicated support",
      "Customization and deployment",
    ],
  },
];

const STATIC_SUBSCRIBERS = [
  {
    id: "sub-001",
    customer: "Current User",
    email: "admin@example.com",
    plan: "Premium Plan",   // <-- matches name above
    status: "Active",
    startedAt: "2025-01-15T00:00:00.000Z",
    nextBillingAt: "2025-06-15T00:00:00.000Z",
    mrr: 149,
    payments: [
      {
        id: "pay-001",
        referenceId: "TXN-100001",
        paidBy: "Admin",
        amountPaid: 149,
        currency: "INR",
        notes: "Initial subscription",
        paymentScreenshotName: "receipt-001.png",
        paidAt: "2025-01-15T00:00:00.000Z",
        status: "Paid",
      },
    ],
  },
];

/* ---------------- thunks (static for now) ---------------- */
export const fetchSubscriptions = createAsyncThunk(
  "subscriptions/fetchAll",
  async () => {
    // Replace with API call later:
    // const res = await api.get("/subscriptions");
    // return res.data;
    return { plans: STATIC_PLANS, subscribers: STATIC_SUBSCRIBERS };
  }
);

export const fetchSubscriptionOptions = createAsyncThunk(
  "subscriptions/fetchOptions",
  async () => {
    // Static no-op for now
    return {};
  }
);

export const renewSubscription = createAsyncThunk(
  "subscriptions/renew",
  async (payload) => {
    // Replace with API call later:
    // const res = await api.post(`/subscriptions/${payload.subscriberId}/renew`, payload);
    // return res.data;
    return payload;
  }
);

/* ---------------- slice ---------------- */
const initialState = {
  plans: [],
  subscribers: [],
  options: {},
  loading: false,
  error: null,
  loaded: false,
};

const subscriptionSlice = createSlice({
  name: "subscriptions",
  initialState,
  reducers: {
    resetSubscriptionsState: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      // fetchSubscriptions
      .addCase(fetchSubscriptions.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchSubscriptions.fulfilled, (state, action) => {
        state.loading = false;
        state.loaded = true;
        state.plans = action.payload.plans;
        state.subscribers = action.payload.subscribers;
      })
      .addCase(fetchSubscriptions.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error?.message || "Failed to load subscriptions";
      })

      // fetchSubscriptionOptions
      .addCase(fetchSubscriptionOptions.fulfilled, (state, action) => {
        state.options = action.payload || {};
      })

      // renewSubscription
      .addCase(renewSubscription.pending, (state) => {
        state.error = null;
      })
      .addCase(renewSubscription.fulfilled, (state, action) => {
        const p = action.payload;
        const sub = state.subscribers.find(
          (s) =>
            s.id === p.subscriberId ||
            (p.email &&
              s.email &&
              s.email.toLowerCase() === p.email.toLowerCase())
        );

        const payment = {
          id: `pay-${Date.now()}`,
          referenceId: p.paymentReferenceId,
          paidBy: p.paidBy,
          amountPaid: p.amountPaid,
          currency: p.currency,
          notes: p.notes,
          paymentScreenshotName: p.paymentScreenshotName,
          paymentScreenshotPreview: p.paymentScreenshotPreview,
          paidAt: p.startedAt || new Date().toISOString(),
          status: "Renewed",
        };

        if (sub) {
          sub.status = "Renewed";
          sub.plan = p.plan || sub.plan;
          sub.startedAt = p.startedAt || sub.startedAt;
          sub.nextBillingAt = p.nextBillingAt || sub.nextBillingAt;
          sub.payments = [...(sub.payments || []), payment];
        }
      })
      .addCase(renewSubscription.rejected, (state, action) => {
        state.error = action.error?.message || "Failed to renew subscription";
      });
  },
});

export const { resetSubscriptionsState } = subscriptionSlice.actions;
export default subscriptionSlice.reducer;