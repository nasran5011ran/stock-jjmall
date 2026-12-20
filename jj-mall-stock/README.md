This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

///// คำสั่งสำหรับ start server ////////////////////

pm2 start ecosystem.config.js
pm2 save
pm2 status

DATABASE_URL="mysql://root:admin1234@192.168.11.24:3306/stock-jjmall"

URL database ของเครื่อง server

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.



*********************************

# JJ-Mall-Inventory-next



npm run build  // คอมไพล์โปรเจกต์ทั้งหมดไว้ล่วงหน้า ใช้เวลาสักพัก (ครั้งแรกอาจ 1-3 นาที) และถ้ามี error ในโค้ดจะขึ้นตรงนี้

npm run start // เปิดเซิร์ฟเวอร์จากที่ build ไว้ แล้วเข้าที่ http://localhost:3000 เหมือนเดิม

npm run dev //รัน server

Remove-Item -Recurse -Force .next //



git pull origin main   //อัปเดตเวอร์ชั่นใหม่
cd jj-mall-stock 
npm install
npx prisma generate


วิธีแก้เองง่ายๆ หากเจอ EADDRINUSE: 3000 ในอนาคต:

หากเคยรันค้างไว้แล้วกดปิดไม่สนิท สามารถพิมพ์คำสั่งนี้ใน PowerShell เพื่อปิด Node.js ทั้งหมดที่ค้างอยู่ได้ทันทีครับ:
Stop-Process -Name node -Force
