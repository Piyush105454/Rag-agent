import { hasPro } from "../billing";
import { standardOffer } from "../standard";
import { upiOffer, cycles } from "../razorpay";
export const dynamic = "force-dynamic";
export async function GET() {
  const standard = standardOffer();
  const upi = upiOffer();
  return Response.json(
    {
      pro: await hasPro().catch(() => false),
      key: standard?.key,
      amount: standard?.amount ?? upi?.amount,
      upi: !!upi,
      cycles,
      stripe: !!(
        process.env.STRIPE_SECRET_KEY &&
        process.env.STRIPE_PRICE_ID &&
        process.env.APP_URL
      ),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
