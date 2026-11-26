import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

// GET /api/recipes/[id]
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขสูตรการผลิตได้' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const recipeId = parseInt(id, 10);

    const recipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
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

    if (!recipe) {
      return NextResponse.json({ success: false, message: 'ไม่พบสูตรการผลิต' }, { status: 404 });
    }

    let totalBOMCost = 0;
    recipe.items.forEach((item) => {
      totalBOMCost += Number(item.quantity) * Number(item.ingredient.costPerUnit || 0);
    });

    return NextResponse.json({
      success: true,
      recipe: {
        ...recipe,
        totalBOMCost,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PUT /api/recipes/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขสูตรการผลิตได้' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const recipeId = parseInt(id, 10);
    const body = await req.json();
    const { description, items, updateProductCost } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, message: 'กรุณาระบุวัตถุดิบอย่างน้อย 1 รายการ' }, { status: 400 });
    }

    // Check if recipe exists and retrieve product store info
    const existingRecipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
      include: {
        product: {
          include: {
            store: {
              select: { id: true, name: true, username: true },
            },
          },
        },
      },
    });

    if (!existingRecipe) {
      return NextResponse.json({ success: false, message: 'ไม่พบสูตรการผลิตที่ต้องการแก้ไข' }, { status: 404 });
    }

    const product = existingRecipe.product;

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
      return NextResponse.json({ success: false, message: 'กรุณาระบุวัตถุดิบอย่างน้อย 1 รายการ' }, { status: 400 });
    }

    // Verify all ingredient IDs exist in database with store info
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

    // Validate store matching: ingredients must belong to the same store as the product
    if (product?.storeId) {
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

    // Delete existing recipe items and recreate (Strict existing ingredients only)
    await prisma.$transaction(async (tx) => {
      await tx.recipeItem.deleteMany({
        where: { recipeId },
      });

      const resolvedItems = validItems.map((it: any) => {
        const ingId = Number(it.ingredientId);
        const ing = ingMap.get(ingId);
        return {
          ingredientId: ingId,
          quantity: Number(it.quantity),
          unit: it.unit?.trim() || ing?.unit || 'กรัม',
        };
      });

      await tx.recipe.update({
        where: { id: recipeId },
        data: {
          description: description?.trim() || null,
          items: {
            create: resolvedItems,
          },
        },
      });
    });

    // Re-fetch updated recipe
    const updatedRecipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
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

    let calculatedCost = 0;
    let minMaxCups = Infinity;
    let limitingIngredient: any = null;

    updatedRecipe!.items.forEach((it) => {
      calculatedCost += Number(it.quantity) * Number(it.ingredient.costPerUnit || 0);
      const currentStock = Number(it.ingredient.currentStock);
      const qtyPerCup = Number(it.quantity);
      if (qtyPerCup > 0) {
        const maxCups = Math.floor(currentStock / qtyPerCup);
        if (maxCups < minMaxCups) {
          minMaxCups = maxCups;
          limitingIngredient = {
            name: it.ingredient.name,
            code: it.ingredient.code,
            currentStock,
            qtyPerCup,
            unit: it.unit,
          };
        }
      }
    });

    if (updateProductCost && updatedRecipe) {
      await prisma.product.update({
        where: { id: updatedRecipe.productId },
        data: { cost: calculatedCost },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'อัปเดตสูตรการผลิต (BOM) เรียบร้อยแล้ว',
      recipe: {
        ...updatedRecipe,
        totalBOMCost: calculatedCost,
        maxCupsAvailable: minMaxCups === Infinity ? 0 : Math.max(0, minMaxCups),
        limitingIngredient,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// DELETE /api/recipes/[id]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบสูตรได้' }, { status: 403 });
    }

    const { id } = await params;
    const recipeId = parseInt(id, 10);

    await prisma.recipe.delete({
      where: { id: recipeId },
    });

    return NextResponse.json({
      success: true,
      message: 'ลบสูตรการผลิตเรียบร้อยแล้ว',
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
