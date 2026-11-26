import { NextRequest, NextResponse } from "next/server";
import { buildPublicApiSpec } from "@/lib/publicApiSpec";

export const revalidate = 300;

export async function GET(request: NextRequest) {
  const spec = buildPublicApiSpec();
  const pretty = request.nextUrl.searchParams.get("pretty") === "1";
  const body = pretty ? JSON.stringify(spec, null, 2) : JSON.stringify(spec);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}