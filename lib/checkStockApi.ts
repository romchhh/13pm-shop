import { prisma } from "@/lib/prisma";
import { availableStockForSize, canFulfillSizeQuantity } from "@/lib/productStock";

const DEFAULT_SIZE = "—";

export type StockCheckItem = {
  product_id: number;
  size?: string;
  quantity: number;
};

export async function runStockChecks(items: StockCheckItem[]) {
  const stockChecks = await Promise.all(
    items.map(async (item) => {
      const product = await prisma.product.findUnique({
        where: { id: item.product_id },
        select: {
          stock: true,
          inStock: true,
          sizeVariants: true,
          isKit: true,
          kitOptions: true,
        },
      });

      const requestedQuantity = item.quantity;
      const size = item.size ?? DEFAULT_SIZE;
      const productRow = product
        ? {
            stock: product.stock,
            inStock: product.inStock,
            sizeVariants: product.sizeVariants,
            isKit: product.isKit,
            kitOptions: product.kitOptions,
          }
        : null;

      const availableStock = productRow ? availableStockForSize(productRow, size) : 0;

      return {
        product_id: item.product_id,
        size,
        requested: requestedQuantity,
        available: availableStock,
        sufficient: productRow
          ? canFulfillSizeQuantity(productRow, size, requestedQuantity)
          : false,
      };
    })
  );

  const insufficientItems = stockChecks.filter((check) => !check.sufficient);
  return { stockChecks, insufficientItems };
}