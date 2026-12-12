import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

export const cycles = 12;
export const receiptName = "folio_razorpay";

export function upiOffer() {
  const plan = process.env.RAZORPAY_PLAN_ID;
  const amount = Number(process.env.RAZORPAY_AMOUNT_PAISE);
  if (
    !process.env.APP_URL ||
    !process.env.RAZORPAY_BASIC_AUTH ||
    !plan ||
    !/^plan_[a-zA-Z0-9]+$/.test(plan) ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    return null;
  return { plan, amount };
}

async function razorpay(path: string, body?: object) {
  const auth = process.env.RAZORPAY_BASIC_AUTH;
  if (!auth) throw new Error("Razorpay unavailable");
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Basic " + auth,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Razorpay request failed");
  return response.json();
}

const digest = (nonce: string) =>
  createHash("sha256").update(nonce).digest("hex");

function checkoutUrl(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    ![
      "rzp.io",
      "rzp.io.in",
      "razorpay.com",
      "pages.razorpay.com",
      "checkout.razorpay.com",
    ].includes(url.hostname)
  ) {
    throw new Error("Unexpected checkout host");
  }
  return url.href;
}

// A subscription ID can appear in the checkout UI. Require possession of
// the original browser nonce as well, and check status directly with Razorpay.
export async function razorpayStatus() {
  const offer = upiOffer();
  const receipt = cookies().get(receiptName)?.value;
  const match = receipt?.match(/^(sub_[a-zA-Z0-9]+)\.([a-f0-9]{64})$/);
  if (!offer || !match) return null;
  const sub = await razorpay("subscriptions/" + match[1]);
  if (
    sub.id !== match[1] ||
    sub.plan_id !== offer.plan ||
    sub.notes?.folio !== digest(match[2]!) ||
    sub.quantity !== 1
  )
    return null;
  const now = Date.now() / 1000;
  if (
    sub.status === "active" &&
    sub.paid_count > 0 &&
    sub.current_start > 0 &&
    sub.current_start <= now &&
    sub.current_end > now
  )
    return { pro: true };
  if (sub.status === "created" && sub.expire_by > now)
    return { pro: false, resume: checkoutUrl(sub.short_url) };
  if (
    ["authenticated", "active", "pending", "halted", "paused"].includes(
      sub.status,
    )
  )
    return { pro: false, pending: true };
  return null;
}

export async function startUpi(
  offer: NonNullable<ReturnType<typeof upiOffer>>,
) {
  const plan = await razorpay("plans/" + offer.plan);
  if (
    plan.id !== offer.plan ||
    plan.period !== "monthly" ||
    plan.interval !== 1 ||
    plan.item?.currency !== "INR" ||
    plan.item.amount !== offer.amount
  )
    return null;
  const nonce = randomBytes(32).toString("hex");
  const sub = await razorpay("subscriptions", {
    plan_id: offer.plan,
    total_count: cycles,
    quantity: 1,
    customer_notify: 1,
    expire_by: Math.floor(Date.now() / 1000) + 1800,
    notes: { folio: digest(nonce) },
  });
  if (!/^sub_[a-zA-Z0-9]+$/.test(sub.id) || sub.plan_id !== offer.plan)
    throw new Error("Unexpected subscription");
  return { url: checkoutUrl(sub.short_url), receipt: sub.id + "." + nonce };
}
