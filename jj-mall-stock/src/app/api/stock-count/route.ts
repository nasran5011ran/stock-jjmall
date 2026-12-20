import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { TransactionType } from '@prisma/client';
import { calculateStoreReconciliation } from '@/lib/store-stock';

// GET: Fetch Stock Count history and Active Ingredients
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const limit = parseInt(searchParams.get('limit') || '100', 10);
    const storeFilter = searchParams.get('storeId') || 'ALL';

    const whereClause: any = {};
    if (session.role === 'STAFF') {
      whereClause.location = 'STORE';
      whereClause.storeId = session.id;
    } else if (storeFilter === 'WAREHOUSE') {
      whereClause.location = 'WAREHOUSE';
    } else if (storeFilter !== 'ALL') {
      whereClause.storeId = Number(storeFilter);
    }

    // 1. Fetch active ingredients for count sheet (scoped to store for STAFF)
    const ingredientWhere: any = { status: 'ACTIVE' };
    if (session.role === 'STAFF') {
      ingredientWhere.storeId = session.id;
    }

    const ingredients = await prisma.ingredient.findMany({
      where: ingredientWhere,
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        unit: true,
        currentStock: true,
        costPerUnit: true,
        minStock: true,
        storeId: true,
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    // 2. Fetch staff stores for destination/location options
    const staffStores = await prisma.user.findMany({
      where: { role: 'STAFF', status: 'ACTIVE' },
      select: {
        id: true,
        username: true,
        name: true,
      },
      orderBy: { id: 'asc' },
    });

    const inactiveStores = await prisma.user.findMany({
      where: { role: 'STAFF', status: 'INACTIVE' },
      select: { id: true, username: true, name: true },
    });

    if (staffStores.length === 0) {
      return NextResponse.json({
        success: true,
        stockCounts: [],
        ingredients: [],
        staffStores: [],
        storeBalances: {},
      });
    }

    // 3. Pre-calculate store balances for each staff store for instant UI selection
    const storeBalances: Record<number, any[]> = {};
    for (const store of staffStores) {
      storeBalances[store.id] = await calculateStoreReconciliation(store.id);
    }

    // 4. Fetch Stock Count records with items
    const allRawStockCounts = await prisma.stockCount.findMany({
      where: whereClause,
      include: {
        createdBy: {
          select: { id: true, name: true, username: true, role: true },
        },
        items: {
          include: {
            ingredient: {
              select: { id: true, code: true, name: true, unit: true, category: true, costPerUnit: true, currentStock: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const inactiveIds = new Set(inactiveStores.map((s) => s.id));
    const rawStockCounts = allRawStockCounts.filter((sc) => {
      if (sc.storeId && inactiveIds.has(sc.storeId)) return false;
      if (inactiveIds.has(sc.createdById)) return false;
      for (const inact of inactiveStores) {
        if (
          sc.note?.includes(inact.name) ||
          sc.note?.includes(`@${inact.username}`)
        ) {
          return false;
        }
      }
      return true;
    });

    // 5. Transaction breakdown for warehouse reporting and daily sales rate
    const txSummary = await prisma.stockTransaction.groupBy({
      by: ['ingredientId', 'type'],
      _sum: { quantityIn: true, quantityOut: true },
    });

    const txMap = new Map<string, number>();
    txSummary.forEach((t) => {
      txMap.set(`${t.ingredientId}_${t.type}_IN`, Number(t._sum.quantityIn || 0));
      txMap.set(`${t.ingredientId}_${t.type}_OUT`, Number(t._sum.quantityOut || 0));
    });

    // 6. Recent 7-day sales rate per store and ingredient
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentStoreSales = await prisma.stockTransaction.groupBy({
      by: ['ingredientId', 'createdById'],
      where: {
        type: TransactionType.SALE_DEDUCT,
        createdAt: { gte: sevenDaysAgo },
      },
      _sum: { quantityOut: true },
    });

    const storeSalesMap = new Map<string, number>();
    recentStoreSales.forEach((s) => {
      storeSalesMap.set(`${s.createdById}_${s.ingredientId}`, Number(s._sum.quantityOut || 0));
    });

    // 7. Fetch approved waste / damage transactions and sale transactions for store count periods
    const [wasteTransactions, saleTransactions] = await Promise.all([
      prisma.stockTransaction.findMany({
        where: {
          type: { in: [TransactionType.ADJUST_SUB, TransactionType.DAMAGE_OUT] },
        },
        select: {
          ingredientId: true,
          quantityOut: true,
          createdAt: true,
          createdById: true,
          note: true,
        },
      }),
      prisma.stockTransaction.findMany({
        where: {
          type: TransactionType.SALE_DEDUCT,
        },
        select: {
          ingredientId: true,
          quantityOut: true,
          createdAt: true,
          createdById: true,
          note: true,
        },
      }),
    ]);

    const stockCounts = rawStockCounts.map((sc) => {
      const isStore = sc.location === 'STORE' || Boolean(sc.storeId);
      const storeUser = sc.storeId || sc.createdById;
      const storeObj = staffStores.find((s) => s.id === storeUser);

      // Determine the count period window for this store: (prevCount.createdAt, toDate]
      const prevCount = isStore
        ? rawStockCounts.find(
            (other) =>
              (other.location === 'STORE' || Boolean(other.storeId)) &&
              (other.storeId || other.createdById) === storeUser &&
              new Date(other.createdAt).getTime() < new Date(sc.createdAt).getTime()
          )
        : null;
      const isLatestStoreCount = isStore
        ? !rawStockCounts.some(
            (other) =>
              (other.location === 'STORE' || Boolean(other.storeId)) &&
              (other.storeId || other.createdById) === storeUser &&
              new Date(other.createdAt).getTime() > new Date(sc.createdAt).getTime()
          )
        : false;
      const fromTime = prevCount ? new Date(prevCount.createdAt).getTime() : 0;
      const toTime = isLatestStoreCount ? Date.now() : new Date(sc.createdAt).getTime();

      const periodWasteMap = new Map<number, number>();
      const periodSalesMap = new Map<number, number>();
      if (isStore && storeUser) {
        for (const wtx of wasteTransactions) {
          const t = new Date(wtx.createdAt).getTime();
          if (t <= fromTime || t > toTime) continue;
          const belongsToStore =
            wtx.createdById === storeUser ||
            Boolean(wtx.note && wtx.note.includes(`[STORE_ID:${storeUser}]`)) ||
            Boolean(
              storeObj &&
                wtx.note &&
                (wtx.note.includes(storeObj.name) || wtx.note.includes(`@${storeObj.username}`))
            );
          if (belongsToStore) {
            periodWasteMap.set(
              wtx.ingredientId,
              (periodWasteMap.get(wtx.ingredientId) || 0) + Number(wtx.quantityOut || 0)
            );
          }
        }

        for (const stx of saleTransactions) {
          const t = new Date(stx.createdAt).getTime();
          if (t <= fromTime || t > toTime) continue;
          const belongsToStore =
            stx.createdById === storeUser ||
            Boolean(stx.note && stx.note.includes(`[STORE_ID:${storeUser}]`)) ||
            Boolean(
              storeObj &&
                stx.note &&
                (stx.note.includes(storeObj.name) || stx.note.includes(`@${storeObj.username}`))
            );
          if (belongsToStore) {
            periodSalesMap.set(
              stx.ingredientId,
              (periodSalesMap.get(stx.ingredientId) || 0) + Number(stx.quantityOut || 0)
            );
          }
        }
      }

      const enrichedItems = sc.items.map((item) => {
        const ingId = item.ingredientId;
        const sysQty = Number(item.systemQuantity);
        const actQty = Number(item.actualQuantity);

        if (isStore) {
          // For Store count records, use stored breakdown or fallback
          const inboundQty = item.inboundQuantity !== null && item.inboundQuantity !== undefined
            ? Number(item.inboundQuantity)
            : 0;
          const storedSales = item.salesQuantity !== null && item.salesQuantity !== undefined
            ? Number(item.salesQuantity)
            : 0;
          const salesQty = storedSales > 0 ? storedSales : (periodSalesMap.get(ingId) || 0);
          const wasteQty = periodWasteMap.get(ingId) || 0;
          const openingQty = item.openingQuantity !== null && item.openingQuantity !== undefined
            ? Number(item.openingQuantity)
            : Math.max(0, sysQty - inboundQty + salesQty + wasteQty);

          // Calculate DOH: (Actual Stock / Daily Sales Rate)
          const recent7DaySales = storeSalesMap.get(`${storeUser}_${ingId}`) || salesQty;
          const dailyRate = recent7DaySales > 0 ? recent7DaySales / 7 : (salesQty > 0 ? salesQty : 0);
          const doh = (dailyRate > 0 && actQty > 0) ? parseFloat((actQty / dailyRate).toFixed(1)) : 0;

          return {
            ...item,
            openingQuantity: openingQty,
            inboundQuantity: inboundQty,
            salesQuantity: salesQty,
            wasteQuantity: wasteQty,
            doh,
          };
        } else {
          // For Central Warehouse count records
          const inboundQty = (txMap.get(`${ingId}_PURCHASE_IN_IN`) || 0) + (txMap.get(`${ingId}_ADJUST_ADD_IN`) || 0);
          const storedSales = item.salesQuantity !== null && item.salesQuantity !== undefined
            ? Number(item.salesQuantity)
            : 0;
          const salesQty = storedSales > 0 ? storedSales : (txMap.get(`${ingId}_SALE_DEDUCT_OUT`) || 0);
          const wasteQty = (txMap.get(`${ingId}_ADJUST_SUB_OUT`) || 0) + (txMap.get(`${ingId}_DAMAGE_OUT_OUT`) || 0);
          const openingQty = item.openingQuantity !== null && item.openingQuantity !== undefined
            ? Number(item.openingQuantity)
            : Math.max(0, sysQty - inboundQty + salesQty + wasteQty);
          const dailyRate = salesQty > 0 ? salesQty / 7 : 0;
          const doh = (dailyRate > 0 && actQty > 0) ? parseFloat((actQty / dailyRate).toFixed(1)) : 0;

          return {
            ...item,
            openingQuantity: openingQty,
            inboundQuantity: inboundQty,
            salesQuantity: salesQty,
            wasteQuantity: wasteQty,
            doh,
          };
        }
      });

      return {
        ...sc,
        items: enrichedItems,
      };
    });

    return NextResponse.json({
      success: true,
      stockCounts,
      ingredients,
      staffStores,
      storeBalances,
    });
  } catch (error: any) {
    console.error('Error fetching stock counts:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลตรวจนับสต็อก: ' + error.message },
      { status: 500 }
    );
  }
}

// POST: Record New Stock Count Audit
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' },
        { status: 401 }
      );
    }

    const body = await req.json();
    let {
      countNumber,
      location = 'WAREHOUSE', // 'WAREHOUSE' | 'STORE'
      storeId = null,
      note,
      syncStock = true,
      items, // Array of { ingredientId: number, actualQuantity: number }
    } = body;

    // In this business model, each branch is an independent store (no central warehouse)
    location = 'STORE';
    if (!storeId && session.role === 'STAFF') {
      storeId = session.id;
    }
    if (!storeId) {
      const firstActiveStore = await prisma.user.findFirst({
        where: { role: 'STAFF', status: 'ACTIVE' },
        select: { id: true },
      });
      if (firstActiveStore) {
        storeId = firstActiveStore.id;
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุรายการวัตถุดิบที่ตรวจนับอย่างน้อย 1 รายการ' },
        { status: 400 }
      );
    }

    // Resolve store name
    let storeName = 'หน้าร้านค้า';
    let targetStore: any = null;
    let storeReconciliationMap = new Map<number, any>();

    if (storeId) {
      targetStore = await prisma.user.findUnique({
        where: { id: Number(storeId) },
        select: { id: true, name: true, username: true },
      });
      if (targetStore) {
        storeName = `${targetStore.name} (@${targetStore.username})`;
      }

      // Calculate the store's current reconciliation balance
      const storeBalances = await calculateStoreReconciliation(Number(storeId));
      storeBalances.forEach((b) => storeReconciliationMap.set(b.ingredientId, b));
    }

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = crypto.randomInt(1000, 10000);
    const finalCountNumber = countNumber && countNumber.trim()
      ? countNumber.trim()
      : `SC-${dateStr}-${randomSuffix}`;

    // Execute atomic transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch current ingredients
      const ingredientIds = items.map((i: any) => Number(i.ingredientId));
      const dbIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds } },
      });
      const ingMap = new Map<number, any>();
      dbIngredients.forEach((ing) => ingMap.set(ing.id, ing));

      // 2. Prepare items data
      const countItemsData: any[] = [];
      const stockUpdates: { id: number; newStock: number; diff: number; systemQuantity?: number; ing: any }[] = [];

      for (const item of items) {
        const ingId = Number(item.ingredientId);
        const actualQty = parseFloat(item.actualQuantity);
        if (isNaN(actualQty) || actualQty < 0) continue;

        const dbIng = ingMap.get(ingId);
        if (!dbIng) continue;

        let systemQty = 0;
        let openingQty = 0;
        let inboundQty = 0;
        let salesQty = 0;

        if (location === 'STORE') {
          // For store count: Expected in-store balance
          const bal = storeReconciliationMap.get(ingId);
          openingQty = item.openingQuantity !== undefined ? Number(item.openingQuantity) : (bal ? bal.openingQuantity : 0);
          inboundQty = item.inboundQuantity !== undefined ? Number(item.inboundQuantity) : (bal ? bal.inboundQuantity : 0);
          salesQty = item.salesQuantity !== undefined ? Number(item.salesQuantity) : (bal ? bal.salesQuantity : 0);
          systemQty = item.systemQuantity !== undefined ? Number(item.systemQuantity) : (bal ? bal.expectedStock : 0);
        } else {
          // For warehouse count: Current stock in Central Warehouse
          systemQty = item.systemQuantity !== undefined ? Number(item.systemQuantity) : parseFloat(String(dbIng.currentStock));
          openingQty = item.openingQuantity !== undefined ? Number(item.openingQuantity) : systemQty;
          inboundQty = item.inboundQuantity !== undefined ? Number(item.inboundQuantity) : 0;
          salesQty = item.salesQuantity !== undefined ? Number(item.salesQuantity) : 0;
        }

        const diffQty = actualQty - systemQty;

        let status = 'MATCH';
        if (diffQty < 0) {
          status = 'SHORTAGE'; // สต็อกขาด
        } else if (diffQty > 0) {
          status = 'SURPLUS'; // สต็อกเกิน
        }

        countItemsData.push({
          ingredientId: ingId,
          systemQuantity: systemQty,
          actualQuantity: actualQty,
          diffQuantity: diffQty,
          status,
          openingQuantity: openingQty,
          inboundQuantity: inboundQty,
          salesQuantity: salesQty,
        });

        if (syncStock) {
          stockUpdates.push({
            id: ingId,
            newStock: actualQty,
            diff: diffQty,
            systemQuantity: systemQty,
            ing: dbIng,
          });
        }
      }

      if (countItemsData.length === 0) {
        throw new Error('ไม่พบรายการวัตถุดิบที่ถูกต้องสำหรับการบันทึก');
      }

      // 3. Create StockCount Header & Items with location and storeName
      const createdCount = await tx.stockCount.create({
        data: {
          countNumber: finalCountNumber,
          countDate: new Date(),
          status: 'COMPLETED',
          location: 'STORE',
          storeId: targetStore ? targetStore.id : null,
          storeName,
          note: note ? note.trim() : null,
          createdById: session.id,
          items: {
            create: countItemsData,
          },
        },
        include: {
          items: {
            include: {
              ingredient: true,
            },
          },
          createdBy: {
            select: { id: true, name: true, username: true, role: true },
          },
        },
      });

      // 4. Update ingredient currentStock in database and record StockTransaction for audit trail
      if (syncStock && stockUpdates.length > 0) {
        const effectiveStoreId = targetStore?.id || session.id;

        for (const update of stockUpdates) {
          // Always update the ingredient's current stock to the actual counted quantity!
          await tx.ingredient.update({
            where: { id: update.id },
            data: { currentStock: update.newStock },
          });

          // Record stock transaction for audit trail if there's any variance
          if (update.diff !== 0) {
            const isSurplus = update.diff > 0;
            const qtyIn = isSurplus ? Math.abs(update.diff) : 0;
            const qtyOut = !isSurplus ? Math.abs(update.diff) : 0;

            await tx.stockTransaction.create({
              data: {
                transactionNumber: `TX-COUNT-${finalCountNumber}-${update.ing.code}-${Date.now().toString().slice(-4)}`,
                ingredientId: update.id,
                type: TransactionType.PHYSICAL_COUNT,
                quantityIn: qtyIn,
                quantityOut: qtyOut,
                balanceAfter: update.newStock, // The verified physically counted balance
                refType: 'STORE_COUNT',
                refId: finalCountNumber,
                note: `ตรวจนับสต็อก [${storeName}] #${finalCountNumber}: ${isSurplus ? 'สต็อกเกิน' : 'สต็อกขาด'} ${Math.abs(update.diff)} ${update.ing.unit} (ในระบบควรมี ${update.systemQuantity}, นับจริง ${update.newStock}) [STORE_ID:${effectiveStoreId}]`,
                createdById: effectiveStoreId,
              },
            });
          }
        }
      }

      return createdCount;
    });

    // Notify Admin if submitted by STAFF
    if (session.role === 'STAFF') {
      try {
        await prisma.systemNotification.create({
          data: {
            category: 'STOCK',
            type: 'STAFF_STOCK_COUNT',
            severity: 'INFO',
            title: 'ร้านค้าบันทึกผลการตรวจนับสต็อก',
            description: `${storeName} ได้บันทึกผลการตรวจนับสต็อกปิดร้าน #${result.countNumber} (${result.items.length} รายการ)`,
            actionUrl: '/admin/stock-count',
            actionLabel: 'ดูผลการตรวจนับ',
            storeId: targetStore?.id || session.id,
            storeName: targetStore?.name || session.name,
            actorId: session.id,
            actorName: session.name,
          },
        });
      } catch (notifErr) {
        console.error('Failed to create stock count notification:', notifErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `บันทึกผลการตรวจนับ [${storeName}] #${result.countNumber} เรียบร้อยแล้ว (${result.items.length} รายการ)`,
      stockCount: result,
    });
  } catch (error: any) {
    console.error('Error creating stock count:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการบันทึกตรวจนับ: ' + error.message },
      { status: 500 }
    );
  }
}
