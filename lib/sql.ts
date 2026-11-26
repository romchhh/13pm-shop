import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { applyCategoryMediaFallback } from "@/lib/categoryMediaFallback";
import { dedupeCatalogBySizeGroup } from "@/lib/dedupeCatalogBySizeGroup";
import { unlink } from "fs/promises";
import path from "path";
import { unstable_cache } from "next/cache";
import {
  buildSizeVariantsForGroup,
  parseColorOptions,
  parseSizeVariants,
  serializeSizeVariants,
} from "./productOptions";
import { textToSlug, ensureUniqueSlug } from "./slug";
import { resolveArticleForDatabase } from "./productArticle";
import { pickFirstProductMedia } from "./getFirstProductImage";
import { normalizePairTogetherIds } from "./colorLinkGroups";
import { compareByCatalogPriority } from "./catalogPriority";

// Keep sql template literal for backward compatibility (used in migrate route)
// This will be deprecated but kept for now
import { Pool } from "pg";
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});

export const sql = Object.assign(
  async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let query = strings[0];
    for (let i = 0; i < values.length; i++) {
      query += `$${i + 1}` + strings[i + 1];
    }
    const result = await pool.query(query, values);
    return result.rows;
  },
  {
    query: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      let query = strings[0];
      for (let i = 0; i < values.length; i++) {
        query += `$${i + 1}` + strings[i + 1];
      }
      const result = await pool.query(query, values);
      return result.rows;
    },
  }
);

// =====================
// 👕 PRODUCTS
// =====================

const PRODUCT_CATALOG_ORDER = [{ id: "desc" as const }];

// Get all products - optimized for catalog list (only first photo)
async function _sqlGetAllProducts() {
  const products = (await prisma.product.findMany({
    orderBy: PRODUCT_CATALOG_ORDER,
    include: {
      category: {
        select: { name: true },
      },
      subcategory: {
        select: { name: true },
      },
      media: {
        take: 12,
        orderBy: { id: "asc" },
        select: {
          type: true,
          url: true,
        },
      },
      categoryLinks: {
        select: { categoryId: true },
      },
      subcategoryLinks: {
        select: { subcategoryId: true },
      },
    } as any,
  })) as any[];

  return products.map((p: any) => ({
    id: p.id,
    name: p.name,
    slug: p.slug ?? null,
    subtitle: p.subtitle ?? null,
    price: Number(p.price),
    description: p.description,
    old_price: p.oldPrice ? Number(p.oldPrice) : null,
    discount_percentage: p.discountPercentage,
    priority: p.priority ?? 0,
    is_hit: p.isHit ?? false,
    top_sale: p.topSale ?? false,
    limited_edition: p.limitedEdition ?? false,
    dietitian_approved: p.dietitianApproved ?? false,
    is_promo: p.isPromo ?? false,
    free_delivery_badge: (p as any).freeDeliveryBadge ?? false,
    gift_product_id: p.giftProductId ?? null,
    category_id: p.categoryId,
    category_ids: Array.from(
      new Set([
        ...(((p as any).categoryLinks as { categoryId: number }[] | undefined)?.map(
          (cl) => cl.categoryId
        ) ?? []),
        ...(p.categoryId ? [p.categoryId] : []),
      ])
    ),
    subcategory_id: p.subcategoryId,
    subcategory_ids: Array.from(
      new Set([
        ...(((p as any).subcategoryLinks as { subcategoryId: number }[] | undefined)?.map(
          (sl) => sl.subcategoryId
        ) ?? []),
        ...(p.subcategoryId ? [p.subcategoryId] : []),
      ])
    ),
    stock: p.stock,
    in_stock: p.inStock,
    created_at: p.createdAt,
    category_name: p.category?.name || null,
    subcategory_name: p.subcategory?.name || null,
    package_weight: p.packageWeight ?? null,
    course: p.course ?? null,
    first_media: pickFirstProductMedia(p.media),
    is_new: (p as any).isNew ?? false,
    size_variants: (p as any).sizeVariants ?? [],
    is_kit: (p as any).isKit === true,
    kit_options: (p as any).kitOptions ?? null,
    color_options: parseColorOptions((p as any).colorOptions ?? []),
    white_color_surcharge_enabled: (p as any).whiteColorSurchargeEnabled ?? true,
    pair_together_ids: (p as any).pairTogetherIds ?? [],
  })).sort(compareByCatalogPriority);
}

// Cached version with 20 minute revalidation
export const sqlGetAllProducts = unstable_cache(
  _sqlGetAllProducts,
  ['all-products'],
  {
    revalidate: 1200, // 20 minutes
    tags: ['products'],
  }
);

/** Каталог: один представник на групу розмірів (перший у size_variants). */
async function _sqlGetCatalogProducts() {
  const products = await _sqlGetAllProducts();
  return dedupeCatalogBySizeGroup(products);
}

export const sqlGetCatalogProducts = unstable_cache(
  _sqlGetCatalogProducts,
  ['catalog-products-list'],
  {
    revalidate: 1200,
    tags: ['products'],
  }
);

// Get one product by ID with media and stock
export async function sqlGetProduct(id: number) {
  return unstable_cache(
    async () => {
      const product = await prisma.product.findUnique({
        where: { id },
        include: {
          category: { select: { name: true, slug: true, description: true } },
          subcategory: { select: { name: true } },
          media: { orderBy: { id: "asc" }, select: { type: true, url: true } },
          categoryLinks: { select: { categoryId: true } },
          subcategoryLinks: { select: { subcategoryId: true } },
          giftProduct: {
            select: {
              id: true,
              name: true,
              slug: true,
              price: true,
              oldPrice: true,
              discountPercentage: true,
              media: { take: 1, orderBy: { id: "asc" }, select: { type: true, url: true } },
            },
          },
        } as any,
      });

      if (!product) return null;

      return {
        id: product.id,
        name: product.name,
        slug: product.slug ?? null,
        article: (product as any).article ?? null,
        subtitle: product.subtitle ?? null,
        release_form: product.releaseForm ?? null,
        course: product.course ?? null,
        package_weight: product.packageWeight ?? null,
        main_info: product.mainInfo ?? null,
        short_description: product.shortDescription ?? null,
        description: product.description ?? null,
        main_action: product.mainAction ?? null,
        indications_for_use: product.indicationsForUse ?? null,
        benefits: product.benefits ?? null,
        full_composition: product.fullComposition ?? null,
        usage_method: product.usageMethod ?? null,
        contraindications: product.contraindications ?? null,
        storage_conditions: product.storageConditions ?? null,
        price: Number(product.price),
        old_price: product.oldPrice ? Number(product.oldPrice) : null,
        discount_percentage: product.discountPercentage,
        priority: product.priority,
        top_sale: product.topSale,
        in_stock: product.inStock,
        limited_edition: product.limitedEdition,
        is_hit: (product as any).isHit ?? false,
        dietitian_approved: (product as any).dietitianApproved ?? false,
        is_promo: (product as any).isPromo ?? false,
        free_delivery_badge: (product as any).freeDeliveryBadge ?? false,
        stock: product.stock,
        category_id: product.categoryId,
        category_ids: Array.from(
          new Set([
            ...(((product as any).categoryLinks as { categoryId: number }[] | undefined)?.map(
              (cl) => cl.categoryId
            ) ?? []),
            ...(product.categoryId ? [product.categoryId] : []),
          ])
        ),
        subcategory_id: product.subcategoryId,
        subcategory_ids: Array.from(
          new Set([
            ...(((product as any).subcategoryLinks as { subcategoryId: number }[] | undefined)?.map(
              (sl) => sl.subcategoryId
            ) ?? []),
            ...(product.subcategoryId ? [product.subcategoryId] : []),
          ])
        ),
        fabric_composition: (product as any).fabricComposition ?? null,
        has_lining: (product as any).hasLining,
        lining_description: (product as any).liningDescription ?? null,
        category_name: (product as any).category?.name || null,
        category_slug: (product as any).category?.slug ?? null,
        category_description: (product as any).category?.description ?? null,
        subcategory_name: (product as any).subcategory?.name || null,
        media: ((product as any).media as { type: string; url: string }[]).map(
          (m) => ({ type: m.type, url: m.url })
        ),
        gift_product: (product as any).giftProduct
          ? {
              id: (product as any).giftProduct.id,
              name: (product as any).giftProduct.name,
              slug: (product as any).giftProduct.slug ?? null,
              price: Number((product as any).giftProduct.price),
              old_price: (product as any).giftProduct.oldPrice ? Number((product as any).giftProduct.oldPrice) : null,
              discount_percentage: (product as any).giftProduct.discountPercentage ?? null,
              first_media: (product as any).giftProduct.media?.[0]
                ? { type: (product as any).giftProduct.media[0].type, url: (product as any).giftProduct.media[0].url }
                : null,
            }
          : null,
        bought_together_ids: (product as any).boughtTogetherIds ?? [],
        pair_together_ids: (product as any).pairTogetherIds ?? [],
        color_options: parseColorOptions((product as any).colorOptions ?? []),
        size_variants: (product as any).sizeVariants ?? [],
        is_kit: (product as any).isKit === true,
        kit_options: (product as any).kitOptions ?? null,
        white_color_surcharge_enabled:
          (product as any).whiteColorSurchargeEnabled ?? true,
        is_new: (product as any).isNew ?? false,
      };
    },
    [`product-${id}`],
    { revalidate: 1200, tags: ['products', `product-${id}`] }
  )();
}

// Get one product by slug (ЧПУ)
export async function sqlGetProductBySlug(slug: string) {
  const product = (await prisma.product.findUnique({
    where: { slug: slug || undefined },
    include: {
      category: { select: { name: true, slug: true, description: true } },
      subcategory: { select: { name: true } },
      media: { orderBy: { id: "asc" }, select: { type: true, url: true } },
      categoryLinks: { select: { categoryId: true } },
      subcategoryLinks: { select: { subcategoryId: true } },
      giftProduct: {
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          oldPrice: true,
          discountPercentage: true,
          media: { take: 1, orderBy: { id: "asc" }, select: { type: true, url: true } },
        },
      },
    } as any,
  })) as any;
  if (!product) return null;
  return {
    id: product.id,
    name: product.name,
    slug: product.slug ?? null,
    article: product.article ?? null,
    subtitle: product.subtitle ?? null,
    release_form: product.releaseForm ?? null,
    course: product.course ?? null,
    package_weight: product.packageWeight ?? null,
    main_info: product.mainInfo ?? null,
    short_description: product.shortDescription ?? null,
    description: product.description ?? null,
    main_action: product.mainAction ?? null,
    indications_for_use: product.indicationsForUse ?? null,
    benefits: product.benefits ?? null,
    full_composition: product.fullComposition ?? null,
    usage_method: product.usageMethod ?? null,
    contraindications: product.contraindications ?? null,
    storage_conditions: product.storageConditions ?? null,
    price: Number(product.price),
    old_price: product.oldPrice ? Number(product.oldPrice) : null,
    discount_percentage: product.discountPercentage,
    priority: product.priority,
    top_sale: product.topSale,
    in_stock: product.inStock,
    limited_edition: product.limitedEdition,
    is_hit: product.isHit ?? false,
    dietitian_approved: product.dietitianApproved ?? false,
    is_promo: product.isPromo ?? false,
    free_delivery_badge: (product as any).freeDeliveryBadge ?? false,
    stock: product.stock,
    category_id: product.categoryId,
    category_ids: Array.from(
      new Set([
        ...(((product as any).categoryLinks as { categoryId: number }[] | undefined)?.map(
          (cl) => cl.categoryId
        ) ?? []),
        ...(product.categoryId ? [product.categoryId] : []),
      ])
    ),
    subcategory_id: product.subcategoryId,
    subcategory_ids: Array.from(
      new Set([
        ...(((product as any).subcategoryLinks as { subcategoryId: number }[] | undefined)?.map(
          (sl) => sl.subcategoryId
        ) ?? []),
        ...(product.subcategoryId ? [product.subcategoryId] : []),
      ])
    ),
    fabric_composition: product.fabricComposition ?? null,
    has_lining: product.hasLining,
    lining_description: product.liningDescription ?? null,
    category_name: product.category?.name || null,
    subcategory_name: product.subcategory?.name || null,
    category_slug: product.category?.slug ?? null,
    category_description: product.category?.description ?? null,
    media: product.media.map((m: any) => ({ type: m.type, url: m.url })),
    gift_product: product.giftProduct
      ? {
          id: product.giftProduct.id,
          name: product.giftProduct.name,
          slug: product.giftProduct.slug ?? null,
          price: Number(product.giftProduct.price),
          old_price: product.giftProduct.oldPrice ? Number(product.giftProduct.oldPrice) : null,
          discount_percentage: product.giftProduct.discountPercentage ?? null,
          first_media: product.giftProduct.media?.[0]
            ? { type: product.giftProduct.media[0].type, url: product.giftProduct.media[0].url }
            : null,
        }
      : null,
    bought_together_ids: product.boughtTogetherIds ?? [],
    pair_together_ids: product.pairTogetherIds ?? [],
    color_options: parseColorOptions(product.colorOptions ?? []),
    size_variants: product.sizeVariants ?? [],
    is_kit: product.isKit === true,
    kit_options: product.kitOptions ?? null,
    white_color_surcharge_enabled: product.whiteColorSurchargeEnabled ?? true,
    is_new: product.isNew ?? false,
  };
}

// Get products by category name
export async function sqlGetProductsByCategory(categoryName: string) {
  return unstable_cache(
    async () => {
      const products = (await prisma.product.findMany({
        where: {
          OR: [
            {
              category: {
                name: categoryName,
              },
            },
            {
              categoryLinks: {
                some: {
                  category: {
                    name: categoryName,
                  },
                },
              },
            },
          ],
        } as any,
        orderBy: PRODUCT_CATALOG_ORDER,
        include: {
          category: {
            select: { name: true },
          },
          subcategory: {
            select: { name: true },
          },
          categoryLinks: {
            select: { categoryId: true },
          },
          media: {
            take: 12,
            orderBy: { id: "asc" },
            select: {
              type: true,
              url: true,
            },
          },
        } as any,
      })) as any[];

      const mapped = products.map((p: any) => ({
        id: p.id,
        name: p.name,
        slug: p.slug ?? null,
        subtitle: p.subtitle ?? null,
        price: Number(p.price),
        old_price: p.oldPrice ? Number(p.oldPrice) : null,
        discount_percentage: p.discountPercentage,
        priority: p.priority ?? 0,
        top_sale: p.topSale,
        limited_edition: p.limitedEdition,
        is_hit: p.isHit ?? false,
        dietitian_approved: p.dietitianApproved ?? false,
        is_promo: p.isPromo ?? false,
        free_delivery_badge: (p as any).freeDeliveryBadge ?? false,
        gift_product_id: p.giftProductId ?? null,
        category_id: p.categoryId,
        subcategory_id: p.subcategoryId,
        category_ids: Array.from(
          new Set([
            ...(((p as any).categoryLinks as { categoryId: number }[] | undefined)?.map(
              (cl) => cl.categoryId
            ) ?? []),
            ...(p.categoryId ? [p.categoryId] : []),
          ])
        ),
        stock: p.stock,
        in_stock: p.inStock,
        category_name: p.category?.name || null,
        subcategory_name: p.subcategory?.name || null,
        package_weight: p.packageWeight ?? null,
        course: p.course ?? null,
        first_media: pickFirstProductMedia(p.media),
        is_new: (p as any).isNew ?? false,
        size_variants: (p as any).sizeVariants ?? [],
        color_options: parseColorOptions((p as any).colorOptions ?? []),
        white_color_surcharge_enabled: (p as any).whiteColorSurchargeEnabled ?? true,
      }));
      return dedupeCatalogBySizeGroup(mapped).sort(compareByCatalogPriority);
    },
    [`products-by-category-${categoryName}`],
    {
      revalidate: 1200, // 20 minutes
      tags: ['products', `category-${categoryName}`],
    }
  )();
}

// Get products by subcategory name
export async function sqlGetProductsBySubcategoryName(name: string) {
  return unstable_cache(
    async () => {
      const products = (await prisma.product.findMany({
        where: {
          OR: [
            {
              subcategory: {
                name: {
                  equals: name,
                  mode: "insensitive",
                },
              },
            },
            {
              subcategoryLinks: {
                some: {
                  subcategory: {
                    name: {
                      equals: name,
                      mode: "insensitive",
                    },
                  },
                },
              },
            },
          ],
        } as any,
        orderBy: PRODUCT_CATALOG_ORDER,
        include: {
          category: {
            select: { name: true },
          },
          subcategory: {
            select: { name: true },
          },
          categoryLinks: {
            select: { categoryId: true },
          },
          subcategoryLinks: {
            select: { subcategoryId: true },
          },
          media: {
            take: 12,
            orderBy: { id: "asc" },
            select: {
              type: true,
              url: true,
            },
          },
        } as any,
      })) as any[];

      const mapped = products.map((p: any) => ({
        id: p.id,
        name: p.name,
        slug: p.slug ?? null,
        subtitle: p.subtitle ?? null,
        price: Number(p.price),
        old_price: p.oldPrice ? Number(p.oldPrice) : null,
        discount_percentage: p.discountPercentage,
        priority: p.priority ?? 0,
        top_sale: p.topSale,
        limited_edition: p.limitedEdition,
        is_hit: p.isHit ?? false,
        dietitian_approved: p.dietitianApproved ?? false,
        is_promo: p.isPromo ?? false,
        free_delivery_badge: (p as any).freeDeliveryBadge ?? false,
        gift_product_id: p.giftProductId ?? null,
        category_id: p.categoryId,
        subcategory_id: p.subcategoryId,
        category_ids: Array.from(
          new Set([
            ...(((p as any).categoryLinks as { categoryId: number }[] | undefined)?.map(
              (cl) => cl.categoryId
            ) ?? []),
            ...(p.categoryId ? [p.categoryId] : []),
          ])
        ),
        subcategory_ids: Array.from(
          new Set([
            ...(((p as any).subcategoryLinks as { subcategoryId: number }[] | undefined)?.map(
              (sl) => sl.subcategoryId
            ) ?? []),
            ...(p.subcategoryId ? [p.subcategoryId] : []),
          ])
        ),
        stock: p.stock,
        in_stock: p.inStock,
        category_name: p.category?.name || null,
        subcategory_name: p.subcategory?.name || null,
        package_weight: p.packageWeight ?? null,
        course: p.course ?? null,
        first_media: pickFirstProductMedia(p.media),
        is_new: (p as any).isNew ?? false,
        size_variants: (p as any).sizeVariants ?? [],
        color_options: parseColorOptions((p as any).colorOptions ?? []),
        white_color_surcharge_enabled: (p as any).whiteColorSurchargeEnabled ?? true,
      }));
      return dedupeCatalogBySizeGroup(mapped).sort(compareByCatalogPriority);
    },
    [`products-by-subcategory-${name}`],
    {
      revalidate: 1200, // 20 minutes
      tags: ['products', `subcategory-${name}`],
    }
  )();
}

const homeCarouselProductInclude = {
  category: { select: { name: true } },
  subcategory: { select: { name: true } },
  media: {
    take: 12,
    orderBy: { id: "asc" as const },
    select: { type: true, url: true },
  },
};

function mapHomeCarouselProduct(p: {
  id: number;
  name: string;
  slug: string | null;
  subtitle: string | null;
  price: unknown;
  oldPrice: unknown;
  discountPercentage: number | null;
  priority?: number | null;
  topSale: boolean;
  limitedEdition: boolean;
  isHit: boolean;
  isNew?: boolean;
  isPromo?: boolean;
  giftProductId?: number | null;
  inStock: boolean;
  stock: number;
  category?: { name: string } | null;
  subcategory?: { name: string } | null;
  media: { type: string; url: string }[];
}) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug ?? null,
    subtitle: p.subtitle ?? null,
    price: Number(p.price),
    old_price: p.oldPrice ? Number(p.oldPrice) : null,
    discount_percentage: p.discountPercentage,
    priority: (p as { priority?: number }).priority ?? 0,
    top_sale: p.topSale,
    limited_edition: p.limitedEdition,
    is_hit: p.isHit ?? false,
    is_new: p.isNew ?? false,
    is_promo: p.isPromo ?? false,
    gift_product_id: p.giftProductId ?? null,
    in_stock: p.inStock,
    stock: p.stock,
    category_name: p.category?.name || null,
    subcategory_name: p.subcategory?.name || null,
    first_media: pickFirstProductMedia(p.media),
    size_variants: (p as { sizeVariants?: unknown }).sizeVariants ?? [],
  };
}

// Get hit products (плашка «Хіт» на картці)
async function _sqlGetTopSaleProducts() {
  const products = await prisma.product.findMany({
    where: { isHit: true },
    orderBy: PRODUCT_CATALOG_ORDER,
    include: homeCarouselProductInclude,
  });

  return dedupeCatalogBySizeGroup(products.map((p) => mapHomeCarouselProduct(p))).sort(
    compareByCatalogPriority
  );
}

// Cached version with 20 minute revalidation
export const sqlGetTopSaleProducts = unstable_cache(
  _sqlGetTopSaleProducts,
  ['hit-products'],
  {
    revalidate: 1200, // 20 minutes
    tags: ['products'],
  }
);

// Get new products (плашка NEW на картці)
async function _sqlGetLimitedEditionProducts() {
  const products = await prisma.product.findMany({
    where: { isNew: true },
    orderBy: PRODUCT_CATALOG_ORDER,
    include: homeCarouselProductInclude,
  });

  return dedupeCatalogBySizeGroup(products.map((p) => mapHomeCarouselProduct(p))).sort(
    compareByCatalogPriority
  );
}

// Cached version with 20 minute revalidation
export const sqlGetLimitedEditionProducts = unstable_cache(
  _sqlGetLimitedEditionProducts,
  ['new-products'],
  {
    revalidate: 1200, // 20 minutes
    tags: ['products'],
  }
);

// Create new product
export async function sqlPostProduct(product: {
  name: string;
  article?: string | null;
  subtitle?: string | null;
  release_form?: string | null;
  course?: string | null;
  package_weight?: string | null;
  main_info?: string | null;
  short_description?: string | null;
  description?: string | null;
  main_action?: string | null;
  indications_for_use?: string | null;
  benefits?: string | null;
  full_composition?: string | null;
  usage_method?: string | null;
  contraindications?: string | null;
  storage_conditions?: string | null;
  price: number;
  old_price?: number | null;
  discount_percentage?: number | null;
  priority?: number;
  top_sale?: boolean;
  in_stock?: boolean;
  limited_edition?: boolean;
  is_hit?: boolean;
  dietitian_approved?: boolean;
  is_promo?: boolean;
  free_delivery_badge?: boolean;
  gift_product_id?: number | null;
  bought_together_ids?: number[];
  pair_together_ids?: number[];
  color_options?: unknown;
  white_color_surcharge_enabled?: boolean;
  size_variants?: unknown;
  is_kit?: boolean;
  kit_options?: unknown;
  is_new?: boolean;
  season?: string[];
  stock?: number;
  category_id?: number | null;
  subcategory_id?: number | null;
  fabric_composition?: string | null;
  has_lining?: boolean;
  lining_description?: string | null;
  media?: { type: string; url: string }[];
  category_ids?: number[];
  subcategory_ids?: number[];
}) {
  const baseSlug = textToSlug(product.name);
  const slug = await ensureUniqueSlug(baseSlug, (s) =>
    prisma.product.findFirst({ where: { slug: s } }).then(Boolean)
  );

  const article = await resolveArticleForDatabase(
    product.article,
    product.name,
    (a) => prisma.product.findFirst({ where: { article: a } }).then(Boolean)
  );

  const created = await prisma.product.create({
    data: {
      name: product.name,
      slug,
      article,
      subtitle: product.subtitle ?? null,
      releaseForm: product.release_form ?? null,
      course: product.course ?? null,
      packageWeight: product.package_weight ?? null,
      mainInfo: product.main_info ?? null,
      shortDescription: product.short_description ?? null,
      description: product.description ?? null,
      mainAction: product.main_action ?? null,
      indicationsForUse: product.indications_for_use ?? null,
      benefits: product.benefits ?? null,
      fullComposition: product.full_composition ?? null,
      usageMethod: product.usage_method ?? null,
      contraindications: product.contraindications ?? null,
      storageConditions: product.storage_conditions ?? null,
      price: product.price,
      oldPrice: product.old_price ?? null,
      discountPercentage: product.discount_percentage ?? null,
      priority: product.priority ?? 0,
      topSale: product.top_sale ?? false,
      inStock: product.in_stock ?? true,
      limitedEdition: product.limited_edition ?? false,
      isHit: product.is_hit ?? false,
      dietitianApproved: product.dietitian_approved ?? false,
      isPromo: product.is_promo ?? false,
      freeDeliveryBadge: product.free_delivery_badge ?? false,
      giftProductId: product.gift_product_id ?? null,
      boughtTogetherIds: product.bought_together_ids ?? [],
      pairTogetherIds: product.pair_together_ids ?? [],
      colorOptions: (product.color_options as Prisma.InputJsonValue) ?? [],
      whiteColorSurchargeEnabled: product.white_color_surcharge_enabled ?? true,
      sizeVariants: (product.size_variants as Prisma.InputJsonValue) ?? [],
      isKit: product.is_kit === true,
      kitOptions:
        product.kit_options === undefined || product.kit_options === null
          ? Prisma.JsonNull
          : (product.kit_options as Prisma.InputJsonValue),
      isNew: product.is_new ?? false,
      season: product.season ?? [],
      stock: product.stock ?? 0,
      categoryId: product.category_id ?? null,
      subcategoryId: product.subcategory_id ?? null,
      fabricComposition: product.fabric_composition ?? null,
      hasLining: product.has_lining ?? false,
      liningDescription: product.lining_description ?? null,
      media: product.media?.length
        ? { create: product.media.map((m) => ({ type: m.type, url: m.url })) }
        : undefined,
    },
  });

  // Створюємо зв’язки товар–категорії (включно з основною категорією)
  const allCategoryIds = Array.from(
    new Set([
      ...(product.category_ids ?? []),
      ...(product.category_id != null ? [product.category_id] : []),
    ])
  );

  if (allCategoryIds.length) {
    await (prisma as any).productCategoryLink.createMany({
      data: allCategoryIds.map((categoryId) => ({
        productId: created.id,
        categoryId,
      })),
      skipDuplicates: true,
    });
  }

  // Створюємо зв’язки товар–підкатегорії (включно з основною підкатегорією)
  const allSubcategoryIds = Array.from(
    new Set([
      ...(product.subcategory_ids ?? []),
      ...(product.subcategory_id != null ? [product.subcategory_id] : []),
    ])
  );

  if (allSubcategoryIds.length) {
    await (prisma as any).productSubcategoryLink.createMany({
      data: allSubcategoryIds.map((subcategoryId) => ({
        productId: created.id,
        subcategoryId,
      })),
      skipDuplicates: true,
    });
  }

  await syncColorLinkClique(created.id, product.pair_together_ids ?? []);

  return { id: created.id };
}

/**
 * Синхронізує pair_together_ids: двосторонні зв’язки + повний клік у вибраній групі.
 * Бере лише явний список з форми (без підтягування старих зв’язків інших товарів з БД).
 */
async function syncColorLinkClique(
  productId: number,
  desiredLinkedIds: number[]
): Promise<void> {
  const desired = normalizePairTogetherIds(desiredLinkedIds, productId);
  const clique = new Set<number>([productId, ...desired]);

  const targetLinks = new Map<number, number[]>();
  for (const memberId of clique) {
    targetLinks.set(
      memberId,
      [...clique].filter((id) => id !== memberId).sort((a, b) => a - b)
    );
  }

  // Товари, що ще посилаються на productId, але більше не в новій групі
  const formerPeers = await prisma.product.findMany({
    where: {
      pairTogetherIds: { has: productId },
      NOT: { id: { in: [...clique] } },
    },
    select: { id: true, pairTogetherIds: true },
  });

  for (const p of formerPeers) {
    targetLinks.set(
      p.id,
      normalizePairTogetherIds(p.pairTogetherIds).filter((id) => id !== productId)
    );
  }

  await Promise.all(
    [...targetLinks.entries()].map(([id, links]) =>
      prisma.product.update({
        where: { id },
        data: { pairTogetherIds: links },
      })
    )
  );
}

// Update existing product
export async function sqlPutProduct(
  id: number,
  update: {
    name: string;
    article?: string | null;
    subtitle?: string | null;
    release_form?: string | null;
    course?: string | null;
    package_weight?: string | null;
    main_info?: string | null;
    short_description?: string | null;
    description?: string | null;
    main_action?: string | null;
    indications_for_use?: string | null;
    benefits?: string | null;
    full_composition?: string | null;
    usage_method?: string | null;
    contraindications?: string | null;
    storage_conditions?: string | null;
    price: number;
    old_price?: number | null;
    discount_percentage?: number | null;
    priority?: number;
    top_sale?: boolean;
    in_stock?: boolean;
    limited_edition?: boolean;
    is_hit?: boolean;
    dietitian_approved?: boolean;
    is_promo?: boolean;
    free_delivery_badge?: boolean;
    gift_product_id?: number | null;
    bought_together_ids?: number[];
    pair_together_ids?: number[];
    color_options?: unknown;
    white_color_surcharge_enabled?: boolean;
    size_variants?: unknown;
    is_kit?: boolean;
    kit_options?: unknown;
    is_new?: boolean;
    season?: string[];
    stock?: number;
    category_id?: number | null;
    subcategory_id?: number | null;
    fabric_composition?: string | null;
    has_lining?: boolean;
    lining_description?: string | null;
    media?: { type: string; url: string }[];
    category_ids?: number[];
    subcategory_ids?: number[];
  }
) {
  const oldMedia = await prisma.productMedia.findMany({
    where: { productId: id },
    select: { url: true },
  });
  const oldMediaUrls = oldMedia.map((m) => m.url);
  const newMediaUrls = (update.media || []).map((m) => m.url);
  const filesToDelete = oldMediaUrls.filter(
    (oldUrl) => !newMediaUrls.includes(oldUrl)
  );

  await prisma.$transaction(async (tx) => {
    const slugData: { slug?: string } = {};
    const current = await tx.product.findUnique({ where: { id }, select: { name: true, slug: true } });
    if (current && (!current.slug || current.name !== update.name)) {
      const baseSlug = textToSlug(update.name);
      slugData.slug = await ensureUniqueSlug(baseSlug, (s) =>
        tx.product.findFirst({ where: { slug: s, id: { not: id } } }).then(Boolean)
      );
    }

    const article =
      update.article !== undefined
        ? await resolveArticleForDatabase(update.article, update.name, (a) =>
            tx.product
              .findFirst({ where: { article: a, id: { not: id } } })
              .then(Boolean)
          )
        : undefined;

    await tx.product.update({
      where: { id },
      data: {
        name: update.name,
        ...slugData,
        ...(article !== undefined ? { article } : {}),
        subtitle: update.subtitle ?? undefined,
        releaseForm: update.release_form ?? undefined,
        course: update.course ?? undefined,
        packageWeight: update.package_weight ?? undefined,
        mainInfo: update.main_info ?? undefined,
        shortDescription: update.short_description ?? undefined,
        description: update.description ?? undefined,
        mainAction: update.main_action ?? undefined,
        indicationsForUse: update.indications_for_use ?? undefined,
        benefits: update.benefits ?? undefined,
        fullComposition: update.full_composition ?? undefined,
        usageMethod: update.usage_method ?? undefined,
        contraindications: update.contraindications ?? undefined,
        storageConditions: update.storage_conditions ?? undefined,
        price: update.price,
        oldPrice: update.old_price ?? undefined,
        discountPercentage: update.discount_percentage ?? undefined,
        priority: update.priority ?? undefined,
        topSale: update.top_sale ?? undefined,
        inStock: update.in_stock ?? undefined,
        limitedEdition: update.limited_edition === true ? true : update.limited_edition === false ? false : undefined,
        isHit: update.is_hit ?? undefined,
        dietitianApproved: update.dietitian_approved ?? undefined,
        isPromo: update.is_promo ?? undefined,
        freeDeliveryBadge: update.free_delivery_badge ?? undefined,
        giftProductId: update.gift_product_id === undefined ? undefined : update.gift_product_id,
        boughtTogetherIds: update.bought_together_ids ?? undefined,
        pairTogetherIds: update.pair_together_ids ?? undefined,
        colorOptions:
          update.color_options === undefined
            ? undefined
            : (update.color_options as Prisma.InputJsonValue),
        whiteColorSurchargeEnabled:
          update.white_color_surcharge_enabled ?? undefined,
        sizeVariants:
          update.size_variants === undefined
            ? undefined
            : (update.size_variants as Prisma.InputJsonValue),
        isKit: update.is_kit ?? undefined,
        kitOptions:
          update.kit_options === undefined
            ? undefined
            : update.kit_options === null
              ? Prisma.JsonNull
              : (update.kit_options as Prisma.InputJsonValue),
        isNew: update.is_new ?? undefined,
        season: update.season === undefined ? undefined : update.season,
        stock: update.stock ?? undefined,
        // null має явно записуватись у БД; ?? undefined перетворював null на «не змінювати» і лишав старий categoryId
        categoryId:
          update.category_id === undefined ? undefined : update.category_id,
        subcategoryId:
          update.subcategory_id === undefined
            ? undefined
            : update.subcategory_id,
        fabricComposition: update.fabric_composition ?? undefined,
        hasLining: update.has_lining ?? undefined,
        liningDescription: update.lining_description ?? undefined,
      },
    });

    await tx.productMedia.deleteMany({ where: { productId: id } });

    if (update.media?.length) {
      await tx.productMedia.createMany({
        data: update.media.map((m) => ({
          productId: id,
          type: m.type,
          url: m.url,
        })),
      });
    }

    // Оновлюємо зв’язки товар–категорії
    const allCategoryIds = Array.from(
      new Set([
        ...(update.category_ids ?? []),
        ...(update.category_id != null ? [update.category_id] : []),
      ])
    );

    // Спочатку видаляємо старі зв’язки
    await (tx as any).productCategoryLink.deleteMany({
      where: { productId: id },
    });

    // Створюємо нові, якщо є що зберігати
    if (allCategoryIds.length) {
      await (tx as any).productCategoryLink.createMany({
        data: allCategoryIds.map((categoryId) => ({
          productId: id,
          categoryId,
        })),
        skipDuplicates: true,
      });
    }

    // Оновлюємо зв’язки товар–підкатегорії
    const allSubcategoryIds = Array.from(
      new Set([
        ...(update.subcategory_ids ?? []),
        ...(update.subcategory_id != null ? [update.subcategory_id] : []),
      ])
    );

    // Спочатку видаляємо старі зв’язки з підкатегоріями
    await (tx as any).productSubcategoryLink.deleteMany({
      where: { productId: id },
    });

    // Створюємо нові, якщо є що зберігати
    if (allSubcategoryIds.length) {
      await (tx as any).productSubcategoryLink.createMany({
        data: allSubcategoryIds.map((subcategoryId) => ({
          productId: id,
          subcategoryId,
        })),
        skipDuplicates: true,
      });
    }
  });

  if (update.pair_together_ids !== undefined) {
    await syncColorLinkClique(id, update.pair_together_ids);
  }

  // Step 4: Delete unused image files from disk
  for (const url of filesToDelete) {
    const filePath = path.join(process.cwd(), "product-images", url);
    try {
      await unlink(filePath);
      console.log(`✓ Deleted unused file: ${url}`);
    } catch (error) {
      console.error(`Failed to delete image: ${filePath}`, error);
    }
  }

  return { updated: true };
}

/**
 * Sync size_variants JSON for all products in a size group.
 * `orderedAllIds` — порядок id товарів у групі (як кнопки розмірів на сайті).
 */
export async function sqlSyncSizeVariantsOrdered(
  orderedAllIds: number[]
): Promise<void> {
  const seen = new Set<number>();
  const allIds: number[] = [];
  for (const raw of orderedAllIds) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    allIds.push(id);
  }
  if (allIds.length === 0) return;

  const products = await prisma.product.findMany({
    where: { id: { in: allIds } },
    select: { id: true, subtitle: true, slug: true, name: true },
  });

  const variants = buildSizeVariantsForGroup(
    products.map((p) => ({
      id: p.id,
      subtitle: p.subtitle,
      slug: p.slug,
      name: p.name,
    })),
    allIds
  );

  const serialized = serializeSizeVariants(variants) as Prisma.InputJsonValue;

  await prisma.$transaction(
    allIds.map((id) =>
      prisma.product.update({
        where: { id },
        data: { sizeVariants: serialized },
      })
    )
  );
}

/** Legacy: поточний товар завжди перший, далі `linkedIds` у заданому порядку. */
export async function sqlSyncSizeVariants(
  productId: number,
  linkedIds: number[]
): Promise<void> {
  const uniqueLinked = Array.from(
    new Set(
      linkedIds.filter(
        (id) => id !== productId && Number.isInteger(id) && id > 0
      )
    )
  );
  await sqlSyncSizeVariantsOrdered([productId, ...uniqueLinked]);
}

export async function sqlDeleteProduct(id: number) {
  // Step 1: Get media URLs
  const media = await prisma.productMedia.findMany({
    where: { productId: id },
    select: { url: true },
  });

  // Step 2: Відв’язати позиції замовлень (product_name вже збережено в order_items)
  await prisma.orderItem.updateMany({
    where: { productId: id },
    data: { productId: null },
  });

  // Step 3: Delete the product (cascade removes media)
  await prisma.product.delete({
    where: { id },
  });

  // Step 4: Delete files from disk
  for (const { url } of media) {
    const filePath = path.join(process.cwd(), "product-images", url);
    try {
      await unlink(filePath);
    } catch (error) {
      console.error(`Failed to delete image: ${filePath}`, error);
    }
  }

  return { deleted: true };
}

// =====================
// 📬 ORDERS
// =====================

// Get all orders (without items for performance)
export async function sqlGetAllOrders() {
  const orders = await prisma.order.findMany({
    where: { paymentStatus: "paid" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      customerName: true,
      phoneNumber: true,
      email: true,
      deliveryMethod: true,
      city: true,
      postOffice: true,
      comment: true,
      paymentType: true,
      invoiceId: true,
      paymentStatus: true,
      status: true,
      createdAt: true,
      novaPoshtaTtn: true,
    },
  });

  return orders.map((o) => ({
    id: o.id,
    customer_name: o.customerName,
    phone_number: o.phoneNumber,
    email: o.email,
    delivery_method: o.deliveryMethod,
    city: o.city,
    post_office: o.postOffice,
    comment: o.comment,
    payment_type: o.paymentType,
    invoice_id: o.invoiceId,
    payment_status: o.paymentStatus,
    status: o.status,
    nova_poshta_ttn: o.novaPoshtaTtn ?? null,
    created_at: o.createdAt,
  }));
}

// Get order with items
export async function sqlGetOrder(id: number) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      promoCode: { select: { code: true } },
      items: {
        include: {
          product: {
            select: { name: true },
          },
        },
      },
    },
  });

  if (!order) return null;

  return {
    id: order.id,
    customer_name: order.customerName,
    phone_number: order.phoneNumber,
    email: order.email,
    delivery_method: order.deliveryMethod,
    city: order.city,
    post_office: order.postOffice,
    comment: order.comment,
    payment_type: order.paymentType,
    invoice_id: order.invoiceId,
    payment_status: order.paymentStatus,
    status: order.status,
    loyalty_discount_amount: order.loyaltyDiscountAmount
      ? Number(order.loyaltyDiscountAmount)
      : 0,
    promo_code_id: order.promoCodeId,
    promo_code: order.promoCode?.code ?? null,
    promo_discount_amount: order.promoDiscountAmount
      ? Number(order.promoDiscountAmount)
      : 0,
    created_at: order.createdAt,
    items: order.items.map((item) => ({
      id: item.id,
      order_id: item.orderId,
      product_id: item.productId,
      product_name: item.productName ?? item.product?.name ?? (item.productId != null ? `Товар #${item.productId}` : "Товар"),
      size: item.size,
      quantity: item.quantity,
      price: Number(item.price),
      color: item.color,
    })),
  };
}

type OrderInput = {
  user_id?: string | null;
  customer_name: string;
  phone_number: string;
  email?: string;
  delivery_method: string;
  city: string;
  post_office: string;
  comment?: string;
  payment_type: "prepay" | "full" | "pay_after" | "test_payment" | "installment" | "crypto";
  invoice_id: string;
  merchant_reference?: string | null;
  payment_status: "pending" | "paid" | "canceled";
  bonus_points_spent?: number;
  loyalty_discount_amount?: number;
  promo_code_id?: number | null;
  promo_discount_amount?: number | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  items: {
    product_id: number;
    product_name?: string | null;
    size: string;
    quantity: number;
    price: number;
    color?: string | null;
  }[];
  /** Після створення замовлення зменшити залишок на складі (накладений платіж без онлайн-оплати тощо). */
  decrement_stock?: boolean;
};

export async function sqlPostOrder(order: OrderInput) {
  // Transaction: create order and insert items. Використовуємо raw INSERT, щоб не залежати від колонок
  // bonus_points_spent та loyalty_discount_amount, яких може не бути в БД до застосування міграцій.
  return await prisma.$transaction(async (tx) => {
    let rows: [{ id: number }];
    try {
      rows = await tx.$queryRaw<[{ id: number }]>`
        INSERT INTO orders (customer_name, phone_number, email, delivery_method, city, post_office, comment, payment_type, invoice_id, merchant_reference, payment_status, user_id)
        VALUES (${order.customer_name}, ${order.phone_number}, ${order.email ?? null}, ${order.delivery_method}, ${order.city}, ${order.post_office}, ${order.comment ?? null}, ${order.payment_type}, ${order.invoice_id}, ${order.merchant_reference ?? null}, ${order.payment_status}, ${order.user_id ?? null})
        RETURNING id
      `;
    } catch (err) {
      const msg = String((err as Error).message ?? "");
      if (msg.includes("user_id") && msg.includes("does not exist")) {
        try {
          rows = await tx.$queryRaw<[{ id: number }]>`
            INSERT INTO orders (customer_name, phone_number, email, delivery_method, city, post_office, comment, payment_type, invoice_id, merchant_reference, payment_status)
            VALUES (${order.customer_name}, ${order.phone_number}, ${order.email ?? null}, ${order.delivery_method}, ${order.city}, ${order.post_office}, ${order.comment ?? null}, ${order.payment_type}, ${order.invoice_id}, ${order.merchant_reference ?? null}, ${order.payment_status})
            RETURNING id
          `;
        } catch (innerErr) {
          const innerMsg = String((innerErr as Error).message ?? "");
          if (innerMsg.includes("merchant_reference") && innerMsg.includes("does not exist")) {
            // Fall back to without merchant_reference if column doesn't exist
            rows = await tx.$queryRaw<[{ id: number }]>`
              INSERT INTO orders (customer_name, phone_number, email, delivery_method, city, post_office, comment, payment_type, invoice_id, payment_status)
              VALUES (${order.customer_name}, ${order.phone_number}, ${order.email ?? null}, ${order.delivery_method}, ${order.city}, ${order.post_office}, ${order.comment ?? null}, ${order.payment_type}, ${order.invoice_id}, ${order.payment_status})
              RETURNING id
            `;
          } else {
            throw innerErr;
          }
        }
      } else if (msg.includes("merchant_reference") && msg.includes("does not exist")) {
        // Fall back to without merchant_reference if column doesn't exist
        try {
          rows = await tx.$queryRaw<[{ id: number }]>`
            INSERT INTO orders (customer_name, phone_number, email, delivery_method, city, post_office, comment, payment_type, invoice_id, payment_status, user_id)
            VALUES (${order.customer_name}, ${order.phone_number}, ${order.email ?? null}, ${order.delivery_method}, ${order.city}, ${order.post_office}, ${order.comment ?? null}, ${order.payment_type}, ${order.invoice_id}, ${order.payment_status}, ${order.user_id ?? null})
            RETURNING id
          `;
        } catch (fallbackErr) {
          // Final fallback without both user_id and merchant_reference
          rows = await tx.$queryRaw<[{ id: number }]>`
            INSERT INTO orders (customer_name, phone_number, email, delivery_method, city, post_office, comment, payment_type, invoice_id, payment_status)
            VALUES (${order.customer_name}, ${order.phone_number}, ${order.email ?? null}, ${order.delivery_method}, ${order.city}, ${order.post_office}, ${order.comment ?? null}, ${order.payment_type}, ${order.invoice_id}, ${order.payment_status})
            RETURNING id
          `;
        }
      } else {
        throw err;
      }
    }
    const createdId = rows[0].id;

    for (const item of order.items) {
      await tx.orderItem.create({
        data: {
          orderId: createdId,
          productId: item.product_id,
          productName: item.product_name ?? null,
          size: item.size,
          quantity: item.quantity,
          price: item.price,
          color: item.color ?? null,
        },
      });
    }

    const bonusSpent = order.bonus_points_spent ?? 0;
    const loyaltyDiscount = order.loyalty_discount_amount ?? 0;
    const promoCodeId = order.promo_code_id ?? null;
    const promoDiscount = order.promo_discount_amount ?? 0;

    const discountData: {
      bonusPointsSpent?: number;
      loyaltyDiscountAmount?: number;
      promoCodeId?: number;
      promoDiscountAmount?: number;
      utmSource?: string | null;
      utmMedium?: string | null;
      utmCampaign?: string | null;
      utmTerm?: string | null;
      utmContent?: string | null;
    } = {};

    if (bonusSpent > 0) {
      discountData.bonusPointsSpent = bonusSpent;
    }
    if (loyaltyDiscount > 0) {
      discountData.loyaltyDiscountAmount = loyaltyDiscount;
    }
    if (promoCodeId != null && promoDiscount > 0) {
      discountData.promoCodeId = promoCodeId;
      discountData.promoDiscountAmount = promoDiscount;
    }
    if (order.utm_source) discountData.utmSource = order.utm_source;
    if (order.utm_medium) discountData.utmMedium = order.utm_medium;
    if (order.utm_campaign) discountData.utmCampaign = order.utm_campaign;
    if (order.utm_term) discountData.utmTerm = order.utm_term;
    if (order.utm_content) discountData.utmContent = order.utm_content;

    if (Object.keys(discountData).length > 0) {
      try {
        await tx.order.update({
          where: { id: createdId },
          data: discountData,
        });
      } catch (utmErr) {
        const utmMsg = String((utmErr as Error).message ?? "");
        if (utmMsg.includes("utm_") && utmMsg.includes("does not exist")) {
          const {
            utmSource: _s,
            utmMedium: _m,
            utmCampaign: _c,
            utmTerm: _t,
            utmContent: _x,
            ...withoutUtm
          } = discountData;
          if (Object.keys(withoutUtm).length > 0) {
            await tx.order.update({
              where: { id: createdId },
              data: withoutUtm,
            });
          }
        } else {
          throw utmErr;
        }
      }
    }

    if (promoCodeId != null && promoDiscount > 0) {
      await tx.promoCode.update({
        where: { id: promoCodeId },
        data: { usedCount: { increment: 1 } },
      });
    }

    if (order.decrement_stock) {
      for (const item of order.items) {
        const product = await tx.product.findUnique({
          where: { id: item.product_id },
          select: { stock: true, inStock: true },
        });
        if (
          !product ||
          product.inStock !== true ||
          product.stock < item.quantity
        ) {
          throw new Error(
            `Недостатньо товару на складі для товару #${item.product_id} (потрібно ${item.quantity}, доступно ${product?.stock ?? 0})`
          );
        }
        await tx.product.update({
          where: { id: item.product_id },
          data: { stock: { decrement: item.quantity } },
        });
      }
    }

    return { orderId: createdId };
  });
}

// Update an order (e.g., status change)
export async function sqlPutOrder(id: number, update: { status: string }) {
  await prisma.order.update({
    where: { id },
    data: { status: update.status },
  });
  return { updated: true };
}

// Delete an order (auto-deletes items via ON DELETE CASCADE)
export async function sqlDeleteOrder(id: number) {
  await prisma.order.delete({
    where: { id },
  });
  return { deleted: true };
}

// Get all order items for a specific order
export async function sqlGetOrderItems(orderId: number) {
  const items = await prisma.orderItem.findMany({
    where: { orderId },
    include: {
      product: {
        select: { name: true },
      },
    },
    orderBy: { id: "asc" },
  });

  return items.map((item) => ({
    id: item.id,
    order_id: item.orderId,
    product_id: item.productId,
    product_name: item.productName ?? item.product?.name ?? (item.productId != null ? `Товар #${item.productId}` : "Товар"),
    size: item.size,
    quantity: item.quantity,
    price: Number(item.price),
    color: item.color,
  }));
}

// Create a single order item
export async function sqlPostOrderItem(item: {
  order_id: number;
  product_id: number;
  product_name?: string | null;
  size: string;
  quantity: number;
  price: number;
  color?: string | null;
}) {
  const created = await prisma.orderItem.create({
    data: {
      orderId: item.order_id,
      productId: item.product_id,
      productName: item.product_name ?? null,
      size: item.size,
      quantity: item.quantity,
      price: item.price,
      color: item.color ?? null,
    },
    include: {
      product: { select: { name: true } },
    },
  });

  return {
    id: created.id,
    order_id: created.orderId,
    product_id: created.productId,
    product_name: created.productName ?? created.product?.name ?? (created.productId != null ? `Товар #${created.productId}` : "Товар"),
    size: created.size,
    quantity: created.quantity,
    price: Number(created.price),
    color: created.color,
  };
}

// Update (edit) an order item
export async function sqlPutOrderItem(
  id: number,
  update: {
    product_id?: number;
    product_name?: string | null;
    size?: string;
    quantity?: number;
    price?: number;
  }
) {
  const updated = await prisma.orderItem.update({
    where: { id },
    data: {
      ...(update.product_id !== undefined && { productId: update.product_id }),
      ...(update.product_name !== undefined && { productName: update.product_name }),
      ...(update.size !== undefined && { size: update.size }),
      ...(update.quantity !== undefined && { quantity: update.quantity }),
      ...(update.price !== undefined && { price: update.price }),
    },
    include: {
      product: { select: { name: true } },
    },
  });

  return {
    id: updated.id,
    order_id: updated.orderId,
    product_id: updated.productId,
    product_name: updated.productName ?? updated.product?.name ?? (updated.productId != null ? `Товар #${updated.productId}` : "Товар"),
    size: updated.size,
    quantity: updated.quantity,
    price: Number(updated.price),
    color: updated.color,
  };
}

// Delete order item
export async function sqlDeleteOrderItem(id: number) {
  await prisma.orderItem.delete({
    where: { id },
  });
  return { deleted: true };
}

export async function sqlUpdatePaymentStatus(
  invoiceId: string,
  status: string
) {
  await prisma.order.update({
    where: { invoiceId },
    data: { paymentStatus: status },
  });
}

// Get order by invoice ID for webhook processing (same imageUrl shape as basket/FinalCard)
export async function sqlGetOrderByInvoiceId(invoiceId: string) {
  let order = await prisma.order.findUnique({
    where: { invoiceId },
    include: {
      promoCode: { select: { code: true } },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              category: { select: { name: true } },
              subcategory: { select: { name: true } },
              media: {
                orderBy: { id: "asc" },
                take: 5,
                select: { url: true, type: true },
              },
            },
          },
        },
      },
    },
  });

  // If not found by invoiceId, try merchantReference (internal UUID before Monobank response)
  if (!order) {
    try {
      order = await prisma.order.findUnique({
        where: { merchantReference: invoiceId },
        include: {
          promoCode: { select: { code: true } },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  category: { select: { name: true } },
                  subcategory: { select: { name: true } },
                  media: {
                    orderBy: { id: "asc" },
                    take: 5,
                    select: { url: true, type: true },
                  },
                },
              },
            },
          },
        },
      });
    } catch (err) {
      // merchantReference column might not exist yet on production
      console.warn("merchantReference column not found, skipping fallback lookup");
    }
  }

  if (!order) return null;

  return {
    id: order.id,
    invoice_id: order.invoiceId,
    customer_name: order.customerName,
    phone_number: order.phoneNumber,
    email: order.email,
    delivery_method: order.deliveryMethod,
    city: order.city,
    post_office: order.postOffice,
    comment: order.comment,
    payment_type: order.paymentType,
    payment_status: order.paymentStatus,
    nova_poshta_ttn: order.novaPoshtaTtn,
    loyalty_discount_amount: order.loyaltyDiscountAmount
      ? Number(order.loyaltyDiscountAmount)
      : 0,
    promo_code: order.promoCode?.code ?? null,
    promo_discount_amount: order.promoDiscountAmount
      ? Number(order.promoDiscountAmount)
      : 0,
    created_at: order.createdAt,
    items: order.items.map((item) => {
      const product = item.product as
        | {
            id: number;
            name: string;
            category?: { name: string } | null;
            subcategory?: { name: string } | null;
            media?: { url: string; type: string }[];
          }
        | null;
      const firstPhoto = product?.media?.find((m) => m.type === "photo");
      const imageUrl = firstPhoto?.url ?? product?.media?.[0]?.url ?? null;
      return {
        product_name: item.productName ?? product?.name ?? (item.productId != null ? `Товар #${item.productId}` : "Товар"),
        product_id: item.productId ?? product?.id ?? null,
        category_name:
          product?.subcategory?.name ?? product?.category?.name ?? null,
        size: item.size,
        quantity: item.quantity,
        price: Number(item.price),
        color: item.color,
        imageUrl,
      };
    }),
  };
}

// =====================
// 📦 CATEGORIES
// =====================

export async function sqlPatchProductPriority(id: number, priority: number) {
  try {
    await prisma.product.update({
      where: { id },
      data: { priority },
    });
    return true;
  } catch {
    return false;
  }
}

export async function sqlPatchCategoryPriority(id: number, priority: number) {
  try {
    await prisma.category.update({
      where: { id },
      data: { priority },
    });
    return true;
  } catch {
    return false;
  }
}

// Get all categories
async function _sqlGetAllCategories() {
  const categories = await prisma.category.findMany({
    orderBy: { id: "asc" },
  });

  const result: { id: number; name: string; slug: string | null; priority: number; mediaType: string | null; mediaUrl: string | null; description: string | null }[] = [];
  for (const c of categories) {
    let slug = c.slug;
    if (!slug) {
      const baseSlug = textToSlug(c.name);
      slug = await ensureUniqueSlug(baseSlug, (s) =>
        prisma.category.findFirst({ where: { slug: s, id: { not: c.id } } }).then(Boolean)
      );
      await prisma.category.update({
        where: { id: c.id },
        data: { slug },
      });
    }
    result.push({
      id: c.id,
      name: c.name,
      slug,
      priority: c.priority,
      mediaType: c.mediaType || null,
      mediaUrl: c.mediaUrl || null,
      description: (c as any).description ?? null,
    });
  }
  result.sort(compareByCatalogPriority);
  return applyCategoryMediaFallback(result);
}

// Cached version with 20 minute revalidation
export const sqlGetAllCategories = unstable_cache(
  _sqlGetAllCategories,
  ['all-categories'],
  {
    revalidate: 1200, // 20 minutes
    tags: ['categories'],
  }
);

// Get a single category by ID
export async function sqlGetCategory(id: number) {
  const category = await prisma.category.findUnique({
    where: { id },
  });

  if (!category) return null;

  const [enriched] = await applyCategoryMediaFallback([
    {
      id: category.id,
      name: category.name,
      slug: category.slug ?? null,
      priority: category.priority,
      mediaType: category.mediaType || null,
      mediaUrl: category.mediaUrl || null,
      description: (category as any).description ?? null,
    },
  ]);
  return enriched;
}

// Get a single category by slug (ЧПУ)
export async function sqlGetCategoryBySlug(slug: string) {
  const category = await prisma.category.findUnique({
    where: { slug: slug || undefined },
  });
  if (!category) return null;
  const [enriched] = await applyCategoryMediaFallback([
    {
      id: category.id,
      name: category.name,
      slug: category.slug ?? null,
      priority: category.priority,
      mediaType: category.mediaType || null,
      mediaUrl: category.mediaUrl || null,
      description: (category as any).description ?? null,
    },
  ]);
  return enriched;
}

// Get products by category slug
export async function sqlGetProductsByCategorySlug(categorySlug: string) {
  const cat = await prisma.category.findUnique({
    where: { slug: categorySlug || undefined },
    select: { id: true, name: true },
  });
  if (!cat) return [];
  return sqlGetProductsByCategory(cat.name);
}

// Create a new category
export async function sqlPostCategory(
  name: string, 
  priority: number = 0,
  mediaType?: string | null,
  mediaUrl?: string | null,
  description?: string | null
) {
  const baseSlug = textToSlug(name);
  const slug = await ensureUniqueSlug(baseSlug, (s) =>
    prisma.category.findFirst({ where: { slug: s } }).then(Boolean)
  );

  const createData: {
    name: string;
    slug: string;
    priority: number;
    mediaType?: string | null;
    mediaUrl?: string | null;
    description?: string | null;
  } = { 
    name, 
    slug,
    priority,
  };

  if (mediaType !== undefined) {
    createData.mediaType = mediaType;
  }
  if (mediaUrl !== undefined) {
    createData.mediaUrl = mediaUrl;
  }
  if (description !== undefined) {
    createData.description = description;
  }

  const created = await prisma.category.create({
    data: createData,
  });

  return {
    id: created.id,
    name: created.name,
    slug: created.slug,
    priority: created.priority,
    mediaType: created.mediaType,
    mediaUrl: created.mediaUrl,
    description: (created as any).description ?? null,
  };
}

// Update a category by ID
export async function sqlPutCategory(
  id: number,
  name: string,
  priority: number = 0,
  mediaType?: string | null,
  mediaUrl?: string | null,
  description?: string | null
) {
  const updateData: {
    name: string;
    priority: number;
    slug?: string;
    mediaType?: string | null;
    mediaUrl?: string | null;
    description?: string | null;
  } = { name, priority };

  const current = await prisma.category.findUnique({ where: { id }, select: { name: true, slug: true } });
  if (current && (!current.slug || current.name !== name)) {
    const baseSlug = textToSlug(name);
    updateData.slug = await ensureUniqueSlug(baseSlug, (s) =>
      prisma.category.findFirst({ where: { slug: s, id: { not: id } } }).then(Boolean)
    );
  }
  
  if (mediaType !== undefined) {
    updateData.mediaType = mediaType;
  }
  if (mediaUrl !== undefined) {
    updateData.mediaUrl = mediaUrl;
  }
  if (description !== undefined) {
    updateData.description = description;
  }

  const updated = await prisma.category.update({
    where: { id },
    data: updateData,
  });

  return {
    id: updated.id,
    name: updated.name,
    slug: updated.slug ?? null,
    priority: updated.priority,
    mediaType: updated.mediaType ?? null,
    mediaUrl: updated.mediaUrl ?? null,
    description: (updated as any).description ?? null,
  };
}

// Delete a category by ID
export async function sqlDeleteCategory(id: number) {
  await prisma.category.delete({
    where: { id },
  });
  return { deleted: true };
}

// =====================
// 📦 SUBCATEGORIES
// =====================

// Get all subcategories
export async function sqlGetAllSubcategories() {
  const subcategories = await prisma.subcategory.findMany({
    orderBy: { id: "asc" },
  });

  return subcategories.map((sc) => ({
    id: sc.id,
    name: sc.name,
    slug: sc.slug ?? null,
    category_id: sc.categoryId,
  }));
}

// Get all subcategories for a specific category (backfills slug if missing)
export async function sqlGetSubcategoriesByCategory(categoryId: number) {
  const subcategories = await prisma.subcategory.findMany({
    where: { categoryId },
    orderBy: { id: "asc" },
  });

  const result: { id: number; name: string; slug: string | null; category_id: number }[] = [];
  for (const sc of subcategories) {
    let slug = sc.slug;
    if (!slug) {
      const baseSlug = textToSlug(sc.name);
      slug = await ensureUniqueSlug(baseSlug, (s) =>
        prisma.subcategory.findFirst({ where: { slug: s, id: { not: sc.id } } }).then(Boolean)
      );
      await prisma.subcategory.update({
        where: { id: sc.id },
        data: { slug },
      });
    }
    result.push({
      id: sc.id,
      name: sc.name,
      slug,
      category_id: sc.categoryId,
    });
  }
  return result;
}

// Get a single subcategory by ID
export async function sqlGetSubcategory(id: number) {
  const subcategory = await prisma.subcategory.findUnique({
    where: { id },
  });

  if (!subcategory) return null;

  return {
    id: subcategory.id,
    name: subcategory.name,
    slug: subcategory.slug ?? null,
    category_id: subcategory.categoryId,
  };
}

// Get a single subcategory by slug
export async function sqlGetSubcategoryBySlug(slug: string) {
  const subcategory = await prisma.subcategory.findFirst({
    where: { slug },
  });

  if (!subcategory) return null;

  return {
    id: subcategory.id,
    name: subcategory.name,
    slug: subcategory.slug ?? null,
    category_id: subcategory.categoryId,
  };
}

// Create a new subcategory (generates slug from name)
export async function sqlPostSubcategory(name: string, categoryId: number) {
  const baseSlug = textToSlug(name);
  const slug = await ensureUniqueSlug(baseSlug, (s) =>
    prisma.subcategory.findFirst({ where: { slug: s } }).then(Boolean)
  );
  const created = await prisma.subcategory.create({
    data: { name, slug, categoryId },
  });

  return {
    id: created.id,
    name: created.name,
    slug: created.slug,
    category_id: created.categoryId,
  };
}

// Update a subcategory by ID (updates slug if name changed)
export async function sqlPutSubcategory(
  id: number,
  name: string,
  categoryId: number
) {
  const current = await prisma.subcategory.findUnique({
    where: { id },
    select: { name: true, slug: true },
  });
  type UpdateData = { name: string; categoryId: number; slug?: string };
  const updateData: UpdateData = { name, categoryId };
  if (current && (!current.slug || current.name !== name)) {
    const baseSlug = textToSlug(name);
    updateData.slug = await ensureUniqueSlug(baseSlug, (s) =>
      prisma.subcategory.findFirst({ where: { slug: s, id: { not: id } } }).then(Boolean)
    );
  }
  const updated = await prisma.subcategory.update({
    where: { id },
    data: updateData,
  });

  return {
    id: updated.id,
    name: updated.name,
    slug: updated.slug ?? null,
    category_id: updated.categoryId,
  };
}

// Delete a subcategory by ID
export async function sqlDeleteSubcategory(id: number) {
  await prisma.subcategory.delete({
    where: { id },
  });
  return { deleted: true };
}
