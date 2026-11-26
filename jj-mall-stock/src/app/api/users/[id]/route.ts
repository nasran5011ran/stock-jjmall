import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { Role } from '@prisma/client';

interface Params {
  params: Promise<{ id: string }>;
}

// PUT: Update user details / change password / toggle status (Admin only)
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'ไม่มีสิทธิ์แก้ไขข้อมูลผู้ใช้งาน' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const userId = parseInt(id, 10);
    if (isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'รหัสผู้ใช้งานไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบผู้ใช้งานนี้ในระบบ' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { name, role, status, newPassword } = body;

    // Safety guard: Cannot deactivate or demote own active admin account
    if (session.id === userId || user.role === 'ADMIN') {
      if (status === 'INACTIVE') {
        return NextResponse.json(
          { success: false, message: 'ไม่สามารถระงับการใช้งานบัญชีผู้ดูแลระบบ (Admin) ได้' },
          { status: 400 }
        );
      }
      if (role && role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, message: 'ไม่สามารถเปลี่ยนสิทธิ์ของบัญชีผู้ดูแลระบบ (Admin) ได้' },
          { status: 400 }
        );
      }
    }

    // Prevent promoting a STAFF user to ADMIN when an ADMIN already exists
    if (user.role !== 'ADMIN' && role === 'ADMIN') {
      return NextResponse.json(
        {
          success: false,
          message: 'ระบบอนุญาตให้มีบัญชีผู้ดูแลระบบ (Admin) ได้เพียง 1 บัญชีเท่านั้น',
        },
        { status: 400 }
      );
    }

    const updateData: any = {};
    if (name && name.trim()) updateData.name = name.trim();
    if (user.role === 'ADMIN') {
      updateData.role = Role.ADMIN;
    } else {
      updateData.role = Role.STAFF;
    }
    if (status && (status === 'ACTIVE' || status === 'INACTIVE')) {
      updateData.status = status;
    }

    // If new password is provided, re-hash it
    if (newPassword && newPassword.trim()) {
      updateData.password = await bcrypt.hash(newPassword.trim(), 10);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        status: true,
        updatedAt: true,
      },
    });

    const isPasswordChanged = Boolean(newPassword && newPassword.trim());

    return NextResponse.json({
      success: true,
      message: isPasswordChanged
        ? `อัปเดตข้อมูลและเปลี่ยนรหัสผ่านของผู้ใช้ "${updated.name}" เรียบร้อยแล้ว`
        : `อัปเดตข้อมูลผู้ใช้ "${updated.name}" สำเร็จ`,
      user: updated,
    });
  } catch (error: any) {
    console.error('Error updating user:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการอัปเดตข้อมูล: ' + error.message },
      { status: 500 }
    );
  }
}

// DELETE: Remove or deactivate user (Admin only)
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'ไม่มีสิทธิ์ลบผู้ใช้งาน' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const userId = parseInt(id, 10);
    if (isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'รหัสผู้ใช้งานไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    // Safety guard: cannot delete yourself
    if (session.id === userId) {
      return NextResponse.json(
        { success: false, message: 'ไม่สามารถลบบัญชีผู้ใช้ของตนเองที่กำลังเข้าสู่ระบบอยู่ได้' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        _count: {
          select: {
            sales: true,
            stockTransactions: true,
            stockCounts: true,
            requestedAdjustments: true,
            approvedAdjustments: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบผู้ใช้งานนี้ในระบบ' },
        { status: 404 }
      );
    }

    if (user.role === 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'ไม่สามารถลบบัญชีผู้ดูแลระบบ (Admin) หลักได้' },
        { status: 400 }
      );
    }

    // Delete user and cascade delete related store records cleanly
    await prisma.$transaction(async (tx) => {
      // 1. Stock requisitions
      await tx.stockRequisition.deleteMany({
        where: {
          OR: [{ storeId: userId }, { approvedById: userId }],
        },
      });

      // 2. Stock adjustments
      await tx.stockAdjustment.deleteMany({
        where: {
          OR: [{ requestedById: userId }, { approvedById: userId }],
        },
      });

      // 3. Stock counts
      await tx.stockCount.deleteMany({
        where: {
          OR: [{ storeId: userId }, { createdById: userId }],
        },
      });

      // 4. Sales
      await tx.sale.deleteMany({
        where: { createdById: userId },
      });

      // 5. Stock transactions
      await tx.stockTransaction.deleteMany({
        where: {
          OR: [
            { createdById: userId },
            { note: { contains: `[STORE_ID:${userId}]` } },
            { refId: `STORE-${userId}` },
          ],
        },
      });

      // 6. Products exclusive to this store (and their recipes)
      const storeProducts = await tx.product.findMany({
        where: { storeId: userId },
        select: { id: true },
      });
      const storeProductIds = storeProducts.map((p) => p.id);
      if (storeProductIds.length > 0) {
        await tx.recipe.deleteMany({
          where: { productId: { in: storeProductIds } },
        });
        await tx.product.deleteMany({
          where: { id: { in: storeProductIds } },
        });
      }

      // 7. Ingredients exclusive to this store
      await tx.ingredient.deleteMany({
        where: { storeId: userId },
      });

      // 8. Notifications
      await tx.systemNotification.deleteMany({
        where: {
          OR: [{ storeId: userId }, { actorId: userId }],
        },
      });

      // 9. Hard delete user account
      await tx.user.delete({
        where: { id: userId },
      });
    });

    return NextResponse.json({
      success: true,
      message: `ลบร้านค้า/ผู้ใช้งาน "${user.name}" (@${user.username}) ออกจากระบบเรียบร้อยแล้ว`,
      softDeleted: false,
    });
  } catch (error: any) {
    console.error('Error deleting user:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการลบผู้ใช้งาน: ' + error.message },
      { status: 500 }
    );
  }
}
