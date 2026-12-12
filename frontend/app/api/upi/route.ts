import { passCookie, readReceipt } from "../standard";
import { NextResponse } from "next/server";
import { hasStripePro } from "../billing";
import { razorpayStatus, receiptName, startUpi, upiOffer } from "../razorpay";

export async function POST(request: Request) {
  const origin = process.env.APP_URL;
  const offer = upiOffer();
  if (!origin || !offer)
    return new Response("UPI is not configured.", { status: 503 });
  if (request.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  try {
    const amount = (await request.formData()).get("amount");
    if (amount !== String(offer.amount))
      return new Response("Price changed. Refresh the pricing page.", {
        status: 409,
      });
    const existing = await razorpayStatus();
    if (readReceipt(passCookie) || existing?.pro || (await hasStripePro()))
      return NextResponse.redirect(origin + "/chat", 303);
    if (existing?.pending)
      return new Response(
        "An existing subscription needs confirmation. Check Razorpay before retrying.",
        { status: 409 },
      );
    if (existing?.resume) return NextResponse.redirect(existing.resume, 303);
    const checkout = await startUpi(offer);
    if (!checkout)
      return new Response(
        "Razorpay plan does not match the monthly INR price.",
        { status: 409 },
      );
    const response = NextResponse.redirect(checkout.url, 303);
    response.cookies.set(receiptName, checkout.receipt, {
      path: "/",
      httpOnly: true,
      secure: origin.startsWith("https://"),
      sameSite: "lax",
      maxAge: 395 * 86400,
    });
    return response;
  } catch {
    return new Response("UPI checkout is temporarily unavailable.", {
      status: 503,
    });
  }
}
