import { NextResponse } from "next/server";
import {
  cookieOptions,
  gateway,
  gatewayError,
  invalidOrigin,
  orderCookie,
  passCookie,
  passSeconds,
  readReceipt,
  receipt,
  standardOffer,
  validSignature,
} from "../standard";

export async function POST(request: Request) {
  if (invalidOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const paymentId = body?.razorpay_payment_id;
  const signature = body?.razorpay_signature;
  if (
    typeof paymentId !== "string" ||
    !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
    typeof body?.razorpay_order_id !== "string" ||
    typeof signature !== "string"
  )
    return Response.json(
      { error: "Missing or invalid payment details." },
      { status: 400 },
    );

  const offer = standardOffer();
  if (!offer)
    return Response.json(
      { error: "Checkout is not configured." },
      { status: 503 },
    );
  const orderId = readReceipt(orderCookie);
  if (
    !orderId ||
    body.razorpay_order_id !== orderId ||
    !validSignature(orderId + "|" + paymentId, signature)
  )
    return Response.json(
      { error: "Invalid order or payment signature." },
      { status: 400 },
    );

  try {
    // A valid Checkout callback can arrive before automatic capture.
    const payment = await gateway().payments.fetch(paymentId);
    if (
      payment.id !== paymentId ||
      payment.order_id !== orderId ||
      Number(payment.amount) !== offer.amount ||
      payment.currency !== offer.currency ||
      Number(payment.amount_refunded) > 0
    )
      return Response.json(
        { error: "Payment does not match this order." },
        { status: 400 },
      );
    if (payment.status === "authorized")
      return Response.json({ success: false, pending: true }, { status: 202 });
    const now = Math.floor(Date.now() / 1000);
    const expiry = payment.created_at + passSeconds;
    if (
      payment.status !== "captured" ||
      !Number.isSafeInteger(expiry) ||
      expiry <= now ||
      payment.created_at > now + 60
    )
      return Response.json(
        { error: "No current captured payment found." },
        { status: 400 },
      );
    const response = NextResponse.json({ success: true });
    response.cookies.set(
      passCookie,
      receipt(passCookie, paymentId, expiry),
      cookieOptions(request, expiry - now),
    );
    response.cookies.delete(orderCookie);
    return response;
  } catch (error) {
    return gatewayError(error);
  }
}
