// Run with node --test tests/billing.test.cjs from frontend.
const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const vm = require("node:vm");

function load(path, bindings) {
  const source = fs.readFileSync("app/api/" + path + ".ts", "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    Response,
    URLSearchParams,
    URL,
    AbortSignal,
    Buffer,
    ...bindings,
  });
  return exports;
}

test("Pro requires a paid session and an active matching subscription", async () => {
  const item = { price: { id: "price_example" } };
  const session = {
    status: "complete",
    payment_status: "paid",
    subscription: { status: "active", items: { data: [item] } },
  };
  let receipt;
  const { hasPro } = load("billing", {
    require: (name) =>
      name === "./standard"
        ? { readReceipt: () => null }
        : name === "./razorpay"
          ? { razorpayStatus: async () => null }
          : { cookies: () => ({ get: () => ({ value: receipt }) }) },
    process: {
      env: { STRIPE_PRICE_ID: item.price.id, STRIPE_SECRET_KEY: true },
    },
    fetch: async () => Response.json(session),
  });
  assert.equal(await hasPro(), false);
  receipt = "cs_test_example";
  assert.equal(await hasPro(), true);
  session.subscription.status = "canceled";
  assert.equal(await hasPro(), false);
  session.subscription.status = "active";
  session.payment_status = "unpaid";
  assert.equal(await hasPro(), false);
  session.payment_status = "paid";
  item.price.id = "price_other";
  assert.equal(await hasPro(), false);
});

test("checkout checks origin and advertised monthly USD price", async () => {
  const origin = "https://example.org";
  const price = {
    currency: "usd",
    unit_amount: 1901,
    recurring: { interval: "month", interval_count: 1 },
  };
  const billing = {
    hasPro: async () => false,
    stripe: async (path, form) => {
      if (path.startsWith("prices/")) return price;
      assert.equal(form.get("mode"), "subscription");
      assert.equal(form.get("line_items[0][price]"), "price_example");
      return { id: "cs_test_example", url: "https://checkout.stripe.com/" };
    },
  };
  const { POST } = load("checkout/route", {
    process: {
      env: {
        APP_URL: origin,
        STRIPE_PRICE_ID: "price_example",
        STRIPE_SECRET_KEY: true,
      },
    },
    require: (name) =>
      name === "../billing"
        ? billing
        : {
            NextResponse: {
              redirect: (url, status) => ({
                url,
                status,
                cookies: {
                  set: (key, id, options) => {
                    assert.equal(options.httpOnly, true);
                    assert.equal(options.secure, true);
                  },
                },
              }),
            },
          },
  });
  const request = { headers: new Headers() };
  assert.equal((await POST(request)).status, 403);
  request.headers.set("origin", origin);
  assert.equal((await POST(request)).status, 409);
  price.unit_amount = 1900;
  assert.equal((await POST(request)).status, 303);
});

function upiFixture() {
  const env = {
    APP_URL: "https://example.org",
    RAZORPAY_BASIC_AUTH: true,
    RAZORPAY_PLAN_ID: "plan_demo",
    RAZORPAY_AMOUNT_PAISE: "149900",
  };
  const plan = {
    id: env.RAZORPAY_PLAN_ID,
    item: { currency: "INR", amount: 149900 },
    period: "monthly",
    interval: 1,
  };
  const sub = {
    id: "sub_example",
    short_url: "https://rzp.io/i/example",
    status: "created",
  };
  let creates = 0;
  const jar = new Map();
  const headers = { cookies: () => ({ get: (name) => jar.get(name) }) };
  const razorpay = load("razorpay", {
    process: { env },
    require: (name) => (name === "next/headers" ? headers : require(name)),
    fetch: async (url, options) => {
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      if (url === "https://api.razorpay.com/v1/plans/plan_demo")
        return Response.json(plan);
      if (url === "https://api.razorpay.com/v1/subscriptions") {
        creates++;
        const body = JSON.parse(options.body);
        assert.equal(body.plan_id, plan.id);
        assert.equal(body.total_count, 12);
        Object.assign(sub, body);
      } else
        assert.equal(
          url,
          "https://api.razorpay.com/v1/subscriptions/sub_example",
        );
      return Response.json(sub);
    },
  });
  const billing = load("billing", {
    process: { env },
    require: (name) =>
      name === "./standard"
        ? { readReceipt: () => null }
        : name === "next/headers"
          ? headers
          : razorpay,
  });
  const next = {
    NextResponse: {
      redirect: (url, status) => ({
        url,
        status,
        cookies: {
          set: (key, value, opts) => {
            assert.equal(opts.httpOnly, true);
            assert.equal(opts.secure, true);
            jar.set(key, { value });
          },
        },
      }),
    },
  };
  const { POST } = load("upi/route", {
    process: { env },
    require: (name) =>
      ({
        "next/server": next,
        "../billing": billing,
        "../razorpay": razorpay,
        "../standard": { readReceipt: () => null },
      })[name],
  });
  const checkout = (amount = "149900", origin = env.APP_URL) =>
    POST(
      new Request(env.APP_URL + "/api/upi", {
        method: "POST",
        headers: { origin },
        body: new URLSearchParams({ amount }),
      }),
    );
  return {
    env,
    plan,
    sub,
    jar,
    checkout,
    creates: () => creates,
    hasPro: billing.hasPro,
  };
}

test("UPI checks configuration, origin, displayed price and Razorpay plan before creating a mandate", async () => {
  const f = upiFixture();
  assert.equal((await f.checkout("1")).status, 409);
  assert.equal(
    (await f.checkout("149900", "https://other.example")).status,
    403,
  );
  f.plan.item.currency = "USD";
  assert.equal((await f.checkout()).status, 409);
  f.plan.item.currency = "INR";
  f.plan.interval = 2;
  assert.equal((await f.checkout()).status, 409);
  f.plan.interval = 1;
  f.plan.item.amount++;
  assert.equal((await f.checkout()).status, 409);
  delete f.env.RAZORPAY_BASIC_AUTH;
  assert.equal((await f.checkout()).status, 503);
  assert.equal(f.creates(), 0);
});

test("UPI resumes an unpaid checkout and blocks repeat subscriptions during confirmation", async () => {
  const f = upiFixture();
  assert.equal((await f.checkout()).url, f.sub.short_url);
  assert.equal((await f.checkout()).url, f.sub.short_url);
  f.sub.status = "authenticated";
  assert.equal((await f.checkout()).status, 409);
  assert.equal(f.creates(), 1);
  assert.equal(await f.hasPro(), false);
});

test("UPI grants access only during a verified paid cycle in the original browser", async () => {
  const f = upiFixture();
  assert.equal((await f.checkout()).status, 303);
  const now = Math.floor(Date.now() / 1000);
  Object.assign(f.sub, {
    status: "active",
    paid_count: 1,
    current_start: now - 60,
    current_end: now + 3600,
  });
  assert.equal(await f.hasPro(), true);
  assert.equal((await f.checkout()).url, "https://example.org/chat");
  for (const [key, value] of Object.entries({
    paid_count: 0,
    status: "cancelled",
    plan_id: "plan_other",
    current_end: now - 1,
    current_start: now + 60,
  })) {
    const saved = f.sub[key];
    f.sub[key] = value;
    assert.equal(await f.hasPro(), false, key);
    f.sub[key] = saved;
  }
  f.jar.set("folio_razorpay", { value: f.sub.id + "." + "0".repeat(64) });
  assert.equal(await f.hasPro(), false);
});

test("UPI rejects unexpected payment hosts", async () => {
  const f = upiFixture();
  f.sub.short_url = "https://rzp.io.other.example/";
  assert.equal((await f.checkout()).status, 503);
  assert.equal(f.jar.size, 0);
});

function standardFixture() {
  const crypto = require("node:crypto");
  const secret = crypto.randomBytes(32).toString("hex");
  const env = {
    RAZORPAY_KEY_ID: "rzp_test_fixture",
    NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_fixture",
    RAZORPAY_KEY_SECRET: secret,
    RAZORPAY_AMOUNT_PAISE: "149900",
  };
  const order = { id: "order_demo", amount: 149900, currency: "INR" };
  const payment = {
    id: "pay_example",
    order_id: order.id,
    status: "captured",
    amount: order.amount,
    currency: "INR",
    amount_refunded: 0,
    created_at: Math.floor(Date.now() / 1000),
  };
  const jar = new Map();
  const headers = { cookies: () => ({ get: (key) => jar.get(key) }) };
  const next = {
    NextResponse: {
      json: (data) => {
        const response = Response.json(data);
        response.cookies = {
          set: (key, value, options) => {
            assert.equal(options.httpOnly, true);
            assert.equal(options.secure, true);
            jar.set(key, { value });
          },
          delete: (key) => jar.delete(key),
        };
        return response;
      },
    },
  };
  const calls = { orders: 0, payments: 0 };
  const sdk = {
    orders: {
      create: async (args) => {
        calls.orders++;
        assert.equal(args.amount, order.amount);
        assert.equal(args.currency, "INR");
        assert.match(args.receipt, /^folio_[a-f0-9]{32}$/);
        return order;
      },
    },
    payments: {
      fetch: async (id) => {
        calls.payments++;
        assert.equal(id, payment.id);
        return payment;
      },
    },
  };
  class Razorpay {
    constructor(options) {
      assert.equal(options.key_id, env.RAZORPAY_KEY_ID);
      assert.equal(options.key_secret, secret);
      return sdk;
    }
  }
  const imports = {
    "node:crypto": crypto,
    "next/headers": headers,
    "next/server": next,
    razorpay: { default: Razorpay },
    "./razorpay": { razorpayStatus: async () => null },
  };
  const bindings = { process: { env }, require: (name) => imports[name] };
  const standard = load("standard", bindings);
  imports["./standard"] = imports["../standard"] = standard;
  const billing = load("billing", bindings);
  imports["../billing"] = billing;
  const create = load("create-order/route", bindings).POST;
  const verify = load("verify-payment/route", bindings).POST;
  const payload = {
    razorpay_payment_id: payment.id,
    razorpay_order_id: order.id,
    razorpay_signature: crypto
      .createHmac("sha256", secret)
      .update(order.id + "|" + payment.id)
      .digest("hex"),
  };
  function post(handler, body, origin = "https://example.org") {
    return handler(
      new Request("https://example.org/api", {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }
  return {
    env,
    jar,
    payment,
    calls,
    sdk,
    standard,
    payload,
    hasPro: billing.hasPro,
    create: (body = { amount: order.amount }, origin) =>
      post(create, body, origin),
    verify: (body = payload) => post(verify, body),
  };
}

test("Standard Checkout enforces server price, minimum, currency and origin", async () => {
  const f = standardFixture();
  for (const body of [
    {},
    { amount: 99 },
    { amount: 1499.5 },
    { amount: 100 },
    { amount: "149900" },
    { amount: 149900, currency: "USD" },
  ]) {
    assert.equal((await f.create(body)).status, 400);
  }
  assert.equal(
    (await f.create(undefined, "https://other.example")).status,
    403,
  );
  assert.equal(f.calls.orders, 0);
  f.env.RAZORPAY_AMOUNT_PAISE = "100";
  assert.equal(f.standard.standardOffer().amount, 100);
  f.env.RAZORPAY_AMOUNT_PAISE = "99";
  assert.equal(f.standard.standardOffer(), null);
});

test("Standard Checkout maps gateway errors without exposing credentials", async () => {
  const f = standardFixture();
  for (const statusCode of [401, 502]) {
    f.sdk.orders.create = async () => {
      throw { statusCode, details: f.env.RAZORPAY_KEY_SECRET };
    };
    const res = await f.create();
    assert.equal(res.status, statusCode === 401 ? 401 : 500);
    assert.equal((await res.text()).includes(f.env.RAZORPAY_KEY_SECRET), false);
    assert.equal(f.jar.size, 0);
  }
});

test("Verification rejects missing fields, mismatches, and unbound orders before gateway access", async () => {
  const f = standardFixture();
  assert.equal((await f.verify()).status, 400);
  await f.create();
  for (const changes of [
    { razorpay_payment_id: null },
    { razorpay_order_id: undefined },
    { razorpay_signature: "" },
    { razorpay_signature: "a".repeat(64) },
    { razorpay_order_id: "order_other" },
    { razorpay_payment_id: "pay_other" },
  ]) {
    assert.equal((await f.verify({ ...f.payload, ...changes })).status, 400);
  }
  f.jar.get(f.standard.orderCookie).value += "x";
  assert.equal((await f.verify()).status, 400);
  assert.equal(f.calls.payments, 0);
  assert.equal(await f.hasPro(), false);
});

test("Only matching, captured payments activate a time-limited pass", async () => {
  const f = standardFixture();
  assert.deepEqual(await (await f.create()).json(), {
    order_id: "order_demo",
    amount: 149900,
    currency: "INR",
  });
  for (const [key, bad] of Object.entries({
    amount: 100,
    order_id: "order_wrong",
    currency: "USD",
    status: "failed",
    amount_refunded: 100,
    created_at: 1,
  })) {
    const previous = f.payment[key];
    f.payment[key] = bad;
    assert.equal((await f.verify()).status, 400);
    assert.equal(await f.hasPro(), false);
    f.payment[key] = previous;
  }
  f.payment.status = "authorized";
  assert.equal((await f.verify()).status, 202);
  assert.equal(await f.hasPro(), false);
  f.payment.status = "captured";
  assert.deepEqual(await (await f.verify()).json(), { success: true });
  assert.equal(await f.hasPro(), true);
  assert.equal((await f.verify()).status, 400);
  assert.equal((await f.create()).status, 409);
  f.jar.get(f.standard.passCookie).value += "x";
  assert.equal(await f.hasPro(), false);
});

test("Evidence export requires Pro and includes page references, quotes and notes", async () => {
  let pro = false;
  const { POST } = load("export/route", {
    require: () => ({ hasPro: async () => pro }),
  });
  const request = (data) =>
    new Request("http://localhost/api/export", {
      method: "POST",
      body: JSON.stringify(data),
    });
  const body = {
    title: "December survey",
    notes: [
      {
        file: "Survey.pdf",
        page: 24,
        excerpt: "Ice front\nretreat",
        note: "Compare with 2024",
      },
    ],
  };
  assert.equal((await POST(request(body))).status, 403);
  pro = true;
  for (const invalid of [
    { notes: [] },
    { notes: [{}] },
    { notes: [null] },
    { ...body, title: 2 },
    [null],
  ]) {
    assert.equal((await POST(request(invalid))).status, 400);
  }
  const result = await POST(request(body));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("Content-Disposition"), /folio-brief.md/);
  const brief = await result.text();
  assert.match(brief, /^# December survey/);
  assert.match(brief, /Survey\.pdf · p\. 24/);
  assert.match(brief, /> Ice front\n> retreat/);
  assert.match(brief, /Compare with 2024/);
});
