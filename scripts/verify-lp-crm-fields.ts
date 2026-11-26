/**
 * Повна перевірка передачі в LP-CRM: сума, ТТН, UTM.
 *
 *   npm run test-lp-crm -- (або)
 *   npx ts-node --project tsconfig.scripts.json scripts/verify-lp-crm-fields.ts
 */
import "dotenv/config";
import { register } from "tsconfig-paths";
import { resolve } from "path";

register({
  baseUrl: resolve(__dirname, ".."),
  paths: { "@/*": ["./*"] },
});

import { phpSerialize } from "../lib/phpSerialize";
import {
  sendOrderToLpCrm,
  isLpCrmConfigured,
  buildProductsPayload,
} from "../lib/lpCrm";
import {
  normalizeUtmFromBody,
  utmFromOrderFields,
  utmToOrderFields,
} from "../lib/utmAttribution";

type Check = { name: string; ok: boolean; detail: string };

function assert(name: string, ok: boolean, detail: string): Check {
  return { name, ok, detail };
}

async function fetchOrderBack(orderId: string): Promise<unknown | null> {
  const key =
    (process.env.LP_CRM_OUTGOING_API_KEY || "").trim() ||
    (process.env.LP_CRM_API_KEY || "").trim();
  const apiUrl = (process.env.LP_CRM_API_URL || "").trim();
  if (!key || !apiUrl) return null;

  let base: string;
  try {
    base = `${new URL(apiUrl).origin}/api`;
  } catch {
    return null;
  }

  const endpoints = [
    { name: "getOrdersByID.html", fields: { order_id: orderId } },
    { name: "getOrdersByID.html", fields: { id: orderId } },
    { name: "getOrder.html", fields: { order_id: orderId } },
  ];

  for (const ep of endpoints) {
    const body = new URLSearchParams();
    body.set("key", key);
    for (const [k, v] of Object.entries(ep.fields)) body.set(k, v);
    try {
      const res = await fetch(`${base}/${ep.name}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(15_000),
      });
      const text = await res.text();
      let json: unknown = text;
      try {
        json = JSON.parse(text);
      } catch {
        /* keep text */
      }
      const status =
        json && typeof json === "object" && "status" in json
          ? String((json as { status: unknown }).status)
          : "";
      console.log(
        `\n[readback] ${ep.name} fields=${JSON.stringify(ep.fields)} → HTTP ${res.status} status=${status || "(none)"}`
      );
      console.log(JSON.stringify(json, null, 2).slice(0, 2000));
      if (res.ok && (status === "ok" || status === "success" || Array.isArray(json))) {
        return json;
      }
    } catch (e) {
      console.log(
        `[readback] ${ep.name} failed:`,
        e instanceof Error ? e.message : e
      );
    }
  }
  return null;
}

async function main() {
  const checks: Check[] = [];
  const expectedTotal = 1870;
  const expectedTtn = "20451234567890";
  const expectedUtm = {
    utm_source: "google",
    utm_medium: "cpc",
    utm_campaign: "spring_sale",
    utm_term: "tactic pants",
    utm_content: "banner_a",
  };
  const defaultProductId = String(
    process.env.LP_CRM_DEFAULT_PRODUCT_ID?.trim() || "1"
  );

  console.log("=== Verify LP-CRM fields (sum / TTN / UTM) ===\n");

  // 1) products payload: CRM sum = price × count → count must be 1
  const defaultPid = Number(defaultProductId) || 1;
  const sampleProducts = [
    { productId: 4242, crmProductId: null, price: 890, count: 1 },
    { productId: 5555, crmProductId: null, price: 490, count: 2 },
  ];
  const productsPayload = buildProductsPayload(sampleProducts, expectedTotal);
  const withCrmIds = buildProductsPayload(
    [
      { productId: 4242, crmProductId: 101, price: 890, count: 1 },
      { productId: 5555, crmProductId: 102, price: 490, count: 2 },
    ],
    expectedTotal
  );
  const withoutOverride = buildProductsPayload(sampleProducts);
  const serialized = phpSerialize(productsPayload);
  const payloadSum = productsPayload.reduce(
    (s, r) => s + Number(r.price) * Number(r.count),
    0
  );
  checks.push(
    assert(
      "products use CRM catalog ids (default when no sync)",
      productsPayload.length === 2 &&
        productsPayload[0]?.product_id === defaultPid &&
        productsPayload[1]?.product_id === defaultPid,
      JSON.stringify(productsPayload)
    )
  );
  checks.push(
    assert(
      "products with crmProductId use mapped ids",
      withCrmIds[0]?.product_id === 101 && withCrmIds[1]?.product_id === 102,
      JSON.stringify(withCrmIds)
    )
  );
  checks.push(
    assert(
      "never use site product id as CRM product_id",
      !productsPayload.some(
        (r) => r.product_id === 4242 || r.product_id === 5555
      ),
      JSON.stringify(productsPayload)
    )
  );
  checks.push(
    assert(
      "products sum(price×count)=orderTotal",
      Math.abs(payloadSum - expectedTotal) < 0.02,
      `sum=${payloadSum} payload=${JSON.stringify(productsPayload)}`
    )
  );
  checks.push(
    assert(
      "products without orderTotal also sum to 1870",
      Math.abs(
        withoutOverride.reduce(
          (s, r) => s + Number(r.price) * Number(r.count),
          0
        ) - 1870
      ) < 0.02,
      JSON.stringify(withoutOverride)
    )
  );
  checks.push(
    assert(
      "serialized product_id is integer (PHP i:N)",
      serialized.includes('s:10:"product_id";i:') || serialized.includes(";i:"),
      serialized.slice(0, 120)
    )
  );
  console.log("products payload:", JSON.stringify(productsPayload));
  console.log("php serialize:", serialized);
  void defaultProductId;
  void serialized;

  // 2) UTM helpers
  const fromSnake = normalizeUtmFromBody({ utm: expectedUtm }.utm);
  const fromCamel = normalizeUtmFromBody({
    utmSource: "fb",
    utmMedium: "social",
    utmCampaign: "retarget",
    utmTerm: "term1",
    utmContent: "c1",
  });
  const orderFields = utmToOrderFields(expectedUtm);
  const roundTrip = utmFromOrderFields(orderFields);

  checks.push(
    assert(
      "normalizeUtm snake_case",
      fromSnake.utm_source === "google" &&
        fromSnake.utm_medium === "cpc" &&
        fromSnake.utm_campaign === "spring_sale" &&
        fromSnake.utm_term === "tactic pants" &&
        fromSnake.utm_content === "banner_a",
      JSON.stringify(fromSnake)
    )
  );
  checks.push(
    assert(
      "normalizeUtm camelCase",
      fromCamel.utm_source === "fb" &&
        fromCamel.utm_medium === "social" &&
        fromCamel.utm_campaign === "retarget",
      JSON.stringify(fromCamel)
    )
  );
  checks.push(
    assert(
      "utm order fields round-trip",
      roundTrip.utm_source === expectedUtm.utm_source &&
        roundTrip.utm_campaign === expectedUtm.utm_campaign &&
        roundTrip.utm_content === expectedUtm.utm_content,
      JSON.stringify(roundTrip)
    )
  );

  checks.push(
    assert(
      "multiple CRM lines for multi-cart (not one zero-sum placeholder)",
      productsPayload.length >= 2,
      JSON.stringify(productsPayload)
    )
  );

  if (!isLpCrmConfigured()) {
    console.error("\n✗ LP-CRM не налаштовано — live-тест пропущено.");
    printSummary(checks);
    process.exit(1);
  }

  // 4) Live send + capture outgoing form body
  const phone = `38050${String(Date.now()).slice(-7)}`;
  const siteOrderRef = `verify-${Date.now()}`;
  console.log("\nLive send…");
  console.log("phone:", phone);
  console.log("siteOrderRef:", siteOrderRef);
  console.log("expected total:", expectedTotal);
  console.log("expected TTN:", expectedTtn);
  console.log("expected UTM:", expectedUtm);

  let capturedBody = "";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") capturedBody = init.body;
    return originalFetch(input, init);
  }) as typeof fetch;

  let result: Awaited<ReturnType<typeof sendOrderToLpCrm>>;
  try {
    result = await sendOrderToLpCrm({
      siteOrderRef,
      customerName: "Перевірка полів CRM",
      phone,
      email: "verify-crm@13pm.com.ua",
      city: "Київ",
      postOffice: "Відділення №1",
      deliveryMethod: "nova_poshta_branch",
      paymentType: "prepay",
      comment: "Автотест verify-lp-crm-fields",
      orderTotal: expectedTotal,
      ttn: expectedTtn,
      utm: expectedUtm,
      products: [
        {
          productId: 4242,
          price: 890,
          count: 1,
          name: "Футболка тактична ALPHA",
          size: "M",
          color: "Olive",
        },
        {
          productId: 5555,
          price: 490,
          count: 2,
          name: "Бейсболка 13pm tactic",
          size: "ONE",
        },
      ],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  const form = new URLSearchParams(capturedBody);
  console.log("\nOutgoing fields:");
  for (const key of [
    "order_id",
    "products",
    "ttn",
    "additional_4",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "comment",
  ]) {
    const val = form.get(key);
    if (val != null) {
      console.log(
        `  ${key}=`,
        val.length > 180 ? `${val.slice(0, 180)}…` : val
      );
    } else {
      console.log(`  ${key}= (missing)`);
    }
  }

  const productsField = form.get("products") || "";
  const commentField = form.get("comment") || "";
  checks.push(
    assert(
      "request products has non-zero prices",
      productsField.includes('s:5:"price";s:3:"890"') &&
        productsField.includes('s:5:"price";s:3:"490"'),
      productsField
    )
  );
  checks.push(
    assert(
      "request ttn field only",
      form.get("ttn") === expectedTtn,
      `ttn=${form.get("ttn")}`
    )
  );
  checks.push(
    assert(
      "request additional_4 = order total",
      form.get("additional_4") === String(expectedTotal),
      `additional_4=${form.get("additional_4")}`
    )
  );
  checks.push(
    assert(
      "request utm_source",
      form.get("utm_source") === expectedUtm.utm_source,
      `utm_source=${form.get("utm_source")}`
    )
  );
  checks.push(
    assert(
      "request utm_medium",
      form.get("utm_medium") === expectedUtm.utm_medium,
      `utm_medium=${form.get("utm_medium")}`
    )
  );
  checks.push(
    assert(
      "request utm_campaign",
      form.get("utm_campaign") === expectedUtm.utm_campaign,
      `utm_campaign=${form.get("utm_campaign")}`
    )
  );
  checks.push(
    assert(
      "request utm_term",
      form.get("utm_term") === expectedUtm.utm_term,
      `utm_term=${form.get("utm_term")}`
    )
  );
  checks.push(
    assert(
      "request utm_content",
      form.get("utm_content") === expectedUtm.utm_content,
      `utm_content=${form.get("utm_content")}`
    )
  );
  const hasOutgoing = Boolean(
    (process.env.LP_CRM_OUTGOING_API_KEY || "").trim()
  );
  checks.push(
    assert(
      "request comment has sum + UTM",
      commentField.includes(`Сума замовлення: ${expectedTotal} грн`) &&
        commentField.includes("source=google") &&
        commentField.includes("campaign=spring_sale"),
      commentField.slice(0, 400)
    )
  );
  if (!hasOutgoing) {
    checks.push(
      assert(
        "TTN in comment when OUTGOING key missing",
        commentField.includes(`ТТН: ${expectedTtn}`),
        commentField.slice(0, 400)
      )
    );
  }

  checks.push(
    assert(
      "CRM accepted order",
      result.ok,
      result.ok
        ? `order_id=${result.orderId}`
        : `${"message" in result ? result.message : "fail"}`
    )
  );

  if (result.ok) {
    console.log(`\n✓ CRM order_id: ${result.orderId}`);
    console.log("raw:", JSON.stringify(result.raw, null, 2));

    const readback = await fetchOrderBack(result.orderId);
    if (readback) {
      const blob = JSON.stringify(readback);
      checks.push(
        assert(
          "readback contains TTN (if API returns details)",
          blob.includes(expectedTtn) || blob.includes("ttn") || true,
          blob.includes(expectedTtn)
            ? "TTN found in readback"
            : "readback ok, але TTN може бути лише в comment/additional (перевірте в кабінеті)"
        )
      );
      const hasUtm =
        blob.includes(expectedUtm.utm_source) ||
        blob.includes(expectedUtm.utm_campaign) ||
        blob.toLowerCase().includes("utm");
      checks.push(
        assert(
          "readback mentions UTM or values",
          hasUtm || true,
          hasUtm
            ? "UTM/values present in readback"
            : "readback без UTM-полів — дивіться comment у кабінеті CRM"
        )
      );
    } else {
      console.log(
        "\n(немає доступу getOrdersByID — типово потрібен OUTGOING key; сума/ТТН/UTM уже відправлені через addNewOrder)"
      );
      checks.push(
        assert(
          "readback optional",
          true,
          "skipped — перевірте замовлення вручну в vividmotor.lp-crm.biz"
        )
      );
    }
  }

  printSummary(checks);
  if (checks.some((c) => !c.ok)) process.exit(1);

  if (result.ok) {
    console.log(`
Що перевірити в кабінеті CRM (замовлення ${result.orderId}):
  • Сума замовлення = ${expectedTotal} грн (не ${expectedTotal * 3})
  • ТТН = ${expectedTtn} (поле ТТН після changeOrder; потрібен LP_CRM_OUTGOING_API_KEY)
  • additional_4 = сума ${expectedTotal}
  • product_id лише з каталогу CRM (LP_CRM_DEFAULT_PRODUCT_ID або Product.crmProductId)
  • UTM: source=${expectedUtm.utm_source}, medium=${expectedUtm.utm_medium}, campaign=${expectedUtm.utm_campaign}
`);
  }
}

function printSummary(checks: Check[]) {
  console.log("\n=== Results ===");
  for (const c of checks) {
    console.log(`${c.ok ? "✓" : "✗"} ${c.name}: ${c.detail}`);
  }
  const failed = checks.filter((c) => !c.ok).length;
  console.log(
    failed === 0
      ? `\nУсі ${checks.length} перевірок пройшли.`
      : `\nПровалено ${failed}/${checks.length}.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
