import Image from "next/image";
import {
  ArrowRight,
  Sparkles,
  ArrowUpRight,
  ArrowDown,
  Check,
  Plus,
  FileText,
  Presentation,
  FileType2,
  FileCode2,
  Network,
} from "lucide-react";
import { Brand } from "./brand";
import { Navigation, Technology } from "./product";
import { cycles, upiOffer } from "./api/razorpay";
import { standardOffer } from "./api/standard";
import CheckoutButton from "./checkout-button";
import UpiButton from "./upi-button";
import Demo from "./demo";
import "./landing.css";

export const dynamic = "force-dynamic";

export default function Home() {
  const upi = upiOffer();
  const standard = standardOffer();
  const offer = standard || upi;
  const billing = !!(
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_PRICE_ID &&
    process.env.APP_URL
  );
  const inrPrice =
    offer &&
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: offer.amount % 100 ? 2 : 0,
    }).format(offer.amount / 100);
  const rupeesOnly = inrPrice && !billing;
  return (
    <main className="folio">
      <Navigation />
      <section className="hero shell">
        <div className="pitch">
          <span className="eyebrow">Report reviews for teams</span>
          <h1>
            Spot changes.
            <br />
            <em>Act on them.</em>
          </h1>
          <p>
            Check reports against agreements, catch missed targets and assign
            follow-ups with the exact clause and row attached.
          </p>
          <div className="actions">
            <a className="action primary" href="/chat?upload=1">
              Upload a document <ArrowRight size={18} />
            </a>
            <a className="action light" href="#demo">
              Try the demo <ArrowDown size={16} />
            </a>
          </div>
          <div className="free-note">
            Free to start <span /> No credit card required
          </div>
        </div>
        <a
          className="hero-visual"
          href="#demo"
          aria-label="Explore the customer survey demo"
        >
          <Image
            src="/folio-search.webp"
            alt=""
            width={1024}
            height={1024}
            priority
            unoptimized
          />
          <div className="answer-card">
            <span>
              <Sparkles size={15} /> Source found <ArrowUpRight size={15} />
            </span>
            <strong>
              18 min <span>median response time</span>
            </strong>
            <div>
              <FileText size={15} /> Customer survey.pdf <b>p. 24</b>
            </div>
          </div>
        </a>
      </section>
      <div className="formats">
        <div className="shell">
          <span>Works with</span>
          <b>
            <FileText />
            PDF
          </b>
          <b>
            <Presentation />
            PowerPoint
          </b>
          <b>
            <FileCode2 />
            Excel & CSV
          </b>
          <b>
            <FileType2 />
            Word
          </b>
          <b>
            <Network />
            MCP
          </b>
        </div>
      </div>
      <section className="pilot-strip shell">
        <div>
          <span className="eyebrow">Team workflow · Sample reports</span>
          <h2>Find the delivery drop.</h2>
          <p>
            Three months missed the 95% delivery target. Choose Add sample
            reports to check the agreement, see which rows changed and assign a
            carrier review.
          </p>
          <a className="action primary" href="/chat?view=insights">
            Try report insights <ArrowRight size={17} />
          </a>
        </div>
        <div className="pilot-data">
          <span>On-time delivery</span>
          <b>96% → 86%</b>
          <div className="pilot-bars">
            {[96, 95, 97, 94, 90, 86].map((n, i) => (
              <div
                key={i}
                style={{
                  height: n + "%",
                  background: n < 95 ? "#cf4365" : "#6650e7",
                }}
              >
                <span>{n}%</span>
                <small>{["Jan", "Feb", "Mar", "Apr", "May", "Jun"][i]}</small>
              </div>
            ))}
          </div>
          <a href="/sample-operations.csv" download>
            Download sample data ↓
          </a>
        </div>
      </section>
      <Demo />
      <Technology />
      <section className="shell plans" id="pricing">
        <span className="eyebrow">Pricing</span>
        <h2>Start free. Upgrade when you need it.</h2>
        <div className="columns">
          {["Free", "Pro"].map((name, i) => (
            <article key={name}>
              <h3>{name}</h3>
              <strong>
                {rupeesOnly ? (i ? inrPrice : "₹0") : i ? "$19" : "$0"}
              </strong>{" "}
              {i && rupeesOnly && !upi ? "/ 30 days" : "/ month"}
              {[
                "Document uploads and search",
                "Document previews and page citations",
                "Cross-file research and side-by-side comparison",
                "Report charts, targets and follow-ups",
                "Team libraries, MCP and API access",
                ...(i
                  ? [
                      "Batch uploads",
                      "Markdown chat exports",
                      "Evidence briefs with citations",
                    ]
                  : []),
              ].map((item) => (
                <p key={item}>
                  <Check size={17} />
                  {item}
                </p>
              ))}
              {!i ? (
                <a className="action ink" href="/chat?account=signup">
                  Start free
                </a>
              ) : billing ? (
                <form action="/api/checkout" method="post">
                  <button className="action">
                    Upgrade with Stripe <ArrowRight size={16} />
                  </button>
                </form>
              ) : offer ? null : (
                <button disabled className="action">
                  Checkout unavailable
                </button>
              )}
              {i === 1 && standard && inrPrice && (
                <CheckoutButton
                  amount={standard.amount}
                  keyId={standard.key}
                  price={inrPrice}
                />
              )}
              {i === 1 && upi && inrPrice && (
                <UpiButton
                  amount={upi.amount}
                  price={inrPrice}
                  cycles={cycles}
                />
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="shell answers" id="faq">
        <div>
          <span className="eyebrow">FAQ</span>
          <h2>Good to know.</h2>
        </div>
        <div>
          {[
            [
              "Can I use Folio without an AI key?",
              "Yes. Local search finds passages using words from your question. Research mode prioritizes different sources and shows whether all search terms matched. AI-generated answers require separate model and provider setup.",
            ],
            [
              "Can I search a single file?",
              "Yes. Select a file in the workspace and choose Search this file. Switch back to All files to search the full library.",
            ],
            [
              "What happens to uploaded files?",
              "The demo library is shared. Use sample files there. Create an account to keep uploads in a separate library. Folio stores extracted text and indexing data on the server.",
            ],
            [
              "Where are my saved passages?",
              "Signed-in users can reopen their evidence brief on another device. Guest notes last for this tab only. Save two passages to compare them, then use Pro to export a Markdown brief.",
            ],
            [
              "Does the one-time pass renew?",
              "No. The Razorpay pass lasts 30 days. Recurring plans are labelled separately when available. Test checkout access is tied to the same browser.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={19} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <div className="closing">
        <h2>Start with one file.</h2>
        <a className="action primary" href="/chat">
          Open workspace <ArrowRight size={17} />
        </a>
      </div>
      <footer className="shell">
        <Brand />
        <span>Report reviews for teams</span>
        <a href="#">Back to top ↑</a>
      </footer>
    </main>
  );
}
