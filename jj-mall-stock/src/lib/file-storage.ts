import fs from 'fs';
import path from 'path';
import prisma from '@/lib/prisma';

/**
 * Safely deletes a file stored in public/uploads.
 * Prevents directory traversal attacks.
 */
export async function deleteUploadFile(relativeUrlOrPath: string | null | undefined): Promise<boolean> {
  if (!relativeUrlOrPath || typeof relativeUrlOrPath !== 'string') {
    return false;
  }

  try {
    // Normalise path: e.g. "/uploads/products/xyz.jpg" -> "products/xyz.jpg"
    let cleanPath = relativeUrlOrPath.trim();
    if (cleanPath.startsWith('/uploads/')) {
      cleanPath = cleanPath.slice('/uploads/'.length);
    } else if (cleanPath.startsWith('uploads/')) {
      cleanPath = cleanPath.slice('uploads/'.length);
    } else if (!cleanPath.startsWith('products/')) {
      // If it's an external URL (e.g. http://, https://) or outside uploads, do not delete
      return false;
    }

    const basePath = path.resolve(process.cwd(), 'public', 'uploads');
    const filePath = path.resolve(basePath, cleanPath);

    // Prevent directory traversal (strict boundary check with path.sep)
    if (!filePath.startsWith(basePath + path.sep)) {
      console.warn('[FileStorage] Security check failed: Path traversal attempted:', filePath);
      return false;
    }

    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        await fs.promises.unlink(filePath);
        console.log(`[FileStorage] Successfully deleted file: ${filePath}`);
        return true;
      }
    }

    return false;
  } catch (error) {
    console.error('[FileStorage] Failed to delete file:', relativeUrlOrPath, error);
    return false;
  }
}

/**
 * Checks whether an image URL is currently in use by another product.
 */
export async function isImageUsedByOtherProducts(
  imageUrl: string,
  excludeProductId?: number
): Promise<boolean> {
  if (!imageUrl) return false;

  const count = await prisma.product.count({
    where: {
      image: imageUrl,
      ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
    },
  });

  return count > 0;
}

/**
 * Safely deletes a product image if no other products are referencing it.
 */
export async function deleteProductImageSafely(
  imageUrl: string | null | undefined,
  excludeProductId?: number
): Promise<boolean> {
  if (!imageUrl) return false;

  const isUsed = await isImageUsedByOtherProducts(imageUrl, excludeProductId);
  if (isUsed) {
    console.log(`[FileStorage] Image ${imageUrl} is still in use by another product. Skipping deletion.`);
    return false;
  }

  return await deleteUploadFile(imageUrl);
}

/**
 * Scans the public/uploads/products folder and removes any image file
 * that is not referenced in the database.
 */
export async function cleanupOrphanProductImages(): Promise<{
  deleted: string[];
  failed: string[];
  kept: string[];
}> {
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'products');
  const result = {
    deleted: [] as string[],
    failed: [] as string[],
    kept: [] as string[],
  };

  if (!fs.existsSync(uploadDir)) {
    return result;
  }

  // Get all active product images in database
  const products = await prisma.product.findMany({
    select: { image: true },
  });

  const usedImages = new Set<string>();
  for (const p of products) {
    if (p.image) {
      // Normalize to filename e.g. "prod_xxx.jpg"
      const basename = path.basename(p.image);
      usedImages.add(basename);
    }
  }

  const files = await fs.promises.readdir(uploadDir);

  for (const file of files) {
    const fullPath = path.join(uploadDir, file);
    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) continue;

      if (!usedImages.has(file)) {
        await fs.promises.unlink(fullPath);
        result.deleted.push(file);
        console.log(`[FileStorage] Cleaned orphan file: ${file}`);
      } else {
        result.kept.push(file);
      }
    } catch (err) {
      console.error(`[FileStorage] Error cleaning file ${file}:`, err);
      result.failed.push(file);
    }
  }

  return result;
}
