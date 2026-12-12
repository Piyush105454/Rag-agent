import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hasPro } from "../billing";
import {
  cookieOptions,
  gateway,
  gatewayError,
  invalidOrigin,
  orderCookie,
  receipt,
  standardOffer,
} from "../standard";

export async function POST(request: Request) {
  if (invalidOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    !Number.isSafeInteger(body?.amount) ||
    body.amount < 100 ||
    (body.currency !== undefined && body.currency !== "INR")
  )
    return Response.json(
      { error: "Enter at least 100 paise in INR." },
      { status: 400 },
    );

  const offer = standardOffer();
  if (!offer)
    return Response.json(
      { error: "Checkout is not configured." },
      { status: 503 },
    );
  if (body.amount !== offer.amount)
    return Response.json(
      { error: "The price changed. Refresh the page." },
      { status: 400 },
    );
  try {
    if (await hasPro())
      return Response.json(
        { error: "Pro is already active in this browser." },
        { status: 409 },
      );
    const order = await gateway().orders.create({
      amount: offer.amount,
      currency: offer.currency,
      receipt: "folio_" + randomUUID().replaceAll("-", ""),
    });
    if (
      !/^order_[a-zA-Z0-9]+$/.test(order.id) ||
      Number(order.amount) !== offer.amount ||
      order.currency !== offer.currency
    )
      throw new Error("Unexpected order details");
    const response = NextResponse.json({
      order_id: order.id,
      amount: offer.amount,
      currency: offer.currency,
    });
    const ttl = 3600;
    response.cookies.set(
      orderCookie,
      receipt(orderCookie, order.id, Math.floor(Date.now() / 1000) + ttl),
      cookieOptions(request, ttl),
    );
    return response;
  } catch (error) {
    return gatewayError(error);
  }
}
