"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";

type Payment = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};
type Order = { order_id: string; amount: number; currency: string };
type Checkout = new (
  options: Order & {
    key: string;
    name: string;
    description: string;
    handler: (payment: Payment) => void;
    modal: { ondismiss: () => void };
    retry: { enabled: boolean };
    theme: { color: string };
  },
) => {
  open: () => void;
  on: (
    event: "payment.failed",
    callback: (event: { error?: { description?: string } }) => void,
  ) => void;
};

declare global {
  interface Window {
    Razorpay?: Checkout;
  }
}

async function loadCheckout() {
  if (!window.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(
          new Error(
            "Could not load Razorpay. Check your connection and try again.",
          ),
        );
      };
      document.head.appendChild(script);
    });
  }
  if (!window.Razorpay) throw new Error("Razorpay Checkout is unavailable.");
  return window.Razorpay;
}

async function post(path: string, data: object) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new Error(result?.error || "Payment service unavailable.");
  return result;
}

export default function CheckoutButton({
  amount,
  price,
  keyId,
  onPaid,
}: {
  onPaid?: () => void;
  amount: number;
  price: string;
  keyId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<Payment | null>(null);
  const [paid, setPaid] = useState(false);

  async function verify(payment: Payment) {
    setPending(payment);
    setBusy(true);
    setMessage("Verifying your payment…");
    try {
      const result = await post("/api/verify-payment", payment);
      if (result.success === true) {
        setPaid(true);
        onPaid?.();
        setPending(null);
        setMessage(
          "Payment verified. Pro is active in this browser for 30 days.",
        );
      } else {
        setMessage(
          "Waiting for payment capture. Check again in a moment without paying again.",
        );
      }
    } catch (error) {
      setMessage(
        (error instanceof Error ? error.message : "Verification failed.") +
          " Do not pay again. Retry verification or contact support with " +
          payment.razorpay_payment_id +
          ".",
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkout() {
    if (busy) return;
    if (pending) return verify(pending);
    setBusy(true);
    setMessage("Opening secure checkout…");
    try {
      const order: Order = await post("/api/create-order", {
        amount,
        currency: "INR",
      });
      const Razorpay = await loadCheckout();
      let finished = false;
      const modal = new Razorpay({
        key: keyId,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: "Folio",
        description: "Pro · 30 days, one-time payment",
        retry: { enabled: false },
        theme: { color: "#5742e8" },
        handler: ({
          razorpay_payment_id,
          razorpay_order_id,
          razorpay_signature,
        }) => {
          finished = true;
          void verify({
            razorpay_payment_id,
            razorpay_order_id,
            razorpay_signature,
          });
        },
        modal: {
          ondismiss: () => {
            if (finished) return;
            setBusy(false);
            setMessage("Checkout cancelled.");
          },
        },
      });
      modal.on("payment.failed", ({ error }) => {
        if (finished) return;
        finished = true;
        setBusy(false);
        setMessage(error?.description || "Payment failed. Please try again.");
      });
      setMessage("");
      modal.open();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not open checkout.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="standard-payment">
      {keyId.startsWith("rzp_test_") && (
        <div className="test-label">Test checkout · No real charges</div>
      )}
      {paid ? (
        <a className="action" href="/chat">
          Open Pro workspace
        </a>
      ) : (
        <button
          type="button"
          disabled={busy}
          className="action"
          onClick={checkout}
        >
          <CreditCard size={17} />
          {busy
            ? "Please wait…"
            : pending
              ? "Retry verification"
              : "Pay " + price + " with Razorpay"}
        </button>
      )}
      <div>One payment for 30 days. No automatic renewal.</div>
      <div role="status">{message}</div>
    </div>
  );
}
