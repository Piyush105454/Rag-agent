"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";

export default function UpiButton({
  amount,
  price,
  cycles,
}: {
  amount: number;
  price: string;
  cycles: number;
}) {
  const [message, setMessage] = useState("");
  async function checkPayment() {
    setMessage("Checking payment…");
    try {
      const res = await fetch("/api/plan", { cache: "no-store" });
      if (res.ok && (await res.json()).pro) {
        if (location.pathname === "/chat") location.reload();
        else window.location.assign("/chat");
        return;
      }
      setMessage("Payment not confirmed yet. Wait a moment and check again.");
    } catch {
      setMessage("Couldn’t reach Folio. Check your connection and try again.");
    }
  }
  return (
    <div className="upi">
      <form action="/api/upi" method="post" target="_blank" rel="noopener">
        <input type="hidden" name="amount" value={amount} />
        <button className="action ink">
          UPI AutoPay · {price}/month <ArrowUpRight size={16} />
        </button>
      </form>
      <div>
        Up to {cycles} monthly payments. Choose UPI on Razorpay if available,
        approve the mandate, then return here.
      </div>
      <button type="button" onClick={checkPayment}>
        Check payment status
      </button>
      <div role="status">{message}</div>
    </div>
  );
}
