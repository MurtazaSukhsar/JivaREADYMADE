"use client";

import { useEffect, useState, useMemo, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import ShippingLabel, {
  ShippingLabelData,
  DEFAULT_SENDER,
  orderToLabelData,
  generateShippingLabelCanvas,
} from "@/components/ShippingLabel";
import { Order } from "@/lib/types";
import { formatPrice, isCodOrder } from "@/lib/format";

function LabelsPageContent() {
  const searchParams = useSearchParams();
  const initialOrderId = searchParams.get("orderId");

  // Orders State
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Tab Mode: 'selective' (from orders) | 'manual' (write address)
  const [activeTab, setActiveTab] = useState<"selective" | "manual">("selective");

  // Filter & Search in Selective Mode
  const [orderFilter, setOrderFilter] = useState<"all" | "to_ship" | "cod" | "prepaid" | "paid">("to_ship");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());

  // Print Queue State & Sizing
  const [printQueue, setPrintQueue] = useState<ShippingLabelData[]>([]);
  const [printLayout, setPrintLayout] = useState<"single" | "two_a4" | "four_a4">("single");
  const [sizeVariant, setSizeVariant] = useState<"standard" | "compact">("standard");

  // Manual Form State
  const [manualName, setManualName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualAltPhone, setManualAltPhone] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualState, setManualState] = useState("");
  const [manualPincode, setManualPincode] = useState("");
  const [manualPaymentType, setManualPaymentType] = useState<"COD" | "PREPAID">("COD");
  const [manualAmount, setManualAmount] = useState("");
  const [manualItems, setManualItems] = useState("");
  const [manualCopies, setManualCopies] = useState(1);

  // Sender Details State
  const [senderName, setSenderName] = useState(DEFAULT_SENDER.name);
  const [senderMobile, setSenderMobile] = useState(DEFAULT_SENDER.calling);
  const [senderWhatsapp, setSenderWhatsapp] = useState(DEFAULT_SENDER.whatsapp);
  const [senderAddress, setSenderAddress] = useState(DEFAULT_SENDER.address);
  const [showSenderSettings, setShowSenderSettings] = useState(false);

  // Editing single queued label modal
  const [editingLabel, setEditingLabel] = useState<ShippingLabelData | null>(null);

  // Notification Toast
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  // Hidden canvas for PNG export (Mobile Thermal Print apps)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Fetch orders
  const loadOrders = async () => {
    setLoadingOrders(true);
    setOrderError(null);
    try {
      const res = await fetch("/api/orders");
      const data = await res.json();
      if (!res.ok) {
        setOrderError(data.error || "Failed to load orders.");
      } else {
        const orderList = (data.orders || []).filter(
          (o: Order) => o.status === "paid" || o.status === "cod_pending" || o.status === "upi_pending"
        );
        setOrders(orderList);

        // If orderId was provided in URL query, automatically add it to queue
        if (initialOrderId) {
          const matched = orderList.find((o: Order) => o.id === initialOrderId);
          if (matched) {
            const label = orderToLabelData(matched, {
              name: senderName,
              mobile: senderMobile,
              whatsapp: senderWhatsapp,
              address: senderAddress,
            });
            setPrintQueue([label]);
            showToast(`Loaded Order #${initialOrderId.slice(0, 8)} into Print Queue ✓`);
          }
        }
      }
    } catch {
      setOrderError("Could not connect to the server.");
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      // Filter tab check
      if (orderFilter === "to_ship" && o.shipped) return false;
      if (orderFilter === "cod" && !isCodOrder(o)) return false;
      if (orderFilter === "prepaid" && isCodOrder(o)) return false;
      if (orderFilter === "paid" && o.status !== "paid") return false;

      // Search query check
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = (o.customer.name || "").toLowerCase().includes(q);
        const matchesPhone = (o.customer.phone || "").toLowerCase().includes(q);
        const matchesCity = (o.customer.city || "").toLowerCase().includes(q);
        const matchesPincode = (o.customer.pincode || "").toLowerCase().includes(q);
        const matchesId = (o.id || "").toLowerCase().includes(q);
        return matchesName || matchesPhone || matchesCity || matchesPincode || matchesId;
      }
      return true;
    });
  }, [orders, orderFilter, searchQuery]);

  // Checkbox helpers
  const toggleSelectOrder = (id: string) => {
    const next = new Set(selectedOrderIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedOrderIds(next);
  };

  const selectAllFiltered = () => {
    const next = new Set(selectedOrderIds);
    filteredOrders.forEach((o) => next.add(o.id));
    setSelectedOrderIds(next);
  };

  const clearSelection = () => {
    setSelectedOrderIds(new Set());
  };

  // Add Selected Orders to Print Queue
  const addSelectedToQueue = () => {
    const selectedList = orders.filter((o) => selectedOrderIds.has(o.id));
    if (selectedList.length === 0) {
      showToast("No orders selected", false);
      return;
    }

    const newLabels = selectedList.map((o) =>
      orderToLabelData(o, {
        name: senderName,
        mobile: senderMobile,
        whatsapp: senderWhatsapp,
        address: senderAddress,
      })
    );

    setPrintQueue((prev) => [...prev, ...newLabels]);
    showToast(`Added ${newLabels.length} order labels to Print Queue ✓`);
    setSelectedOrderIds(new Set());
  };

  // Add Single Order to Print Queue
  const addSingleOrderToQueue = (order: Order) => {
    const label = orderToLabelData(order, {
      name: senderName,
      mobile: senderMobile,
      whatsapp: senderWhatsapp,
      address: senderAddress,
    });
    setPrintQueue((prev) => [...prev, label]);
    showToast(`Added label for ${order.customer.name || "Customer"} ✓`);
  };

  // Instant Print for 1 order
  const instantPrintOrder = (order: Order) => {
    const label = orderToLabelData(order, {
      name: senderName,
      mobile: senderMobile,
      whatsapp: senderWhatsapp,
      address: senderAddress,
    });
    setPrintQueue([label]);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Manual Form Submission
  const handleManualAdd = (e: React.FormEvent, printNow = false) => {
    e.preventDefault();
    if (!manualName.trim() || !manualAddress.trim()) {
      showToast("Please fill in Name and Address", false);
      return;
    }

    const formattedAmount =
      manualPaymentType === "COD"
        ? manualAmount.trim()
          ? `₹ ${manualAmount.replace(/[^0-9.]/g, "")}`
          : "CASH ON DELIVERY"
        : "PREPAID";

    const copies = Math.max(1, manualCopies);
    const newLabels: ShippingLabelData[] = [];

    for (let i = 0; i < copies; i++) {
      newLabels.push({
        id: `manual-${Date.now()}-${i}`,
        paymentType: manualPaymentType,
        amount: formattedAmount,
        customerName: manualName.trim(),
        address: manualAddress.trim(),
        city: manualCity.trim(),
        state: manualState.trim(),
        pincode: manualPincode.trim(),
        mobileNumber: manualPhone.trim(),
        altMobileNumber: manualAltPhone.trim() || undefined,
        senderName: senderName.trim(),
        senderMobile: senderMobile.trim(),
        senderWhatsapp: senderWhatsapp.trim(),
        senderAddress: senderAddress.trim(),
        itemsSummary: manualItems.trim() || undefined,
      });
    }

    if (printNow) {
      setPrintQueue(newLabels);
      setTimeout(() => {
        window.print();
      }, 150);
    } else {
      setPrintQueue((prev) => [...prev, ...newLabels]);
      showToast(`Added ${copies} manual label(s) to Queue ✓`);
    }

    // Reset fields if not printNow
    if (!printNow) {
      setManualName("");
      setManualPhone("");
      setManualAltPhone("");
      setManualAddress("");
      setManualCity("");
      setManualState("");
      setManualPincode("");
      setManualAmount("");
      setManualItems("");
      setManualCopies(1);
    }
  };

  // Print Queue helpers
  const removeLabelFromQueue = (index: number) => {
    setPrintQueue((prev) => prev.filter((_, i) => i !== index));
    showToast("Removed label from queue");
  };

  const duplicateLabelInQueue = (label: ShippingLabelData) => {
    setPrintQueue((prev) => [...prev, { ...label, id: `dup-${Date.now()}` }]);
    showToast("Duplicated label ✓");
  };

  const clearQueue = () => {
    setPrintQueue([]);
    showToast("Print Queue cleared");
  };

  const handlePrint = () => {
    if (printQueue.length === 0) {
      showToast("Print queue is empty. Add labels first.", false);
      return;
    }
    window.print();
  };

  // Save / Download Label as PNG for Mobile Thermal Print Apps (RawBT, Bluetooth Print)
  const downloadLabelImage = (label: ShippingLabelData) => {
    const canvas = canvasRef.current || document.createElement("canvas");
    generateShippingLabelCanvas(label, canvas, 2);
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `label-${(label.customerName || "slip").replace(/\s+/g, "_")}-${label.pincode || "389230"}.png`;
    link.href = dataUrl;
    link.click();
    showToast("Downloaded Label Image for Mobile Printer ✓");
  };

  // Save changes from Edit Modal
  const saveLabelEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLabel) return;
    setPrintQueue((prev) =>
      prev.map((l) => (l.id === editingLabel.id ? editingLabel : l))
    );
    setEditingLabel(null);
    showToast("Label updated ✓");
  };

  return (
    <div className="min-h-screen text-cream pb-28">
      {/* Hidden canvas for image generator */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed right-4 top-4 z-50 rounded-sm border px-4 py-2.5 font-mono text-xs uppercase tracking-widest2 shadow-lift transition-all no-print ${
            toast.ok
              ? "border-brass/40 bg-brass/10 text-cream"
              : "border-ember/40 bg-ember/10 text-ember"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Main Admin UI (Hidden during print) */}
      <section className="mx-auto max-w-5xl px-3.5 py-8 sm:px-6 sm:py-12 no-print">
        <AdminNav />

        {/* Page Header */}
        <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] sm:text-[11px] uppercase tracking-widest2 text-ember">
              Dispatch & Logistics
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl text-cream">
              Address Labels & Courier Slips
            </h1>
            <p className="mt-1 font-body text-xs sm:text-sm text-ash">
              Print standardized parcel slips from phone or computer for thermal sticker rolls (TVS, TSC, Rollo, Bluetooth) & A4 sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSenderSettings((v) => !v)}
              className="rounded-sm border border-line/60 bg-slate/30 px-3 py-2 font-mono text-[10px] uppercase tracking-widest2 text-ash hover:border-cream/40 hover:text-cream transition-colors"
            >
              {showSenderSettings ? "Hide Sender Settings" : "⚙️ Edit Sender Info"}
            </button>
          </div>
        </div>

        {/* Sender Info Accordion */}
        {showSenderSettings && (
          <div className="mt-4 sm:mt-6 rounded-sm border border-line/60 bg-slate/40 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-line/40 pb-2">
              <p className="font-mono text-xs uppercase tracking-widest2 text-ember">
                Default Sender Details (Printed on footer)
              </p>
              <button
                type="button"
                onClick={() => {
                  setSenderName(DEFAULT_SENDER.name);
                  setSenderMobile(DEFAULT_SENDER.calling);
                  setSenderWhatsapp(DEFAULT_SENDER.whatsapp);
                  setSenderAddress(DEFAULT_SENDER.address);
                  showToast("Reset to default sender details");
                }}
                className="font-mono text-[10px] uppercase tracking-widest2 text-ash hover:text-ember transition-colors"
              >
                Reset Default
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="font-mono text-[10px] uppercase tracking-widest2 text-ash">
                  Shop Name Line
                </span>
                <input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="input mt-1 text-xs"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[10px] uppercase tracking-widest2 text-ash">
                  Calling Number Line
                </span>
                <input
                  value={senderMobile}
                  onChange={(e) => setSenderMobile(e.target.value)}
                  className="input mt-1 text-xs"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[10px] uppercase tracking-widest2 text-ash">
                  WhatsApp Number Line
                </span>
                <input
                  value={senderWhatsapp}
                  onChange={(e) => setSenderWhatsapp(e.target.value)}
                  className="input mt-1 text-xs"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[10px] uppercase tracking-widest2 text-ash">
                  Address & Pincode Line
                </span>
                <input
                  value={senderAddress}
                  onChange={(e) => setSenderAddress(e.target.value)}
                  className="input mt-1 text-xs"
                />
              </label>
            </div>
          </div>
        )}

        {/* Tab Selector: Selective Orders vs Manual Writing */}
        <div className="mt-6 sm:mt-8 flex border-b border-line/60">
          <button
            type="button"
            onClick={() => setActiveTab("selective")}
            className={`flex items-center gap-1.5 sm:gap-2 border-b-2 px-3.5 py-2.5 sm:px-5 sm:py-3 font-mono text-[11px] sm:text-xs uppercase tracking-widest2 transition-colors ${
              activeTab === "selective"
                ? "border-ember text-ember font-bold"
                : "border-transparent text-ash hover:text-cream"
            }`}
          >
            <span>📦 From Orders</span>
            <span className="rounded-full bg-slate px-2 py-0.5 text-[9px] sm:text-[10px] text-cream">
              {orders.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("manual")}
            className={`flex items-center gap-1.5 sm:gap-2 border-b-2 px-3.5 py-2.5 sm:px-5 sm:py-3 font-mono text-[11px] sm:text-xs uppercase tracking-widest2 transition-colors ${
              activeTab === "manual"
                ? "border-ember text-ember font-bold"
                : "border-transparent text-ash hover:text-cream"
            }`}
          >
            <span>✍️ Manual Slip Writer</span>
          </button>
        </div>

        {/* TAB 1: SELECTIVE FROM ORDERS */}
        {activeTab === "selective" && (
          <div className="mt-5 sm:mt-6 space-y-4 sm:space-y-6">
            {/* Filter pills & search */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "to_ship", label: "To Ship" },
                    { id: "all", label: "All" },
                    { id: "cod", label: "COD" },
                    { id: "prepaid", label: "Prepaid" },
                    { id: "paid", label: "Paid" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id)}
                    className={`rounded-sm px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest2 transition-colors ${
                      orderFilter === tab.id
                        ? "bg-ember text-cream font-bold"
                        : "border border-line/60 bg-slate/20 text-ash hover:text-cream"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Search name, phone, city..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="input py-2 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-2.5 text-xs text-ash hover:text-cream"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* Selection Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-sm border border-line/40 bg-slate/30 p-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="rounded-sm border border-line/60 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest2 text-ash hover:text-cream hover:border-ash"
                >
                  Select All ({filteredOrders.length})
                </button>
                {selectedOrderIds.size > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded-sm border border-line/60 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest2 text-ash hover:text-ember"
                  >
                    Clear
                  </button>
                )}
                <span className="font-mono text-xs text-cream ml-1">
                  {selectedOrderIds.size} selected
                </span>
              </div>

              <button
                type="button"
                disabled={selectedOrderIds.size === 0}
                onClick={addSelectedToQueue}
                className="w-full sm:w-auto rounded-sm bg-ember px-4 py-2.5 font-mono text-xs uppercase tracking-widest2 text-cream hover:brightness-110 disabled:opacity-40 shadow-glow transition-all"
              >
                + Add Selected ({selectedOrderIds.size}) to Queue
              </button>
            </div>

            {/* Orders Listing */}
            {loadingOrders ? (
              <div className="py-16 text-center font-mono text-xs uppercase tracking-widest2 text-ash">
                Loading orders…
              </div>
            ) : orderError ? (
              <div className="rounded-sm border border-ember/40 bg-ember/10 p-4 font-body text-sm text-ember">
                {orderError}
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-sm border border-line/40 bg-slate/20 p-8 text-center font-body text-sm text-ash">
                No orders match your filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const isSelected = selectedOrderIds.has(order.id);
                  const isCod = isCodOrder(order);

                  return (
                    <div
                      key={order.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-sm border p-3.5 sm:p-4 transition-all ${
                        isSelected
                          ? "border-ember bg-ember/10"
                          : "border-line/60 bg-slate/30 hover:border-line"
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOrder(order.id)}
                          className="mt-1 sm:mt-0 h-4 w-4 rounded-sm border-line text-ember focus:ring-ember cursor-pointer shrink-0"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span className="font-display text-sm sm:text-base text-cream">
                              {order.customer.name || "Customer"}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-widest2 ${
                                isCod
                                  ? "border-brass/40 bg-brass/10 text-brass"
                                  : "border-line bg-slate text-ash"
                              }`}
                            >
                              {isCod ? "COD" : "Prepaid"}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-widest2 ${
                                order.shipped
                                  ? "border-ember/40 bg-ember/10 text-ember"
                                  : "border-line bg-slate text-ash"
                              }`}
                            >
                              {order.shipped ? "Shipped" : "To Ship"}
                            </span>
                          </div>

                          <p className="mt-1 text-xs text-ash line-clamp-2 sm:truncate">
                            {order.customer.address},{" "}
                            {[order.customer.city, order.customer.state, order.customer.pincode]
                              .filter(Boolean)
                              .join(", ")}
                          </p>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:gap-3 font-mono text-[11px] text-ash">
                            <span>📞 {order.customer.phone || "No phone"}</span>
                            <span>💰 {formatPrice(order.amount, order.currency)}</span>
                            <span className="hidden sm:inline">#{order.id.slice(0, 8)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Action Buttons */}
                      <div className="flex items-center gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-line/30">
                        <button
                          type="button"
                          onClick={() => addSingleOrderToQueue(order)}
                          className="flex-1 sm:flex-none rounded-sm border border-line/60 bg-slate/40 px-3 py-2 font-mono text-[10px] uppercase tracking-widest2 text-cream hover:border-ember hover:text-ember transition-colors text-center"
                        >
                          + Queue
                        </button>
                        <button
                          type="button"
                          onClick={() => instantPrintOrder(order)}
                          className="flex-1 sm:flex-none rounded-sm bg-ember px-3.5 py-2 font-mono text-[10px] uppercase tracking-widest2 text-cream hover:brightness-110 shadow-glow transition-all text-center"
                        >
                          Print Slip
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MANUAL ADDRESS ENTRY */}
        {activeTab === "manual" && (
          <form
            onSubmit={(e) => handleManualAdd(e, false)}
            className="mt-5 sm:mt-6 space-y-5 rounded-sm border border-line/60 bg-slate/40 p-4 sm:p-8"
          >
            <div>
              <p className="font-mono text-xs uppercase tracking-widest2 text-ember">
                Quick Address & Slip Writer
              </p>
              <p className="mt-1 font-body text-xs text-ash">
                Type customer details manually to generate a formatted shipping slip for custom parcel orders.
              </p>
            </div>

            {/* Payment Type & Amount */}
            <div className={`grid gap-4 ${manualPaymentType === "COD" ? "sm:grid-cols-2" : "grid-cols-1"}`}>
              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Payment Mode
                </span>
                <div className="mt-1.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setManualPaymentType("COD")}
                    className={`flex-1 rounded-sm border py-2.5 font-mono text-xs uppercase tracking-widest2 transition-colors ${
                      manualPaymentType === "COD"
                        ? "border-ember bg-ember text-cream font-bold"
                        : "border-line bg-slate/40 text-ash hover:text-cream"
                    }`}
                  >
                    COD
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualPaymentType("PREPAID");
                      setManualAmount("");
                    }}
                    className={`flex-1 rounded-sm border py-2.5 font-mono text-xs uppercase tracking-widest2 transition-colors ${
                      manualPaymentType === "PREPAID"
                        ? "border-brass bg-brass text-cream font-bold"
                        : "border-line bg-slate/40 text-ash hover:text-cream"
                    }`}
                  >
                    Prepaid
                  </button>
                </div>
              </label>

              {manualPaymentType === "COD" && (
                <label className="block">
                  <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                    Amount to Collect (COD Cash)
                  </span>
                  <input
                    type="text"
                    placeholder="e.g. 499 or 1200"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="input mt-1.5"
                  />
                </label>
              )}
            </div>

            {/* Recipient Full Name */}
            <label className="block">
              <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                Recipient Customer Name *
              </span>
              <input
                required
                type="text"
                placeholder="e.g. Ramesh Patel"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="input mt-1.5"
              />
            </label>

            {/* Phone numbers */}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Mobile Number *
                </span>
                <input
                  required
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  className="input mt-1.5"
                />
              </label>

              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Alt Mobile / WhatsApp (Optional)
                </span>
                <input
                  type="tel"
                  placeholder="e.g. 9123456780"
                  value={manualAltPhone}
                  onChange={(e) => setManualAltPhone(e.target.value)}
                  className="input mt-1.5"
                />
              </label>
            </div>

            {/* Address */}
            <label className="block">
              <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                Full Address (House No, Street, Society, Landmark) *
              </span>
              <textarea
                required
                rows={3}
                placeholder="e.g. House No 42, Shivam Society, Near Jalaram Temple"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                className="input mt-1.5 resize-y"
              />
            </label>

            {/* City, State, Pincode */}
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  City / Town *
                </span>
                <input
                  required
                  type="text"
                  placeholder="e.g. Lunawada"
                  value={manualCity}
                  onChange={(e) => setManualCity(e.target.value)}
                  className="input mt-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  State *
                </span>
                <input
                  required
                  type="text"
                  placeholder="e.g. Gujarat"
                  value={manualState}
                  onChange={(e) => setManualState(e.target.value)}
                  className="input mt-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Pincode (6-Digit) *
                </span>
                <input
                  required
                  maxLength={6}
                  type="text"
                  placeholder="e.g. 389230"
                  value={manualPincode}
                  onChange={(e) => setManualPincode(e.target.value)}
                  className="input mt-1.5 text-xs font-mono font-bold"
                />
              </label>
            </div>

            {/* Optional Items note & Copies count */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Item Description / Notes (Optional)
                </span>
                <input
                  type="text"
                  placeholder="e.g. 2x Shirts (M, L)"
                  value={manualItems}
                  onChange={(e) => setManualItems(e.target.value)}
                  className="input mt-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-widest2 text-ash">
                  Copies to Print
                </span>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={manualCopies}
                  onChange={(e) => setManualCopies(Number(e.target.value) || 1)}
                  className="input mt-1.5 text-xs w-32"
                />
              </label>
            </div>

            {/* Form Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-3 border-t border-line/50">
              <button
                type="submit"
                className="rounded-sm bg-ember px-6 py-3 font-mono text-xs uppercase tracking-widest2 text-cream hover:shadow-glow hover:brightness-110 transition-all text-center"
              >
                + Add To Print Queue
              </button>

              <button
                type="button"
                onClick={(e) => handleManualAdd(e, true)}
                className="rounded-sm border border-brass/60 bg-brass/10 px-6 py-3 font-mono text-xs uppercase tracking-widest2 text-cream hover:bg-brass hover:text-carbon transition-all text-center"
              >
                Instant Print Slip
              </button>
            </div>
          </form>
        )}

        {/* PRINT QUEUE & LIVE PREVIEWS */}
        <div className="mt-12 sm:mt-14 border-t border-line/60 pt-8 sm:pt-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-xl sm:text-2xl text-cream">
                  Print Queue
                </h2>
                <span className="rounded-full bg-ember/20 border border-ember/40 px-2.5 py-0.5 font-mono text-xs text-ember">
                  {printQueue.length} {printQueue.length === 1 ? "Label" : "Labels"}
                </span>
              </div>
              <p className="mt-1 font-body text-xs text-ash">
                Preview labels formatted for mobile thermal printers and A4 sheets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {/* Printer Size Mode (Standard 4x6 vs Compact 3" Thermal) */}
              <div className="flex items-center rounded-sm border border-line/60 bg-slate/40 p-1 text-[10px] font-mono uppercase tracking-widest2 text-ash">
                <button
                  type="button"
                  onClick={() => setSizeVariant("standard")}
                  className={`rounded-sm px-2 py-1 transition-colors ${
                    sizeVariant === "standard"
                      ? "bg-ember text-cream font-bold"
                      : "hover:text-cream"
                  }`}
                  title="Standard 4x6 inch / Courier Sticker"
                >
                  4&quot;x6&quot;
                </button>
                <button
                  type="button"
                  onClick={() => setSizeVariant("compact")}
                  className={`rounded-sm px-2 py-1 transition-colors ${
                    sizeVariant === "compact"
                      ? "bg-ember text-cream font-bold"
                      : "hover:text-cream"
                  }`}
                  title="Compact 3 inch / 80mm Bluetooth Thermal roll"
                >
                  3&quot; Roll
                </button>
              </div>

              {/* Layout Switcher for A4 pages */}
              <div className="hidden sm:flex items-center rounded-sm border border-line/60 bg-slate/40 p-1 text-[10px] font-mono uppercase tracking-widest2 text-ash">
                <button
                  type="button"
                  onClick={() => setPrintLayout("single")}
                  className={`rounded-sm px-2.5 py-1 transition-colors ${
                    printLayout === "single"
                      ? "bg-ember text-cream font-bold"
                      : "hover:text-cream"
                  }`}
                >
                  1 / Page
                </button>
                <button
                  type="button"
                  onClick={() => setPrintLayout("two_a4")}
                  className={`rounded-sm px-2.5 py-1 transition-colors ${
                    printLayout === "two_a4"
                      ? "bg-ember text-cream font-bold"
                      : "hover:text-cream"
                  }`}
                >
                  2 / A4
                </button>
                <button
                  type="button"
                  onClick={() => setPrintLayout("four_a4")}
                  className={`rounded-sm px-2.5 py-1 transition-colors ${
                    printLayout === "four_a4"
                      ? "bg-ember text-cream font-bold"
                      : "hover:text-cream"
                  }`}
                >
                  4 / A4
                </button>
              </div>

              {printQueue.length > 0 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="rounded-sm border border-line/60 px-3 py-2 font-mono text-[10px] uppercase tracking-widest2 text-ash hover:text-ember transition-colors"
                >
                  Clear
                </button>
              )}

              <button
                type="button"
                disabled={printQueue.length === 0}
                onClick={handlePrint}
                className="w-full sm:w-auto rounded-sm bg-ember px-5 py-2.5 font-mono text-xs uppercase tracking-widest2 text-cream hover:brightness-110 shadow-glow disabled:opacity-40 transition-all text-center"
              >
                🖨️ Print Slips ({printQueue.length})
              </button>
            </div>
          </div>

          {/* Queue Preview Grid */}
          {printQueue.length === 0 ? (
            <div className="mt-6 sm:mt-8 rounded-sm border border-line/40 bg-slate/20 p-8 sm:p-12 text-center">
              <p className="font-display text-base sm:text-lg text-cream">Print Queue is empty</p>
              <p className="mt-1 font-body text-xs text-ash">
                Select orders from the &ldquo;From Orders&rdquo; tab or write a manual address above.
              </p>
            </div>
          ) : (
            <div className="mt-6 sm:mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-2">
              {printQueue.map((label, index) => (
                <div
                  key={label.id + index}
                  className="relative rounded-sm border border-line/60 bg-slate/40 p-3 sm:p-4 space-y-3"
                >
                  {/* Top Bar for Card */}
                  <div className="flex items-center justify-between border-b border-line/40 pb-2">
                    <span className="font-mono text-[10px] sm:text-[11px] text-ash uppercase">
                      Label #{index + 1} · {label.paymentType}
                    </span>
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadLabelImage(label)}
                        className="rounded-sm border border-line/60 px-2 py-0.5 font-mono text-[9px] sm:text-[10px] uppercase text-ash hover:text-brass hover:border-brass"
                        title="Download PNG image for Bluetooth printer apps like RawBT"
                      >
                        💾 PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLabel(label)}
                        className="rounded-sm border border-line/60 px-2 py-0.5 font-mono text-[9px] sm:text-[10px] uppercase text-ash hover:text-cream hover:border-ash"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateLabelInQueue(label)}
                        className="rounded-sm border border-line/60 px-2 py-0.5 font-mono text-[9px] sm:text-[10px] uppercase text-ash hover:text-cream hover:border-ash"
                      >
                        + Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLabelFromQueue(index)}
                        className="rounded-sm border border-ember/30 px-2 py-0.5 font-mono text-[9px] sm:text-[10px] uppercase text-ember hover:bg-ember/10"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Visual Shipping Label Preview */}
                  <div className="flex justify-center p-2 bg-neutral-900 rounded-sm overflow-x-auto">
                    <ShippingLabel data={label} sizeVariant={sizeVariant} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* MOBILE STICKY BOTTOM ACTION BAR (When labels are in queue) */}
      {printQueue.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 sm:hidden border-t border-line bg-night/95 backdrop-blur px-4 py-3 no-print flex items-center justify-between gap-3 shadow-lift">
          <div className="text-left">
            <p className="font-mono text-[11px] font-bold text-cream">
              {printQueue.length} {printQueue.length === 1 ? "Slip" : "Slips"} Queued
            </p>
            <p className="font-body text-[10px] text-ash">
              Thermal ready ({sizeVariant})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearQueue}
              className="rounded-sm border border-line px-3 py-2 font-mono text-[10px] uppercase text-ash"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="rounded-sm bg-ember px-5 py-2 font-mono text-xs uppercase tracking-widest2 text-cream font-bold shadow-glow"
            >
              🖨️ Print ({printQueue.length})
            </button>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editingLabel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3.5 no-print">
          <div className="w-full max-w-lg rounded-sm border border-line/80 bg-night p-5 sm:p-6 space-y-4 shadow-lift max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line/40 pb-3">
              <h3 className="font-display text-lg text-cream">Edit Shipping Label</h3>
              <button
                type="button"
                onClick={() => setEditingLabel(null)}
                className="text-ash hover:text-cream text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={saveLabelEdit} className="space-y-3.5">
              <div className={`grid gap-3 ${editingLabel.paymentType === "COD" ? "grid-cols-2" : "grid-cols-1"}`}>
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">Payment Type</span>
                  <select
                    value={editingLabel.paymentType}
                    onChange={(e) => {
                      const newType = e.target.value as "COD" | "PREPAID";
                      setEditingLabel({
                        ...editingLabel,
                        paymentType: newType,
                        amount: newType === "PREPAID" ? "PREPAID" : (editingLabel.amount === "PREPAID" ? "" : editingLabel.amount),
                      });
                    }}
                    className="input mt-1 text-xs"
                  >
                    <option value="COD">CASH ON DELIVERY</option>
                    <option value="PREPAID">PREPAID</option>
                  </select>
                </label>
                {editingLabel.paymentType === "COD" && (
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-ash">Amount to Collect (COD Cash)</span>
                    <input
                      value={editingLabel.amount === "PREPAID" ? "" : (editingLabel.amount || "")}
                      onChange={(e) =>
                        setEditingLabel({ ...editingLabel, amount: e.target.value })
                      }
                      placeholder="e.g. ₹ 499"
                      className="input mt-1 text-xs"
                    />
                  </label>
                )}
              </div>

              <label className="block">
                <span className="font-mono text-[10px] uppercase text-ash">Recipient Name</span>
                <input
                  required
                  value={editingLabel.customerName}
                  onChange={(e) =>
                    setEditingLabel({ ...editingLabel, customerName: e.target.value })
                  }
                  className="input mt-1 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-mono text-[10px] uppercase text-ash">Address</span>
                <textarea
                  required
                  rows={2}
                  value={editingLabel.address}
                  onChange={(e) =>
                    setEditingLabel({ ...editingLabel, address: e.target.value })
                  }
                  className="input mt-1 text-xs"
                />
              </label>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">City</span>
                  <input
                    value={editingLabel.city || ""}
                    onChange={(e) =>
                      setEditingLabel({ ...editingLabel, city: e.target.value })
                    }
                    className="input mt-1 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">State</span>
                  <input
                    value={editingLabel.state || ""}
                    onChange={(e) =>
                      setEditingLabel({ ...editingLabel, state: e.target.value })
                    }
                    className="input mt-1 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">Pincode</span>
                  <input
                    required
                    value={editingLabel.pincode}
                    onChange={(e) =>
                      setEditingLabel({ ...editingLabel, pincode: e.target.value })
                    }
                    className="input mt-1 text-xs font-mono font-bold"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">Mobile Number</span>
                  <input
                    required
                    value={editingLabel.mobileNumber}
                    onChange={(e) =>
                      setEditingLabel({ ...editingLabel, mobileNumber: e.target.value })
                    }
                    className="input mt-1 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ash">Alt Phone</span>
                  <input
                    value={editingLabel.altMobileNumber || ""}
                    onChange={(e) =>
                      setEditingLabel({ ...editingLabel, altMobileNumber: e.target.value })
                    }
                    className="input mt-1 text-xs"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-line/40">
                <button
                  type="button"
                  onClick={() => setEditingLabel(null)}
                  className="rounded-sm border border-line px-4 py-2 font-mono text-[10px] uppercase text-ash hover:text-cream"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-sm bg-ember px-5 py-2 font-mono text-[10px] uppercase text-cream hover:brightness-110"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DEDICATED PRINT CONTAINER (Shown ONLY when window.print() is active) */}
      <div className="hidden print:block w-full">
        <div
          className={
            printLayout === "four_a4"
              ? "grid grid-cols-2 gap-4 p-2"
              : printLayout === "two_a4"
                ? "grid grid-cols-1 gap-6 p-4"
                : "block"
          }
        >
          {printQueue.map((label, index) => (
            <div
              key={`print-${label.id}-${index}`}
              className={`mb-4 ${printLayout === "single" ? "print-page-break" : ""}`}
            >
              <ShippingLabel data={label} sizeVariant={sizeVariant} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AdminLabelsPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center font-mono text-xs text-ash">Loading labels...</div>}>
      <LabelsPageContent />
    </Suspense>
  );
}
