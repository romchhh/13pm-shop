import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSiteBaseUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  let db: "ok" | "error" = "error";
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "ok";
  } catch {
    db = "error";
  }

  return NextResponse.json(
    {
      status: db === "ok" ? "ok" : "degraded",
      time: new Date().toISOString(),
      site: getSiteBaseUrl(),
      database: db,
    },
    {
      status: db === "ok" ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}