import { NextRequest, NextResponse } from "next/server";
import { sqlGetProductBySlug } from "@/lib/sql";
import { apiLogger } from "@/lib/logger";
import { apiErrorJson } from "@/lib/apiError";

export const revalidate = 1200;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    if (!slug?.trim()) {
      return NextResponse.json({ error: "Slug is required" }, { status: 400 });
    }

    let product = await sqlGetProductBySlug(slug.trim());
    if (!product && /^\d+$/.test(slug)) {
      const { sqlGetProduct } = await import("@/lib/sql");
      product = await sqlGetProduct(Number(slug));
    }

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json(product, {
      headers: {
        "Cache-Control": "public, s-maxage=1200, stale-while-revalidate=2400",
      },
    });
  } catch (error) {
    apiLogger.error("GET", `/api/products/slug/${(await params).slug}`, error);
    return apiErrorJson(error, "Не вдалося завантажити товар");
  }
}