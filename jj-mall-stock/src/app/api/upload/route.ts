import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import fs from 'fs';
import path from 'path';
import { deleteProductImageSafely, cleanupOrphanProductImages } from '@/lib/file-storage';

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ success: false, message: 'ไม่พบไฟล์รูปภาพที่อัปโหลด' }, { status: 400 });
    }

    // Validate MIME types and extensions
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const validExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'jfif', 'bmp'];
    const isImageMime = file.type ? file.type.startsWith('image/') : false;
    const isImageExt = validExts.includes(ext);

    if (!isImageMime && !isImageExt) {
      return NextResponse.json(
        { success: false, message: 'รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, GIF)' },
        { status: 400 }
      );
    }

    // Max 10MB
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, message: 'ขนาดไฟล์ภาพต้องไม่เกิน 10 MB' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeExt = validExts.includes(ext) ? ext : 'jpg';
    const filename = `prod_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}.${safeExt}`;

    const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'products');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);

    const publicUrl = `/uploads/products/${filename}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      filename,
    });
  } catch (error: any) {
    console.error('File upload error:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการอัปโหลดรูปภาพ: ' + error.message },
      { status: 500 }
    );
  }
}

// DELETE /api/upload - Delete an uploaded file by url
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const url = searchParams.get('url');

    if (!url) {
      return NextResponse.json(
        { success: false, message: 'ไม่พบ URL หรือพาธของรูปภาพที่ต้องการลบ' },
        { status: 400 }
      );
    }

    const deleted = await deleteProductImageSafely(url);

    return NextResponse.json({
      success: true,
      message: deleted ? 'ลบไฟล์รูปภาพออกจากเครื่องเรียบร้อยแล้ว' : 'รูปภาพถูกลบแล้วหรือยังมีการใช้งานอยู่',
      deleted,
    });
  } catch (error: any) {
    console.error('File delete error:', error);
    return NextResponse.json(
      { success: false, message: 'เกิดข้อผิดพลาดในการลบรูปภาพ: ' + error.message },
      { status: 500 }
    );
  }
}
