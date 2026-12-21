import React from "react";
import { Order } from "@/lib/types";
import { isCodOrder, getDeliveryFee, getCodAdvance } from "@/lib/format";

export type ShippingLabelData = {
  id: string;
  orderNumber?: string;
  paymentType: "COD" | "PREPAID";
  amount?: string;
  customerName: string;
  address: string;
  city?: string;
  state?: string;
  pincode: string;
  mobileNumber: string;
  altMobileNumber?: string;
  senderName?: string;
  senderMobile?: string;
  senderWhatsapp?: string;
  senderAddress?: string;
  itemsSummary?: string;
};

export const DEFAULT_SENDER = {
  name: "FROM : JIVA READYMADE",
  calling: "CALLING NUM : 9724741872",
  whatsapp: "WHATSAPP NUM : 73838 91053",
  address: "DR. POLAN SCHOOL, NAJAMPURA\n389230 / LUNAWADA / MAHISAGAR / GUJARAT",
  mobile: "CALLING NUM : 9724741872",
};

/**
 * Converts an Order object from the store into a ShippingLabelData object.
 */
export function orderToLabelData(
  order: Order,
  customSender?: {
    name?: string;
    mobile?: string;
    whatsapp?: string;
    address?: string;
  }
): ShippingLabelData {
  const isCod = isCodOrder(order);
  const totalQty = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const codSubtotal = order.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const codDelivery = getDeliveryFee(totalQty);
  const codAdvance = getCodAdvance(totalQty);
  const codBalanceDue = Math.max(0, codSubtotal + codDelivery - codAdvance);

  let amountText = "";
  if (isCod) {
    amountText = `₹ ${codBalanceDue || order.amount}`;
  } else {
    amountText = "PREPAID";
  }

  const itemsText = order.items
    .map((i) => `${i.name} x${i.quantity}${i.size ? ` (${i.size})` : ""}`)
    .join(", ");

  return {
    id: order.id,
    orderNumber: order.id.slice(0, 8).toUpperCase(),
    paymentType: isCod ? "COD" : "PREPAID",
    amount: amountText,
    customerName: order.customer.name || "",
    address: order.customer.address || "",
    city: order.customer.city || "",
    state: order.customer.state || "",
    pincode: order.customer.pincode || "",
    mobileNumber: order.customer.phone || "",
    senderName: customSender?.name || DEFAULT_SENDER.name,
    senderMobile: customSender?.mobile || DEFAULT_SENDER.calling,
    senderWhatsapp: customSender?.whatsapp || DEFAULT_SENDER.whatsapp,
    senderAddress: customSender?.address || DEFAULT_SENDER.address,
    itemsSummary: itemsText,
  };
}

interface ShippingLabelProps {
  data: ShippingLabelData;
  sizeVariant?: "standard" | "compact"; // standard = 4x6" / A4; compact = 3" (80mm) Mobile Bluetooth
  className?: string;
}

/**
 * ShippingLabel component:
 * Accurately replicates the physical parcel slip format:
 * - Top Row: CASH ON DELIVERY / PREPAID + bordered Amount box
 * - Second Row: TO , + bordered Customer Address box
 * - Third Row: PINCODE + bordered Pincode box
 * - Fourth Row: MOBILE NUMBER + bordered Mobile Number box
 * - Footer: Centered sender details
 * 
 * Mobile & Thermal Printer Optimized:
 * - Fluid percentage widths for label columns so it adapts to 58mm, 80mm, 100mm thermal rolls or A4 paper.
 * - Crisp black borders (#000000) and pure white background.
 */
export default function ShippingLabel({
  data,
  sizeVariant = "standard",
  className = "",
}: ShippingLabelProps) {
  const fullAddressLines = [
    data.address,
    [data.city, data.state].filter(Boolean).join(", "),
  ].filter(Boolean);

  const isCod = data.paymentType === "COD";
  const isCompact = sizeVariant === "compact";

  return (
    <div
      className={`shipping-label-card bg-white text-black font-sans box-border select-text relative border-[2.5px] border-black print:border-[2.5px] print:border-black print:w-full print:max-w-none ${className}`}
      style={{
        width: "100%",
        maxWidth: isCompact ? "340px" : "420px",
        minHeight: isCompact ? "460px" : "550px",
        padding: isCompact ? "16px 14px" : "22px 18px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        color: "#000000",
        backgroundColor: "#ffffff",
        margin: "0 auto",
      }}
    >
      <div className="space-y-3.5 sm:space-y-4 w-full">
        {/* ROW 1: Payment Type (CASH ON DELIVERY / PREPAID) + Amount Box */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="w-[44%] flex flex-col justify-center">
            {isCod ? (
              <div className="text-[17px] sm:text-[21px] font-[900] leading-[1.1] uppercase tracking-tight text-black">
                CASH ON<br />DELIVERY
              </div>
            ) : (
              <div className="text-[17px] sm:text-[21px] font-[900] leading-[1.1] uppercase tracking-tight text-black">
                PREPAID<br />PARCEL
              </div>
            )}
          </div>
          <div className="w-[56%] border-[2.5px] border-black min-h-[48px] sm:h-[56px] flex items-center justify-center px-2 py-1 bg-white text-center">
            <span className="text-[18px] sm:text-[23px] font-[900] text-black tracking-tight break-words">
              {isCod ? (data.amount || "C.O.D.") : "PREPAID"}
            </span>
          </div>
        </div>

        {/* ROW 2: TO , + Recipient Name & Address Box */}
        <div className="flex items-start justify-between gap-2.5 sm:gap-3 pt-0.5">
          <div className="w-[44%] pt-1">
            <span className="text-[22px] sm:text-[26px] font-[900] uppercase tracking-tight text-black">
              TO ,
            </span>
          </div>
          <div className="w-[56%] border-[2.5px] border-black min-h-[100px] sm:min-h-[110px] p-2 sm:p-2.5 flex flex-col justify-between bg-white">
            <div>
              <p className="text-[15px] sm:text-[17px] font-[900] uppercase text-black leading-snug break-words">
                {data.customerName || "—"}
              </p>
              <div className="mt-1 text-[12px] sm:text-[13.5px] font-[700] text-black uppercase leading-tight space-y-0.5 break-words">
                {fullAddressLines.length > 0 ? (
                  fullAddressLines.map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))
                ) : (
                  <p className="text-gray-500 italic">No address provided</p>
                )}
              </div>
            </div>
            {data.itemsSummary && (
              <div className="mt-2 pt-1 border-t border-gray-300 text-[10px] sm:text-[11px] font-semibold text-gray-700 truncate">
                Items: {data.itemsSummary}
              </div>
            )}
          </div>
        </div>

        {/* ROW 3: PINCODE + Pincode Box */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3 pt-0.5">
          <div className="w-[44%]">
            <span className="text-[17px] sm:text-[21px] font-[900] uppercase tracking-tight text-black">
              PINCODE
            </span>
          </div>
          <div className="w-[56%] border-[2.5px] border-black h-[48px] sm:h-[54px] flex items-center justify-center px-2 bg-white">
            <span className="text-[20px] sm:text-[25px] font-[900] text-black tracking-wider">
              {data.pincode || "—"}
            </span>
          </div>
        </div>

        {/* ROW 4: MOBILE NUMBER + Mobile Number Box */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3 pt-0.5">
          <div className="w-[44%]">
            <span className="text-[17px] sm:text-[21px] font-[900] leading-[1.1] uppercase tracking-tight text-black block">
              MOBILE<br />NUMBER
            </span>
          </div>
          <div className="w-[56%] border-[2.5px] border-black min-h-[48px] sm:min-h-[54px] flex flex-col items-center justify-center px-2 py-1 bg-white">
            <span className="text-[16px] sm:text-[19px] font-[900] text-black tracking-wide break-all text-center">
              {data.mobileNumber || "—"}
            </span>
            {data.altMobileNumber && (
              <span className="text-[11px] sm:text-[12.5px] font-[800] text-black tracking-wide">
                Alt: {data.altMobileNumber}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* FOOTER: SENDER DETAILS (LEFT) & LOGO (RIGHT) */}
      <div className="mt-5 sm:mt-6 pt-3 sm:pt-3.5 border-t-2 border-black/20 w-full flex items-center justify-between gap-3">
        <div className="text-left space-y-0.5 sm:space-y-1 flex-1 min-w-0">
          <p className="text-[12px] sm:text-[14px] font-[900] uppercase text-black tracking-wide leading-tight">
            {data.senderName || DEFAULT_SENDER.name}
          </p>
          <p className="text-[11px] sm:text-[13px] font-[900] uppercase text-black tracking-wide leading-tight">
            {data.senderMobile || DEFAULT_SENDER.calling}
          </p>
          <p className="text-[11px] sm:text-[13px] font-[900] uppercase text-black tracking-wide leading-tight">
            {data.senderWhatsapp || DEFAULT_SENDER.whatsapp}
          </p>
          <p className="text-[10px] sm:text-[11.5px] font-[800] uppercase text-black tracking-normal leading-tight whitespace-pre-line">
            {data.senderAddress || DEFAULT_SENDER.address}
          </p>
          {data.orderNumber && (
            <p className="pt-0.5 text-[9px] sm:text-[10px] font-mono text-gray-500">
              Order #{data.orderNumber}
            </p>
          )}
        </div>
        <div className="shrink-0 flex items-center justify-center">
          <img
            src="/logo.png"
            alt="Jiva Readymade"
            className="h-14 w-14 sm:h-16 sm:w-16 object-contain rounded-md border border-black/20 bg-white"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Utility to generate a high-resolution PNG image from a ShippingLabelData object
 * for direct printing from mobile Bluetooth thermal printers (RawBT, Gprinter, Bluetooth Print).
 */
export function generateShippingLabelCanvas(
  data: ShippingLabelData,
  canvas: HTMLCanvasElement,
  scale = 2
): void {
  const width = 420 * scale;
  const height = 600 * scale;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Outer Border
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 5 * scale;
  ctx.strokeRect(10 * scale, 10 * scale, width - 20 * scale, height - 20 * scale);

  const padLeft = 24 * scale;
  const col1W = 160 * scale;
  const col2X = padLeft + col1W + 10 * scale;
  const col2W = width - col2X - 24 * scale;

  ctx.fillStyle = "#000000";

  // 1. Payment Type & Amount
  let y = 35 * scale;
  ctx.font = `900 ${18 * scale}px sans-serif`;
  if (data.paymentType === "COD") {
    ctx.fillText("CASH ON", padLeft, y + 20 * scale);
    ctx.fillText("DELIVERY", padLeft, y + 42 * scale);
  } else {
    ctx.fillText("PREPAID", padLeft, y + 20 * scale);
    ctx.fillText("PARCEL", padLeft, y + 42 * scale);
  }

  // Amount Box
  const box1H = 54 * scale;
  ctx.lineWidth = 3.5 * scale;
  ctx.strokeRect(col2X, y, col2W, box1H);
  ctx.font = `900 ${22 * scale}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(data.paymentType === "COD" ? (data.amount || "C.O.D.") : "PREPAID", col2X + col2W / 2, y + 36 * scale);
  ctx.textAlign = "left";

  // 2. TO , & Address
  y += box1H + 16 * scale;
  ctx.font = `900 ${24 * scale}px sans-serif`;
  ctx.fillText("TO ,", padLeft, y + 28 * scale);

  const box2H = 120 * scale;
  ctx.strokeRect(col2X, y, col2W, box2H);

  // Name
  ctx.font = `900 ${17 * scale}px sans-serif`;
  ctx.fillText((data.customerName || "—").toUpperCase(), col2X + 10 * scale, y + 26 * scale);

  // Address lines (wrapped)
  ctx.font = `700 ${13 * scale}px sans-serif`;
  const addrText = `${data.address}${data.city ? `, ${data.city}` : ""}${data.state ? `, ${data.state}` : ""}`.toUpperCase();
  const words = addrText.split(" ");
  let line = "";
  let lineY = y + 48 * scale;
  const maxLineW = col2W - 20 * scale;

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxLineW && n > 0) {
      ctx.fillText(line, col2X + 10 * scale, lineY);
      line = words[n] + " ";
      lineY += 17 * scale;
      if (lineY > y + box2H - 10 * scale) break;
    } else {
      line = testLine;
    }
  }
  if (lineY <= y + box2H - 10 * scale) {
    ctx.fillText(line, col2X + 10 * scale, lineY);
  }

  // 3. PINCODE
  y += box2H + 16 * scale;
  ctx.font = `900 ${18 * scale}px sans-serif`;
  ctx.fillText("PINCODE", padLeft, y + 34 * scale);

  const box3H = 50 * scale;
  ctx.strokeRect(col2X, y, col2W, box3H);
  ctx.font = `900 ${24 * scale}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(data.pincode || "—", col2X + col2W / 2, y + 35 * scale);
  ctx.textAlign = "left";

  // 4. MOBILE NUMBER
  y += box3H + 16 * scale;
  ctx.font = `900 ${18 * scale}px sans-serif`;
  ctx.fillText("MOBILE", padLeft, y + 20 * scale);
  ctx.fillText("NUMBER", padLeft, y + 42 * scale);

  const box4H = 50 * scale;
  ctx.strokeRect(col2X, y, col2W, box4H);
  ctx.font = `900 ${19 * scale}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(data.mobileNumber || "—", col2X + col2W / 2, y + 34 * scale);
  ctx.textAlign = "left";

  // Divider
  y += box4H + 18 * scale;
  ctx.lineWidth = 1.5 * scale;
  ctx.strokeStyle = "#cccccc";
  ctx.beginPath();
  ctx.moveTo(24 * scale, y);
  ctx.lineTo(width - 24 * scale, y);
  ctx.stroke();
  ctx.strokeStyle = "#000000";

  // Footer: FROM SENDER (LEFT)
  ctx.textAlign = "left";
  y += 18 * scale;
  ctx.font = `900 ${13 * scale}px sans-serif`;
  ctx.fillText(data.senderName || DEFAULT_SENDER.name, padLeft, y);

  y += 16 * scale;
  ctx.font = `900 ${11.5 * scale}px sans-serif`;
  ctx.fillText(data.senderMobile || DEFAULT_SENDER.calling, padLeft, y);

  y += 15 * scale;
  ctx.font = `900 ${11.5 * scale}px sans-serif`;
  ctx.fillText(data.senderWhatsapp || DEFAULT_SENDER.whatsapp, padLeft, y);

  y += 15 * scale;
  ctx.font = `800 ${10.5 * scale}px sans-serif`;
  (data.senderAddress || DEFAULT_SENDER.address).split("\n").forEach((line, i) => {
    if (i > 0) y += 13 * scale;
    ctx.fillText(line, padLeft, y);
  });

  if (data.orderNumber) {
    ctx.font = `600 ${9.5 * scale}px monospace`;
    ctx.fillStyle = "#666666";
    ctx.fillText(`Order #${data.orderNumber}`, padLeft, y + 14 * scale);
    ctx.fillStyle = "#000000";
  }

  // Draw Logo on the Right side of Canvas
  const logoSize = 60 * scale;
  const logoX = width - padLeft - logoSize;
  const logoY = y - 56 * scale;

  try {
    const img = document.querySelector(`img[src="/logo.png"]`) as HTMLImageElement | null;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, logoX, logoY, logoSize, logoSize);
    } else {
      ctx.lineWidth = 1 * scale;
      ctx.strokeRect(logoX, logoY, logoSize, logoSize);
      ctx.textAlign = "center";
      ctx.font = `900 ${13 * scale}px sans-serif`;
      ctx.fillText("JIVA", logoX + logoSize / 2, logoY + 24 * scale);
      ctx.font = `800 ${8.5 * scale}px sans-serif`;
      ctx.fillText("READYMADE", logoX + logoSize / 2, logoY + 40 * scale);
    }
  } catch {
    // fallback
  }
}
