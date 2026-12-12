import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import Razorpay from "razorpay";

export const passSeconds = 30 * 86400;
export const orderCookie = "folio_checkout_order";
export const passCookie = "folio_checkout_pass";

export function standardOffer() {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const amount = Number(process.env.RAZORPAY_AMOUNT_PAISE);
  if (
    !key ||
    key !== process.env.RAZORPAY_KEY_ID ||
    !process.env.RAZORPAY_KEY_SECRET ||
    !Number.isSafeInteger(amount) ||
    amount < 100
  )
    return null;
  return { key, amount, currency: "INR" };
}

export function gateway() {
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

export function gatewayError(error: unknown) {
  const auth = (error as { statusCode?: number })?.statusCode === 401;
  return Response.json(
    {
      error: auth
        ? "Razorpay authentication failed."
        : "Could not reach Razorpay or process the request.",
    },
    { status: auth ? 401 : 500 },
  );
}

function sign(data: string) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new Error("Missing checkout secret");
  return createHmac("sha256", secret).update(data).digest("hex");
}

export function validSignature(data: string, signature: string) {
  return (
    /^[a-f0-9]{64}$/i.test(signature) &&
    timingSafeEqual(
      Buffer.from(sign(data), "hex"),
      Buffer.from(signature, "hex"),
    )
  );
}

// Keep the order created by this browser separate from the callback payload.
// Each signed receipt is valid only for its original purpose and expiry.
export function receipt(name: string, id: string, expiry: number) {
  return [id, expiry, sign(name + ":" + id + ":" + expiry)].join(".");
}

export function readReceipt(name: string) {
  const value = cookies().get(name)?.value;
  const parts = value?.split(".");
  if (!parts || parts.length !== 3 || !process.env.RAZORPAY_KEY_SECRET)
    return null;
  const [id, expiry, signature] = parts;
  if (
    !id ||
    !signature ||
    !expiry ||
    !(Number(expiry) > Date.now() / 1000) ||
    !validSignature(name + ":" + id + ":" + expiry, signature)
  )
    return null;
  return id;
}

export function cookieOptions(request: Request, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
    secure: new URL(process.env.APP_URL || request.url).protocol === "https:",
  };
}

export function invalidOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (process.env.APP_URL)
    return origin !== new URL(process.env.APP_URL).origin;
  const url = new URL(request.url);
  const host = request.headers.get("host") || url.host;
  return (
    origin !== url.protocol + "//" + host &&
    request.headers.get("sec-fetch-site") !== "same-origin"
  );
}
