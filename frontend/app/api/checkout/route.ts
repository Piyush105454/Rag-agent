import { NextResponse } from "next/server";
import { stripe, hasPro } from "../billing";

export async function POST(request: Request) {
  const {
    STRIPE_PRICE_ID: price,
    APP_URL: origin,
    STRIPE_SECRET_KEY: key,
  } = process.env;
  if (!price || !origin || !key)
    return new Response("Billing is not configured.", { status: 503 });
  if (request.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  try {
    if (await hasPro()) return NextResponse.redirect(origin + "/chat", 303);
    const plan = await stripe("prices/" + encodeURIComponent(price));
    if (
      plan.unit_amount !== 1900 ||
      plan.currency !== "usd" ||
      plan.recurring?.interval !== "month" ||
      plan.recurring.interval_count !== 1
    ) {
      return new Response(
        "The Stripe price does not match the advertised plan.",
        { status: 409 },
      );
    }
    const session = await stripe(
      "checkout/sessions",
      new URLSearchParams({
        mode: "subscription",
        "line_items[0][price]": price,
        "line_items[0][quantity]": "1",
        success_url: origin + "/chat",
        cancel_url: origin + "/chat?view=upgrade",
      }),
    );
    const response = NextResponse.redirect(session.url, 303);
    response.cookies.set("folio_receipt", session.id, {
      path: "/",
      httpOnly: true,
      secure: origin.startsWith("https://"),
      sameSite: "lax",
      maxAge: 31536000,
    });
    return response;
  } catch {
    return new Response("Checkout is temporarily unavailable.", {
      status: 503,
    });
  }
}
