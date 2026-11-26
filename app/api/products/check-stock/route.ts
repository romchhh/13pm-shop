import { NextRequest, NextResponse } from "next/server";
import { runStockChecks, type StockCheckItem } from "@/lib/checkStockApi";

export async function GET(request: NextRequest) {
  try {
    const productId = Number(request.nextUrl.searchParams.get("product_id"));
    const quantity = Number(request.nextUrl.searchParams.get("quantity") || "1");
    const size = request.nextUrl.searchParams.get("size") ?? undefined;

    if (!Number.isFinite(productId) || productId <= 0) {
      return NextResponse.json(
        { error: "product_id обовʼязковий (число)" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      return NextResponse.json(
        { error: "quantity має бути ≥ 1" },
        { status: 400 }
      );
    }

    const items: StockCheckItem[] = [
      { product_id: productId, size, quantity: Math.round(quantity) },
    ];
    const { stockChecks, insufficientItems } = await runStockChecks(items);

    return NextResponse.json({
      success: insufficientItems.length === 0,
      stockChecks,
      insufficient: insufficientItems,
    });
  } catch (error) {
    console.error("Error checking stock (GET):", error);
    return NextResponse.json({ error: "Failed to check stock" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { items } = body;

    if (!Array.isArray(items)) {
      return NextResponse.json({ error: "Items must be an array" }, { status: 400 });
    }

    const parsed: StockCheckItem[] = items.map(
      (item: { product_id: number; size?: string; quantity: number }) => ({
        product_id: item.product_id,
        size: item.size,
        quantity: item.quantity,
      })
    );

    const { stockChecks, insufficientItems } = await runStockChecks(parsed);

    if (insufficientItems.length > 0) {
      return NextResponse.json(
        {
          error:
            "Один або кілька товарів зараз недоступні. Оновіть кошик і спробуйте ще раз.",
          stockChecks,
          insufficient: insufficientItems,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, stockChecks });
  } catch (error) {
    console.error("Error checking stock:", error);
    return NextResponse.json({ error: "Failed to check stock" }, { status: 500 });
  }
}