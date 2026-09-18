"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Order, Customer } from "@/lib/types";
import { formatPrice, isCodOrder, getDeliveryFee, getCodAdvance } from "@/lib/format";
import { paymentReceivedMessage, shippedMessage, whatsAppLink } from "@/lib/whatsapp";
import { LANGUAGES } from "@/lib/i18n";

function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function timeAgo(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

interface AdminOrdersManagerProps {
  initialOrders: Order[];
  serverError?: string | null;
}

export default function AdminOrdersManager({ initialOrders, serverError }: AdminOrdersManagerProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(serverError || null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "to_ship" | "paid" | "upi_pending" | "cod" | "shipped">("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "amount_desc" | "amount_asc" | "customer">("newest");

  // Expanded order IDs
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Quick refresh live orders from API
  const refreshOrders = async () => {
    setIsRefreshing(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/orders");
      const data = await res.json();
      if (!res.ok) {
        setFetchError(data.error || "Failed to fetch orders.");
      } else {
        const visible = (data.orders || []).filter(
          (o: Order) => o.status === "paid" || o.status === "cod_pending" || o.status === "upi_pending"
        );
        setOrders(visible);
      }
    } catch {
      setFetchError("Could not reach the server to refresh orders.");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Toggle single order expansion
  const toggleOrderExpand = (orderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  // Expand all / Collapse all
  const toggleAll = () => {
    if (expandedIds.size === filteredOrders.length && filteredOrders.length > 0) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  // Update order in local state after actions
  const handleOrderUpdated = (updatedOrder: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    router.refresh();
  };

  // Summary Metrics
  const metrics = useMemo(() => {
    const paid = orders.filter((o) => o.status === "paid");
    const toShip = paid.filter((o) => !o.shipped);
    const upiPending = orders.filter((o) => o.status === "upi_pending");
    const codOrders = orders.filter((o) => o.status === "cod_pending" || isCodOrder(o));
    const shipped = orders.filter((o) => o.shipped);
    const totalRevenue = orders
      .filter((o) => o.status === "paid")
      .reduce((sum, o) => sum + (o.amount || 0), 0);

    return {
      total: orders.length,
      paidCount: paid.length,
      toShipCount: toShip.length,
      upiCount: upiPending.length,
      codCount: codOrders.length,
      shippedCount: shipped.length,
      revenue: totalRevenue,
    };
  }, [orders]);

  // Filtered & Sorted orders list
  const filteredOrders = useMemo(() => {
    return orders
      .filter((order) => {
        // Status filter
        if (statusFilter === "to_ship") {
          if (!(order.status === "paid" && !order.shipped)) return false;
        } else if (statusFilter === "paid") {
          if (order.status !== "paid") return false;
        } else if (statusFilter === "upi_pending") {
          if (order.status !== "upi_pending") return false;
        } else if (statusFilter === "cod") {
          if (!isCodOrder(order) && order.status !== "cod_pending") return false;
        } else if (statusFilter === "shipped") {
          if (!order.shipped) return false;
        }

        // Search Query Filter
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase().trim();
        const idMatch = order.id.toLowerCase().includes(q);
        const nameMatch = (order.customer.name || "").toLowerCase().includes(q);
        const phoneMatch = (order.customer.phone || "").toLowerCase().includes(q);
        const emailMatch = (order.customer.email || "").toLowerCase().includes(q);
        const cityMatch = (order.customer.city || "").toLowerCase().includes(q);
        const pincodeMatch = (order.customer.pincode || "").toLowerCase().includes(q);
        const trackingMatch = (order.trackingNumber || "").toLowerCase().includes(q);
        const itemMatch = order.items.some((item) =>
          item.name.toLowerCase().includes(q) || (item.size || "").toLowerCase().includes(q)
        );

        return (
          idMatch ||
          nameMatch ||
          phoneMatch ||
          emailMatch ||
          cityMatch ||
          pincodeMatch ||
          trackingMatch ||
          itemMatch
        );
      })
      .sort((a, b) => {
        if (sortBy === "newest") {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        if (sortBy === "oldest") {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        if (sortBy === "amount_desc") {
          return b.amount - a.amount;
        }
        if (sortBy === "amount_asc") {
          return a.amount - b.amount;
        }
        if (sortBy === "customer") {
          return (a.customer.name || "").localeCompare(b.customer.name || "");
        }
        return 0;
      });
  }, [orders, statusFilter, searchQuery, sortBy]);

  return (
    <div className="mt-8 space-y-6">
      {/* Top Header & KPI Stats Grid */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-body text-xs font-semibold text-ember uppercase tracking-wider">
            Orders Management
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl text-cream font-bold">Orders List</h1>
          <p className="mt-0.5 font-body text-xs text-ash/80">
            Click on any customer name to view and manage complete order details.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={refreshOrders}
            disabled={isRefreshing}
            className="flex items-center gap-2 rounded-lg border border-line/60 bg-slate/40 px-3.5 py-2 font-body text-xs font-medium text-ash transition-all hover:border-cream/40 hover:text-cream disabled:opacity-50"
          >
            <span className={`inline-block ${isRefreshing ? "animate-spin" : ""}`}>🔄</span>
            {isRefreshing ? "Refreshing…" : "Refresh"}
          </button>
          <Link
            href="/admin/labels"
            className="flex items-center gap-1.5 rounded-lg border border-ember/50 bg-ember/15 px-4 py-2 font-body text-xs font-semibold text-cream transition-all hover:bg-ember hover:brightness-110 shadow-sm"
          >
            <span>🏷️</span> Print Labels
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        <div
          onClick={() => setStatusFilter(statusFilter === "to_ship" ? "all" : "to_ship")}
          className={`cursor-pointer rounded-xl border p-4 transition-all ${
            statusFilter === "to_ship"
              ? "border-ember bg-ember/15 shadow-glow"
              : "border-line/40 bg-slate/30 hover:border-line/70 hover:bg-slate/40"
          }`}
        >
          <p className="font-body text-xs text-ash/80">To Ship</p>
          <p className="mt-1 font-display text-2xl font-bold text-cream">{metrics.toShipCount}</p>
          <p className="font-body text-[11px] text-ember mt-0.5 font-medium">Awaiting dispatch</p>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === "paid" ? "all" : "paid")}
          className={`cursor-pointer rounded-xl border p-4 transition-all ${
            statusFilter === "paid"
              ? "border-brass bg-brass/15"
              : "border-line/40 bg-slate/30 hover:border-line/70 hover:bg-slate/40"
          }`}
        >
          <p className="font-body text-xs text-ash/80">Paid Orders</p>
          <p className="mt-1 font-display text-2xl font-bold text-cream">{metrics.paidCount}</p>
          <p className="font-body text-[11px] text-brass mt-0.5 font-medium">₹{metrics.revenue.toLocaleString("en-IN")}</p>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === "upi_pending" ? "all" : "upi_pending")}
          className={`cursor-pointer rounded-xl border p-4 transition-all ${
            statusFilter === "upi_pending"
              ? "border-ember bg-ember/20 shadow-glow"
              : metrics.upiCount > 0
              ? "border-ember/60 bg-ember/10 hover:border-ember"
              : "border-line/40 bg-slate/30 hover:border-line/70 hover:bg-slate/40"
          }`}
        >
          <p className="font-body text-xs text-ash/80">UPI Pending</p>
          <p className="mt-1 font-display text-2xl font-bold text-cream">{metrics.upiCount}</p>
          <p className="font-body text-[11px] text-ember mt-0.5 font-medium">Needs bank check</p>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === "cod" ? "all" : "cod")}
          className={`cursor-pointer rounded-xl border p-4 transition-all ${
            statusFilter === "cod"
              ? "border-brass bg-brass/15"
              : "border-line/40 bg-slate/30 hover:border-line/70 hover:bg-slate/40"
          }`}
        >
          <p className="font-body text-xs text-ash/80">COD Orders</p>
          <p className="mt-1 font-display text-2xl font-bold text-cream">{metrics.codCount}</p>
          <p className="font-body text-[11px] text-ash/70 mt-0.5 font-medium">Advance + Due</p>
        </div>

        <div
          onClick={() => setStatusFilter("all")}
          className={`col-span-2 cursor-pointer rounded-xl border p-4 transition-all sm:col-span-4 lg:col-span-1 ${
            statusFilter === "all"
              ? "border-cream/40 bg-slate/60 shadow-sm"
              : "border-line/40 bg-slate/30 hover:border-line/70 hover:bg-slate/40"
          }`}
        >
          <p className="font-body text-xs text-ash/80">Total Orders</p>
          <p className="mt-1 font-display text-2xl font-bold text-cream">{metrics.total}</p>
          <p className="font-body text-[11px] text-ash/70 mt-0.5 font-medium">{metrics.shippedCount} shipped</p>
        </div>
      </div>

      {/* Urgent UPI Alert */}
      {metrics.upiCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember/50 bg-ember/15 p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <p className="font-body text-sm font-bold text-cream">
                {metrics.upiCount} UPI {metrics.upiCount === 1 ? "Payment" : "Payments"} Pending Verification
              </p>
              <p className="font-body text-xs text-cream/80 mt-0.5">
                Check your bank statement or GPay/UPI app for the customer references and confirm payment.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter("upi_pending")}
            className="rounded-lg bg-ember px-3.5 py-1.5 font-body text-xs font-semibold text-cream hover:brightness-110 transition-all shadow-sm"
          >
            Show UPI Orders
          </button>
        </div>
      )}

      {/* Error display */}
      {fetchError && (
        <div className="rounded-xl border border-ember/40 bg-ember/10 px-4 py-3 font-body text-sm text-ember">
          {fetchError}
        </div>
      )}

      {/* Filter and Search Controls Bar */}
      <div className="space-y-3 rounded-xl border border-line/40 bg-slate/30 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Search Box */}
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer name, phone, order ID, city, item..."
              className="input w-full pl-9 pr-8 text-xs rounded-lg"
            />
            <span className="absolute left-3 top-2.5 text-xs text-ash/60">🔍</span>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-2.5 text-xs text-ash/60 hover:text-cream"
              >
                ✕
              </button>
            )}
          </div>

          {/* Sort Selector & Toggle */}
          <div className="flex items-center gap-2">
            <span className="font-body text-xs text-ash/70 whitespace-nowrap">
              Sort by:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-lg border border-line/60 bg-slate px-3 py-2 font-body text-xs text-cream focus:border-ember focus:outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="amount_desc">Amount: High to Low</option>
              <option value="amount_asc">Amount: Low to High</option>
              <option value="customer">Customer Name A-Z</option>
            </select>

            <button
              type="button"
              onClick={toggleAll}
              className="rounded-lg border border-line/60 px-3 py-2 font-body text-xs text-ash transition-all hover:border-cream/40 hover:text-cream whitespace-nowrap"
            >
              {expandedIds.size === filteredOrders.length && filteredOrders.length > 0
                ? "Collapse All"
                : "Expand All"}
            </button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 border-t border-line/30 pt-3">
          <FilterTab
            label="All Orders"
            count={orders.length}
            active={statusFilter === "all"}
            onClick={() => setStatusFilter("all")}
          />
          <FilterTab
            label="To Ship"
            count={metrics.toShipCount}
            active={statusFilter === "to_ship"}
            onClick={() => setStatusFilter("to_ship")}
            highlight={metrics.toShipCount > 0}
          />
          <FilterTab
            label="Paid"
            count={metrics.paidCount}
            active={statusFilter === "paid"}
            onClick={() => setStatusFilter("paid")}
          />
          <FilterTab
            label="UPI Check"
            count={metrics.upiCount}
            active={statusFilter === "upi_pending"}
            onClick={() => setStatusFilter("upi_pending")}
            highlight={metrics.upiCount > 0}
          />
          <FilterTab
            label="COD"
            count={metrics.codCount}
            active={statusFilter === "cod"}
            onClick={() => setStatusFilter("cod")}
          />
          <FilterTab
            label="Shipped"
            count={metrics.shippedCount}
            active={statusFilter === "shipped"}
            onClick={() => setStatusFilter("shipped")}
          />
        </div>
      </div>

      {/* Orders List Container */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1 text-xs text-ash/70 font-body">
          <span>
            Showing <strong className="text-cream">{filteredOrders.length}</strong> of {orders.length} orders
          </span>
          <span>
            {expandedIds.size} expanded
          </span>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="rounded-xl border border-line/40 bg-slate/20 p-12 text-center">
            <p className="text-3xl">📦</p>
            <p className="mt-3 font-display text-lg text-cream font-bold">No orders found</p>
            <p className="mt-1 font-body text-xs text-ash/70">
              {searchQuery || statusFilter !== "all"
                ? "Try adjusting your search query or status filter."
                : "New orders will appear here once customers place them."}
            </p>
            {(searchQuery || statusFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                }}
                className="mt-4 rounded-lg bg-slate px-4 py-2 font-body text-xs text-cream hover:bg-slate/80 border border-line/60"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          filteredOrders.map((order) => (
            <OrderListItem
              key={order.id}
              order={order}
              isExpanded={expandedIds.has(order.id)}
              onToggleExpand={() => toggleOrderExpand(order.id)}
              onOrderUpdated={handleOrderUpdated}
            />
          ))
        )}
      </div>
    </div>
  );
}

function FilterTab({
  label,
  count,
  active,
  onClick,
  highlight,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 font-body text-xs transition-all ${
        active
          ? "bg-ember text-cream font-bold shadow-sm"
          : highlight
          ? "border border-ember/50 bg-ember/15 text-cream hover:bg-ember/25"
          : "border border-line/50 bg-slate/30 text-ash/80 hover:border-cream/40 hover:text-cream"
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono leading-none ${
          active ? "bg-cream text-ember font-bold" : "bg-night/60 text-ash/90"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

// Single List Item with Clickable Customer Header & Expandable Details
function OrderListItem({
  order,
  isExpanded,
  onToggleExpand,
  onOrderUpdated,
}: {
  order: Order;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOrderUpdated: (updated: Order) => void;
}) {
  const cod = isCodOrder(order);
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);

  const statusTone =
    order.status === "paid"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : order.status === "failed"
      ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
      : order.status === "upi_pending"
      ? "border-ember bg-ember/20 text-cream font-bold animate-pulse"
      : "border-line/60 bg-slate/50 text-ash/80";

  return (
    <div
      className={`rounded-xl border transition-all duration-200 overflow-hidden ${
        isExpanded
          ? "border-ember/60 bg-slate/40 shadow-glow"
          : "border-line/40 bg-slate/25 hover:border-line/70 hover:bg-slate/35"
      }`}
    >
      {/* Clickable Order Row / Customer Header */}
      <div
        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between cursor-pointer select-none"
        onClick={onToggleExpand}
      >
        {/* Left: Customer Name & Quick Details */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div
            className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs transition-transform duration-200 ${
              isExpanded
                ? "border-ember bg-ember text-cream rotate-90"
                : "border-line/60 bg-night/50 text-ash/70"
            }`}
          >
            ▶
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {/* Clickable Customer Name */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand();
                }}
                className="text-left font-body text-base sm:text-lg font-bold text-cream hover:text-brass transition-colors underline decoration-dotted underline-offset-4"
                title="Click to view full customer and order details"
              >
                {order.customer.name || "Unnamed Customer"}
              </button>

              <span className="font-mono text-xs text-ash/60">
                #{order.id.slice(0, 8)}
              </span>

              <span className="font-body text-xs text-ash/60">
                · {timeAgo(order.createdAt)}
              </span>
            </div>

            {/* Quick snippet details under customer name */}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-xs text-ash/80">
              {order.customer.phone && (
                <span className="text-cream font-medium">{order.customer.phone}</span>
              )}
              {order.customer.city && (
                <span>📍 {order.customer.city}{order.customer.state ? `, ${order.customer.state}` : ""}</span>
              )}
              <span className="text-ash/70">
                📦 {totalQty} {totalQty === 1 ? "item" : "items"}
                {order.items[0] ? ` (${order.items[0].name}${order.items.length > 1 ? ` +${order.items.length - 1} more` : ""})` : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Badges, Amount & Toggle Button */}
        <div className="flex flex-wrap items-center gap-3 sm:shrink-0 justify-between sm:justify-end border-t border-line/30 pt-2.5 sm:border-t-0 sm:pt-0">
          {/* Amount */}
          <div className="text-left sm:text-right pr-1">
            <p className="font-body text-base font-bold text-cream">
              {formatPrice(order.amount, order.currency)}
            </p>
            <p className="font-body text-[11px] text-ash/70 font-medium">
              {cod ? "Cash on Delivery" : "Prepaid"}
            </p>
          </div>

          {/* Badges */}
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-body text-[11px] font-semibold ${statusTone}`}
            >
              {order.status === "upi_pending" ? "UPI · Check Bank" : order.status.toUpperCase()}
            </span>

            <span
              className={`rounded-full border px-2.5 py-0.5 font-body text-[11px] font-medium ${
                order.shipped
                  ? "border-ember/50 bg-ember/15 text-cream"
                  : "border-line/60 bg-night/50 text-ash/80"
              }`}
            >
              {order.shipped ? "Shipped" : "To Ship"}
            </span>
          </div>

          {/* Action trigger button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand();
            }}
            className={`rounded-lg border px-3 py-1.5 font-body text-xs font-medium transition-all ${
              isExpanded
                ? "border-ember bg-ember text-cream shadow-sm"
                : "border-line/60 bg-night/40 text-ash hover:border-cream/40 hover:text-cream"
            }`}
          >
            {isExpanded ? "Hide Details ▲" : "View Details ▼"}
          </button>
        </div>
      </div>

      {/* Expanded Rich Details View */}
      {isExpanded && (
        <div className="border-t border-line/40 bg-carbon/60 p-5 sm:p-6 space-y-5">
          <OrderFullDetails order={order} onOrderUpdated={onOrderUpdated} />
        </div>
      )}
    </div>
  );
}

// Complete Full Order Detail Manager (rendered when Customer name / row is clicked)
function OrderFullDetails({
  order,
  onOrderUpdated,
}: {
  order: Order;
  onOrderUpdated: (updated: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shipped, setShipped] = useState(order.shipped);
  const [status, setStatus] = useState(order.status);
  const [showMessage, setShowMessage] = useState(false);

  // States for inline customer editing
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [editName, setEditName] = useState(order.customer.name);
  const [editPhone, setEditPhone] = useState(order.customer.phone);
  const [editEmail, setEditEmail] = useState(order.customer.email || "");
  const [editAddress, setEditAddress] = useState(order.customer.address);
  const [editCity, setEditCity] = useState(order.customer.city);
  const [editState, setEditState] = useState(order.customer.state || "");
  const [editPincode, setEditPincode] = useState(order.customer.pincode);
  const [editLanguage, setEditLanguage] = useState(order.customer.language);

  // Tracking number state
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber ?? "");
  const [trackingSaving, setTrackingSaving] = useState(false);
  const [trackingSaved, setTrackingSaved] = useState(false);

  // Reference copy state
  const [copiedField, setCopiedField] = useState<"order" | "payment" | null>(null);
  const copyRef = async (field: "order" | "payment", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {}
  };

  const cod = isCodOrder(order);
  const orderForMessage = { ...order, trackingNumber: trackingNumber.trim() || undefined };

  // Step selector for message
  const [currentStep, setCurrentStep] = useState<"payment" | "shipped" | "cod_balance">(() => {
    if (cod && status === "cod_pending" && order.shipped) {
      return "cod_balance";
    }
    return order.shipped ? "shipped" : "payment";
  });

  const [message, setMessage] = useState(() =>
    currentStep === "shipped" ? shippedMessage(orderForMessage) : paymentReceivedMessage(orderForMessage)
  );

  const applyTemplate = (step: "payment" | "shipped" | "cod_balance") => {
    setCurrentStep(step);
    if (step === "shipped") {
      setMessage(shippedMessage(orderForMessage));
    } else if (step === "payment") {
      setMessage(paymentReceivedMessage(orderForMessage));
    }
  };

  const awaitingUpiCheck = status === "upi_pending";
  const codSubtotal = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const codQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const codDeliveryFee = getDeliveryFee(codQty);
  const codAdvance = getCodAdvance(codQty);
  const codBalanceDue = Math.max(0, codSubtotal + codDeliveryFee - codAdvance);

  // Save Customer Changes
  const saveCustomerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/customer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim(),
          address: editAddress.trim(),
          city: editCity.trim(),
          state: editState.trim(),
          pincode: editPincode.trim(),
          language: editLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save customer details.");
        return;
      }
      setIsEditingCustomer(false);
      const updated: Order = {
        ...order,
        customer: {
          ...order.customer,
          name: editName.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim(),
          address: editAddress.trim(),
          city: editCity.trim(),
          state: editState.trim(),
          pincode: editPincode.trim(),
          language: editLanguage,
        },
      };
      onOrderUpdated(updated);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setBusy(false);
    }
  };

  // Save Tracking Number
  const saveTracking = async () => {
    setTrackingSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackingNumber: trackingNumber.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save tracking number.");
        return;
      }
      setTrackingSaved(true);
      setTimeout(() => setTrackingSaved(false), 2000);
      const updated: Order = { ...order, trackingNumber: trackingNumber.trim() || undefined };
      onOrderUpdated(updated);
      // Auto refresh message with new tracking number if in shipped step
      if (currentStep === "shipped") {
        setMessage(shippedMessage(updated));
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setTrackingSaving(false);
    }
  };

  // Mark Paid
  const markPaid = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/mark-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paid: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not mark the order paid.");
        return;
      }
      setStatus("paid");
      const updated: Order = { ...order, status: "paid" };
      onOrderUpdated(updated);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  };

  // Toggle Shipped
  const toggleShipped = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/ship`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipped: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not update the order.");
        return;
      }
      setShipped(next);
      const updated: Order = { ...order, shipped: next };
      onOrderUpdated(updated);
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 font-body">
      {/* Top Banner: Order Meta & Quick Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/40 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-body text-xs text-ash/80 font-medium">Order ID:</span>
            <span className="font-mono text-xs text-cream bg-slate/60 px-2 py-0.5 rounded border border-line/40 select-all">
              {order.id}
            </span>
          </div>
          <p className="font-body text-xs text-ash/70 mt-1">
            Placed on {formatDate(order.createdAt)}
            {order.shippedAt && ` · Dispatched on ${formatDate(order.shippedAt)}`}
          </p>
        </div>

        {/* Primary Action Buttons Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* WhatsApp Direct */}
          <a
            href={whatsAppLink(order.customer.phone, message)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500 hover:text-white transition-all shadow-sm"
          >
            <span>💬</span> WhatsApp Customer
          </a>

          {/* Print Address Label */}
          <Link
            href={`/admin/labels?orderId=${order.id}`}
            className="flex items-center gap-1.5 rounded-lg border border-line/60 bg-slate/40 px-3.5 py-2 text-xs font-medium text-cream hover:border-cream/40 hover:bg-slate/70 transition-all shadow-sm"
          >
            <span>🏷️</span> Print Shipping Label
          </Link>

          {/* Mark Shipped Toggle */}
          <button
            type="button"
            disabled={busy}
            onClick={() => toggleShipped(!shipped)}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-50 shadow-sm ${
              shipped
                ? "border border-line/60 bg-night/60 text-ash/80 hover:border-ash hover:text-cream"
                : "bg-ember text-cream hover:brightness-110 shadow-glow"
            }`}
          >
            <span>{shipped ? "✓" : "📦"}</span>
            {busy ? "Updating…" : shipped ? "Shipped (Undo)" : "Mark as Shipped"}
          </button>
        </div>
      </div>

      {/* Main 2-Column Info Grid */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left Column: Customer & Delivery Address */}
        <div className="rounded-xl border border-line/40 bg-slate/30 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-line/30 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-base">👤</span>
              <h3 className="font-body text-sm font-bold text-cream">
                Customer & Delivery Address
              </h3>
            </div>
            {!isEditingCustomer && (
              <button
                type="button"
                onClick={() => setIsEditingCustomer(true)}
                className="rounded-lg border border-line/60 px-2.5 py-1 text-xs text-ash/80 hover:border-ember hover:text-ember transition-colors"
              >
                ✏️ Edit Address
              </button>
            )}
          </div>

          {isEditingCustomer ? (
            <form onSubmit={saveCustomerDetails} className="space-y-3 pt-1">
              <div>
                <label className="block">
                  <span className="text-xs text-ash/80 font-medium">Full Name</span>
                  <input
                    required
                    disabled={busy}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="input mt-1 text-xs rounded-lg"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block">
                    <span className="text-xs text-ash/80 font-medium">Phone Number</span>
                    <input
                      required
                      disabled={busy}
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="input mt-1 text-xs rounded-lg"
                    />
                  </label>
                </div>
                <div>
                  <label className="block">
                    <span className="text-xs text-ash/80 font-medium">Language</span>
                    <select
                      disabled={busy}
                      value={editLanguage}
                      onChange={(e) => setEditLanguage(e.target.value as any)}
                      className="input mt-1 bg-slate border border-line/60 rounded-lg py-2 px-3 text-cream text-xs focus:border-ember focus:outline-none"
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.native} ({lang.short})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div>
                <label className="block">
                  <span className="text-xs text-ash/80 font-medium">Email Address (Optional)</span>
                  <input
                    disabled={busy}
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="input mt-1 text-xs rounded-lg"
                  />
                </label>
              </div>

              <div>
                <label className="block">
                  <span className="text-xs text-ash/80 font-medium">Delivery Address</span>
                  <textarea
                    required
                    disabled={busy}
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    rows={2}
                    className="input mt-1 text-xs rounded-lg resize-y"
                  />
                </label>
              </div>

              <div className="grid gap-2 grid-cols-3">
                <div>
                  <label className="block">
                    <span className="text-xs text-ash/80 font-medium">City</span>
                    <input
                      required
                      disabled={busy}
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      className="input mt-1 text-xs rounded-lg"
                    />
                  </label>
                </div>
                <div>
                  <label className="block">
                    <span className="text-xs text-ash/80 font-medium">State</span>
                    <input
                      required
                      disabled={busy}
                      value={editState}
                      onChange={(e) => setEditState(e.target.value)}
                      className="input mt-1 text-xs rounded-lg"
                    />
                  </label>
                </div>
                <div>
                  <label className="block">
                    <span className="text-xs text-ash/80 font-medium">Pincode</span>
                    <input
                      required
                      disabled={busy}
                      value={editPincode}
                      onChange={(e) => setEditPincode(e.target.value)}
                      className="input mt-1 text-xs rounded-lg font-mono font-bold"
                    />
                  </label>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-ember px-4 py-2 text-xs font-semibold text-cream hover:brightness-110 disabled:opacity-50 shadow-sm"
                >
                  {busy ? "Saving…" : "Save Changes"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setIsEditingCustomer(false)}
                  className="rounded-lg border border-line/60 px-3.5 py-2 text-xs text-ash/80 hover:text-cream disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 pt-1">
              <div>
                <p className="text-xs text-ash/70 font-medium">Recipient Name</p>
                <p className="text-lg font-bold text-cream mt-0.5">{order.customer.name || "—"}</p>
              </div>

              <div className="rounded-lg bg-night/40 border border-line/30 p-3.5 space-y-1">
                <p className="text-xs text-ash/70 font-medium">Delivery Address</p>
                <p className="text-sm text-cream whitespace-pre-line leading-relaxed">
                  {order.customer.address || "—"}
                </p>
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="text-xs">📍</span>
                  <p className="text-xs font-semibold text-brass">
                    {[order.customer.city, order.customer.state, order.customer.pincode].filter(Boolean).join(", ") || "—"}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 border-t border-line/30 pt-3">
                <div>
                  <p className="text-xs text-ash/70 font-medium">Contact Phone</p>
                  <div className="mt-1 flex items-center gap-2">
                    <a
                      href={`tel:${order.customer.phone}`}
                      className="font-mono text-sm font-semibold text-cream hover:text-brass"
                    >
                      {order.customer.phone || "—"}
                    </a>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-ash/70 font-medium">Language Preference</p>
                  <p className="text-xs font-medium text-cream mt-1">
                    {LANGUAGES.find((l) => l.code === order.customer.language)?.native || "English"}
                    {order.customer.email && ` · ${order.customer.email}`}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Ordered Items & Financials */}
        <div className="rounded-xl border border-line/40 bg-slate/30 p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-line/30 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-base">🛍️</span>
                <h3 className="font-body text-sm font-bold text-cream">
                  Items Ordered ({order.items.length})
                </h3>
              </div>
              <span className="rounded-full bg-slate px-2.5 py-0.5 text-xs font-medium text-brass border border-line/40">
                {cod ? "Cash on Delivery" : "Online Prepaid"}
              </span>
            </div>

            {/* Items List */}
            <ul className="mt-3 divide-y divide-line/20 text-sm">
              {order.items.map((item, i) => (
                <li key={i} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-cream truncate">{item.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-ash/80">
                      <span>Qty: <strong className="text-cream">x{item.quantity}</strong></span>
                      {[item.size, item.color].filter(Boolean).length > 0 && (
                        <span className="rounded bg-night/60 px-1.5 py-0.5 text-[11px] text-cream border border-line/30">
                          {[item.size, item.color].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <p className="font-semibold text-cream">
                      {formatPrice(item.price * item.quantity, order.currency)}
                    </p>
                    {item.quantity > 1 && (
                      <p className="text-[11px] text-ash/70">
                        @{formatPrice(item.price, order.currency)} each
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {/* Subtotal / Financial summary */}
            <div className="mt-4 border-t border-line/40 pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-ash/80">
                <span>Subtotal</span>
                <span>{formatPrice(codSubtotal, order.currency)}</span>
              </div>
              {cod && (
                <>
                  <div className="flex justify-between text-ash/80">
                    <span>Delivery Charge</span>
                    <span>+{formatPrice(codDeliveryFee, order.currency)}</span>
                  </div>
                  <div className="flex justify-between text-brass">
                    <span>Advance Received</span>
                    <span>-{formatPrice(codAdvance, order.currency)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between border-t border-line/30 pt-2 text-sm font-bold text-cream">
                <span>Total Order Amount</span>
                <span className="text-brass text-base">{formatPrice(order.amount, order.currency)}</span>
              </div>
            </div>
          </div>

          {/* Cashfree Reference IDs */}
          {!awaitingUpiCheck && (
            <div className="border-t border-line/30 pt-3 space-y-2">
              <RefRow
                label="Cashfree Order ID"
                value={order.razorpayOrderId}
                copied={copiedField === "order"}
                onCopy={() => copyRef("order", order.razorpayOrderId)}
              />
              {order.razorpayPaymentId && (
                <RefRow
                  label="Cashfree Payment ID"
                  value={order.razorpayPaymentId}
                  copied={copiedField === "payment"}
                  onCopy={() => copyRef("payment", order.razorpayPaymentId!)}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* UPI QR Payment Check Box (Conditional) */}
      {awaitingUpiCheck && (
        <div className="rounded-xl border border-ember/50 bg-ember/15 p-5 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-xl">⚠️</span>
            <p className="text-sm font-bold text-cream">
              UPI Payment Claim — Needs Bank Verification
            </p>
          </div>
          <p className="text-xs leading-relaxed text-cream/90">
            The customer reported paying <span className="font-bold text-brass">{formatPrice(order.amount, order.currency)}</span> via UPI QR. Verify in your bank app / GPay statement before dispatching.
          </p>

          <div className="grid gap-3 sm:grid-cols-2 rounded-lg bg-night/60 p-3.5 border border-line/40">
            <div>
              <p className="text-[11px] text-ash/70 font-medium">Customer's UPI Ref (UTR)</p>
              {order.razorpayPaymentId ? (
                <p className="mt-1 select-all break-all font-mono text-sm font-bold text-brass">
                  {order.razorpayPaymentId}
                </p>
              ) : (
                <p className="mt-1 text-xs italic text-ash/60">
                  No UTR provided — match by timestamp & amount.
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] text-ash/70 font-medium">Statement Reference</p>
              <p className="mt-1 select-all break-all font-mono text-sm text-cream">
                {order.razorpayOrderId || "—"}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={markPaid}
            className="rounded-lg bg-brass px-5 py-2.5 text-xs font-bold text-cream hover:brightness-110 disabled:opacity-50 shadow-sm"
          >
            {busy ? "Saving…" : "✓ Money Received — Confirm & Mark Paid"}
          </button>
        </div>
      )}

      {/* Fulfillment Tracking & WhatsApp Notification Center */}
      <div className="rounded-xl border border-line/40 bg-slate/30 p-5 space-y-4">
        {/* AWB Tracking input row */}
        <div>
          <h3 className="font-body text-sm font-bold text-cream flex items-center gap-2">
            <span>🚚</span> Courier Tracking (AWB)
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <input
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="e.g. India Post / Delhivery tracking number"
              className="input flex-1 min-w-[240px] text-xs rounded-lg"
            />
            <button
              type="button"
              disabled={trackingSaving || trackingNumber.trim() === (order.trackingNumber ?? "")}
              onClick={saveTracking}
              className="rounded-lg bg-ember px-4 py-2 text-xs font-semibold text-cream hover:brightness-110 disabled:opacity-40 shadow-sm"
            >
              {trackingSaving ? "Saving…" : trackingSaved ? "✓ Saved" : "Save Tracking"}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-ash/70">
            Saving tracking updates the customer notification template with the direct India Post tracking link.
          </p>
        </div>

        {/* COD Balance Due Info (If COD) */}
        {cod && (
          <div className="rounded-lg border border-brass/40 bg-brass/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-brass">
                COD Balance to Collect: {formatPrice(codBalanceDue, order.currency)}
              </p>
              <p className="text-xs text-cream/90 mt-0.5">
                Advance paid: {formatPrice(codAdvance, order.currency)}. The courier will collect the remaining balance at door delivery.
              </p>
            </div>
            {status !== "paid" && (
              <button
                type="button"
                disabled={busy}
                onClick={markPaid}
                className="rounded-lg bg-brass px-3.5 py-1.5 text-xs font-bold text-cream hover:brightness-110 disabled:opacity-50"
              >
                {busy ? "Saving…" : "✓ Balance Received (Mark Paid)"}
              </button>
            )}
          </div>
        )}

        {/* WhatsApp Notification Center */}
        <div className="border-t border-line/30 pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-cream">
              WhatsApp Message Preview
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyTemplate("payment")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                  currentStep === "payment"
                    ? "bg-ember text-cream font-bold"
                    : "bg-night/40 text-ash/80 hover:text-cream"
                }`}
              >
                1. Payment Received
              </button>
              <button
                type="button"
                onClick={() => applyTemplate("shipped")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                  currentStep === "shipped"
                    ? "bg-ember text-cream font-bold"
                    : "bg-night/40 text-ash/80 hover:text-cream"
                }`}
              >
                2. Dispatched
              </button>
              {cod && (
                <button
                  type="button"
                  onClick={() => applyTemplate("cod_balance")}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                    currentStep === "cod_balance"
                      ? "bg-ember text-cream font-bold"
                      : "bg-night/40 text-ash/80 hover:text-cream"
                  }`}
                >
                  3. COD Balance
                </button>
              )}
            </div>
          </div>

          {/* Message Preview in clean chat bubble style */}
          <div className="rounded-lg bg-night/70 border border-line/40 p-4">
            <p className="text-xs text-cream/90 whitespace-pre-line leading-relaxed font-body">
              {message}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <a
              href={whatsAppLink(order.customer.phone, message)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500 hover:text-white transition-all shadow-sm"
            >
              <span>💬</span> Send WhatsApp Message
            </a>

            <button
              type="button"
              onClick={() => setShowMessage((v) => !v)}
              className="text-xs text-ash/80 hover:text-cream underline"
            >
              {showMessage ? "Hide Editor ▲" : "Edit Message Text ▼"}
            </button>
          </div>

          {/* Optional Message Editor */}
          {showMessage && (
            <div className="pt-2">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                className="input resize-y text-xs leading-relaxed rounded-lg"
              />
              <button
                type="button"
                onClick={() => applyTemplate(currentStep)}
                className="mt-1 text-[11px] text-ash/70 hover:text-cream underline"
              >
                Reset to default template
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-ember/40 bg-ember/10 px-3.5 py-2 text-xs text-ember font-body">
          {error}
        </p>
      )}
    </div>
  );
}

function RefRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-night/50 px-3 py-2 border border-line/30">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] text-ash/70 font-medium">{label}</p>
        <p className="select-all break-all font-mono text-xs text-cream mt-0.5">{value}</p>
      </div>
      <button
        type="button"
        onClick={onCopy}
        className="flex-shrink-0 text-xs font-semibold text-brass hover:underline"
      >
        {copied ? "✓ Copied" : "Copy"}
      </button>
    </div>
  );
}
