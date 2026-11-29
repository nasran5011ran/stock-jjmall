import prisma from '@/lib/prisma';
import { TransactionType } from '@prisma/client';

export interface StoreIngredientBalance {
  ingredientId: number;
  code: string;
  name: string;
  category: string | null;
  unit: string;
  costPerUnit: number;
  warehouseStock: number;
  openingQuantity: number;
  inboundQuantity: number;
  salesQuantity: number;
  wasteQuantity: number;
  expectedStock: number;
  hasStockHistory: boolean;
}

// Helper: Calculate store reconciliation (Opening + Inbound - Sales = Expected in-store)
export async function calculateStoreReconciliation(storeId: number): Promise<StoreIngredientBalance[]> {
  const targetStore = await prisma.user.findUnique({
    where: { id: storeId },
    select: { id: true, name: true, username: true, status: true },
  });
  if (!targetStore || targetStore.status === 'INACTIVE') return [];

  // Find the most recent completed stock count for this store
  const lastCount = await prisma.stockCount.findFirst({
    where: {
      location: 'STORE',
      storeId: targetStore.id,
      status: 'COMPLETED',
    },
    orderBy: { createdAt: 'desc' },
    include: { items: true },
  });

  const sinceDate = lastCount ? lastCount.createdAt : new Date(0);

  // Active ingredients belonging strictly to this store (matching admin/ingredients 1:1)
  const ingredients = await prisma.ingredient.findMany({
    where: {
      status: 'ACTIVE',
      storeId: targetStore.id,
    },
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      unit: true,
      costPerUnit: true,
      currentStock: true,
      storeId: true,
      createdAt: true,
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });

  // Inbound purchases directly into this store, or store allocations since last count
  const inboundTxs = await prisma.stockTransaction.findMany({
    where: {
      createdAt: { gt: sinceDate },
      OR: [
        {
          type: TransactionType.PURCHASE_IN,
          OR: [
            { createdById: targetStore.id },
            { note: { contains: `@${targetStore.username}` } },
            { note: { contains: targetStore.name } },
            { note: { contains: `[STORE_ID:${targetStore.id}]` } },
          ],
        },
        {
          type: TransactionType.TRANSFER_OUT,
          OR: [
            { note: { contains: `@${targetStore.username}` } },
            { note: { contains: targetStore.name } },
            { note: { contains: `[STORE_ID:${targetStore.id}]` } },
          ],
        },
      ],
    },
  });

  const inboundMap = new Map<number, number>();
  for (const tx of inboundTxs) {
    const qty = tx.type === TransactionType.PURCHASE_IN ? Number(tx.quantityIn) : Number(tx.quantityOut);
    const prev = inboundMap.get(tx.ingredientId) || 0;
    inboundMap.set(tx.ingredientId, prev + qty);
  }

  // Sales usage from POS transactions by this store since last count
  const saleDeductTxs = await prisma.stockTransaction.findMany({
    where: {
      type: TransactionType.SALE_DEDUCT,
      createdAt: { gt: sinceDate },
      OR: [
        { createdById: targetStore.id },
        { note: { contains: `@${targetStore.username}` } },
        { note: { contains: targetStore.name } },
        { note: { contains: `[STORE_ID:${targetStore.id}]` } },
      ],
    },
  });

  const salesMap = new Map<number, number>();
  for (const tx of saleDeductTxs) {
    const prev = salesMap.get(tx.ingredientId) || 0;
    salesMap.set(tx.ingredientId, prev + Number(tx.quantityOut));
  }

  // Adjustments for this store since last count (waste, damage, manual adjustment)
  const adjustmentTxs = await prisma.stockTransaction.findMany({
    where: {
      type: { in: [TransactionType.ADJUST_SUB, TransactionType.ADJUST_ADD, TransactionType.DAMAGE_OUT] },
      createdAt: { gt: sinceDate },
      OR: [
        { createdById: targetStore.id },
        { note: { contains: `[STORE_ID:${targetStore.id}]` } },
        { note: { contains: `@${targetStore.username}` } },
        { note: { contains: targetStore.name } },
      ],
    },
  });

  const adjustmentDiffMap = new Map<number, number>();
  const wasteMap = new Map<number, number>();
  for (const tx of adjustmentTxs) {
    const prev = adjustmentDiffMap.get(tx.ingredientId) || 0;
    if (tx.type === TransactionType.ADJUST_SUB || tx.type === TransactionType.DAMAGE_OUT) {
      const outQty = Number(tx.quantityOut);
      adjustmentDiffMap.set(tx.ingredientId, prev - outQty);
      wasteMap.set(tx.ingredientId, (wasteMap.get(tx.ingredientId) || 0) + outQty);
    } else if (tx.type === TransactionType.ADJUST_ADD) {
      adjustmentDiffMap.set(tx.ingredientId, prev + Number(tx.quantityIn));
    }
  }

  const lastCountItemsMap = new Map<number, number>();
  if (lastCount && lastCount.items) {
    for (const item of lastCount.items) {
      lastCountItemsMap.set(item.ingredientId, Number(item.actualQuantity));
    }
  }

  return ingredients.map((ing) => {
    // If the ingredient was counted, its opening stock is the actual counted quantity
    // If it's a new ingredient added after the last count, its opening stock is its initial currentStock
    const isNewAfterLastCount = lastCount ? new Date(ing.createdAt).getTime() > new Date(lastCount.createdAt).getTime() : true;
    const opening = lastCountItemsMap.has(ing.id)
      ? (lastCountItemsMap.get(ing.id) ?? 0)
      : (isNewAfterLastCount ? Number(ing.currentStock) : 0);

    const inbound = Number((inboundMap.get(ing.id) ?? 0).toFixed(4));
    const sales = Number((salesMap.get(ing.id) ?? 0).toFixed(4));
    const waste = Number((wasteMap.get(ing.id) ?? 0).toFixed(4));
    const adj = Number((adjustmentDiffMap.get(ing.id) ?? 0).toFixed(4));
    const expected = Math.max(0, Math.round((opening + inbound - sales + adj) * 10000) / 10000);
    const hasStockHistory = opening > 0 || inbound > 0 || lastCountItemsMap.has(ing.id);

    return {
      ingredientId: ing.id,
      code: ing.code,
      name: ing.name,
      category: ing.category,
      unit: ing.unit,
      costPerUnit: Number(ing.costPerUnit || 0),
      warehouseStock: Number(ing.currentStock),
      openingQuantity: opening,
      inboundQuantity: inbound,
      salesQuantity: sales,
      wasteQuantity: waste,
      expectedStock: expected,
      hasStockHistory,
    };
  });
}

// Helper: Resolve a recipe ingredient to the store's corresponding ingredient record
export function findMatchingStoreIngredient(
  storeBalances: StoreIngredientBalance[],
  recipeIng: { id: number; name: string; code?: string }
): StoreIngredientBalance | null {
  if (!storeBalances || storeBalances.length === 0) return null;

  // 1. Direct ID match
  const byId = storeBalances.find((b) => b.ingredientId === Number(recipeIng.id));
  if (byId) return byId;

  const targetName = (recipeIng.name || '').trim().toLowerCase();
  if (!targetName) return null;

  // 2. Exact Name match (case-insensitive, trimmed)
  const byExactName = storeBalances.find(
    (b) => (b.name || '').trim().toLowerCase() === targetName
  );
  if (byExactName) return byExactName;

  // 3. Normalized Name match (stripping parentheses, brackets, and extra spaces)
  const normalize = (s: string) =>
    (s || '')
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s*\[[^\]]*\]/g, '')
      .trim()
      .toLowerCase();

  const targetNorm = normalize(recipeIng.name);
  if (targetNorm) {
    const byNorm = storeBalances.find((b) => normalize(b.name) === targetNorm);
    if (byNorm) return byNorm;
  }

  // 4. Code match if code exists
  if (recipeIng.code) {
    const targetCode = recipeIng.code.trim().toUpperCase();
    const byCode = storeBalances.find(
      (b) => (b.code || '').trim().toUpperCase() === targetCode
    );
    if (byCode) return byCode;
  }

  return null;
}
