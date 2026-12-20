import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { calculateStoreReconciliation, findMatchingStoreIngredient } from '@/lib/store-stock';

// GET /api/sales - List recent sales
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const limit = parseInt(searchParams.get('limit') || '500', 10);
    const myOnly = searchParams.get('myOnly') === 'true';
    const dateParam = searchParams.get('date');
    const monthParam = searchParams.get('month');
    const yearParam = searchParams.get('year');
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const searchParam = searchParams.get('search');

    const [activeStores, inactiveStores] = await Promise.all([
      prisma.user.findMany({
        where: { role: 'STAFF', status: 'ACTIVE' },
        select: { id: true },
      }),
      prisma.user.findMany({
        where: { role: 'STAFF', status: 'INACTIVE' },
        select: { id: true },
      }),
    ]);

    if (activeStores.length === 0) {
      return NextResponse.json({ success: true, sales: [] });
    }

    const inactiveIds = inactiveStores.map((s) => s.id);
    const where: any = {};
    if (myOnly || session.role === 'STAFF') {
      if (myOnly) where.createdById = session.id;
    } else if (inactiveIds.length > 0) {
      where.createdById = { notIn: inactiveIds };
    }

    // Filter by Date, Month, Year, or Custom Date Range (Thailand UTC+7)
    if (dateParam) {
      const s = new Date(`${dateParam}T00:00:00+07:00`);
      const e = new Date(`${dateParam}T23:59:59.999+07:00`);
      where.createdAt = { gte: s, lte: e };
    } else if (monthParam) {
      const [y, m] = monthParam.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      const s = new Date(`${monthParam}-01T00:00:00+07:00`);
      const e = new Date(`${monthParam}-${String(lastDay).padStart(2, '0')}T23:59:59.999+07:00`);
      where.createdAt = { gte: s, lte: e };
    } else if (yearParam) {
      const y = parseInt(yearParam, 10);
      const s = new Date(`${y}-01-01T00:00:00+07:00`);
      const e = new Date(`${y}-12-31T23:59:59.999+07:00`);
      where.createdAt = { gte: s, lte: e };
    } else if (startDateParam && endDateParam) {
      const s = new Date(`${startDateParam}T00:00:00+07:00`);
      const e = new Date(`${endDateParam}T23:59:59.999+07:00`);
      where.createdAt = { gte: s, lte: e };
    }

    // Optional Search query
    if (searchParam) {
      const q = searchParam.trim();
      where.OR = [
        { saleNumber: { contains: q, mode: 'insensitive' } },
        { note: { contains: q, mode: 'insensitive' } },
        { paymentMethod: { contains: q, mode: 'insensitive' } },
        { items: { some: { product: { name: { contains: q, mode: 'insensitive' } } } } },
      ];
    }

    const sales = await prisma.sale.findMany({
      where,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true, role: true },
        },
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    return NextResponse.json({ success: true, sales });
  } catch (error: any) {
    console.error('Error fetching sales:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลการขาย: ' + error.message },
      { status: 500 }
    );
  }
}

// POST /api/sales - Process a POS sale with BOM recipe auto-deduction
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' }, { status: 401 });
    }

    // Only sales staff can ring up sales; Admin manages and monitors stores
    if (session.role === 'ADMIN') {
      return NextResponse.json(
        {
          success: false,
          message: 'ผู้ดูแลระบบ (Admin) ไม่มีหน้าที่ขายสินค้าหน้าร้าน บัญชีเจ้าหน้าที่ขายประจำร้าน (Staff) เท่านั้นที่สามารถทำรายการขายได้',
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { items, paymentMethod, note } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'ไม่มีรายการสินค้าในตะกร้า' },
        { status: 400 }
      );
    }

    // 1. Fetch products & BOM recipes
    const productIds = items.map((i: any) => Number(i.productId));
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: {
        recipe: {
          include: {
            items: {
              include: {
                ingredient: true,
              },
            },
          },
        },
      },
    });

    // Map for fast lookup
    const productMap = new Map(products.map((p) => [p.id, p]));

    // 2. Calculate Total Sale Amount and Required Ingredients
    let totalAmount = 0;
    let totalItems = 0;
    const saleItemsData: Array<{ productId: number; quantity: number; unitPrice: number; subtotal: number }> = [];

    // Verify In-Store Stock Availability for Staff Store (or master store 19 for admin)
    const sellerStoreId = session.role === 'STAFF' ? session.id : 19;
    const storeBalances = await calculateStoreReconciliation(sellerStoreId);

    // Map ingredientId -> required total quantity from recipes
    const requiredIngredientsMap = new Map<
      number,
      {
        ingredientId: number;
        code: string;
        name: string;
        unit: string;
        inStore: number;
        requiredQty: number;
      }
    >();

    for (const item of items) {
      const prod = productMap.get(Number(item.productId));
      if (!prod) {
        return NextResponse.json(
          { success: false, message: `ไม่พบสินค้า ID: ${item.productId}` },
          { status: 400 }
        );
      }

      if (prod.status !== 'ACTIVE') {
        return NextResponse.json(
          { success: false, message: `สินค้า "${prod.name}" ถูกระงับการขายแล้ว` },
          { status: 400 }
        );
      }

      const qty = Number(item.quantity);
      if (qty <= 0) continue;

      const unitPrice = Number(prod.price);
      const subtotal = unitPrice * qty;

      totalAmount += subtotal;
      totalItems += qty;

      saleItemsData.push({
        productId: prod.id,
        quantity: qty,
        unitPrice,
        subtotal,
      });

      // Calculate BOM ingredients needed (matched to the seller store's actual ingredient record)
      if (prod.recipe && prod.recipe.items) {
        for (const recipeItem of prod.recipe.items) {
          const ing = recipeItem.ingredient;
          const needed = Number(recipeItem.quantity) * qty;

          // Match recipe ingredient to the store's corresponding ingredient (by ID, exact name, or clean name)
          const matched = findMatchingStoreIngredient(storeBalances, ing);
          const effectiveId = matched ? matched.ingredientId : ing.id;
          const effectiveName = matched ? matched.name : ing.name;
          const effectiveCode = matched ? matched.code : ing.code;
          const effectiveUnit = matched ? matched.unit : (recipeItem.unit || ing.unit);
          const effectiveInStore = matched ? Number(matched.expectedStock || 0) : 0;

          const existing = requiredIngredientsMap.get(effectiveId) || {
            ingredientId: effectiveId,
            code: effectiveCode,
            name: effectiveName,
            unit: effectiveUnit,
            inStore: effectiveInStore,
            requiredQty: 0,
          };

          existing.requiredQty += needed;
          requiredIngredientsMap.set(effectiveId, existing);
        }
      }
    }

    const missingIngredients: Array<{
      name: string;
      unit: string;
      inStore: number;
      required: number;
      missing: number;
    }> = [];

    for (const [_, reqIng] of requiredIngredientsMap.entries()) {
      const inStore = reqIng.inStore;
      if (inStore < reqIng.requiredQty) {
        const inStoreClean = Number(inStore.toFixed(2));
        const requiredClean = Number(reqIng.requiredQty.toFixed(2));
        const missingClean = Number((reqIng.requiredQty - inStore).toFixed(2));
        missingIngredients.push({
          name: reqIng.name,
          unit: reqIng.unit,
          inStore: inStoreClean,
          required: requiredClean,
          missing: missingClean,
        });
      }
    }

    if (missingIngredients.length > 0) {
      const hasZero = missingIngredients.some((m) => m.inStore <= 0);
      const details = missingIngredients
        .map((m) =>
          m.inStore <= 0
            ? `• ${m.name}: ไม่มีวัตถุดิบในสต็อก (คงเหลือ 0 ${m.unit})`
            : `• ${m.name}: วัตถุดิบไม่พอขาย (คงเหลือในร้าน ${Number(m.inStore.toFixed(2))} ${m.unit}, ขายจำนวนนี้ต้องใช้ ${Number(m.required.toFixed(2))} ${m.unit}, ขาดอีก ${Number(m.missing.toFixed(2))} ${m.unit})`
        )
        .join('\n');

      return NextResponse.json(
        {
          success: false,
          message: hasZero
            ? `ไม่สามารถทำรายการขายได้ เนื่องจากไม่มีวัตถุดิบในสต็อก:\n${details}`
            : `ไม่สามารถทำรายการขายได้ เนื่องจากวัตถุดิบในร้านไม่พอขาย:\n${details}`,
          missingIngredients,
        },
        { status: 400 }
      );
    }

    // 3. Generate Sale Number (e.g. SALE-20261110-0001)
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = crypto.randomInt(1000, 10000);
    const saleNumber = `SALE-${dateStr}-${randomSuffix}`;

    // 4. Execute Atomic Transaction: Create Sale + Auto-deduct BOM Ingredients + Log Real-time Stock Transactions
    const result = await prisma.$transaction(async (tx) => {
      // A. Create Sale Record
      const createdSale = await tx.sale.create({
        data: {
          saleNumber,
          totalAmount,
          totalItems,
          paymentMethod: paymentMethod || 'CASH',
          note: note || null,
          createdById: session.id,
          items: {
            create: saleItemsData,
          },
        },
        include: {
          items: {
            include: {
              product: true,
            },
          },
          createdBy: {
            select: { id: true, name: true, username: true, role: true },
          },
        },
      });

      // B. Record store ingredient usage in StockTransaction (Without deducting Central Warehouse currentStock)
      // การขายหน้าร้านของสาขา จะตัดสต็อกของ "ร้านค้านั้น" ผ่าน StockTransaction (SALE_DEDUCT)
      // จะไม่ตัดสต็อกคลังกลาง (Ingredient.currentStock) เพราะคลังกลางจะตัดเฉพาะตอนโอนย้าย (TRANSFER_OUT)
      const deductions: any[] = [];

      for (const [_, reqIng] of requiredIngredientsMap.entries()) {
        const dbIng = await tx.ingredient.findUnique({
          where: { id: reqIng.ingredientId },
        });

        const currStock = dbIng ? Number(dbIng.currentStock) : 0;
        const newStock = Math.max(0, currStock - reqIng.requiredQty);

        // Update the ingredient's actual store stock
        await tx.ingredient.update({
          where: { id: reqIng.ingredientId },
          data: { currentStock: newStock },
        });

        // Record stock transaction for store audit trail & store reconciliation
        await tx.stockTransaction.create({
          data: {
            transactionNumber: `TX-SALE-${saleNumber}-${reqIng.code}`,
            ingredientId: reqIng.ingredientId,
            type: 'SALE_DEDUCT',
            quantityIn: 0,
            quantityOut: reqIng.requiredQty,
            balanceAfter: newStock,
            refType: 'SALE',
            refId: saleNumber,
            note: `ตัดวัตถุดิบจากการขายบิล ${saleNumber} (ร้าน: ${session.name}) [STORE_ID:${sellerStoreId}]`,
            createdById: session.id,
          },
        });

        deductions.push({
          name: reqIng.name,
          quantityOut: reqIng.requiredQty,
          unit: reqIng.unit,
          remainingStock: newStock,
        });
      }

      return { createdSale, deductions };
    });

    return NextResponse.json({
      success: true,
      message: 'บันทึกการขายและตัดสต็อกวัตถุดิบเรียลไทม์สำเร็จ!',
      sale: result.createdSale,
      deductions: result.deductions,
    });
  } catch (error: any) {
    console.error('POS Sale Processing Error:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการทำรายการขาย: ' + error.message },
      { status: 500 }
    );
  }
}
