import { passCookie, readReceipt } from "./standard";
import { razorpayStatus } from "./razorpay";
import { cookies } from "next/headers";

export async function stripe(path: string, form?: URLSearchParams) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Billing unavailable");
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: form ? "POST" : "GET",
    headers: { Authorization: "Bearer " + key },
    body: form,
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Stripe request failed");
  return res.json();
}

// A browser-scoped checkout receipt keeps the shared demo user out of billing.
export async function hasStripePro() {
  const id = cookies().get("folio_receipt")?.value;
  if (
    !id ||
    !/^cs_(live|test)_[a-zA-Z0-9]+$/.test(id) ||
    !process.env.STRIPE_PRICE_ID
  )
    return false;
  const session = await stripe(
    "checkout/sessions/" + id + "?expand[]=subscription",
  );
  return (
    session.status === "complete" &&
    session.payment_status === "paid" &&
    session.subscription?.status === "active" &&
    session.subscription.items.data.some(
      (item: { price: { id: string } }) =>
        item.price.id === process.env.STRIPE_PRICE_ID,
    )
  );
}

export async function hasPro() {
  if (readReceipt(passCookie)) return true;
  const razorpay = await razorpayStatus();
  if (razorpay?.pro) return true;
  return hasStripePro();
}
