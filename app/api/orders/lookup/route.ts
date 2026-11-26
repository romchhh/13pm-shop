import { NextRequest, NextResponse } from "next/server";
import { apiLogger } from "@/lib/logger";
import { lookupOrders } from "@/lib/orderLookup";
import {
  getSiteAgentApiKey,
  isSiteAgentAuthorized,
  siteAgentAuthHint,
} from "@/lib/siteApiAuth";

export const dynamic = "force-dynamic";

/**
 * GET /api/orders/lookup?phone=380...&order=...
 * POST { "phone": "...", "order": "..." }
 *
 * order — id замовлення, invoice_id (Mono/сайт) або merchant_reference (UUID).
 * За телефоном — усі замовлення клієнта (до 50), з профілем і позиціями.
 */
export async function GET(request: NextRequest) {
  return handleLookup(request);
}

export async function POST(request: NextRequest) {
  return handleLookup(request);
}

async function handleLookup(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get("key");
  const auth = request.headers.get("authorization");
    if (!isSiteAgentAuthorized(token, auth)) {
      return NextResponse.json(
        {
          error: "Unauthorized",
          hint: siteAgentAuthHint(),
        },
        { status: 401 }
      );
    }

    let phone = request.nextUrl.searchParams.get("phone");
    let order =
      request.nextUrl.searchParams.get("order") ??
      request.nextUrl.searchParams.get("invoice") ??
      request.nextUrl.searchParams.get("invoice_id");

    if (request.method === "POST") {
      try {
        const body = (await request.json()) as Record<string, unknown>;
        if (typeof body.phone === "string") phone = body.phone;
        if (typeof body.order === "string") order = body.order;
        if (typeof body.invoice_id === "string") order = body.invoice_id;
        if (typeof body.order_number === "string") order = body.order_number;
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
    }

    const result = await lookupOrders({ phone, order });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        schema_version: "1.0",
        access: getSiteAgentApiKey() ? "agent_key" : "public",
        query: result.query,
        customer: result.customer,
        orders: result.orders,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    apiLogger.error("GET/POST", "/api/orders/lookup", error);
    return NextResponse.json(
      { error: "Не вдалося виконати пошук замовлення" },
      { status: 500 }
    );
  }
}