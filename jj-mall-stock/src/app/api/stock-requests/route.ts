import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { TransactionType, RequisitionStatus } from '@prisma/client';
import { calculateStoreReconciliation } from '@/lib/store-stock';

// GET: Fetch Stock Requisitions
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
    const status = searchParams.get('status') || 'ALL';
    const storeId = searchParams.get('storeId');
    const limit = parseInt(searchParams.get('limit') || '100', 10);

    const whereClause: any = {};
    if (session.role === 'STAFF') {
      whereClause.storeId = session.id;
    } else if (storeId && storeId !== 'ALL') {
      whereClause.storeId = parseInt(storeId, 10);
    }

    if (status !== 'ALL') {
      whereClause.status = status as RequisitionStatus;
    }

    // 1. Fetch Requisitions with store and approvedBy
    const requisitions = await prisma.stockRequisition.findMany({
      where: whereClause,
      include: {
        store: {
          select: { id: true, name: true, username: true, role: true },
        },
        approvedBy: {
          select: { id: true, name: true, username: true, role: true },
        },
        items: {
          include: {
            ingredient: {
              select: {
                id: true,
                code: true,
                name: true,
                unit: true,
                category: true,
                costPerUnit: true,
                currentStock: true,
                storeId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    // 2. Fetch active ingredients with store info
    const rawIngredients = await prisma.ingredient.findMany({
      where: {
        status: 'ACTIVE',
        ...(session.role === 'STAFF' ? { storeId: session.id } : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        unit: true,
        currentStock: true,
        minStock: true,
        costPerUnit: true,
        storeId: true,
        store: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    const minStockMap = new Map<number, number>();
    rawIngredients.forEach((i) => minStockMap.set(i.id, Number(i.minStock)));

    // For staff, also get their detailed store balance list for the In-Store Stock Tab
    let storeBalancesList: any[] = [];
    let storeBalMap = new Map<number, number>();
    if (session.role === 'STAFF') {
      const balances = await calculateStoreReconciliation(session.id);
      storeBalancesList = balances.map((b) => ({
        ...b,
        minStock: minStockMap.get(b.ingredientId) ?? 0,
      }));
      balances.forEach((b) => storeBalMap.set(b.ingredientId, b.expectedStock));
    }

    const ingredients = rawIngredients.map((ing) => ({
      ...ing,
      minStock: Number(ing.minStock),
      warehouseStock: Number(ing.currentStock),
      storeStock: session.role === 'STAFF' ? (storeBalMap.get(ing.id) ?? 0) : null,
    }));

    // 3. Compute KPI metrics
    const allRequisitions = await prisma.stockRequisition.findMany({
      where: session.role === 'STAFF' ? { storeId: session.id } : undefined,
      select: { status: true },
    });

    const pendingCount = allRequisitions.filter((r) => r.status === 'PENDING').length;
    const approvedCount = allRequisitions.filter((r) => r.status === 'APPROVED').length;
    const completedCount = allRequisitions.filter((r) => (r.status as any) === 'COMPLETED').length;
    const rejectedCount = allRequisitions.filter((r) => r.status === 'REJECTED').length;

    // Store level low items count
    const storeLowItemsCount = storeBalancesList.filter(
      (b) => b.hasStockHistory && Number(b.expectedStock) <= Number(b.minStock)
    ).length;

    // 4. Stores list for Admin filter
    const staffStores = await prisma.user.findMany({
      where: { role: 'STAFF', status: 'ACTIVE' },
      select: { id: true, name: true, username: true },
      orderBy: { id: 'asc' },
    });

    // 5. For Admin: Compute store balances for each store to display in-store stock before purchase
    const storeBalancesByStore: Record<number, any[]> = {};
    if (session.role === 'ADMIN') {
      for (const st of staffStores) {
        storeBalancesByStore[st.id] = await calculateStoreReconciliation(st.id);
      }
    }

    return NextResponse.json({
      success: true,
      requisitions,
      ingredients,
      storeBalances: storeBalancesList,
      storeBalancesByStore,
      staffStores,
      metrics: {
        pendingCount,
        approvedCount,
        completedCount,
        rejectedCount,
        totalCount: allRequisitions.length,
        storeLowItemsCount,
      },
    });
  } catch (error: any) {
    console.error('Error fetching stock requisitions:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลใบขอเบิกสต็อก: ' + error.message },
      { status: 500 }
    );
  }
}

// POST: Create a new Stock Requisition (Staff submits request)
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
    const { reason, note, items, targetStoreId } = body;

    // Determine which store is requesting
    let storeId = session.id;
    if (session.role === 'ADMIN' && targetStoreId) {
      storeId = parseInt(targetStoreId, 10);
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุวัตถุดิบและจำนวนที่ต้องการขอเบิกอย่างน้อย 1 รายการ' },
        { status: 400 }
      );
    }

    const validItems = items.filter(
      (item: any) =>
        item.ingredientId &&
        !isNaN(parseFloat(item.requestedQty)) &&
        parseFloat(item.requestedQty) > 0
    );

    if (validItems.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุจำนวนที่ต้องการขอเบิกให้ถูกต้อง (มากกว่า 0)' },
        { status: 400 }
      );
    }

    // Generate unique requisition number REQ-YYYYMMDD-XXXX
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const requisitionNumber = `REQ-${todayStr}-${randomSuffix}`;

    const requestingStore = await prisma.user.findUnique({
      where: { id: storeId },
      select: { id: true, name: true, username: true },
    });

    // Resolve ingredients so all requested items belong strictly to the requesting store
    const resolvedItems: any[] = [];
    for (const item of validItems) {
      const ingId = parseInt(item.ingredientId, 10);
      let targetIng = await prisma.ingredient.findUnique({
        where: { id: ingId },
        select: { id: true, name: true, code: true, category: true, unit: true, costPerUnit: true, minStock: true, storeId: true },
      });
      if (!targetIng) continue;

      if (targetIng.storeId && targetIng.storeId !== storeId) {
        let storeIng = await prisma.ingredient.findFirst({
          where: { name: targetIng.name, storeId },
        });
        if (!storeIng) {
          let finalCode = targetIng.code;
          const codeExists = await prisma.ingredient.findFirst({
            where: { code: finalCode, storeId },
          });
          if (codeExists) {
            let counter = 1;
            finalCode = `ING-${Date.now().toString().slice(-4)}${counter++}`;
          }
          storeIng = await prisma.ingredient.create({
            data: {
              code: finalCode,
              name: targetIng.name,
              category: targetIng.category || 'ทั่วไป',
              unit: targetIng.unit || 'ชิ้น',
              currentStock: 0,
              minStock: targetIng.minStock || 0,
              costPerUnit: targetIng.costPerUnit,
              status: 'ACTIVE',
              storeId,
            },
          });
        }
        targetIng = storeIng;
      }

      resolvedItems.push({
        ingredientId: targetIng.id,
        requestedQty: parseFloat(item.requestedQty),
        approvedQty: parseFloat(item.requestedQty),
      });
    }

    if (resolvedItems.length === 0) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบวัตถุดิบที่ต้องการขอเบิกในระบบ' },
        { status: 400 }
      );
    }

    const requisition = await prisma.stockRequisition.create({
      data: {
        requisitionNumber,
        reason: reason ? reason.trim() : 'ขอเบิกวัตถุดิบเข้าหน้าร้าน',
        note: note ? note.trim() : null,
        status: 'PENDING',
        storeId,
        items: {
          create: resolvedItems,
        },
      },
      include: {
        store: { select: { id: true, name: true, username: true } },
        items: {
          include: {
            ingredient: { select: { id: true, code: true, name: true, unit: true } },
          },
        },
      },
    });

    // Create system notification for Admin
    try {
      await prisma.systemNotification.create({
        data: {
          category: 'INVENTORY',
          type: 'STOCK_REQUISITION_PENDING',
          severity: 'ACTION_REQUIRED',
          title: 'มีใบขอเบิกสต็อกใหม่รออนุมัติ',
          description: `ร้าน "${requestingStore?.name || session.name}" ส่งใบขอเบิกสต็อกเลขที่ ${requisitionNumber} (${validItems.length} รายการ)`,
          actionUrl: `/admin/stock-requests?highlight=${requisition.id}`,
          actionLabel: 'ตรวจและอนุมัติ',
          storeId: storeId,
          storeName: requestingStore?.name || session.name,
          actorId: session.id,
          actorName: session.name,
        },
      });
    } catch (notifErr) {
      console.warn('Failed to create system notification for requisition:', notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `ส่งใบขอเบิกสต็อกเลขที่ ${requisitionNumber} เรียบร้อยแล้ว รอผู้ดูแลระบบอนุมัติ`,
      requisition,
    });
  } catch (error: any) {
    console.error('Error creating stock requisition:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการสร้างใบขอเบิก: ' + error.message },
      { status: 500 }
    );
  }
}

// PUT: Approve or Reject a Stock Requisition (Admin only)
export async function PUT(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' },
        { status: 401 }
      );
    }

    if (session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถอนุมัติใบขอเบิกได้' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { requisitionId, action, rejectReason, items } = body;

    if (!requisitionId) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุรหัสใบขอเบิกสต็อก' },
        { status: 400 }
      );
    }

    const reqRecord = await prisma.stockRequisition.findUnique({
      where: { id: parseInt(requisitionId, 10) },
      include: {
        store: true,
        items: {
          include: { ingredient: true },
        },
      },
    });

    if (!reqRecord) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบใบขอเบิกสต็อกนี้ในระบบ' },
        { status: 404 }
      );
    }

    // ACTION: REJECT
    if (action === 'REJECT') {
      if (reqRecord.status === 'COMPLETED') {
        return NextResponse.json(
          { success: false, message: 'ใบขอเบิกนี้รับเข้าสต็อกไปแล้ว ไม่สามารถปฏิเสธได้' },
          { status: 400 }
        );
      }

      const updated = await prisma.stockRequisition.update({
        where: { id: reqRecord.id },
        data: {
          status: 'REJECTED',
          rejectReason: rejectReason ? rejectReason.trim() : 'ไม่อนุมัติ',
          approvedById: session.id,
          approvedAt: new Date(),
        },
      });

      // Notify Staff
      try {
        await prisma.systemNotification.create({
          data: {
            category: 'INVENTORY',
            type: 'STOCK_REQUISITION_REJECTED',
            severity: 'WARNING',
            title: `ใบขอเบิกสต็อก ${reqRecord.requisitionNumber} ถูกปฏิเสธ`,
            description: `ผู้ดูแลระบบปฏิเสธใบขอเบิกสต็อก เหตุผล: ${rejectReason || 'ไม่มีการระบุเหตุผล'}`,
            actionUrl: `/staff/stock-requests`,
            actionLabel: 'ดูรายละเอียด',
            storeId: reqRecord.storeId,
            storeName: reqRecord.store.name,
            actorId: session.id,
            actorName: session.name,
          },
        });
      } catch (e) {
        console.warn('Failed to notify staff:', e);
      }

      return NextResponse.json({
        success: true,
        message: `ปฏิเสธใบขอเบิกเลขที่ ${reqRecord.requisitionNumber} เรียบร้อยแล้ว`,
        requisition: updated,
      });
    }

    // ACTION: APPROVE (Step 1: Approve requisition - DOES NOT add stock yet)
    if (action === 'APPROVE') {
      if (reqRecord.status !== 'PENDING') {
        return NextResponse.json(
          { success: false, message: `ใบขอเบิกนี้ดำเนินการไปแล้ว (สถานะ: ${reqRecord.status})` },
          { status: 400 }
        );
      }

      // Allow custom approved quantities if passed
      const itemQtyMap = new Map<number, number>();
      if (items && Array.isArray(items)) {
        items.forEach((it: any) => {
          if (it.id && !isNaN(parseFloat(it.approvedQty))) {
            itemQtyMap.set(parseInt(it.id, 10), Math.max(0, parseFloat(it.approvedQty)));
          }
        });
      }

      // Execute in atomic transaction (DO NOT increment stock yet)
      const result = await prisma.$transaction(async (tx) => {
        // 1. Update items approvedQty
        for (const item of reqRecord.items) {
          const approvedQty = itemQtyMap.has(item.id)
            ? itemQtyMap.get(item.id)!
            : Number(item.approvedQty ?? item.requestedQty);

          await tx.stockRequisitionItem.update({
            where: { id: item.id },
            data: { approvedQty },
          });
        }

        // 2. Mark requisition as APPROVED (awaiting actual stock-in)
        const approvedRecord = await tx.stockRequisition.update({
          where: { id: reqRecord.id },
          data: {
            status: 'APPROVED',
            approvedById: session.id,
            approvedAt: new Date(),
          },
          include: {
            items: { include: { ingredient: true } },
            store: true,
            approvedBy: true,
          },
        });

        return approvedRecord;
      });

      // Notify Staff
      try {
        await prisma.systemNotification.create({
          data: {
            category: 'INVENTORY',
            type: 'STOCK_REQUISITION_APPROVED',
            severity: 'INFO',
            title: `ใบขอซื้อ ${reqRecord.requisitionNumber} ได้รับการอนุมัติแล้ว`,
            description: `ผู้ดูแลระบบได้อนุมัติงบซื้อแล้ว กำลังดำเนินการจัดซื้อ/รอรับเข้าสต็อก`,
            actionUrl: `/staff/stock-requests`,
            actionLabel: 'ดูรายการ',
            storeId: reqRecord.storeId,
            storeName: reqRecord.store.name,
            actorId: session.id,
            actorName: session.name,
          },
        });
      } catch (e) {
        console.warn('Failed to notify staff:', e);
      }

      return NextResponse.json({
        success: true,
        message: `อนุมัติคำขอซื้อเลขที่ ${reqRecord.requisitionNumber} เรียบร้อยแล้ว (สถานะ: อนุมัติแล้ว รอรับสินค้าเข้าสต็อก)`,
        requisition: result,
      });
    }

    // ACTION: RECEIVE (Step 2: Confirm actual purchased stock-in, can adjust quantities/costs)
    if (action === 'RECEIVE') {
      if (reqRecord.status === 'COMPLETED') {
        return NextResponse.json(
          { success: false, message: 'ใบขอซื้อนี้ได้รับเข้าสต็อกเรียบร้อยแล้ว' },
          { status: 400 }
        );
      }

      const { receiveNote } = body;
      const itemMap = new Map<number, { receivedQty: number; costPerUnit?: number }>();
      if (items && Array.isArray(items)) {
        items.forEach((it: any) => {
          if (it.id && !isNaN(parseFloat(it.receivedQty ?? it.approvedQty))) {
            itemMap.set(parseInt(it.id, 10), {
              receivedQty: Math.max(0, parseFloat(it.receivedQty ?? it.approvedQty)),
              costPerUnit: it.costPerUnit !== undefined && !isNaN(parseFloat(it.costPerUnit)) ? parseFloat(it.costPerUnit) : undefined,
            });
          }
        });
      }

      const destinationLabel = `รับสินค้าเข้าสต็อกร้าน: ${reqRecord.store.name} (@${reqRecord.store.username})`;

      const result = await prisma.$transaction(async (tx) => {
        for (const item of reqRecord.items) {
          const itemData = itemMap.get(item.id);
          const receivedQty = itemData ? itemData.receivedQty : Number(item.approvedQty ?? item.requestedQty);
          const costPerUnit = itemData?.costPerUnit;

          // Update item's approvedQty to the actual received quantity
          await tx.stockRequisitionItem.update({
            where: { id: item.id },
            data: { approvedQty: receivedQty },
          });

          if (receivedQty > 0) {
            // Update ingredient stock and costPerUnit if modified
            const updatedIng = await tx.ingredient.update({
              where: { id: item.ingredientId },
              data: {
                currentStock: { increment: receivedQty },
                ...(costPerUnit !== undefined && costPerUnit > 0 ? { costPerUnit } : {}),
              },
            });

            // Create StockTransaction (PURCHASE_IN directly for this store)
            const txNumber = `TX-REQ-${reqRecord.requisitionNumber}-${updatedIng.code}-${Date.now().toString().slice(-4)}`;
            const noteText = `${destinationLabel} • ตามใบขอซื้อ ${reqRecord.requisitionNumber} (ขอ: ${Number(item.requestedQty)}, รับจริง: ${receivedQty} ${item.ingredient.unit})${receiveNote ? ' [หมายเหตุ: ' + receiveNote + ']' : ''} [STORE_ID:${reqRecord.storeId}]`;

            await tx.stockTransaction.create({
              data: {
                transactionNumber: txNumber,
                ingredientId: item.ingredientId,
                type: TransactionType.PURCHASE_IN,
                quantityIn: receivedQty,
                quantityOut: 0,
                balanceAfter: updatedIng.currentStock,
                refType: 'PURCHASE_APPROVAL',
                refId: reqRecord.requisitionNumber,
                note: noteText,
                createdById: reqRecord.storeId,
              },
            });
          }
        }

        // Mark requisition as COMPLETED
        const completedRecord = await tx.stockRequisition.update({
          where: { id: reqRecord.id },
          data: {
            status: 'COMPLETED' as any,
            approvedById: reqRecord.approvedById || session.id,
            approvedAt: reqRecord.approvedAt || new Date(),
            note: receiveNote
              ? (reqRecord.note ? `${reqRecord.note} | บันทึกรับเข้า: ${receiveNote}` : `บันทึกรับเข้า: ${receiveNote}`)
              : reqRecord.note,
          },
          include: {
            items: { include: { ingredient: true } },
            store: true,
            approvedBy: true,
          },
        });

        return completedRecord;
      });

      // Notify Staff
      try {
        await prisma.systemNotification.create({
          data: {
            category: 'INVENTORY',
            type: 'STOCK_REQUISITION_APPROVED',
            severity: 'INFO',
            title: `บันทึกรับวัตถุดิบเข้าสต็อกแล้ว (${reqRecord.requisitionNumber})`,
            description: `รับวัตถุดิบเข้าสต็อกร้าน "${reqRecord.store.name}" เรียบร้อยแล้ว พร้อมสำหรับขายหน้าร้าน`,
            actionUrl: `/staff/stock-requests`,
            actionLabel: 'ตรวจเช็คสต็อก',
            storeId: reqRecord.storeId,
            storeName: reqRecord.store.name,
            actorId: session.id,
            actorName: session.name,
          },
        });
      } catch (e) {
        console.warn('Failed to notify staff:', e);
      }

      return NextResponse.json({
        success: true,
        message: `บันทึกรับสินค้าเข้าสต็อกร้าน "${reqRecord.store.name}" เรียบร้อยแล้ว`,
        requisition: result,
      });
    }

    return NextResponse.json(
      { success: false, message: 'การดำเนินการไม่ถูกต้อง (action ต้องเป็น APPROVE, RECEIVE หรือ REJECT)' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('Error processing stock requisition:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดำเนินการ: ' + error.message },
      { status: 500 }
    );
  }
}
