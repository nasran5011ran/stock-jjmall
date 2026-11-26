const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('../node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('--- Cleaning Orphan Product Images ---');

  // 1. Get all images currently used by products in DB
  const products = await prisma.product.findMany({
    select: { id: true, code: true, name: true, image: true },
  });

  const usedFiles = new Set();
  products.forEach((p) => {
    if (p.image) {
      usedFiles.add(path.basename(p.image));
    }
  });

  console.log(`Found ${products.length} products in DB.`);
  console.log(`Active product images in use: ${usedFiles.size}`);
  usedFiles.forEach((file) => console.log(`  [IN USE] ${file}`));

  // 2. Scan public/uploads/products directory
  const uploadsDir = path.resolve(__dirname, '..', 'public', 'uploads', 'products');
  if (!fs.existsSync(uploadsDir)) {
    console.log('Upload directory does not exist. Nothing to clean.');
    return;
  }

  const files = fs.readdirSync(uploadsDir);
  console.log(`Total files found in public/uploads/products: ${files.length}`);

  let deletedCount = 0;
  let freedBytes = 0;

  for (const file of files) {
    const fullPath = path.join(uploadsDir, file);
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) continue;

    if (!usedFiles.has(file)) {
      freedBytes += stat.size;
      fs.unlinkSync(fullPath);
      deletedCount++;
      console.log(`  [DELETED] ${file} (${(stat.size / 1024).toFixed(1)} KB)`);
    } else {
      console.log(`  [KEPT] ${file}`);
    }
  }

  console.log('--------------------------------------');
  console.log(`Cleanup complete:`);
  console.log(`- Deleted orphan files: ${deletedCount}`);
  console.log(`- Freed disk space: ${(freedBytes / 1024).toFixed(1)} KB`);
  console.log(`- Remaining files: ${files.length - deletedCount}`);
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
