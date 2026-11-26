import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { TransactionType } from '@prisma/client';
import { calculateStoreReconciliation } from '@/lib/store-stock';

// GET: Fetch recent Stock In / Inbound purchase transactions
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
    const targetStoreId = searchParams.get('storeId');

    // 1. Fetch all active ingredients with store info
    const allIngredients = await prisma.ingredient.findMany({
      where: { status: 'ACTIVE' },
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
        store: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: [{ storeId: 'asc' }, { name: 'asc' }],
    });

    // 2. Fetch all active staff users / stores for selection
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
        transactions: [],
        ingredients: [],
        storeBalances: session.role === 'STAFF' ? [] : {},
        storeBalancesByStore: {},
        staffStores: [],
      });
    }

    // 3. Calculate store balances for all staff stores
    const storeBalancesByStore: Record<number, any[]> = {};
    for (const store of staffStores) {
      storeBalancesByStore[store.id] = await calculateStoreReconciliation(store.id);
    }

    let storeBalancesList: any[] = [];
    let storeStockMap = new Map<number, number>();
    if (session.role === 'STAFF') {
      storeBalancesList = storeBalancesByStore[session.id] || [];
      storeBalancesList.forEach((b) => storeStockMap.set(b.ingredientId, b.expectedStock));
    }

    const ingredients = allIngredients.map((ing) => ({
      ...ing,
      storeStock: session.role === 'STAFF' ? (storeStockMap.get(ing.id) ?? 0) : null,
    }));

    // 4. Fetch inbound stock transactions (type: PURCHASE_IN)
    const txWhere: any = {
      type: TransactionType.PURCHASE_IN,
    };

    if (session.role === 'STAFF') {
      txWhere.OR = [
        { createdById: session.id },
        { note: { contains: `@${session.username}` } },
        { note: { contains: `[STORE_ID:${session.id}]` } },
      ];
    } else if (targetStoreId && targetStoreId !== 'ALL') {
      const storeIdNum = parseInt(targetStoreId, 10);
      const storeObj = staffStores.find((s) => s.id === storeIdNum);
      if (storeObj) {
        txWhere.OR = [
          { createdById: storeIdNum },
          { note: { contains: `@${storeObj.username}` } },
          { note: { contains: `[STORE_ID:${storeIdNum}]` } },
        ];
      } else {
        return NextResponse.json({
          success: true,
          transactions: [],
          ingredients,
          storeBalances: storeBalancesByStore,
          storeBalancesByStore,
          staffStores,
        });
      }
    }

    const rawTransactions = await prisma.stockTransaction.findMany({
      where: txWhere,
      include: {
        ingredient: true,
        createdBy: {
          select: { id: true, name: true, username: true, role: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const inactiveIds = new Set(inactiveStores.map((s) => s.id));
    const transactions = rawTransactions.filter((tx) => {
      if (inactiveIds.has(tx.createdById)) return false;
      for (const inact of inactiveStores) {
        if (
          tx.note?.includes(`[STORE_ID:${inact.id}]`) ||
          tx.note?.includes(`@${inact.username}`) ||
          tx.note?.includes(inact.name)
        ) {
          return false;
        }
      }
      return true;
    });

    return NextResponse.json({
      success: true,
      transactions,
      ingredients,
      storeBalances: session.role === 'STAFF' ? storeBalancesList : storeBalancesByStore,
      storeBalancesByStore,
      staffStores,
    });
  } catch (error: any) {
    console.error('Error fetching stock in data:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลรับเข้า: ' + error.message },
      { status: 500 }
    );
  }
}

// POST: Record new Inbound Stock / Purchase (Store purchases stock)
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
      targetType = 'STORE',
      targetStoreId,
      supplier,
      invoiceNumber,
      note,
      items,
    } = body;

    // If STAFF, force target to their own store
    if (session.role === 'STAFF') {
      targetType = 'STORE';
      targetStoreId = session.id;
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุรายการวัตถุดิบที่รับเข้าอย่างน้อย 1 รายการ' },
        { status: 400 }
      );
    }

    // Determine target store
    let targetStore: any = null;
    if (targetType === 'STORE') {
      const storeIdNum = Number(targetStoreId || session.id);
      targetStore = await prisma.user.findUnique({
        where: { id: storeIdNum },
        select: { id: true, name: true, username: true, role: true },
      });
      if (!targetStore) {
        return NextResponse.json(
          { success: false, message: 'ไม่พบร้านค้าปลายทางที่เลือกในระบบ' },
          { status: 404 }
        );
      }
    }

    const receiptNumber =
      invoiceNumber && invoiceNumber.trim()
        ? invoiceNumber.trim()
        : `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const destinationLabel =
      targetStore
        ? `รับเข้าสต็อกร้าน: ${targetStore.name} (@${targetStore.username})`
        : 'รับเข้าสต็อก';

    // Pre-fetch current store stock balances so balanceAfter reflects the store's true stock
    const recipientUserId = targetStore ? targetStore.id : session.id;
    const storeBalMap = new Map<number, number>();
    if (targetStore) {
      const storeBalances = await calculateStoreReconciliation(targetStore.id);
      storeBalances.forEach((b) => storeBalMap.set(b.ingredientId, Number(b.expectedStock)));
    }

    // Execute atomic transaction in database
    const createdTransactions = await prisma.$transaction(async (tx) => {
      const results: any[] = [];

      for (const item of items) {
        let ingId = Number(item.ingredientId);
        const qtyIn = parseFloat(item.quantity);
        const unitCost = item.costPerUnit ? parseFloat(item.costPerUnit) : undefined;

        if (isNaN(qtyIn) || qtyIn <= 0) continue;

        let targetIng: any = null;

        // If ingredient ID was chosen, verify if it belongs to recipient store
        if (ingId && !isNaN(ingId) && ingId > 0) {
          targetIng = await tx.ingredient.findUnique({
            where: { id: ingId },
            include: { store: true },
          });

          // If ingredient belongs to another store, match or auto-clone for this recipient store
          if (targetIng && targetIng.storeId && targetIng.storeId !== recipientUserId) {
            let storeIng = await tx.ingredient.findFirst({
              where: {
                name: targetIng.name,
                storeId: recipientUserId,
              },
            });

            if (!storeIng) {
              let finalCode = targetIng.code;
              const codeExists = await tx.ingredient.findFirst({
                where: { code: finalCode, storeId: recipientUserId },
              });
              if (codeExists) {
                let counter = 1;
                finalCode = `ING-${Date.now().toString().slice(-4)}${counter++}`;
              }

              storeIng = await tx.ingredient.create({
                data: {
                  code: finalCode,
                  name: targetIng.name,
                  category: targetIng.category || 'ทั่วไป',
                  unit: targetIng.unit || 'ชิ้น',
                  currentStock: 0,
                  minStock: targetIng.minStock || 0,
                  costPerUnit: unitCost !== undefined && unitCost > 0 ? unitCost : targetIng.costPerUnit,
                  status: 'ACTIVE',
                  storeId: recipientUserId,
                },
              });
            }

            targetIng = storeIng;
            ingId = storeIng.id;
          }
        }

        // Support custom written ingredient name (เขียนชื่อวัตถุดิบเอง บันทึกเข้าเป็นวัตถุดิบในระบบ)
        if (!targetIng && (!ingId || isNaN(ingId) || ingId <= 0)) {
          const rawName = (item.name || item.ingredientName || item.customName || '').trim();
          if (!rawName) continue;

          // Check if ingredient exists by name in this specific store
          let existingIng = await tx.ingredient.findFirst({
            where: {
              name: rawName,
              storeId: recipientUserId,
            },
          });

          if (!existingIng) {
            let finalCode = `ING-${Math.floor(100 + Math.random() * 900)}`;
            let counter = 1;
            while (await tx.ingredient.findFirst({ where: { code: finalCode, storeId: recipientUserId } })) {
              finalCode = `ING-${Date.now().toString().slice(-4)}${counter++}`;
            }

            existingIng = await tx.ingredient.create({
              data: {
                code: finalCode,
                name: rawName,
                category: item.category?.trim() || 'ทั่วไป',
                unit: item.unit?.trim() || 'ชิ้น',
                currentStock: 0,
                minStock: 0,
                costPerUnit: unitCost || 0,
                status: 'ACTIVE',
                storeId: recipientUserId,
              },
            });
          }

          targetIng = existingIng;
          ingId = existingIng.id;
        }

        if (!targetIng) continue;

        // 1. Update ingredient stock and cost in database
        const updateData: any = {
          currentStock: {
            increment: qtyIn,
          },
        };
        if (unitCost !== undefined && !isNaN(unitCost) && unitCost > 0) {
          updateData.costPerUnit = unitCost;
        }

        const updatedIng = await tx.ingredient.update({
          where: { id: ingId },
          data: updateData,
        });

        // 2. Generate unique transaction number
        const txNumber = `TX-IN-${receiptNumber}-${updatedIng.code}-${Date.now().toString().slice(-4)}`;

        // 3. Record stock transaction in DB (PURCHASE_IN) with the store's true stock balance
        const prevStoreStock = storeBalMap.get(ingId) ?? 0;
        const newStoreStock = prevStoreStock + qtyIn;
        storeBalMap.set(ingId, newStoreStock);

        const txRecord = await tx.stockTransaction.create({
          data: {
            transactionNumber: txNumber,
            ingredientId: ingId,
            type: TransactionType.PURCHASE_IN,
            quantityIn: qtyIn,
            quantityOut: 0,
            balanceAfter: targetStore ? newStoreStock : updatedIng.currentStock,
            refType: 'PURCHASE',
            refId: targetStore ? `STORE-${targetStore.id}` : receiptNumber,
            note: `${destinationLabel} • ซัพพลายเออร์: ${supplier || 'ทั่วไป'} ${note ? '• ' + note : ''} [STORE_ID:${recipientUserId}]`,
            createdById: recipientUserId,
          },
          include: {
            ingredient: true,
            createdBy: {
              select: { id: true, name: true, username: true },
            },
          },
        });

        results.push(txRecord);
      }

      return results;
    });

    return NextResponse.json({
      success: true,
      message: `บันทึกรับวัตถุดิบเข้าสต็อกร้านเรียบร้อยแล้ว (${createdTransactions.length} รายการ)`,
      receiptNumber,
      destinationLabel,
      transactions: createdTransactions,
    });
  } catch (error: any) {
    console.error('Error saving stock in:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการบันทึกรับสินค้า: ' + error.message },
      { status: 500 }
    );
  }
}
