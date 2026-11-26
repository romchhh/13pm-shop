import { NextResponse } from "next/server";
import { absoluteUrl } from "@/lib/seo";
import { SITE_PRODUCT_BRAND, SITE_SOCIAL_HANDLE, SITE_STORE_NAME } from "@/lib/siteBrand";
import { siteContact, siteSocialLinks } from "@/lib/siteContact";
import { siteLegalLinks, siteRequisites } from "@/lib/siteLegal";
import { CATALOG_FEED_PATH } from "@/lib/catalogFeed";

export const revalidate = 3600;

export async function GET() {
  return NextResponse.json(
    {
      schema_version: "1.0",
      name: SITE_STORE_NAME,
      brand: SITE_PRODUCT_BRAND,
      locale: "uk-UA",
      currency: "UAH",
      url: absoluteUrl("/"),
      handles: { social: SITE_SOCIAL_HANDLE },
      contact: {
        phones: siteContact.phones,
        schedule: siteContact.scheduleLines,
        viber_url: siteContact.viberUrl,
        telegram_url: siteContact.telegramUrl,
      },
      social: siteSocialLinks,
      legal: {
        links: siteLegalLinks,
        requisites: {
          recipient: siteRequisites.recipient,
          iban: siteRequisites.iban,
          tax_id: siteRequisites.taxId,
        },
      },
      pages: {
        catalog: absoluteUrl("/catalog"),
        delivery: absoluteUrl("/delivery-and-payment"),
        cooperation: absoluteUrl("/cooperation"),
        returns: absoluteUrl("/returns-and-exchange"),
      },
      api: {
        documentation: absoluteUrl("/docs/api"),
        openapi: absoluteUrl("/api/docs"),
        catalog_feed: absoluteUrl(CATALOG_FEED_PATH),
        health: absoluteUrl("/api/health"),
      },
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
      },
    }
  );
}