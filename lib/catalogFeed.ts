import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  absoluteUrl,
  categoryCanonicalPath,
  getSiteBaseUrl,
  productCanonicalPath,
} from "@/lib/seo";
import { SITE_PRODUCT_BRAND, SITE_STORE_NAME } from "@/lib/siteBrand";
import { parseColorOptions } from "@/lib/productOptions";
import { pickFirstProductMedia } from "@/lib/getFirstProductImage";
import { compareByCatalogPriority } from "@/lib/catalogPriority";

export const CATALOG_FEED_SCHEMA_VERSION = "1.0";
export const CATALOG_FEED_PATH = "/feed/catalog";

function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const u = url.trim();
  if (u.startsWith("http://") || u.startsWith("https://")) return u;
  if (u.startsWith("/")) return absoluteUrl(u);
  return absoluteUrl(`/api/images/${u}`);
}

function stripHtmlToPlain(text: string | null | undefined): string | null {
  if (!text?.trim()) return null;
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function buildSearchText(parts: (string | null | undefined)[]): string {
  return parts
    .map((p) => (p?.trim() ? p.trim() : ""))
    .filter(Boolean)
    .join(" · ");
}

async function loadCatalogFeedUncached() {
  const [categoriesRaw, subcategoriesRaw, productsRaw] = await Promise.all([
    prisma.category.findMany({ orderBy: { id: "asc" } }),
    prisma.subcategory.findMany({ orderBy: { id: "asc" } }),
    prisma.product.findMany({
      orderBy: [{ priority: "desc" }, { id: "desc" }],
      include: {
        category: { select: { id: true, name: true, slug: true } },
        subcategory: { select: { id: true, name: true, slug: true } },
        media: { orderBy: { id: "asc" }, select: { id: true, type: true, url: true } },
        categoryLinks: { select: { categoryId: true } },
        subcategoryLinks: { select: { subcategoryId: true } },
        giftProduct: {
          select: {
            id: true,
            name: true,
            slug: true,
            price: true,
            article: true,
          },
        },
      },
    }),
  ]);

  const subByCategory = new Map<number, typeof subcategoriesRaw>();
  for (const sc of subcategoriesRaw) {
    const list = subByCategory.get(sc.categoryId) ?? [];
    list.push(sc);
    subByCategory.set(sc.categoryId, list);
  }

  function subcategoryUrl(categoryId: number, subName: string): string {
    const cat = categoriesRaw.find((c) => c.id === categoryId);
    if (!cat) {
      return absoluteUrl(
        `/catalog?${new URLSearchParams({ subcategory: subName }).toString()}`
      );
    }
    const base = categoryCanonicalPath(cat.slug, cat.name);
    const q = new URLSearchParams({ subcategory: subName });
    return absoluteUrl(`${base}?${q.toString()}`);
  }

  const categories = categoriesRaw
    .map((c) => {
      const subs = (subByCategory.get(c.id) ?? []).map((sc) => ({
        id: sc.id,
        name: sc.name,
        slug: sc.slug,
        category_id: sc.categoryId,
        url: subcategoryUrl(sc.categoryId, sc.name),
      }));

      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        description_plain: stripHtmlToPlain(c.description),
        priority: c.priority,
        media: {
          type: c.mediaType,
          url: resolveAssetUrl(c.mediaUrl),
        },
        url: absoluteUrl(categoryCanonicalPath(c.slug, c.name)),
        subcategories: subs,
        product_ids: [] as number[],
      };
    })
  .sort(compareByCatalogPriority);

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const subcategoryIndex = subcategoriesRaw.map((sc) => ({
    id: sc.id,
    name: sc.name,
    slug: sc.slug,
    category_id: sc.categoryId,
    category_name:
      categoriesRaw.find((c) => c.id === sc.categoryId)?.name ?? null,
    url: subcategoryUrl(sc.categoryId, sc.name),
  }));

  const products = productsRaw.map((p) => {
    const categoryIds = Array.from(
      new Set([
        ...p.categoryLinks.map((cl) => cl.categoryId),
        ...(p.categoryId ? [p.categoryId] : []),
      ])
    );
    const subcategoryIds = Array.from(
      new Set([
        ...p.subcategoryLinks.map((sl) => sl.subcategoryId),
        ...(p.subcategoryId ? [p.subcategoryId] : []),
      ])
    );

    for (const cid of categoryIds) {
      categoryById.get(cid)?.product_ids.push(p.id);
    }

    const price = Number(p.price);
    const oldPrice = p.oldPrice != null ? Number(p.oldPrice) : null;
    const path = productCanonicalPath(p.slug, p.id);
    const media = p.media.map((m) => ({
      id: m.id,
      type: m.type,
      url: resolveAssetUrl(m.url) ?? m.url,
    }));
    const firstMedia = pickFirstProductMedia(media);
    const colorOptions = parseColorOptions(p.colorOptions ?? []);

    const content = {
      subtitle: p.subtitle,
      main_info: p.mainInfo,
      short_description: p.shortDescription,
      description: p.description,
      main_action: p.mainAction,
      indications_for_use: p.indicationsForUse,
      benefits: p.benefits,
      full_composition: p.fullComposition,
      usage_method: p.usageMethod,
      contraindications: p.contraindications,
      storage_conditions: p.storageConditions,
      fabric_composition: p.fabricComposition,
      lining_description: p.liningDescription,
      release_form: p.releaseForm,
      course: p.course,
      package_weight: p.packageWeight,
    };

    const contentPlain = Object.fromEntries(
      Object.entries(content).map(([k, v]) => [k, stripHtmlToPlain(v)])
    ) as Record<string, string | null>;

    const categoriesResolved = categoryIds.map((id) => {
      const cat = categoryById.get(id);
      return {
        id,
        name: cat?.name ?? p.category?.name ?? null,
        slug: cat?.slug ?? p.category?.slug ?? null,
        url: cat?.url ?? null,
      };
    });

    const subcategoriesResolved = subcategoryIds.map((id) => {
      const sc = subcategoryIndex.find((s) => s.id === id);
      return {
        id,
        name: sc?.name ?? p.subcategory?.name ?? null,
        slug: sc?.slug ?? p.subcategory?.slug ?? null,
        category_id: sc?.category_id ?? p.subcategoryId,
        url: sc?.url ?? null,
      };
    });

    const inStock = p.inStock === true && p.stock > 0;

    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      article: p.article,
      brand: SITE_PRODUCT_BRAND,
      urls: {
        product: absoluteUrl(path),
        path,
        catalog: absoluteUrl("/catalog"),
      },
      pricing: {
        currency: "UAH",
        price,
        old_price: oldPrice,
        discount_percentage: p.discountPercentage,
        has_discount:
          oldPrice != null && oldPrice > price
            ? true
            : (p.discountPercentage ?? 0) > 0,
      },
      availability: {
        in_stock: p.inStock,
        stock_units: p.stock,
        purchasable: inStock,
        is_limited_edition: p.limitedEdition,
      },
      taxonomy: {
        category_id: p.categoryId,
        subcategory_id: p.subcategoryId,
        category_ids: categoryIds,
        subcategory_ids: subcategoryIds,
        categories: categoriesResolved,
        subcategories: subcategoriesResolved,
        season: p.season ?? [],
      },
      flags: {
        top_sale: p.topSale,
        is_hit: p.isHit,
        is_new: p.isNew,
        is_promo: p.isPromo,
        limited_edition: p.limitedEdition,
        dietitian_approved: p.dietitianApproved,
        free_delivery_badge: p.freeDeliveryBadge,
        is_kit: p.isKit,
        has_lining: p.hasLining,
        white_color_surcharge_enabled: p.whiteColorSurchargeEnabled,
      },
      priority: p.priority,
      media: {
        items: media,
        primary_image: firstMedia
          ? { type: firstMedia.type, url: resolveAssetUrl(firstMedia.url) ?? firstMedia.url }
          : null,
      },
      variants: {
        colors: colorOptions,
        size_variants: p.sizeVariants ?? [],
        kit_options: p.kitOptions ?? null,
      },
      apparel: {
        fabric_composition: p.fabricComposition,
        has_lining: p.hasLining,
        lining_description: p.liningDescription,
      },
      relations: {
        gift_product_id: p.giftProductId,
        gift_product: p.giftProduct
          ? {
              id: p.giftProduct.id,
              name: p.giftProduct.name,
              slug: p.giftProduct.slug,
              article: p.giftProduct.article,
              price: Number(p.giftProduct.price),
              url: absoluteUrl(
                productCanonicalPath(p.giftProduct.slug, p.giftProduct.id)
              ),
            }
          : null,
        bought_together_ids: p.boughtTogetherIds ?? [],
        pair_together_ids: p.pairTogetherIds ?? [],
      },
      integrations: {
        crm_product_id: p.crmProductId,
      },
      content,
      content_plain: contentPlain,
      summary: buildSearchText([
        p.name,
        p.subtitle,
        p.shortDescription,
        `${price} грн`,
        categoriesResolved.map((c) => c.name).join(", "),
      ]),
      search_text: buildSearchText([
        p.name,
        p.article,
        p.subtitle,
        p.shortDescription,
        p.description,
        p.mainInfo,
        p.benefits,
        p.fabricComposition,
        categoriesResolved.map((c) => c.name).join(" "),
        subcategoriesResolved.map((s) => s.name).join(" "),
        colorOptions.map((c) => c.name).join(" "),
      ]),
      created_at: p.createdAt.toISOString(),
    };
  });

  products.sort(compareByCatalogPriority);

  const base = getSiteBaseUrl();
  const generatedAt = new Date().toISOString();

  return {
    schema_version: CATALOG_FEED_SCHEMA_VERSION,
    feed: "13pm-catalog",
    generated_at: generatedAt,
    site: {
      name: SITE_STORE_NAME,
      brand: SITE_PRODUCT_BRAND,
      locale: "uk-UA",
      currency: "UAH",
      url: base,
    },
    endpoints: {
      self: absoluteUrl(CATALOG_FEED_PATH),
      catalog_page: absoluteUrl("/catalog"),
      product_url_template: `${base}/product/{slug_or_id}`,
      category_url_template: `${base}/catalog/{slug}`,
      api_catalog_lite: absoluteUrl("/api/products/catalog"),
    },
    documentation: {
      purpose:
        "Машиночитаний каталог товарів і категорій для AI-агентів, пошуку та інтеграцій.",
      usage:
        "Публічний GET, без авторизації. Accept: application/json. Опційно ?compact=1 та ?pretty=1.",
      access: "public",
      fields:
        "products[] містить ціни, наявність, медіа (absolute URL), варіанти (колір/розмір/комплект), повний текст (content + content_plain), taxonomy і звʼязки між товарами.",
    },
    stats: {
      categories_count: categories.length,
      subcategories_count: subcategoryIndex.length,
      products_count: products.length,
      in_stock_count: products.filter((p) => p.availability.purchasable).length,
    },
    categories,
    subcategories: subcategoryIndex,
    products,
    indexes: {
      products_by_category: Object.fromEntries(
        categories.map((c) => [String(c.id), [...new Set(c.product_ids)].sort((a, b) => a - b)])
      ),
    },
  };
}

async function _buildCatalogFeed() {
  return loadCatalogFeedUncached();
}

export const getCatalogFeed = unstable_cache(
  _buildCatalogFeed,
  ["catalog-feed-v1"],
  {
    revalidate: 600,
    tags: ["products", "categories", "catalog-feed"],
  }
);

export type CatalogFeedPayload = Awaited<ReturnType<typeof loadCatalogFeedUncached>>;

/** Спрощений вигляд без дублювання HTML (для великих агентів). */
export function compactCatalogFeed(feed: CatalogFeedPayload): CatalogFeedPayload {
  return {
    ...feed,
    products: feed.products.map((p) => {
      const { content, ...rest } = p;
      void content;
      return {
        ...rest,
        content: {
          subtitle: p.content.subtitle,
          short_description: p.content.short_description,
          description: null,
          main_info: null,
          main_action: null,
          indications_for_use: null,
          benefits: null,
          full_composition: null,
          usage_method: null,
          contraindications: null,
          storage_conditions: null,
          fabric_composition: p.content.fabric_composition,
          lining_description: p.content.lining_description,
          release_form: p.content.release_form,
          course: p.content.course,
          package_weight: p.content.package_weight,
        },
        content_plain: {
          ...p.content_plain,
          description: p.content_plain.description,
        },
      };
    }),
  };
}
