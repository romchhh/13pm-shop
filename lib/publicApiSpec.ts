import { CATALOG_FEED_PATH } from "@/lib/catalogFeed";
import { getSiteBaseUrl } from "@/lib/seo";
import { getSiteAgentApiKey } from "@/lib/siteApiAuth";

export const PUBLIC_API_SCHEMA_VERSION = "1.0";

export type ApiEndpointDoc = {
  id: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  url: string;
  auth: "none" | "agent_key" | "session" | "admin";
  summary: string;
  query?: Record<string, string>;
  body?: Record<string, string>;
  notes?: string;
};

export type PublicApiSpec = {
  schema_version: string;
  generated_at: string;
  site_url: string;
  documentation: {
    human: string;
    machine: string;
  };
  authentication: {
    agent_key_env: string;
    agent_key_configured: boolean;
    usage: string;
  };
  endpoints: ApiEndpointDoc[];
  groups: { id: string; title: string; endpoint_ids: string[] }[];
};

function abs(path: string): string {
  const base = getSiteBaseUrl();
  return path.startsWith("http") ? path : `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function buildPublicApiSpec(): PublicApiSpec {
  const agentConfigured = Boolean(getSiteAgentApiKey());

  const endpoints: ApiEndpointDoc[] = [
    {
      id: "docs.machine",
      method: "GET",
      path: "/api/docs",
      url: abs("/api/docs"),
      auth: "none",
      summary: "Ця специфікація API (JSON).",
    },
    {
      id: "health",
      method: "GET",
      path: "/api/health",
      url: abs("/api/health"),
      auth: "none",
      summary: "Стан сайту та БД.",
    },
    {
      id: "store",
      method: "GET",
      path: "/api/store",
      url: abs("/api/store"),
      auth: "none",
      summary: "Контакти, соцмережі, валюта, посилання на сторінки.",
    },
    {
      id: "feed.catalog",
      method: "GET",
      path: CATALOG_FEED_PATH,
      url: abs(CATALOG_FEED_PATH),
      auth: "none",
      summary: "Повний JSON-каталог: категорії, товари, медіа, ціни.",
      query: { pretty: "1 — форматований JSON", format: "json — JSON у браузері" },
    },
    {
      id: "merchant.xml",
      method: "GET",
      path: "/merchant-feed.xml",
      url: abs("/merchant-feed.xml"),
      auth: "none",
      summary: "RSS/XML для Google Merchant (в наявності).",
    },
    {
      id: "categories.list",
      method: "GET",
      path: "/api/categories",
      url: abs("/api/categories"),
      auth: "none",
      summary: "Список категорій.",
    },
    {
      id: "categories.one",
      method: "GET",
      path: "/api/categories/{slug}",
      url: abs("/api/categories/{slug}"),
      auth: "none",
      summary: "Категорія за slug.",
    },
    {
      id: "subcategories.list",
      method: "GET",
      path: "/api/subcategories",
      url: abs("/api/subcategories"),
      auth: "none",
      summary: "Підкатегорії (?category_id=).",
    },
    {
      id: "products.catalog",
      method: "GET",
      path: "/api/products/catalog",
      url: abs("/api/products/catalog"),
      auth: "none",
      summary: "Скорочений список товарів для вітрини.",
      query: { limit: "кількість", offset: "зміщення" },
    },
    {
      id: "products.list",
      method: "GET",
      path: "/api/products",
      url: abs("/api/products"),
      auth: "none",
      summary: "Усі товари (адмінський список без авторизації на GET — лише читання).",
    },
    {
      id: "products.one",
      method: "GET",
      path: "/api/products/{id}",
      url: abs("/api/products/{id}"),
      auth: "none",
      summary: "Товар за числовим id з повним описом.",
    },
    {
      id: "products.by_slug",
      method: "GET",
      path: "/api/products/slug/{slug}",
      url: abs("/api/products/slug/{slug}"),
      auth: "none",
      summary: "Товар за ЧПУ (slug).",
    },
    {
      id: "products.top_sale",
      method: "GET",
      path: "/api/products/top-sale",
      url: abs("/api/products/top-sale"),
      auth: "none",
      summary: "Хіти продажів.",
    },
    {
      id: "products.limited",
      method: "GET",
      path: "/api/products/limited-edition",
      url: abs("/api/products/limited-edition"),
      auth: "none",
      summary: "Limited edition.",
    },
    {
      id: "products.season",
      method: "GET",
      path: "/api/products/season",
      url: abs("/api/products/season"),
      auth: "none",
      query: { season: "назва сезону" },
      summary: "Товари за сезоном.",
    },
    {
      id: "products.category",
      method: "GET",
      path: "/api/products/category",
      url: abs("/api/products/category"),
      auth: "none",
      query: { name: "назва категорії" },
      summary: "Товари категорії за name.",
    },
    {
      id: "products.subcategory",
      method: "GET",
      path: "/api/products/subcategory",
      url: abs("/api/products/subcategory"),
      auth: "none",
      query: { name: "назва підкатегорії" },
      summary: "Товари підкатегорії.",
    },
    {
      id: "products.stock",
      method: "GET",
      path: "/api/products/{id}/stock",
      url: abs("/api/products/{id}/stock"),
      auth: "none",
      summary: "Залишок товару.",
    },
    {
      id: "products.check_stock",
      method: "GET",
      path: "/api/products/check-stock",
      url: abs("/api/products/check-stock"),
      auth: "none",
      summary: "Перевірка наявності перед замовленням.",
      query: {
        product_id: "id товару",
        size: "розмір (M, L, …)",
        quantity: "кількість",
      },
      notes: "Також POST { items: [{ product_id, size?, quantity }] }.",
    },
    {
      id: "products.related_colors",
      method: "GET",
      path: "/api/products/related-colors",
      url: abs("/api/products/related-colors"),
      auth: "none",
      query: { product_id: "id", color: "hex або name" },
      summary: "Повʼязані товари за кольором.",
    },
    {
      id: "colors",
      method: "GET",
      path: "/api/colors",
      url: abs("/api/colors"),
      auth: "none",
      summary: "Палітра кольорів каталогу.",
    },
    {
      id: "hero",
      method: "GET",
      path: "/api/hero",
      url: abs("/api/hero"),
      auth: "none",
      summary: "Активні слайди головної.",
    },
    {
      id: "promo.validate",
      method: "POST",
      path: "/api/promo/validate",
      url: abs("/api/promo/validate"),
      auth: "none",
      body: { code: "промокод", subtotal: "сума кошика (число)" },
      summary: "Валідація промокоду.",
    },
    {
      id: "nova.cities",
      method: "GET",
      path: "/api/nova-poshta/cities",
      url: abs("/api/nova-poshta/cities"),
      auth: "none",
      query: { query: "пошук міста" },
      summary: "Міста Нова Пошта.",
    },
    {
      id: "nova.warehouses",
      method: "GET",
      path: "/api/nova-poshta/warehouses",
      url: abs("/api/nova-poshta/warehouses"),
      auth: "none",
      query: { cityRef: "Ref міста" },
      summary: "Відділення НП у місті.",
    },
    {
      id: "orders.lookup",
      method: "GET",
      path: "/api/orders/lookup",
      url: abs("/api/orders/lookup"),
      auth: agentConfigured ? "agent_key" : "none",
      summary: "Клієнт і замовлення за телефоном і/або номером замовлення.",
      query: {
        phone: "380…",
        order: "invoice_id / merchant_reference / id",
        key: "SITE_AGENT_API_KEY (якщо налаштовано)",
      },
      notes: "POST з тілом { phone, order } також підтримується.",
    },
    {
      id: "orders.by_invoice",
      method: "GET",
      path: "/api/orders/by-invoice/{invoiceId}",
      url: abs("/api/orders/by-invoice/{invoiceId}"),
      auth: "none",
      summary: "Замовлення за invoice (спрощена відповідь для success-сторінки).",
    },
    {
      id: "orders.create",
      method: "POST",
      path: "/api/orders",
      url: abs("/api/orders"),
      auth: "none",
      summary: "Створення замовлення з сайту (кошик, one-click, оплата).",
      notes: "Складне тіло — див. код checkout; не дублюється тут.",
    },
    {
      id: "contact",
      method: "POST",
      path: "/api/contact",
      url: abs("/api/contact"),
      auth: "none",
      summary: "Форма зворотного звʼязку.",
    },
    {
      id: "newsletter",
      method: "POST",
      path: "/api/newsletter/subscribe",
      url: abs("/api/newsletter/subscribe"),
      auth: "none",
      body: { email: "email" },
      summary: "Підписка на розсилку.",
    },
    {
      id: "users.profile",
      method: "GET",
      path: "/api/users/profile",
      url: abs("/api/users/profile"),
      auth: "session",
      summary: "Профіль авторизованого користувача.",
    },
    {
      id: "users.orders",
      method: "GET",
      path: "/api/users/orders",
      url: abs("/api/users/orders"),
      auth: "session",
      summary: "Замовлення користувача в кабінеті.",
    },
  ];

  return {
    schema_version: PUBLIC_API_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    site_url: getSiteBaseUrl(),
    documentation: {
      human: abs("/docs/api"),
      machine: abs("/api/docs"),
    },
    authentication: {
      agent_key_env: "SITE_AGENT_API_KEY",
      agent_key_configured: agentConfigured,
      usage:
        "Authorization: Bearer <SITE_AGENT_API_KEY> або query ?key= для endpoints з auth agent_key",
    },
    endpoints,
    groups: [
      {
        id: "meta",
        title: "Документація та стан",
        endpoint_ids: ["docs.machine", "health", "store"],
      },
      {
        id: "catalog",
        title: "Каталог",
        endpoint_ids: [
          "feed.catalog",
          "merchant.xml",
          "categories.list",
          "categories.one",
          "subcategories.list",
          "products.catalog",
          "products.one",
          "products.by_slug",
          "products.top_sale",
          "products.limited",
          "products.season",
          "products.category",
          "products.subcategory",
          "products.stock",
          "products.check_stock",
          "products.related_colors",
          "colors",
        ],
      },
      {
        id: "checkout",
        title: "Оформлення",
        endpoint_ids: [
          "promo.validate",
          "nova.cities",
          "nova.warehouses",
          "orders.create",
        ],
      },
      {
        id: "orders",
        title: "Замовлення",
        endpoint_ids: ["orders.lookup", "orders.by_invoice"],
      },
      {
        id: "content",
        title: "Контент",
        endpoint_ids: ["hero"],
      },
      {
        id: "crm",
        title: "Клієнт і розсилка",
        endpoint_ids: ["contact", "newsletter", "users.profile", "users.orders"],
      },
    ],
  };
}