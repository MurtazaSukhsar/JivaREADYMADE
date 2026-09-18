import { getAllOrders } from "@/lib/orders";
import { Order } from "@/lib/types";
import AdminNav from "@/components/AdminNav";
import AdminOrdersManager from "@/components/AdminOrdersManager";

// Always read the sheet fresh — a stale order list is worse than a slightly
// slower page when someone is packing parcels.
export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  let orders: Order[] = [];
  let error: string | null = null;

  try {
    orders = await getAllOrders();
  } catch (err) {
    error = err instanceof Error ? err.message : "Could not read the Orders sheet.";
  }

  // "created" is written the moment someone starts checkout, before any
  // payment — that's what makes an abandoned cart recoverable, but it also
  // means most "created" rows are just people who never paid. "failed" is a
  // payment that was attempted and didn't go through. Neither belongs in the
  // working list; only statuses where money has actually moved do.
  const visibleOrders = orders.filter(
    (o) => o.status === "paid" || o.status === "cod_pending" || o.status === "upi_pending"
  );

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
      <AdminNav />
      <AdminOrdersManager initialOrders={visibleOrders} serverError={error} />
    </section>
  );
}

