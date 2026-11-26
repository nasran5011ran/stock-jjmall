import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { calculateStoreReconciliation } from '@/lib/store-stock';

// GET /api/recipes - List all recipes with ingredients and calculations
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถสร้างสูตรการผลิตได้' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const storeIdParam = searchParams.get('storeId');
    const requestedStoreId = storeIdParam ? parseInt(storeIdParam, 10) : null;

    const where: any = {};
    if (productId) {
      where.productId = parseInt(productId, 10);
    }
    if (requestedStoreId) {
      where.product = { storeId: requestedStoreId };
    }

    // Fetch active staff stores for store-level stock calculations
    const staffStores = await prisma.user.findMany({
      where: { role: 'STAFF', status: 'ACTIVE' },
      select: { id: true, name: true, username: true },
      orderBy: { id: 'asc' },
    });

    // If all store accounts are suspended (INACTIVE), hide all recipes, products, and ingredients
    if (staffStores.length === 0) {
      return NextResponse.json({
        success: true,
        recipes: [],
        productsWithoutRecipe: [],
        allProducts: [],
        ingredients: [],
        staffStores: [],
        storeBalances: {},
      });
    }

    const activeStoreIds = new Set(staffStores.map((s) => s.id));

    // Compute store balances for each store
    const storeBalances: Record<number, any[]> = {};
    for (const store of staffStores) {
      storeBalances[store.id] = await calculateStoreReconciliation(store.id);
    }

    const rawRecipes = await prisma.recipe.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          include: {
            store: {
              select: { id: true, name: true, username: true },
            },
          },
        },
        items: {
          include: {
            ingredient: {
              include: {
                store: {
                  select: { id: true, name: true, username: true },
                },
              },
            },
          },
        },
      },
    });

    const recipes = rawRecipes.filter(
      (r) => !r.product.storeId || activeStoreIds.has(r.product.storeId)
    );

    // Compute metrics for each recipe based on store inventory
    const enrichedRecipes = recipes.map((recipe) => {
      let totalBOMCost = 0;
      let minMaxCups = Infinity;
      let limitingIngredient: any = null;

      // Determine store balance map: strictly prioritize product's own store, or requested store
      const storeId = recipe.product.storeId || recipe.product.store?.id || requestedStoreId || (staffStores[0]?.id ?? null);
      const storeList = storeId && storeBalances[storeId] ? storeBalances[storeId] : null;
      const storeStockMap = new Map<number, number>();
      if (storeList) {
        storeList.forEach((b: any) =>
          storeStockMap.set(b.ingredientId, Number(b.expectedStock || 0))
        );
      }

      recipe.items.forEach((item) => {
        const itemCost = Number(item.quantity) * Number(item.ingredient.costPerUnit || 0);
        totalBOMCost += itemCost;

        // Use strictly in-store stock matching the shop (no central warehouse)
        const inStoreStock = storeStockMap.get(item.ingredient.id) ?? 0;
        const qtyPerCup = Number(item.quantity);
        if (qtyPerCup > 0) {
          const maxCups = Math.floor(inStoreStock / qtyPerCup);
          if (maxCups < minMaxCups) {
            minMaxCups = maxCups;
            limitingIngredient = {
              name: item.ingredient.name,
              code: item.ingredient.code,
              currentStock: inStoreStock,
              qtyPerCup,
              unit: item.unit,
            };
          }
        }
      });

      const maxCupsAvailable = minMaxCups === Infinity ? 0 : Math.max(0, minMaxCups);
      const sellingPrice = Number(recipe.product.price);
      const margin = sellingPrice - totalBOMCost;
      const marginPercent = sellingPrice > 0 ? Math.round((margin / sellingPrice) * 100) : 0;

      return {
        ...recipe,
        totalBOMCost,
        margin,
        marginPercent,
        maxCupsAvailable,
        limitingIngredient,
      };
    });

    // Also get all products that don't have a recipe yet
    const productsWithoutRecipe = await prisma.product.findMany({
      where: {
        recipe: null,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        unit: true,
        price: true,
        storeId: true,
        store: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // Get all active ingredients for dropdown selection
    const ingredients = await prisma.ingredient.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        unit: true,
        currentStock: true,
        costPerUnit: true,
        category: true,
        storeId: true,
        store: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // Get all products for name/code resolution in modals
    const allProducts = await prisma.product.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        unit: true,
        price: true,
        cost: true,
        storeId: true,
        store: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json({
      success: true,
      recipes: enrichedRecipes,
      productsWithoutRecipe: productsWithoutRecipe.filter(
        (p) => !p.storeId || activeStoreIds.has(p.storeId)
      ),
      allProducts: allProducts.filter((p) => !p.storeId || activeStoreIds.has(p.storeId)),
      ingredients: ingredients.filter((i) => !i.storeId || activeStoreIds.has(i.storeId)),
      staffStores,
      storeBalances,
    });
  } catch (error: any) {
    console.error('Error fetching recipes:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการดึงข้อมูลสูตรการผลิต: ' + error.message },
      { status: 500 }
    );
  }
}

// POST /api/recipes - Create a new recipe
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถสร้างสูตรการผลิตได้' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { productId, description, items, updateProductCost } = body;

    if (!productId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาเลือกสินค้าและระบุวัตถุดิบอย่างน้อย 1 รายการ' },
        { status: 400 }
      );
    }

    // Check if recipe already exists for this product
    const existing = await prisma.recipe.findUnique({
      where: { productId: Number(productId) },
    });

    if (existing) {
      return NextResponse.json(
        { success: false, message: 'สินค้านี้มีสูตรการผลิตอยู่แล้ว กรุณาใช้ฟังก์ชันแก้ไขสูตร' },
        { status: 409 }
      );
    }

    // Validate that all items specify a valid existing ingredientId
    for (const it of items) {
      const ingId = Number(it.ingredientId);
      if (!ingId || isNaN(ingId) || ingId <= 0) {
        return NextResponse.json(
          {
            success: false,
            message: `พบวัตถุดิบที่ไม่มีในระบบ ("${it.name || it.customName || 'ไม่ระบุ'}") ไม่สามารถบันทึกได้ กรุณาเลือกเฉพาะวัตถุดิบที่มีในระบบเท่านั้น`,
          },
          { status: 400 }
        );
      }
    }

    const validItems = items.filter(
      (it: any) => it.ingredientId && Number(it.quantity) > 0
    );

    if (validItems.length === 0) {
      return NextResponse.json(
        { success: false, message: 'กรุณาระบุวัตถุดิบและปริมาณที่มากกว่า 0' },
        { status: 400 }
      );
    }

    // Verify product exists and get its storeId
    const product = await prisma.product.findUnique({
      where: { id: Number(productId) },
      include: {
        store: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบสินค้าที่ระบุในระบบ' },
        { status: 404 }
      );
    }

    // Verify all ingredient IDs exist in database and include store information
    const ingredientIds = validItems.map((it: any) => Number(it.ingredientId));
    const existingIngs = await prisma.ingredient.findMany({
      where: { id: { in: ingredientIds } },
      select: {
        id: true,
        name: true,
        code: true,
        unit: true,
        storeId: true,
        costPerUnit: true,
        store: {
          select: { id: true, name: true, username: true },
        },
      },
    });
    if (existingIngs.length !== ingredientIds.length) {
      return NextResponse.json(
        { success: false, message: 'มีวัตถุดิบบางรายการที่ไม่มีอยู่ในระบบ ไม่สามารถเพิ่มวัตถุดิบใหม่จากหน้านี้ได้' },
        { status: 400 }
      );
    }

    // Validate that all ingredients belong to the same store as the product
    if (product.storeId) {
      const mismatched = existingIngs.find((ing) => ing.storeId && ing.storeId !== product.storeId);
      if (mismatched) {
        const prodStoreName = product.store?.name || `ร้านรหัส ${product.storeId}`;
        const ingStoreName = mismatched.store?.name || `ร้านรหัส ${mismatched.storeId}`;
        return NextResponse.json(
          {
            success: false,
            message: `วัตถุดิบ "${mismatched.name}" เป็นของร้าน "${ingStoreName}" ไม่ตรงกับสินค้า "${product.name}" ซึ่งสังกัดร้าน "${prodStoreName}" กรุณาเลือกเฉพาะวัตถุดิบของร้าน "${prodStoreName}"`,
          },
          { status: 400 }
        );
      }
    }

    const ingMap = new Map(existingIngs.map((i) => [i.id, i]));

    // Create recipe and items in transaction (Strict existing ingredients only)
    const newRecipe = await prisma.$transaction(async (tx) => {
      const resolvedItems = validItems.map((it: any) => {
        const ingId = Number(it.ingredientId);
        const ing = ingMap.get(ingId);
        return {
          ingredientId: ingId,
          quantity: Number(it.quantity),
          unit: it.unit?.trim() || ing?.unit || 'กรัม',
        };
      });

      return await tx.recipe.create({
        data: {
          productId: Number(productId),
          description: description?.trim() || null,
          items: {
            create: resolvedItems,
          },
        },
        include: {
          product: true,
          items: {
            include: {
              ingredient: true,
            },
          },
        },
      });
    });

    // Optionally calculate and update product cost
    let calculatedCost = 0;
    newRecipe.items.forEach((it) => {
      calculatedCost += Number(it.quantity) * Number(it.ingredient.costPerUnit || 0);
    });

    if (updateProductCost) {
      await prisma.product.update({
        where: { id: Number(productId) },
        data: { cost: calculatedCost },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'บันทึกสูตรการผลิต (BOM) ใหม่เรียบร้อยแล้ว',
      recipe: {
        ...newRecipe,
        totalBOMCost: calculatedCost,
      },
    });
  } catch (error: any) {
    console.error('Error creating recipe:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการสร้างสูตร: ' + error.message },
      { status: 500 }
    );
  }
}
