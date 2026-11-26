import { prisma } from "@/lib/prisma";
import { absoluteUrl, productCanonicalPath } from "@/lib/seo";
import { getPaymentTypeLabel } from "@/lib/paymentTypeLabels";
import { phonesMatch, normalizeUaPhone } from "@/lib/phone";
import { utmFromOrderFields } from "@/lib/utmAttribution";

const ORDER_LOOKUP_MAX_BY_PHONE = 50;

const orderInclude = {
  promoCode: { select: { code: true, type: true, value: true } },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      address: true,
      clothingSize: true,
      bonusPoints: true,
      birthDate: true,
      createdAt: true,
    },
  },
  items: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          article: true,
          category: { select: { name: true } },
          subcategory: { select: { name: true } },
        },
      },
    },
  },
} as const;

type OrderWithRelations = NonNullable<
  Awaited<
    ReturnType<
      typeof prisma.order.findFirst<{ include: typeof orderInclude }>
    >
  >
>;

function orderItemsSubtotal(items: OrderWithRelations["items"]): number {
  return items.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );
}

function formatOrder(order: OrderWithRelations) {
  const goodsSubtotal = orderItemsSubtotal(order.items);
  const loyalty = order.loyaltyDiscountAmount
    ? Number(order.loyaltyDiscountAmount)
    : 0;
  const promo = order.promoDiscountAmount
    ? Number(order.promoDiscountAmount)
    : 0;
  const bonusSpent = order.bonusPointsSpent ?? 0;
  const total = Math.max(0, goodsSubtotal - loyalty - promo);

  return {
    id: order.id,
    order_number: order.invoiceId,
    invoice_id: order.invoiceId,
    merchant_reference: order.merchantReference,
    created_at: order.createdAt.toISOString(),
    status: order.status,
    payment: {
      type: order.paymentType,
      type_label: getPaymentTypeLabel(order.paymentType, "long"),
      status: order.paymentStatus,
    },
    delivery: {
      method: order.deliveryMethod,
      city: order.city,
      post_office: order.postOffice,
      nova_poshta: {
        city_ref: order.novaPoshtaCityRef,
        warehouse_ref: order.novaPoshtaWarehouseRef,
        ttn: order.novaPoshtaTtn,
      },
    },
    customer: {
      name: order.customerName,
      phone: order.phoneNumber,
      phone_normalized: normalizeUaPhone(order.phoneNumber),
      email: order.email,
    },
    comment: order.comment,
    discounts: {
      loyalty_amount_uah: loyalty,
      promo_code: order.promoCode?.code ?? null,
      promo_type: order.promoCode?.type ?? null,
      promo_amount_uah: promo,
      bonus_points_spent: bonusSpent,
    },
    totals: {
      currency: "UAH",
      goods_subtotal: goodsSubtotal,
      order_total: total,
    },
    utm: utmFromOrderFields({
      utmSource: order.utmSource,
      utmMedium: order.utmMedium,
      utmCampaign: order.utmCampaign,
      utmTerm: order.utmTerm,
      utmContent: order.utmContent,
    }),
    items: order.items.map((item) => {
      const product = item.product;
      const productId = item.productId ?? product?.id ?? null;
      const slug = product?.slug ?? null;
      return {
        id: item.id,
        product_id: productId,
        product_name:
          item.productName ??
          product?.name ??
          (productId != null ? `Товар #${productId}` : "Товар"),
        article: product?.article ?? null,
        category:
          product?.subcategory?.name ?? product?.category?.name ?? null,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        unit_price: Number(item.price),
        line_total: Number(item.price) * item.quantity,
        product_url:
          productId != null
            ? absoluteUrl(productCanonicalPath(slug, productId))
            : null,
      };
    }),
    account_user_id: order.userId,
  };
}

function buildCustomerProfile(
  orders: OrderWithRelations[]
): Record<string, unknown> | null {
  if (orders.length === 0) return null;

  const latest = orders[0];
  const linkedUser = orders.find((o) => o.user)?.user ?? latest.user ?? null;

  const phones = Array.from(
    new Set(
      orders
        .map((o) => normalizeUaPhone(o.phoneNumber))
        .filter((p): p is string => Boolean(p))
    )
  );
  const emails = Array.from(
    new Set(orders.map((o) => o.email?.trim().toLowerCase()).filter(Boolean))
  ) as string[];
  const names = Array.from(
    new Set(orders.map((o) => o.customerName?.trim()).filter(Boolean))
  );

  const totalSpentPaid = orders
    .filter((o) => o.paymentStatus === "paid")
    .reduce((sum, o) => {
      const goods = orderItemsSubtotal(o.items);
      const loyalty = o.loyaltyDiscountAmount
        ? Number(o.loyaltyDiscountAmount)
        : 0;
      const promo = o.promoDiscountAmount ? Number(o.promoDiscountAmount) : 0;
      return sum + Math.max(0, goods - loyalty - promo);
    }, 0);

  return {
    display_name: latest.customerName,
    names,
    phone: latest.phoneNumber,
    phone_normalized: normalizeUaPhone(latest.phoneNumber),
    phones,
    email: latest.email,
    emails,
    preferred_delivery: {
      city: latest.city,
      post_office: latest.postOffice,
    },
    profile: linkedUser
      ? {
          user_id: linkedUser.id,
          name: linkedUser.name,
          email: linkedUser.email,
          phone: linkedUser.phone,
          address: linkedUser.address,
          clothing_size: linkedUser.clothingSize,
          bonus_points: linkedUser.bonusPoints,
          birth_date: linkedUser.birthDate
            ? linkedUser.birthDate.toISOString().slice(0, 10)
            : null,
          registered_at: linkedUser.createdAt.toISOString(),
        }
      : null,
    stats: {
      orders_count: orders.length,
      paid_orders_count: orders.filter((o) => o.paymentStatus === "paid").length,
      total_spent_paid_uah: Math.round(totalSpentPaid * 100) / 100,
      first_order_at: orders[orders.length - 1]?.createdAt.toISOString(),
      last_order_at: latest.createdAt.toISOString(),
    },
  };
}

async function findOrdersByPhone(phone: string): Promise<OrderWithRelations[]> {
  const normalized = normalizeUaPhone(phone);
  if (!normalized) return [];

  const core9 = normalized.slice(-9);
  const candidates = await prisma.order.findMany({
    where: { phoneNumber: { contains: core9 } },
    include: orderInclude,
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return candidates
    .filter((o) => phonesMatch(o.phoneNumber, normalized))
    .slice(0, ORDER_LOOKUP_MAX_BY_PHONE);
}

async function findOrdersByOrderRef(
  orderRef: string
): Promise<OrderWithRelations[]> {
  const ref = orderRef.trim();
  if (!ref) return [];

  const numericId = /^\d+$/.test(ref) ? Number(ref) : NaN;

  const byInvoice = await prisma.order.findUnique({
    where: { invoiceId: ref },
    include: orderInclude,
  });
  if (byInvoice) return [byInvoice];

  const byMerchant = await prisma.order.findUnique({
    where: { merchantReference: ref },
    include: orderInclude,
  });
  if (byMerchant) return [byMerchant];

  if (Number.isFinite(numericId) && numericId > 0) {
    const byId = await prisma.order.findUnique({
      where: { id: numericId },
      include: orderInclude,
    });
    if (byId) return [byId];
  }

  return [];
}

export type OrderLookupInput = {
  phone?: string | null;
  order?: string | null;
};

export type OrderLookupResult =
  | {
      ok: true;
      query: { phone?: string; order?: string };
      customer: Record<string, unknown> | null;
      orders: ReturnType<typeof formatOrder>[];
    }
  | { ok: false; error: string; status: number };

export async function lookupOrders(
  input: OrderLookupInput
): Promise<OrderLookupResult> {
  const phone = input.phone?.trim() || "";
  const order = input.order?.trim() || "";

  if (!phone && !order) {
    return {
      ok: false,
      error: "Вкажіть phone або order (номер замовлення / invoice_id)",
      status: 400,
    };
  }

  let orders: OrderWithRelations[] = [];

  if (order) {
    orders = await findOrdersByOrderRef(order);
    if (phone && orders.length > 0) {
      orders = orders.filter((o) => phonesMatch(o.phoneNumber, phone));
    }
    if (phone && orders.length === 0) {
      const byPhone = await findOrdersByPhone(phone);
      orders = byPhone.filter(
        (o) =>
          o.invoiceId === order ||
          o.merchantReference === order ||
          String(o.id) === order
      );
    }
  } else if (phone) {
    orders = await findOrdersByPhone(phone);
  }

  if (orders.length === 0) {
    return {
      ok: false,
      error: "Замовлення не знайдено",
      status: 404,
    };
  }

  orders.sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  return {
    ok: true,
    query: {
      ...(phone ? { phone: normalizeUaPhone(phone) ?? phone } : {}),
      ...(order ? { order } : {}),
    },
    customer: buildCustomerProfile(orders),
    orders: orders.map(formatOrder),
  };
}

export { isSiteAgentAuthorized as isOrderLookupAuthorized } from "@/lib/siteApiAuth";