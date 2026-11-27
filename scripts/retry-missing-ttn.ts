#!/usr/bin/env ts-node
/**
 * Повторне створення ТТН для замовлень без nova_poshta_ttn.
 *
 *   npm run retry:ttn
 *   npm run retry:ttn -- --id=284
 *   npm run retry:ttn -- --limit=20 --dry-run
 *
 * Якщо була помилка P2022 (column does not exist) — на VPS не всі
 * міграції. Цей скрипт читає лише потрібні поля; для повного схеми:
 *   npm run migrate
 */
import "dotenv/config";
import { register } from "tsconfig-paths";
import { resolve } from "path";

register({
  baseUrl: resolve(__dirname, ".."),
  paths: { "@/*": ["./*"] },
});

import { createOrderTtn, saveTtnToOrder } from "../lib/createOrderTtn";
import { prisma } from "../lib/prisma";

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  if (hit) return hit.slice(prefix.length);
  if (process.argv.includes(`--${name}`)) return "1";
  return undefined;
}

async function main() {
  const dryRun = arg("dry-run") === "1" || arg("dry-run") === "true";
  const onlyId = arg("id") ? Number(arg("id")) : null;
  const limit = Math.max(1, Math.min(100, Number(arg("limit") || 30) || 30));

  console.log("=== retry:ttn ===");
  console.log("dry-run:", dryRun);
  if (onlyId) console.log("only id:", onlyId);

  // Лише колонки, які точно є (як у diagnose). Не тягнемо всю Order-модель —
  // на проді можуть бути не накачані utm_* тощо.
  const orders = await prisma.order.findMany({
    where: onlyId
      ? { id: onlyId }
      : {
          novaPoshtaTtn: null,
          deliveryMethod: { contains: "nova_poshta" },
        },
    orderBy: { id: "desc" },
    take: onlyId ? 1 : limit,
    select: {
      id: true,
      customerName: true,
      phoneNumber: true,
      city: true,
      postOffice: true,
      deliveryMethod: true,
      paymentType: true,
      paymentStatus: true,
      novaPoshtaTtn: true,
      novaPoshtaCityRef: true,
      novaPoshtaWarehouseRef: true,
      items: {
        select: {
          productId: true,
          productName: true,
          price: true,
          quantity: true,
        },
      },
    },
  });

  if (!orders.length) {
    console.log("Немає замовлень для обробки.");
    await prisma.$disconnect();
    return;
  }

  let ok = 0;
  let fail = 0;
  let skip = 0;

  for (const o of orders) {
    const itemsSum = o.items.reduce(
      (s, i) => s + Number(i.price) * i.quantity,
      0
    );
    console.log(
      `\n#${o.id} | ${o.customerName} | ${o.paymentStatus} | ${o.city} | ${(o.postOffice || "").slice(0, 50)} | pay=${o.paymentType} | refs=${Boolean(o.novaPoshtaCityRef)}/${Boolean(o.novaPoshtaWarehouseRef)} | currentTtn=${o.novaPoshtaTtn || "MISSING"}`
    );

    if (o.novaPoshtaTtn?.trim()) {
      skip += 1;
      console.log("  skip: TTN already set");
      continue;
    }
    if (!(o.deliveryMethod || "").includes("nova_poshta")) {
      skip += 1;
      console.log("  skip: not Nova Poshta");
      continue;
    }

    if (dryRun) {
      skip += 1;
      console.log("  dry-run: would create TTN, orderTotal≈", Math.round(itemsSum));
      continue;
    }

    const result = await createOrderTtn({
      orderId: o.id,
      customerName: o.customerName,
      phoneNumber: o.phoneNumber,
      city: o.city,
      postOffice: o.postOffice,
      cityRef: o.novaPoshtaCityRef,
      warehouseRef: o.novaPoshtaWarehouseRef,
      deliveryMethod: o.deliveryMethod,
      orderTotal: Math.max(1, Math.round(itemsSum)),
      paymentType: o.paymentType,
      orderItems: o.items.map((i) => ({
        productId: i.productId,
        productName: i.productName,
      })),
    });

    if ("error" in result) {
      fail += 1;
      console.log("  FAIL:", result.error);
      continue;
    }

    await saveTtnToOrder(o.id, result.ttn);
    ok += 1;
    console.log("  OK:", result.ttn);
  }

  console.log(`\nDone. ok=${ok} fail=${fail} skip=${skip}`);
  await prisma.$disconnect();
  if (fail > 0) process.exit(1);
}

main().catch(async (e) => {
  console.error("FAIL:", e);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
