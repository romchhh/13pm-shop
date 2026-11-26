import { NextRequest, NextResponse } from "next/server";
import {
  CATALOG_FEED_PATH,
  compactCatalogFeed,
  getCatalogFeed,
} from "@/lib/catalogFeed";
import { absoluteUrl } from "@/lib/seo";
import { apiLogger } from "@/lib/logger";

export const revalidate = 600;

function feedJsonHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
    "X-Catalog-Feed-Version": "1.0",
  };
}

function htmlDiscoveryPage(feedUrl: string): string {
  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Каталог — machine feed</title>
  <link rel="alternate" type="application/json" href="${feedUrl}" title="13pm catalog JSON" />
  <style>
    :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
    body { max-width: 42rem; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.55; }
    code, pre { font-size: 0.9rem; }
    pre { background: rgba(127,127,127,.12); padding: 1rem; border-radius: 8px; overflow-x: auto; }
    a { color: inherit; }
  </style>
</head>
<body>
  <h1>Фід каталогу 13pm</h1>
  <p>JSON для AI-агентів і інтеграцій: товари, категорії, ціни, наявність, медіа та повні текстові описи.</p>
  <p><strong>JSON:</strong> <a href="${feedUrl}">${feedUrl}</a></p>
  <h2>Параметри</h2>
  <ul>
    <li><code>?compact=1</code> — без великих HTML-полів у <code>content</code></li>
    <li><code>?pretty=1</code> — форматування з відступами</li>
  </ul>
  <h2>Приклад</h2>
  <pre>curl -H "Accept: application/json" "${feedUrl}"</pre>
</body>
</html>`;
}

export async function GET(request: NextRequest) {
  try {
    const accept = request.headers.get("accept") || "";
    const wantsHtml =
      accept.includes("text/html") &&
      !accept.includes("application/json") &&
      request.nextUrl.searchParams.get("format") !== "json";

    const feedUrl = absoluteUrl(CATALOG_FEED_PATH);

    if (wantsHtml) {
      return new NextResponse(htmlDiscoveryPage(feedUrl), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, s-maxage=3600",
        },
      });
    }

    let payload = await getCatalogFeed();
    if (request.nextUrl.searchParams.get("compact") === "1") {
      payload = compactCatalogFeed(payload);
    }

    const pretty = request.nextUrl.searchParams.get("pretty") === "1";
    const body = pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);

    return new NextResponse(body, { status: 200, headers: feedJsonHeaders() });
  } catch (error) {
    apiLogger.error("GET", CATALOG_FEED_PATH, error);
    return NextResponse.json(
      { error: "Failed to build catalog feed" },
      { status: 500, headers: feedJsonHeaders() }
    );
  }
}