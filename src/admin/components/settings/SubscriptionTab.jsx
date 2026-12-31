// src/admin/components/settings/SubscriptionTab.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { createPortal } from "react-dom";
import {
  CreditCard,
  CheckCircle2,
  X,
  UploadCloud,
  Image as ImageIcon,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Receipt,
  Layers,
} from "lucide-react";
import {
  fetchSubscriptions,
  fetchSubscriptionOptions,
  renewSubscription,
} from "../../store/slices/subscriptionSlice";

const CURRENCIES = ["INR", "USD", "AED", "EUR", "GBP", "SAR"];

const StatusPill = ({ status }) => {
  const styles = {
    Active:
      "bg-[#eafaf1] text-[#10b981] dark:bg-green-900/30 dark:text-green-400",
    Trialing:
      "bg-[#f0f4ff] text-[#3b82f6] dark:bg-blue-900/30 dark:text-blue-400",
    "Past due":
      "bg-[#fff8e6] text-[#f59e0b] dark:bg-amber-900/30 dark:text-amber-400",
    Cancelled:
      "bg-[#fee2e2] text-[#ef4444] dark:bg-red-900/30 dark:text-red-400",
    Renewed: "bg-[#e0f2fe] text-[#0284c7] dark:bg-sky-900/30 dark:text-sky-400",
    "Pending Verification":
      "bg-[#fff8e6] text-[#f59e0b] dark:bg-amber-900/30 dark:text-amber-400",
  };
  return (
    <span
      className={`px-2.5 py-1 rounded-full text-[10px] md:text-xs font-semibold ${
        styles[status] || styles.Active
      }`}
    >
      {status}
    </span>
  );
};

const formatDate = (v) => {
  if (!v || v === "—") return "—";
  try {
    return new Date(v).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return v;
  }
};

const SubscriptionTab = () => {
  const dispatch = useDispatch();
  const { plans, subscribers, loading, error } = useSelector(
    (s) => s.subscriptions || {},
  );
  const { user } = useSelector((s) => s.auth || {});

  const [refreshLoading, setRefreshLoading] = useState(false);

  // Renewal modal state
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewPlan, setRenewPlan] = useState(null);
  const [paidBy, setPaidBy] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [notes, setNotes] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Selected plan in the grid — defaults to Premium
  const [selectedPlanId, setSelectedPlanId] = useState(null);

  // Payment details modal state
  const [selectedPayment, setSelectedPayment] = useState(null);

  useEffect(() => {
    if ((plans?.length ?? 0) === 0 && (subscribers?.length ?? 0) === 0) {
      dispatch(fetchSubscriptions());
      dispatch(fetchSubscriptionOptions());
    }
  }, [dispatch, plans?.length, subscribers?.length]);

  const myEmail = user?.email || user?.email_address || "admin@example.com";

  const mySubscription = useMemo(() => {
    if (!subscribers?.length) return null;
    return (
      subscribers.find(
        (s) => myEmail && s.email?.toLowerCase() === myEmail.toLowerCase(),
      ) ||
      subscribers[0] ||
      null
    );
  }, [subscribers, myEmail]);

  const myPlan = useMemo(() => {
    if (!mySubscription) return null;
    return plans.find((p) => p.name === mySubscription.plan) || null;
  }, [mySubscription, plans]);

  const activePlans = useMemo(
    () => (plans || []).filter((p) => p.status === "Active"),
    [plans],
  );

  // Pre-select Premium (or current plan)
  useEffect(() => {
    if (selectedPlanId || !activePlans.length) return;
    const premium = activePlans.find((p) => /premium/i.test(p.name));
    const fallback = myPlan || activePlans[0];
    setSelectedPlanId((premium || fallback)?.id);
  }, [activePlans, myPlan, selectedPlanId]);

  const handleRefresh = async () => {
    setRefreshLoading(true);
    await Promise.all([
      dispatch(fetchSubscriptions()),
      dispatch(fetchSubscriptionOptions()),
    ]);
    setRefreshLoading(false);
  };

  const openRenewModal = (plan) => {
    setRenewPlan(plan);
    setPaidBy(user?.name || user?.employee?.name || "Admin");
    setReferenceId("");
    setAmountPaid("");
    setCurrency(plan?.currency || "INR");
    setNotes("");
    setScreenshot(null);
    setFormError("");
    setRenewOpen(true);
  };

  const closeRenewModal = () => {
    if (submitting) return;
    if (screenshot?.previewUrl) URL.revokeObjectURL(screenshot.previewUrl);
    setRenewOpen(false);
    setRenewPlan(null);
    setScreenshot(null);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (screenshot?.previewUrl) URL.revokeObjectURL(screenshot.previewUrl);
    setScreenshot({ file, previewUrl: URL.createObjectURL(file) });
  };

  const handleRemoveScreenshot = () => {
    if (screenshot?.previewUrl) URL.revokeObjectURL(screenshot.previewUrl);
    setScreenshot(null);
  };

  const handleSubmitRenewal = async () => {
    setFormError("");
    if (!paidBy.trim())
      return setFormError("Please enter who made the payment.");
    if (!referenceId.trim())
      return setFormError("Payment reference ID is required.");
    if (!amountPaid || Number(amountPaid) <= 0)
      return setFormError("Enter a valid amount paid.");
    if (!currency) return setFormError("Select the currency.");
    if (!screenshot)
      return setFormError("Please upload the payment screenshot.");

    setSubmitting(true);
    try {
      const now = new Date();
      const nextBilling = new Date(now.getTime() + 30 * 86400000);

      await dispatch(
        renewSubscription({
          subscriberId: mySubscription?.id,
          email: myEmail,
          plan: (renewPlan || myPlan)?.name,
          paidBy: paidBy.trim(),
          paymentReferenceId: referenceId.trim(),
          amountPaid: Number(amountPaid),
          currency,
          notes: notes.trim(),
          paymentScreenshotName: screenshot.file.name,
          paymentScreenshotPreview: screenshot.previewUrl,
          startedAt: now.toISOString(),
          nextBillingAt: nextBilling.toISOString(),
        }),
      ).unwrap();

      setRenewOpen(false);
      setRenewPlan(null);
      setScreenshot(null);
    } catch (err) {
      setFormError(
        typeof err === "string"
          ? err
          : "Could not submit renewal. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openPaymentDetails = (payment) => {
    const planObj =
      plans.find((pl) => pl.name === payment.plan) || myPlan || null;
    setSelectedPayment({ payment, plan: planObj });
  };

  if (loading && !mySubscription && (plans?.length ?? 0) === 0) {
    return (
      <div className="flex items-center justify-center py-24">
        <i className="fas fa-spinner fa-spin text-3xl text-[#10b981] mr-3"></i>
        <p className="text-gray-500 dark:text-gray-400 text-sm">
          Loading subscription details…
        </p>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-hidden space-y-5">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h3 className="text-base md:text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#10b981]" /> My subscription
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Manage your plan and renewals
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshLoading}
          className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all flex items-center gap-1.5"
        >
          <RefreshCw
            size={13}
            className={refreshLoading ? "animate-spin text-green-500" : ""}
          />{" "}
          Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Current subscription */}
      {mySubscription && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs overflow-hidden">
          <div className="bg-[#eafaf1] dark:bg-green-900/20 px-5 py-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white dark:bg-green-900/30 text-[#10b981] dark:text-green-400 flex items-center justify-center flex-shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-[#10b981] uppercase tracking-wider">
                  Current plan
                </p>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white truncate">
                  {mySubscription.plan}
                </h3>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {formatDate(mySubscription.startedAt)} →{" "}
                  {formatDate(mySubscription.nextBillingAt)}
                </p>
              </div>
            </div>
            <StatusPill status={mySubscription.status} />
          </div>
          <div className="px-5 py-4 flex items-center justify-end">
            <button
              onClick={() => openRenewModal(myPlan)}
              className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-green-500 hover:bg-green-600 inline-flex items-center gap-1.5"
            >
              <RefreshCw size={13} /> Renew
            </button>
          </div>
        </div>
      )}

      {/* Plans — all shown, Premium pre-selected, no amount */}
      {/* <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5">
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200 mb-3">
          Available plans
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activePlans.map((plan) => {
            const isSelected = selectedPlanId === plan.id;
            return (
              <div
                key={plan.id}
                onClick={() => setSelectedPlanId(plan.id)}
                className={`relative rounded-xl border p-4 cursor-pointer transition-all ${
                  isSelected
                    ? "border-green-500 ring-2 ring-green-500/20 bg-green-50/40 dark:bg-green-900/10"
                    : "border-gray-200 dark:border-gray-700 hover:border-green-300"
                }`}
              >
                {isSelected && (
                  <span className="absolute top-3 right-3 text-green-500">
                    <CheckCircle2 size={18} />
                  </span>
                )}
                <div className="flex items-start justify-between gap-2">
                  <h5 className="font-bold text-gray-900 dark:text-white">
                    {plan.name}
                  </h5>
                  {plan.recommended && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                      Recommended
                    </span>
                  )}
                </div>
                {plan.priceLabel && (
                  <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mt-1">
                    {plan.priceLabel}
                  </p>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {plan.description}
                </p>
                <ul className="mt-3 space-y-1.5">
                  {plan.features?.map((f, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-[12px] text-gray-600 dark:text-gray-300"
                    >
                      <CheckCircle2
                        size={13}
                        className="text-green-500 mt-0.5 flex-shrink-0"
                      />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            onClick={() => {
              const plan =
                activePlans.find((p) => p.id === selectedPlanId) || myPlan;
              openRenewModal(plan);
            }}
            disabled={!selectedPlanId}
            className="px-5 py-2 rounded-full text-xs font-semibold text-white bg-green-500 hover:bg-green-600 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={13} /> Renew selected plan
          </button>
        </div>
      </div> */}

      {/* Payment history (click row for details) */}
      {mySubscription && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700">
            <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
              <Receipt size={15} className="text-[#10b981]" /> Payment history
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
                  {["Reference", "Paid by", "Date", "Currency", "Status"].map(
                    (h) => (
                      <th
                        key={h}
                        className="px-3 py-2 text-left text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                {(mySubscription.payments || []).map((p) => (
                  <tr
                    key={p.id || p.referenceId}
                    onClick={() => openPaymentDetails(p)}
                    className="hover:bg-gray-50/50 dark:hover:bg-gray-700/30 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      {p.referenceId}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {p.paidBy}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {formatDate(p.paidAt)}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {p.currency}
                    </td>
                    <td className="px-3 py-2">
                      <StatusPill status={p.status || "Renewed"} />
                    </td>
                  </tr>
                ))}
                {(!mySubscription.payments ||
                  mySubscription.payments.length === 0) && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-xs text-gray-400"
                    >
                      No payments recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Renewal modal */}
      {renewOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-gray-100 dark:border-gray-700">
              <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <RefreshCw size={16} className="text-green-500" /> Renew
                  subscription
                </h3>
                <button
                  onClick={closeRenewModal}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
                <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-3 border border-gray-100 dark:border-gray-700">
                  <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                    Plan
                  </p>
                  <p className="text-sm font-bold text-gray-900 dark:text-white">
                    {(renewPlan || myPlan)?.name || "—"}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Paid by (name)
                  </label>
                  <input
                    type="text"
                    value={paidBy}
                    onChange={(e) => setPaidBy(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500/30"
                    placeholder="Who made the payment"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Payment reference ID
                  </label>
                  <input
                    type="text"
                    value={referenceId}
                    onChange={(e) => setReferenceId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500/30"
                    placeholder="e.g. TXN-123456"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                      Amount paid
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={amountPaid}
                      onChange={(e) => setAmountPaid(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500/30"
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                      Currency
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500/30"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-green-500/30"
                    placeholder="Any additional info"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Payment screenshot
                  </label>
                  {!screenshot ? (
                    <label className="mt-1 block cursor-pointer">
                      <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-4 text-center hover:border-green-400">
                        <UploadCloud
                          size={22}
                          className="text-gray-400 mx-auto mb-1"
                        />
                        <p className="text-xs text-gray-600 dark:text-gray-300">
                          Click to upload
                        </p>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          PNG, JPG or PDF up to 5MB
                        </p>
                      </div>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  ) : (
                    <div className="mt-1 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                      {screenshot.file.type.startsWith("image/") ? (
                        <img
                          src={screenshot.previewUrl}
                          alt="Payment screenshot"
                          className="w-full h-36 object-contain bg-white dark:bg-gray-900"
                        />
                      ) : (
                        <div className="h-36 flex flex-col items-center justify-center text-gray-500">
                          <ImageIcon size={24} />
                          <p className="text-[11px] mt-1 truncate max-w-[200px]">
                            {screenshot.file.name}
                          </p>
                        </div>
                      )}
                      <div className="px-3 py-2 flex justify-between items-center border-t border-gray-100 dark:border-gray-700">
                        <p className="text-[11px] text-gray-500 truncate max-w-[180px]">
                          {screenshot.file.name}
                        </p>
                        <button
                          onClick={handleRemoveScreenshot}
                          className="text-red-500 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <X size={12} /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {formError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {formError}
                  </p>
                )}
              </div>

              <div className="px-5 py-4 border-t border-gray-100 dark:border-gray-700 flex gap-3">
                <button
                  onClick={closeRenewModal}
                  disabled={submitting}
                  className="flex-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 font-semibold text-sm py-2.5 rounded-xl disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitRenewal}
                  disabled={submitting}
                  className="flex-1 bg-green-500 hover:bg-green-600 disabled:opacity-50 text-white font-bold text-sm py-2.5 rounded-xl flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <i className="fas fa-spinner fa-spin" /> Submitting…
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={15} /> Mark as renewed
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Payment details modal */}
      {selectedPayment &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedPayment(null)}
          >
            <div
              className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-gray-100 dark:border-gray-700"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Receipt size={16} className="text-[#10b981]" /> Payment
                  details
                </h3>
                <button
                  onClick={() => setSelectedPayment(null)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
                {/* Plan */}
                <div className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-3 border border-gray-100 dark:border-gray-700">
                  <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                    Plan
                  </p>
                  <p className="text-sm font-bold text-gray-900 dark:text-white">
                    {selectedPayment.plan?.name ||
                      selectedPayment.payment.plan ||
                      mySubscription?.plan ||
                      "—"}
                  </p>
                  {selectedPayment.plan?.billingCycle && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                      {selectedPayment.plan.billingCycle} billing
                    </p>
                  )}
                </div>

                {/* Status */}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Status
                  </span>
                  <StatusPill
                    status={selectedPayment.payment.status || "Renewed"}
                  />
                </div>

                {/* Reference */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Reference ID
                  </span>
                  <span className="text-xs font-semibold text-gray-900 dark:text-gray-100 break-all text-right">
                    {selectedPayment.payment.referenceId || "—"}
                  </span>
                </div>

                {/* Paid by */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Paid by
                  </span>
                  <span className="text-xs text-gray-900 dark:text-gray-100">
                    {selectedPayment.payment.paidBy || "—"}
                  </span>
                </div>

                {/* Date */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Date
                  </span>
                  <span className="text-xs text-gray-900 dark:text-gray-100">
                    {formatDate(selectedPayment.payment.paidAt)}
                  </span>
                </div>

                {/* Amount */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Amount paid
                  </span>
                  <span className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                    {selectedPayment.payment.amountPaid != null
                      ? `${selectedPayment.payment.currency || ""} ${Number(
                          selectedPayment.payment.amountPaid,
                        ).toLocaleString("en-IN")}`
                      : "—"}
                  </span>
                </div>

                {/* Notes */}
                {selectedPayment.payment.notes && (
                  <div>
                    <p className="text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                      Notes
                    </p>
                    <p className="text-xs text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-900/50 rounded-lg p-2 border border-gray-100 dark:border-gray-700 whitespace-pre-wrap">
                      {selectedPayment.payment.notes}
                    </p>
                  </div>
                )}

                {/* Screenshot */}
                {selectedPayment.payment.paymentScreenshotPreview && (
                  <div>
                    <p className="text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                      Payment screenshot
                    </p>
                    <a
                      href={selectedPayment.payment.paymentScreenshotPreview}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700"
                    >
                      <img
                        src={selectedPayment.payment.paymentScreenshotPreview}
                        alt="Payment screenshot"
                        className="w-full h-40 object-contain bg-white dark:bg-gray-900"
                      />
                    </a>
                    <p className="text-[11px] text-gray-500 mt-1 truncate">
                      {selectedPayment.payment.paymentScreenshotName ||
                        "screenshot"}
                    </p>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-gray-100 dark:border-gray-700 flex justify-end">
                <button
                  onClick={() => setSelectedPayment(null)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

export default SubscriptionTab;