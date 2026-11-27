#!/usr/bin/env ts-node
/**
 * Діагностика ТТН на сервері (env + БД + створення як на сайті).
 *
 * На VPS:
 *   cd ~/13pm-shop   # або ваш шлях
 *   npm run diagnose:ttn
 *
 * Опції:
 *   DIAGNOSE_TTN_SKIP_CREATE=1  — тільки env + останні замовлення
 *   DIAGNOSE_TTN_KEEP=1         — не видаляти тестову ТТН
 *   DIAGNOSE_TTN_ORDERS=10      — скільки останніх замовлень показати
 */
import "dotenv/config";
import { register } from "tsconfig-paths";
import { resolve } from "path";

register({
  baseUrl: resolve(__dirname, ".."),
  paths: { "@/*": ["./*"] },
});

import { createOrderTtn } from "../lib/createOrderTtn";
import {
  createNovaPoshtaTtn,
  isNovaPoshtaConfiguredForTtn,
} from "../lib/nova-poshta";
import { prisma } from "../lib/prisma";

const NP_JSON = "https://api.novaposhta.ua/v2.0/json/";

function mask(v: string | undefined | null): string {
  const s = (v || "").trim();
  if (!s) return "EMPTY ❌";
  if (s.length <= 8) return `SET (len=${s.length}) ✅`;
  return `SET (len=${s.length}, …${s.slice(-4)}) ✅`;
}

function line(ok: boolean, title: string, detail?: string) {
  const mark = ok ? "OK " : "FAIL";
  console.log(`[${mark}] ${title}${detail ? ` — ${detail}` : ""}`);
}

async function deleteByRef(documentRef: string): Promise<boolean> {
  const apiKey = process.env.NOVA_POSHTA_API_KEY?.trim();
  if (!apiKey || !documentRef) return false;
  const res = await fetch(NP_JSON, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apiKey,
      modelName: "InternetDocument",
      calledMethod: "delete",
      methodProperties: { DocumentRefs: documentRef },
    }),
  });
  const json = (await res.json()) as { success?: boolean };
  return Boolean(json.success);
}

async function main() {
  const skipCreate = process.env.DIAGNOSE_TTN_SKIP_CREATE === "1";
  const keepTtn = process.env.DIAGNOSE_TTN_KEEP === "1";
  const orderLimit = Math.max(
    1,
    Math.min(50, Number(process.env.DIAGNOSE_TTN_ORDERS || 10) || 10)
  );

  console.log("=== diagnose:ttn (server) ===\n");

  // 1) Env
  console.log("--- 1. Environment ---");
  const npKeys = [
    "NOVA_POSHTA_API_KEY",
    "NOVA_POSHTA_SENDER_REF",
    "NOVA_POSHTA_CITY_SENDER_REF",
    "NOVA_POSHTA_SENDER_WAREHOUSE_REF",
    "NOVA_POSHTA_CONTACT_SENDER_REF",
    "NOVA_POSHTA_SENDERS_PHONE",
  ] as const;

  for (const k of npKeys) {
    console.log(`  ${k}: ${mask(process.env[k])}`);
  }
  console.log(
    `  NOVA_POSHTA_DESCRIPTION: ${
      process.env.NOVA_POSHTA_DESCRIPTION?.trim() || "(default Одяг)"
    }`
  );
  console.log(`  LP_CRM_API_KEY: ${mask(process.env.LP_CRM_API_KEY)}`);
  console.log(
    `  LP_CRM_OUTGOING_API_KEY: ${mask(process.env.LP_CRM_OUTGOING_API_KEY)}`
  );
  console.log(`  PUBLIC_URL: ${process.env.PUBLIC_URL || "(empty)"}`);

  const npOk = isNovaPoshtaConfiguredForTtn();
  const outgoingOk = Boolean(process.env.LP_CRM_OUTGOING_API_KEY?.trim());
  line(npOk, "Nova Poshta TTN env complete");
  line(
    outgoingOk,
    "LP_CRM_OUTGOING_API_KEY (поле ТТН в CRM)",
    outgoingOk
      ? undefined
      : "без цього поле ТТН в LP-CRM порожнє (номер лише в коментарі/сайті)"
  );

  // 2) Recent orders
  console.log("\n--- 2. Останні замовлення в БД сайту ---");
  let missingTtn = 0;
  let npOrders = 0;
  try {
    const orders = await prisma.order.findMany({
      orderBy: { id: "desc" },
      take: orderLimit,
      select: {
        id: true,
        invoiceId: true,
        createdAt: true,
        customerName: true,
        deliveryMethod: true,
        paymentType: true,
        paymentStatus: true,
        novaPoshtaTtn: true,
        novaPoshtaCityRef: true,
        novaPoshtaWarehouseRef: true,
        city: true,
        postOffice: true,
      },
    });

    if (!orders.length) {
      console.log("  (замовлень немає в цій БД)");
    }

    for (const o of orders) {
      const isNp = (o.deliveryMethod || "").includes("nova_poshta");
      if (isNp) npOrders += 1;
      const ttn = o.novaPoshtaTtn?.trim() || "";
      if (isNp && !ttn) missingTtn += 1;
      const when = o.createdAt?.toISOString?.() ?? String(o.createdAt);
      console.log(
        [
          `  #${o.id}`,
          when.slice(0, 19),
          o.deliveryMethod,
          o.paymentType,
          o.paymentStatus,
          ttn ? `TTN=${ttn}` : "TTN=MISSING",
          o.novaPoshtaCityRef ? "cityRef=yes" : "cityRef=no",
          o.novaPoshtaWarehouseRef ? "whRef=yes" : "whRef=no",
          (o.city || "").slice(0, 20),
        ].join(" | ")
      );
    }

    if (npOrders > 0) {
      line(
        missingTtn === 0,
        `НП-замовлення без ТТН: ${missingTtn}/${npOrders}`,
        missingTtn > 0
          ? "якщо TTN=MISSING на сайті — створення ЕН не вдалось (логи Failed to create TTN)"
          : "на сайті ТТН є; якщо в CRM порожньо — ставте LP_CRM_OUTGOING_API_KEY"
      );
    }
  } catch (e) {
    line(
      false,
      "Читання orders з БД",
      e instanceof Error ? e.message : String(e)
    );
  }

  // 3) Live create (same path as site prepay)
  if (skipCreate) {
    console.log("\n--- 3. Create skipped (DIAGNOSE_TTN_SKIP_CREATE=1) ---");
  } else if (!npOk) {
    console.log("\n--- 3. Create skipped (incomplete NP env) ---");
  } else {
    console.log("\n--- 3. Тест створення ТТН (як післяоплата + відділення) ---");
    const createResult = await createOrderTtn({
      orderId: 0,
      customerName:
        process.env.NP_TEST_RECIPIENT_NAME?.trim() || "Тест Діагностика",
      phoneNumber:
        process.env.NP_TEST_RECIPIENT_PHONE?.trim() || "380931112233",
      city: process.env.NP_TEST_CITY?.trim() || "Київ",
      // Типовий текст з checkout (повна назва) — перевіряє резолв без ref
      postOffice:
        process.env.NP_TEST_WAREHOUSE?.trim() ||
        "Відділення №1 (до 30 кг на одне місце): вул. Пирогівський шлях, 135",
      cityRef: process.env.NP_TEST_CITY_REF?.trim() || null,
      warehouseRef: process.env.NP_TEST_WAREHOUSE_REF?.trim() || null,
      deliveryMethod: "nova_poshta_branch",
      orderTotal: 500,
      paymentType: "prepay",
      orderItems: [{ productId: null, productName: "diagnose" }],
    });

    if ("error" in createResult) {
      line(false, "createOrderTtn (шлях сайту)", createResult.error);
      console.log(
        "\nHINT: перевірте логи додатку на рядки «Failed to create TTN» / «NP TTN»."
      );

      // Fallback: низькорівневий виклик (щоб побачити сиру помилку НП)
      const low = await createNovaPoshtaTtn({
        recipientName:
          process.env.NP_TEST_RECIPIENT_NAME?.trim() || "Тест Діагностика",
        recipientPhone:
          process.env.NP_TEST_RECIPIENT_PHONE?.trim() || "380931112233",
        cityName: process.env.NP_TEST_CITY?.trim() || "Київ",
        warehouseDescription:
          process.env.NP_TEST_WAREHOUSE?.trim() ||
          "Відділення №1 (до 30 кг на одне місце): вул. Пирогівський шлях, 135",
        cost: 500,
        afterpaymentOnGoodsCost: 500,
        description: process.env.NOVA_POSHTA_DESCRIPTION?.trim() || "Одяг",
      });
      // (той самий текст, що шле checkout без ref)
      if ("error" in low) {
        line(false, "createNovaPoshtaTtn fallback", low.error);
      } else {
        line(true, "createNovaPoshtaTtn fallback", `TTN=${low.ttn}`);
        if (!keepTtn && low.documentRef) {
          const ok = await deleteByRef(low.documentRef);
          line(ok, "Видалення fallback ТТН", low.ttn);
        }
      }
    } else {
      line(true, "createOrderTtn", `TTN=${createResult.ttn}`);

      if (!keepTtn) {
        const apiKey = process.env.NOVA_POSHTA_API_KEY!.trim();
        const list = await fetch(NP_JSON, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey,
            modelName: "InternetDocument",
            calledMethod: "getDocumentList",
            methodProperties: {
              DateTimeFrom: new Date().toLocaleDateString("uk-UA"),
              DateTimeTo: new Date().toLocaleDateString("uk-UA"),
              GetFullList: "1",
            },
          }),
        }).then(
          (r) =>
            r.json() as Promise<{
              data?: { IntDocNumber?: string; Ref?: string }[];
            }>
        );

        const row = (list.data || []).find(
          (d) => String(d.IntDocNumber) === createResult.ttn
        );
        if (row?.Ref) {
          const ok = await deleteByRef(row.Ref);
          line(ok, "Видалення тестової ТТН", createResult.ttn);
          if (!ok) {
            console.warn("  Видаліть вручну в кабінеті НП:", createResult.ttn);
          }
        } else {
          console.warn(
            "  WARN: не знайшов Ref для видалення. Видаліть у кабінеті НП:",
            createResult.ttn
          );
        }
      } else {
        console.log("  KEEP: тестову ТТН не видаляємо:", createResult.ttn);
      }
    }
  }

  console.log("\n--- Підсумок: що перевірити ---");
  console.log(
    "1) На сайті (адмінка) у проблемних замовленнях є TTN? Так → CRM; Ні → NP/env/логи."
  );
  console.log(
    "2) Якщо TTN є на сайті, а в CRM немає → додайте LP_CRM_OUTGOING_API_KEY і рестарт."
  );
  console.log(
    "3) 1 клік / самовивіз / кур’єр — ТТН може не створюватись навмисно або з помилкою."
  );
  console.log(
    "4) Онлайн-оплата (full) — ТТН лише після успішного Mono webhook."
  );

  await prisma.$disconnect().catch(() => undefined);

  if (!npOk) process.exit(1);
}

main().catch(async (e) => {
  console.error("FAIL:", e);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
