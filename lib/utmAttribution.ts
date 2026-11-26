/** Ключ sessionStorage для UTM (узгоджено з SiteTrafficTracker). */
export const LANDING_UTM_STORAGE_KEY = "site_landing_utm";

export type UtmAttribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
};

const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

function clean(value: string | null | undefined): string | undefined {
  const v = value?.trim();
  return v ? v.slice(0, 200) : undefined;
}

/** Зчитує UTM з URL (browser). */
export function readUtmFromSearch(search: string): UtmAttribution {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const out: UtmAttribution = {};
  for (const key of UTM_KEYS) {
    const v = clean(params.get(key));
    if (v) out[key] = v;
  }
  return out;
}

/** Зберігає / мерджить UTM у sessionStorage (перший візит сесії виграє порожні поля). */
export function captureUtmInSession(search = typeof window !== "undefined" ? window.location.search : ""): UtmAttribution {
  if (typeof window === "undefined") return {};
  const fromUrl = readUtmFromSearch(search);
  let stored: UtmAttribution = {};
  try {
    const raw = sessionStorage.getItem(LANDING_UTM_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw) as UtmAttribution;
  } catch {
    stored = {};
  }

  const merged: UtmAttribution = { ...stored };
  for (const key of UTM_KEYS) {
    if (!merged[key] && fromUrl[key]) merged[key] = fromUrl[key];
  }

  try {
    sessionStorage.setItem(LANDING_UTM_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    /* ignore */
  }
  return merged;
}

/** Читає збережені UTM для відправки з замовленням. */
export function getStoredUtmAttribution(): UtmAttribution {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(LANDING_UTM_STORAGE_KEY);
    if (!raw) return captureUtmInSession();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: UtmAttribution = {};
    for (const key of UTM_KEYS) {
      const v = clean(typeof parsed[key] === "string" ? parsed[key] : undefined);
      // підтримка старого формату camelCase з SiteTrafficTracker
      const camel =
        key === "utm_source"
          ? "utmSource"
          : key === "utm_medium"
            ? "utmMedium"
            : key === "utm_campaign"
              ? "utmCampaign"
              : key === "utm_term"
                ? "utmTerm"
                : "utmContent";
      const fromCamel = clean(
        typeof parsed[camel] === "string" ? (parsed[camel] as string) : undefined
      );
      if (v) out[key] = v;
      else if (fromCamel) out[key] = fromCamel;
    }
    return out;
  } catch {
    return {};
  }
}

const UTM_CAMEL: Record<(typeof UTM_KEYS)[number], string> = {
  utm_source: "utmSource",
  utm_medium: "utmMedium",
  utm_campaign: "utmCampaign",
  utm_term: "utmTerm",
  utm_content: "utmContent",
};

/** Нормалізація UTM з тіла API (сервер). Підтримує snake_case і camelCase. */
export function normalizeUtmFromBody(body: unknown): UtmAttribution {
  if (!body || typeof body !== "object") return {};
  const src = body as Record<string, unknown>;
  const out: UtmAttribution = {};
  for (const key of UTM_KEYS) {
    const snake = clean(typeof src[key] === "string" ? src[key] : undefined);
    const camelKey = UTM_CAMEL[key];
    const camel = clean(
      typeof src[camelKey] === "string" ? (src[camelKey] as string) : undefined
    );
    if (snake) out[key] = snake;
    else if (camel) out[key] = camel;
  }
  return out;
}

export function utmAttributionIsEmpty(utm?: UtmAttribution | null): boolean {
  if (!utm) return true;
  return !UTM_KEYS.some((key) => Boolean(utm[key]));
}

/** Для збереження в Prisma / читання з Order. */
export function utmToOrderFields(utm?: UtmAttribution | null): {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
} {
  return {
    utmSource: utm?.utm_source ?? null,
    utmMedium: utm?.utm_medium ?? null,
    utmCampaign: utm?.utm_campaign ?? null,
    utmTerm: utm?.utm_term ?? null,
    utmContent: utm?.utm_content ?? null,
  };
}

export function utmFromOrderFields(order: {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmTerm?: string | null;
  utmContent?: string | null;
}): UtmAttribution {
  const out: UtmAttribution = {};
  if (order.utmSource) out.utm_source = order.utmSource;
  if (order.utmMedium) out.utm_medium = order.utmMedium;
  if (order.utmCampaign) out.utm_campaign = order.utmCampaign;
  if (order.utmTerm) out.utm_term = order.utmTerm;
  if (order.utmContent) out.utm_content = order.utmContent;
  return out;
}
