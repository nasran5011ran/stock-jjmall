const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const jwt = require('jsonwebtoken');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  ShadingType,
} = require('docx');

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const JWT_SECRET = 'jj-mall-super-secret-jwt-key-2026';

const adminToken = jwt.sign(
  { id: 1, username: 'admin', name: 'ผู้ดูแลระบบ (Admin)', role: 'ADMIN' },
  JWT_SECRET,
  { expiresIn: '7d' }
);

const staffToken = jwt.sign(
  { id: 19, username: 'coffee', name: 'คอฟฟี่-เจเจ มอลล์(จตุจักร)', role: 'STAFF' },
  JWT_SECRET,
  { expiresIn: '7d' }
);

const screensDir = path.resolve(__dirname, 'manual_screens');
if (!fs.existsSync(screensDir)) {
  fs.mkdirSync(screensDir, { recursive: true });
}

// Pages to capture
const pagesToCapture = [
  { key: '01_login', url: 'http://localhost:3000/login', role: 'NONE', name: 'หน้าเข้าสู่ระบบ (Login)' },
  { key: '02_staff_pos', url: 'http://localhost:3000/staff/sales', role: 'STAFF', name: 'จุดขายหน้าร้าน (POS Terminal)' },
  { key: '03_staff_history', url: 'http://localhost:3000/staff/history', role: 'STAFF', name: 'ประวัติการขายหน้าร้าน (Sales History)' },
  { key: '04_staff_products', url: 'http://localhost:3000/staff/products', role: 'STAFF', name: 'จัดการเมนูหน้าร้าน (Staff Products)' },
  { key: '05_staff_requests', url: 'http://localhost:3000/staff/stock-requests', role: 'STAFF', name: 'คำขอเบิกสต็อกหน้าร้าน (Stock Requests)' },
  { key: '06_admin_dashboard', url: 'http://localhost:3000/admin/dashboard', role: 'ADMIN', name: 'แดชบอร์ดภาพรวม (Admin Dashboard)' },
  { key: '07_admin_products', url: 'http://localhost:3000/admin/products', role: 'ADMIN', name: 'จัดการสินค้าและเมนู (Products Management)' },
  { key: '08_admin_ingredients', url: 'http://localhost:3000/admin/ingredients', role: 'ADMIN', name: 'จัดการวัตถุดิบ (Ingredients Management)' },
  { key: '09_admin_recipes', url: 'http://localhost:3000/admin/recipes', role: 'ADMIN', name: 'สูตรตัดสต็อกเครื่องดื่ม (Recipes & BOM)' },
  { key: '10_admin_stock_in', url: 'http://localhost:3000/admin/stock-in', role: 'ADMIN', name: 'รับวัตถุดิบเข้าคลัง (Stock In)' },
  { key: '11_admin_stock_out', url: 'http://localhost:3000/admin/stock-out', role: 'ADMIN', name: 'เบิกวัตถุดิบออกคลัง (Stock Out)' },
  { key: '12_admin_stock_adjust', url: 'http://localhost:3000/admin/stock-adjustments', role: 'ADMIN', name: 'ปรับปรุงสต็อก (Stock Adjustments)' },
  { key: '13_admin_stock_count', url: 'http://localhost:3000/admin/stock-count', role: 'ADMIN', name: 'ตรวจนับสต็อกจริง (Physical Stock Count)' },
  { key: '14_admin_reports_sales', url: 'http://localhost:3000/admin/reports/sales', role: 'ADMIN', name: 'รายงานยอดขาย (Sales Reports)' },
  { key: '15_admin_reports_stock', url: 'http://localhost:3000/admin/reports/stock', role: 'ADMIN', name: 'รายงานการเคลื่อนไหวสต็อก (Stock Reports)' },
  { key: '16_admin_users', url: 'http://localhost:3000/admin/users', role: 'ADMIN', name: 'จัดการผู้ใช้งานและร้านค้า (Users & Stores)' },
];

async function captureScreenshots() {
  console.log('--- Starting Screenshot Capture ---');
  const browser = await puppeteer.launch({
    executablePath: edgePath,
    headless: true,
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1.25 },
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  for (const item of pagesToCapture) {
    const page = await browser.newPage();

    // Clear old cookies
    const client = await page.target().createCDPSession();
    await client.send('Network.clearBrowserCookies');

    if (item.role === 'ADMIN') {
      await page.setCookie({ name: 'token', value: adminToken, domain: 'localhost', path: '/' });
    } else if (item.role === 'STAFF') {
      await page.setCookie({ name: 'token', value: staffToken, domain: 'localhost', path: '/' });
    }

    console.log(`Navigating to [${item.name}]...`);
    try {
      await page.goto(item.url, { waitUntil: 'networkidle2', timeout: 20000 });
      await new Promise((r) => setTimeout(r, 1200));

      const screenshotPath = path.join(screensDir, `${item.key}.png`);
      await page.screenshot({ path: screenshotPath });
      console.log(`  -> Captured: ${screenshotPath}`);
    } catch (err) {
      console.error(`  -> Failed capturing ${item.name}:`, err.message);
    } finally {
      await page.close();
    }
  }

  await browser.close();
  console.log('--- Screenshots Capture Complete ---\n');
}

// Helpers for docx building
function createTitle(text) {
  return new Paragraph({
    text: text,
    heading: HeadingLevel.TITLE,
    spacing: { before: 200, after: 150 },
    run: {
      font: 'Cordia New',
      size: 48,
      bold: true,
      color: '0F172A',
    },
  });
}

function createHeading1(text) {
  return new Paragraph({
    text: text,
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 120 },
    run: {
      font: 'Cordia New',
      size: 34,
      bold: true,
      color: '047857', // emerald-700
    },
  });
}

function createHeading2(text) {
  return new Paragraph({
    text: text,
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    run: {
      font: 'Cordia New',
      size: 28,
      bold: true,
      color: '1E293B',
    },
  });
}

function createText(text, isBold = false) {
  return new Paragraph({
    spacing: { before: 60, after: 80, line: 320 },
    children: [
      new TextRun({
        text: text,
        font: 'Cordia New',
        size: 24,
        bold: isBold,
        color: '334155',
      }),
    ],
  });
}

function createBullet(title, desc) {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { before: 40, after: 60, line: 300 },
    children: [
      new TextRun({
        text: `${title}: `,
        font: 'Cordia New',
        size: 24,
        bold: true,
        color: '0F172A',
      }),
      new TextRun({
        text: desc,
        font: 'Cordia New',
        size: 24,
        color: '475569',
      }),
    ],
  });
}

function createStep(stepNumber, title, desc) {
  return new Paragraph({
    spacing: { before: 60, after: 60, line: 300 },
    children: [
      new TextRun({
        text: `ขั้นตอนที่ ${stepNumber} [${title}]: `,
        font: 'Cordia New',
        size: 24,
        bold: true,
        color: '059669',
      }),
      new TextRun({
        text: desc,
        font: 'Cordia New',
        size: 24,
        color: '334155',
      }),
    ],
  });
}

function createCallout(label, text) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE },
      bottom: { style: BorderStyle.NONE },
      right: { style: BorderStyle.NONE },
      left: { style: BorderStyle.SINGLE, size: 24, color: '10B981' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: 'F0FDF4' },
            margins: { top: 120, bottom: 120, left: 160, right: 160 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 280 },
                children: [
                  new TextRun({
                    text: `💡 ${label}: `,
                    font: 'Cordia New',
                    size: 22,
                    bold: true,
                    color: '065F46',
                  }),
                  new TextRun({
                    text: text,
                    font: 'Cordia New',
                    size: 22,
                    color: '166534',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function createImage(key, caption) {
  const filePath = path.join(screensDir, `${key}.png`);
  if (!fs.existsSync(filePath)) {
    return [createText(`[ไม่พบไฟล์ภาพ: ${key}.png]`)];
  }

  const imageBuffer = fs.readFileSync(filePath);

  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 140, after: 60 },
      children: [
        new ImageRun({
          data: imageBuffer,
          transformation: {
            width: 580,
            height: 362,
          },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 140 },
      children: [
        new TextRun({
          text: `ภาพที่: ${caption}`,
          font: 'Cordia New',
          size: 20,
          italics: true,
          color: '64748B',
        }),
      ],
    }),
  ];
}

async function buildWordManual() {
  console.log('--- Generating Word Document (.docx) ---');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1000, bottom: 1000, left: 1200, right: 1200 },
          },
        },
        children: [
          // Header / Direct Intro (No cover page as requested)
          createTitle('คู่มือการใช้งานระบบจัดการสต็อกและจุดขาย (JJ Mall Inventory & POS System)'),
          createText(
            'เอกสารฉบับนี้จัดทำขึ้นเพื่ออธิบายขั้นตอนและวิธีการใช้งานระบบ JJ Mall Inventory & POS อย่างละเอียด ทั้งในส่วนของพนักงานประจำหน้าร้าน (Staff) และผู้ดูแลระบบส่วนกลาง (Admin) เพื่อให้การปฏิบัติงานเป็นไปอย่างถูกต้อง รวดเร็ว และเป็นมาตรฐานเดียวกัน'
          ),

          // ----------------------------------------------------
          // บทที่ 1: การเข้าสู่ระบบ (Login)
          // ----------------------------------------------------
          createHeading1('1. การเข้าสู่ระบบ (Login & Authentication)'),
          createText('ระบบจะเปิดหน้าต่างล็อกอินเพื่อตรวจสอบสิทธิ์การใช้งานก่อนเข้าสู่หน้าหลักของร้านค้าหรือส่วนกลาง'),
          ...createImage('01_login', 'หน้าต่างเข้าสู่ระบบ JJ Mall'),
          createStep('1', 'กรอกชื่อผู้ใช้ (Username)', 'กรอกชื่อบัญชี เช่น บัญชีร้านค้าหน้าร้าน (coffee) หรือบัญชีผู้ดูแลระบบ (admin)'),
          createStep('2', 'กรอกรหัสผ่าน (Password)', 'ใส่รหัสผ่านประจำบัญชีผู้ใช้งาน'),
          createStep('3', 'คลิกเข้าสู่ระบบ', 'กดปุ่ม "เข้าสู่ระบบ" ระบบจะตรวจสอบสิทธิ์และพาไปยังหน้าจอการทำงานตามบทบาททันที'),
          createCallout('หมายเหตุการเข้าถึง', 'บัญชีร้านค้า (STAFF) จะถูกจำกัดให้เห็นเฉพาะข้อมูลเมนูและยอดขายของสาขาตัวเอง ส่วนบัญชีผู้ดูแล (ADMIN) จะสามารถมองเห็นและจัดการได้ทุกร้านค้าในเครือข่าย JJ Mall'),

          // ----------------------------------------------------
          // บทที่ 2: ระบบสำหรับพนักงานหน้าร้าน (Staff / POS)
          // ----------------------------------------------------
          createHeading1('2. ระบบสำหรับพนักงานหน้าร้าน (Staff Portal / POS)'),

          createHeading2('2.1 หน้าจอจุดขายสินค้า (POS Terminal)'),
          createText('หน้าจอสำหรับเจ้าหน้าที่ขายหน้าร้าน ออกแบบมาให้ใช้งานง่าย รวดเร็ว และรองรับทั้งการคลิกผ่านเมาส์หรือหน้าจอสัมผัส (Touchscreen)'),
          ...createImage('02_staff_pos', 'หน้าจอจุดขายหน้าร้าน (POS Terminal)'),
          createStep('1', 'เลือกหมวดหมู่และสินค้า', 'คลิกเลือกหมวดหมู่ที่ต้องการ (เช่น ชา, กาแฟ, ขนม) จากนั้นคลิกที่รายการสินค้าเพื่อเพิ่มลงตะกร้าสั่งซื้อ'),
          createStep('2', 'ปรับเปลี่ยนจำนวนสินค้า', 'ในแผงรายการสั่งซื้อด้านขวา สามารถกดปุ่มเครื่องหมาย (+) เพื่อเพิ่ม หรือ (-) เพื่อลดจำนวน หรือกดปุ่มถังขยะเพื่อลบรายการนั้นออก'),
          createStep('3', 'ตรวจสอบยอดรวม', 'ตรวจสอบจำนวนแก้วและยอดเงินรวมสุทธิที่ต้องชำระ'),
          createStep('4', 'เลือกวิธีการชำระเงิน', 'มี 2 ช่องทางการชำระเงินหลัก:'),
          createBullet('เงินสด (Cash)', 'กรอกจำนวนเงินที่รับจากลูกค้า ระบบจะคำนวณเงินทอนให้อัตโนมัติ'),
          createBullet('สแกน QR Code / โอนเงิน (PromptPay)', 'ระบบจะสร้าง QR Code พร้อมยอดเงินที่ถูกต้องขึ้นบนหน้าจอ ลูกค้าสแกนชำระ และมีระบบตรวจจับการรับเงิน/อัปโหลดสลิปยืนยันทันที'),
          createCallout('การตัดสต็อกอัตโนมัติ', 'ทันทีที่กดยืนยันการชำระเงินสำเร็จ ระบบจะทำการตัดสต็อกวัตถุดิบ (เช่น นม, ใบชา, ผงกาแฟ) ตามสูตรเครื่องดื่มที่กำหนดไว้โดยอัตโนมัติทันที'),

          createHeading2('2.2 ประวัติการขายและใบเสร็จ (Sales History)'),
          createText('พนักงานสามารถตรวจสอบรายการขายที่เกิดขึ้นภายในร้านของตนเอง และพิมพ์ใบเสร็จย้อนหลังได้'),
          ...createImage('03_staff_history', 'หน้าประวัติรายการขายหน้าร้าน'),
          createBullet('ค้นหาและกรองบิล', 'สามารถค้นหาด้วยเลขที่ใบเสร็จ หรือกรองตามช่วงวันที่ทำรายการได้'),
          createBullet('ดูรายละเอียดบิล', 'คลิกดูรายการสินค้าในแต่ละบิล ยอดเงิน และช่องทางการชำระ'),
          createBullet('พิมพ์ใบเสร็จย้อนหลัง', 'กดปุ่มพิมพ์ใบเสร็จ เพื่อพิมพ์สลิปให้ลูกค้าได้ทุกเมื่อ'),

          createHeading2('2.3 การจัดการเมนูและระบบตั้งสูตรเครื่องดื่มหน้าร้าน (Staff Products & Recipe BOM)'),
          createText('พนักงานประจำร้านสามารถจัดการรายการสินค้าของสาขาตนเอง เปิด/ปิดการขาย และที่สำคัญคือสามารถกำหนด "สูตรวัตถุดิบ (Recipe / BOM)" ได้โดยตรงจากหน้านี้ เพื่อให้ระบบตัดสต็อกของสาขาอัตโนมัติเมื่อมีการขาย'),
          ...createImage('04_staff_products', 'หน้าจัดการรายการเมนูและสถานะการขายประจำสาขา'),
          createBullet('ค้นหาเมนูและตรวจสอบสถานะ', 'พิมพ์ค้นหาชื่อเมนู และดูป้ายสถานะว่าเมนูใด "พร้อมขาย" หรือ "ระงับการขาย"'),
          createBullet('ป้ายแสดงสถานะสูตร', 'ในตารางแต่ละเมนูจะมีป้ายระบุจำนวนวัตถุดิบในสูตรและต้นทุน เช่น "สูตร 3 รายการ | ต้นทุน ฿12.50" สามารถคลิกที่ป้ายนี้เพื่อเปิดดูรายละเอียดสูตรได้ทันที'),

          createText('ขั้นตอนการเพิ่มสินค้าใหม่และการกำหนดสูตรวัตถุดิบ (Recipe Builder):', true),
          ...createImage('04_staff_recipe_builder', 'หน้าต่างสร้าง/แก้ไขเมนูพร้อมระบบตั้งสูตรตัดสต็อก (Recipe BOM Builder)'),
          createStep('1', 'เปิดหน้าต่างเพิ่มหรือแก้ไขเมนู', 'คลิกปุ่ม "+ เพิ่มเมนูสินค้า" หรือกดไอคอนดินสอ (แก้ไข) ในรายการเมนูที่ต้องการ'),
          createStep('2', 'กรอกข้อมูลทั่วไปของเมนู', 'ระบุชื่อเมนู, หมวดหมู่, ราคาขายหน้าร้าน, หน่วยนับ (เช่น แก้ว), และอัปโหลดรูปภาพสินค้า'),
          createStep('3', 'เพิ่มวัตถุดิบในสูตร (Recipe BOM)', 'ที่แผงด้านขวาในหัวข้อ "สูตรการผลิตและตัดสต็อกวัตถุดิบ (BOM)" ให้คลิกปุ่ม "+ เพิ่มวัตถุดิบ"'),
          createStep('4', 'เลือกวัตถุดิบจากคลังสาขา', 'พิมพ์ค้นหาและเลือกวัตถุดิบที่ใช้ (ระบบจะมีแถบแสดงจำนวนคงเหลือจริงในร้านให้เห็นทันที)'),
          createStep('5', 'ระบุปริมาณที่ใช้ต่อ 1 แก้ว', 'กรอกปริมาณที่ใช้จริง เช่น ผงกาแฟ 18 กรัม, นมสด 120 มล., แก้ว 1 ใบ'),
          createStep('6', 'ดูการคำนวณต้นทุนต่อแก้วอัตโนมัติ', 'ระบบจะนำปริมาณคูณกับต้นทุนวัตถุดิบต่อหน่วย และสรุป "ต้นทุนวัตถุดิบต่อ 1 แก้ว" ให้เห็นทันทีแบบเรียลไทม์'),
          createStep('7', 'ระบุขั้นตอนวิธีชง (ถ้ามี)', 'สามารถพิมพ์คำอธิบายหรือเทคนิคขั้นตอนการชงในช่อง "คำอธิบาย / ขั้นตอนวิธีชง" เพื่อให้พนักงานในร้านดูเป็นมาตรฐานเดียวกันได้'),
          createStep('8', 'บันทึกข้อมูล', 'กดปุ่ม "บันทึกข้อมูลสินค้า" ข้อมูลเมนูและสูตรตัดสต็อกจะอัปเดตเข้าสู่ระบบ POS ทันที'),
          createCallout('ประโยชน์ของการตั้งสูตรหน้าร้าน', 'เมื่อลูกค้าสั่งซื้อเครื่องดื่มนี้ที่หน้า POS Terminal ระบบจะนำสูตรที่ตั้งไว้นี้ไปหักลดสต็อกวัตถุดิบของร้านโดยอัตโนมัติทันที ทำให้ไม่ต้องมานั่งตัดสต็อกด้วยมือในแต่ละวัน'),

          createHeading2('2.4 ระบบขอเบิกวัตถุดิบและประวัติใบขอเบิกสต็อก (Staff Stock Requests & History)'),
          createText('เมนู "ขอเบิกซื้อวัตถุดิบ" (/staff/stock-requests) เป็นศูนย์กลางการจัดการวัตถุดิบของร้านค้าสาขา ออกแบบมาให้ทำงาน 2 ส่วนหลักผ่านระบบแท็บด้านบน:'),

          createText('ส่วนที่ 1: แท็บ "สต็อกคงเหลือในร้านของคุณ" (Store Stock Balance):', true),
          createText('ใช้สำหรับตรวจสอบปริมาณวัตถุดิบจริงที่พร้อมใช้งานภายในร้าน เช็ควัตถุดิบที่อยู่ในเกณฑ์วิกฤตใกล้หมด (Low Stock) และสามารถกดขอเบิกด่วนได้ทันที'),
          ...createImage('05_staff_requests_stock_tab', 'แท็บสต็อกคงเหลือในร้านค้าสาขา พร้อมป้ายเตือนวัตถุดิบใกล้หมด'),

          createText('ส่วนที่ 2: แท็บ "ประวัติใบขอเบิกสต็อก" (Requisitions History & Tracking):', true),
          createText('แท็บนี้คือหน้าจอตรวจสอบประวัติใบขอเบิกทั้งหมดของร้านค้าสาขา (ดังภาพด้านล่าง) เพื่อติดตามสถานะว่าฝ่ายคลังกลางอนุมัติหรือโอนของมาให้แล้วหรือยัง:'),
          ...createImage('05_staff_requests_history_tab', 'แท็บประวัติใบขอเบิกสต็อก แสดง 4 การ์ดสรุปสถานะและตารางรายการใบขอเบิก'),
          createBullet('4 การ์ดสรุปสถานะแบบเรียลไทม์', '1) ใบขอเบิกทั้งหมด 2) รอแอดมินอนุมัติ (สีส้ม) 3) อนุมัติแล้ว/โอนของแล้ว (สีเขียว) 4) ไม่อนุมัติ (สีแดง)'),
          createBullet('ตัวกรองและค้นหา', 'มีช่องค้นหาเลขที่บิล (REQ-...), ตัวกรองเลือกดูตามวัน/ตามเดือน, และปุ่มกดเลือกดูเฉพาะสถานะ เช่น กดดูเฉพาะบิลที่รออนุมัติ'),
          createBullet('ปุ่ม "พิมพ์สรุปทั้งหมด"', 'ปุ่มสีฟ้าด้านบนสำหรับสั่งพิมพ์รายงานสรุปประวัติการเบิกของสาขาเป็นกระดาษ A4 แนวนอน'),
          createBullet('ปุ่ม "พิมพ์ใบขอ" ในตาราง', 'คลิกเพื่อเปิดพิมพ์ใบขอเบิกเฉพาะบิลนั้นๆ (Voucher) สำหรับใช้เป็นหลักฐานตรวจรับของหน้างานและลงลายมือชื่อ'),
          ...createImage('05_staff_requests_voucher_modal', 'หน้าต่างเอกสารใบขอเบิกวัตถุดิบ (Requisition Voucher) พร้อมช่องลงลายมือชื่อ'),
          createBullet('ปุ่ม "ดูรายละเอียด" ในตาราง', 'คลิกเพื่อดูรายการวัตถุดิบทั้งหมดที่ขอไป เปรียบเทียบ "จำนวนที่ขอ" กับ "จำนวนที่คลังอนุมัติจริง" และดูเหตุผลจากผู้จัดการ'),
          ...createImage('05_staff_requests_detail', 'หน้าต่างรายละเอียดใบขอเบิก แสดงจำนวนที่ขอ vs จำนวนที่อนุมัติจริง'),

          createText('ส่วนที่ 3: ขั้นตอนการสร้างใบขอเบิกซื้อใหม่ (+ สร้างใบขอเบิกซื้อใหม่):', true),
          ...createImage('05_staff_requests_create_modal', 'หน้าต่างสร้างคำขอเบิกวัตถุดิบส่งไปยังคลังกลาง'),
          createStep('1', 'คลิกปุ่ม "+ สร้างใบขอเบิกซื้อใหม่"', 'ปุ่มสีฟ้าด้านบนขวา เพื่อเปิดหน้าต่างบันทึกใบขอเบิก'),
          createStep('2', 'เลือกรายการวัตถุดิบและระบุจำนวน', 'พิมพ์ค้นหาวัตถุดิบที่ต้องการเบิก กรอกจำนวนที่ขอเบิก ระบบจะแสดงยอดคงเหลือในร้านปัจจุบันให้เห็นทันที'),
          createStep('3', 'ระบุเหตุผลความจำเป็น', 'เช่น "ขอเบิกวัตถุดิบเข้าหน้าร้าน" หรือ "สำรองสำหรับช่วงวันหยุด"'),
          createStep('4', 'กดยืนยันการส่งคำขอ', 'ใบขอเบิกจะถูกบันทึกเข้าตารางประวัติทันที พร้อมขึ้นสถานะ "รออนุมัติ" และแจ้งเตือนไปยังผู้ดูแลระบบ'),

          createHeading2('2.5 ระบบตรวจนับสต็อกจริงหน้าร้าน (Staff Stock Count)'),
          createText('พนักงานประจำร้านสามารถทำการตรวจนับสต็อกวัตถุดิบจริงหน้างาน (Physical Count) ตามรอบประจำวันหรือประจำสัปดาห์ เพื่อตรวจสอบว่าของจริงในร้านตรงกับยอดในระบบคอมพิวเตอร์หรือไม่'),
          ...createImage('05b_staff_stock_count', 'หน้ารายการประวัติรอบการตรวจนับสต็อกจริงหน้าร้าน'),
          ...createImage('05b_staff_stock_count_modal', 'หน้าต่างบันทึกการตรวจนับจริงเปรียบเทียบกับยอดในระบบ (Variance Audit)'),
          createStep('1', 'เปิดรอบการตรวจนับใหม่', 'คลิกปุ่ม "+ เริ่มตรวจนับสต็อก" ที่มุมขวาบน'),
          createStep('2', 'นับสินค้าจริงและกรอกจำนวน', 'พนักงานเดินนับวัตถุดิบจริงในร้าน (เช่น นับแก้ว, ชั่งน้ำหนักเมล็ดกาแฟ, นับกล่องนม) แล้วกรอกจำนวนที่นับได้ลงในช่อง "จำนวนที่นับได้จริง"'),
          createStep('3', 'ระบบคำนวณส่วนต่างอัตโนมัติ (Diff / Variance)', 'ระบบจะนำจำนวนที่นับได้จริง ลบด้วย ยอดในระบบ และสรุปสถานะให้เห็นทันที:'),
          createBullet('ตรงกัน (MATCH)', 'ป้ายสีเขียว: ยอดนับจริงตรงกับระบบ 100%'),
          createBullet('สต็อกขาด (SHORTAGE)', 'ป้ายสีแดง: ของจริงน้อยกว่าระบบ (อาจเกิดจากการทำหก, ไม่ได้บันทึกการขาย, หรือสูญหาย)'),
          createBullet('สต็อกเกิน (SURPLUS)', 'ป้ายสีฟ้า: ของจริงมากกว่าระบบ (อาจเกิดจากการรับเข้าตกหล่น)'),
          createStep('4', 'บันทึกผลการตรวจนับ', 'กดบันทึกเพื่อเก็บประวัติการตรวจสอบ ให้ผู้จัดการหรือแอดมินนำไปใช้ปรับปรุงสต็อกต่อไป'),

          createHeading2('2.6 ระบบขอปรับปรุงยอดสต็อกหน้าร้าน (Staff Stock Adjustments)'),
          createText('หากเกิดกรณีวัตถุดิบในร้านเกิดการชำรุด, ทำหกเสียหาย, หมดอายุ, หรือตรวจพบยอดไม่ตรงหลังจากการตรวจนับ พนักงานสามารถส่งคำขอ "ปรับปรุงยอดสต็อก" ได้อย่างโปร่งใส'),
          ...createImage('05c_staff_stock_adjust', 'หน้ารายการประวัติคำขอปรับปรุงยอดสต็อกหน้าร้าน'),
          ...createImage('05c_staff_stock_adjust_modal', 'หน้าต่างสร้างคำขอปรับปรุงสต็อกพร้อมระบุเหตุผล'),
          createStep('1', 'คลิกปุ่ม "+ ขอปรับปรุงสต็อก"', 'เพื่อเปิดฟอร์มคำขอปรับปรุงยอด'),
          createStep('2', 'เลือกวัตถุดิบและระบุยอดปรับปรุง', 'เลือกวัตถุดิบที่ต้องการปรับแก้ และใส่จำนวนที่ต้องการปรับเพิ่ม (+) หรือปรับลด (-)'),
          createStep('3', 'ระบุเหตุผลความจำเป็น', 'เลือกหรือพิมพ์เหตุผล เช่น "ขวดแก้วตกแตกเสียหาย 1 ใบ", "นมสดหมดอายุ", หรือ "ปรับปรุงตามยอดตรวจนับจริง"'),
          createStep('4', 'ส่งคำขอเพื่อรอการอนุมัติ', 'เมื่อส่งคำขอ ระบบจะส่งไปยังหน้าของผู้ดูแลระบบ (Admin) เพื่อตรวจสอบและกดยืนยันอนุมัติการตัดยอดต่อไป'),

          // ----------------------------------------------------
          // บทที่ 3: ระบบสำหรับผู้ดูแลระบบ (Admin Portal)
          // ----------------------------------------------------
          createHeading1('3. ระบบสำหรับผู้ดูแลระบบ (Admin Portal)'),

          createHeading2('3.1 แดชบอร์ดภาพรวมธุรกิจ (Admin Dashboard)'),
          createText('ศูนย์รวมข้อมูลสถิติที่สำคัญของทั้งบริษัท JJ Mall แสดงข้อมูลแบบเรียลไทม์เพื่อประกอบการตัดสินใจของผู้บริหาร'),
          ...createImage('06_admin_dashboard', 'แดชบอร์ดภาพรวมยอดขายและสถานะสต็อก'),
          createBullet('ยอดขายรวมและแนวโน้ม', 'แสดงกราฟสรุปยอดขายรายวัน รายสัปดาห์ และรายเดือน'),
          createBullet('สินค้าขายดี (Top Selling)', 'อันดับเครื่องดื่มที่มียอดขายสูงสุด เพื่อวางแผนการตลาดและสำรองวัตถุดิบ'),
          createBullet('การแจ้งเตือนสต็อกวิกฤต', 'แสดงรายการวัตถุดิบที่ปริมาณคงเหลือต่ำกว่าจุดสั่งซื้อขั้นต่ำ (Min Stock) เพื่อสั่งซื้อเติมคลังได้ทันท่วงที'),

          createHeading2('3.2 การจัดการสินค้าและเมนู (Products Management)'),
          createText('แอดมินสามารถเพิ่ม แก้ไข ลบ หรือระงับการขายสินค้าทุกรายการในระบบ และผูกเมนูกับร้านค้าสาขาต่างๆ ได้'),
          ...createImage('07_admin_products', 'หน้าจัดการข้อมูลสินค้าและเมนูเครื่องดื่ม'),
          createStep('1', 'เพิ่มสินค้าใหม่', 'คลิกปุ่ม "+ เพิ่มสินค้าใหม่" เพื่อเปิดหน้าต่างกรอกข้อมูล'),
          createStep('2', 'กรอกรายละเอียดสินค้า', 'ใส่รหัสสินค้า (Code), ชื่อเมนู, หมวดหมู่, ราคาขาย, ต้นทุน, และเลือกร้านค้าเจ้าของเมนู (หรือปล่อยว่างให้เป็นเมนูส่วนกลางทุกร้านใช้ร่วมกัน)'),
          createStep('3', 'อัปโหลด / ลบรูปภาพเมนู', 'คลิกอัปโหลดรูปภาพสินค้าเพื่อแสดงในหน้า POS หรือหากต้องการลบรูปภาพ ให้กดปุ่ม "ลบรูปภาพ" ระบบจะลบไฟล์รูปภาพออกจากโฟลเดอร์เครื่องเซิร์ฟเวอร์โดยอัตโนมัติ ไม่เปลืองความจุเครื่อง'),
          createStep('4', 'บันทึกข้อมูล', 'กดปุ่ม "บันทึกข้อมูลสินค้า" เมนูใหม่จะพร้อมขายทันที'),

          createHeading2('3.3 การจัดการวัตถุดิบ (Ingredients Management)'),
          createText('การจัดการรายการวัตถุดิบต้นน้ำทั้งหมด เช่น เมล็ดกาแฟ, ใบชา, น้ำตาล, นมสด, แก้ว, หลอด'),
          ...createImage('08_admin_ingredients', 'หน้าทะเบียนรายการวัตถุดิบและสต็อก'),
          createBullet('การกำหนดหน่วยนับ', 'กำหนดหน่วยนับหลัก (เช่น กรัม, มิลลิลิตร, ถุง, แก้ว) ให้สอดคล้องกับการใช้งานจริง'),
          createBullet('ต้นทุนต่อหน่วย (Cost per Unit)', 'ระบุราคาต้นทุนต่อหน่วย เพื่อให้ระบบคำนวณต้นทุนต่อแก้ว (Food Cost) ได้แม่นยำ'),
          createBullet('จุดสั่งซื้อขั้นต่ำ (Min Stock)', 'ตั้งค่าปริมาณต่ำสุดที่ต้องมีในคลัง หากลดลงต่ำกว่านี้ ระบบจะแจ้งเตือนทันที'),

          createHeading2('3.4 การตั้งสูตรตัดสต็อกเครื่องดื่ม (Recipes / BOM)'),
          createText('ระบบ Bill of Materials (BOM) สำหรับผูกเมนูเครื่องดื่มเข้ากับสัดส่วนวัตถุดิบ เพื่อให้ระบบตัดสต็อกอัตโนมัติทุกครั้งที่มีการขาย'),
          ...createImage('09_admin_recipes', 'หน้าระบบสูตรเครื่องดื่มและการตัดสต็อก (BOM)'),
          createStep('1', 'เลือกเมนูเครื่องดื่ม', 'เลือกเมนูที่ต้องการตั้งสูตร เช่น "ชาเขียวเย็น"'),
          createStep('2', 'เพิ่มวัตถุดิบในสูตร', 'เลือกวัตถุดิบ เช่น ผงชาเขียว ระบุปริมาณ 20 กรัม, นมสด ระบุ 120 มิลลิลิตร, แก้ว 1 ใบ'),
          createStep('3', 'ดูต้นทุนคำนวณอัตโนมัติ', 'ระบบจะรวมต้นทุนวัตถุดิบทันทีและเปรียบเทียบกับราคาขายเพื่อแสดงกำไรขั้นต้น (Gross Profit Margin)'),
          createStep('4', 'บันทึกสูตร', 'เมื่อกดบันทึก ทุกครั้งที่มีการขายชาเขียว 1 แก้ว วัตถุดิบทั้ง 3 รายการจะถูกหักสต็อกออกทันที'),

          createHeading2('3.5 การรับวัตถุดิบเข้าคลัง (Stock In)'),
          createText('บันทึกการซื้อวัตถุดิบเข้ามาเติมในคลังสินค้าส่วนกลางหรือคลังสาขา'),
          ...createImage('10_admin_stock_in', 'หน้าบันทึกการรับวัตถุดิบเข้าคลัง'),
          createStep('1', 'กดปุ่ม "+ รับสินค้าเข้าสต็อก"', 'เพื่อเปิดฟอร์มบันทึกการรับเข้า'),
          createStep('2', 'ระบุข้อมูลเอกสาร', 'เลือกคลังปลายทาง, เลขที่เอกสารอ้างอิง/ใบสั่งซื้อ, และผู้จัดจำหน่าย (Supplier)'),
          createStep('3', 'เพิ่มรายการวัตถุดิบ', 'เลือกวัตถุดิบ, ระบุจำนวนที่รับจริง และต้นทุนต่อหน่วยที่ซื้อมา'),
          createStep('4', 'ยืนยันการรับเข้า', 'กดบันทึก สต็อกคงเหลือในระบบจะเพิ่มขึ้นทันที พร้อมบันทึกประวัติความเคลื่อนไหว (Stock Card)'),

          createHeading2('3.6 การเบิกวัตถุดิบออกคลัง (Stock Out)'),
          createText('บันทึกการจ่ายวัตถุดิบออกจากคลัง เพื่อนำไปใช้งาน, โอนย้ายระหว่างสาขา, หรือตัดจ่ายกรณีชำรุดเสียหาย'),
          ...createImage('11_admin_stock_out', 'หน้าบันทึกการเบิกจ่ายวัตถุดิบออก'),
          createBullet('ประเภทการเบิก', 'สามารถเลือกเหตุผลได้ เช่น เบิกเพื่อใช้ในร้าน, โอนย้ายสาขา, เสียหาย/หมดอายุ'),
          createBullet('การลดสต็อก', 'เมื่อกดยืนยัน จำนวนวัตถุดิบจะถูกหักออกจากคลังต้นทางทันที'),

          createHeading2('3.7 การปรับปรุงสต็อก (Stock Adjustments)'),
          createText('เมนูสำหรับแก้ไขข้อผิดพลาดหรือปรับปรุงยอดสต็อกให้ตรงกับความเป็นจริง'),
          ...createImage('12_admin_stock_adjust', 'หน้ารายการปรับปรุงยอดสต็อกสินค้า'),
          createBullet('ปรับปรุงเพิ่ม (Adjustment Add)', 'ใช้ในกรณีตรวจพบของเกิน หรือรับเข้าตกหล่น'),
          createBullet('ปรับปรุงลด (Adjustment Subtract)', 'ใช้ในกรณีของหาย หรือบันทึกผิดพลาด'),
          createCallout('ระบบความโปร่งใส', 'ทุกการปรับปรุงสต็อกจะต้องระบุเหตุผลอย่างชัดเจน และระบบจะบันทึกชื่อผู้ทำรายการ วันที่ และเวลาไว้ตลอดเวลา'),

          createHeading2('3.8 การตรวจนับสต็อกจริง (Physical Stock Count)'),
          createText('ฟังก์ชันสำหรับการตรวจนับสต็อกหน้างานจริง (Audit) ประจำรอบเดือนหรือรอบสัปดาห์'),
          ...createImage('13_admin_stock_count', 'หน้าระบบตรวจนับสต็อกจริงหน้างาน'),
          createStep('1', 'เปิดรอบการตรวจนับ', 'เลือกร้านค้าหรือคลังที่ต้องการตรวจนับ'),
          createStep('2', 'กรอกจำนวนที่นับได้จริง', 'พนักงานนับวัตถุดิบจริงในร้านแล้วกรอกจำนวนลงในระบบ'),
          createStep('3', 'ดูกระทบยอดส่วนต่าง (Variance)', 'ระบบจะคำนวณส่วนต่างระหว่าง "ยอดในระบบ" กับ "ยอดที่นับได้จริง" ให้เห็นทันทีว่ามีรายการใดขาดหรือเกิน'),
          createStep('4', 'อนุมัติการกระทบยอด', 'เมื่อผู้จัดการอนุมัติ ระบบจะปรับยอดสต็อกให้ตรงกับของจริงทันที'),

          createHeading2('3.9 รายงานยอดขายและสต็อกสินค้า (Reports & Analytics)'),
          createText('ระบบรายงานวิเคราะห์ข้อมูลเชิงลึก สามารถส่งออกข้อมูล (Export) เป็น Excel หรือ CSV ได้'),
          ...createImage('14_admin_reports_sales', 'รายงานยอดขายและวิเคราะห์การขาย'),
          ...createImage('15_admin_reports_stock', 'รายงานการเคลื่อนไหวสต็อก (Stock Card)'),
          createBullet('รายงานยอดขายตามช่วงเวลา', 'เลือกดูยอดขายรายวัน, รายเดือน, หรือระบุช่วงวันที่ต้องการ'),
          createBullet('รายงานยอดขายแยกตามร้านค้า', 'เปรียบเทียบยอดขายและผลประกอบการของแต่ละสาขา'),
          createBullet('รายงานบัตรคุมสต็อก (Stock Card)', 'ตรวจสอบประวัติย้อนหลังของวัตถุดิบแต่ละชนิด ตั้งแต่ยอดต้นงวด, รับเข้า, ขายออก, จนถึงยอดคงเหลือปลายงวด'),

          createHeading2('3.10 การจัดการผู้ใช้งานและร้านค้า (Users & Stores Management)'),
          createText('หน้าต่างสำหรับสร้างและจัดการบัญชีผู้ใช้งาน สิทธิ์การเข้าถึง และการตั้งค่าร้านค้าสาขา'),
          ...createImage('16_admin_users', 'หน้าจัดการบัญชีผู้ใช้งานและร้านค้าสาขา'),
          createStep('1', 'เพิ่มผู้ใช้หรือร้านค้าใหม่', 'คลิกปุ่ม "+ เพิ่มผู้ใช้งาน"'),
          createStep('2', 'กรอกข้อมูลบัญชี', 'ระบุชื่อบัญชี (Username), รหัสผ่าน (Password), ชื่อ-นามสกุล หรือชื่อร้านค้า'),
          createStep('3', 'กำหนดบทบาท (Role)', 'เลือกบทบาทว่าเป็น "STAFF" (พนักงานประจำร้าน) หรือ "ADMIN" (ผู้ดูแลระบบส่วนกลาง)'),
          createStep('4', 'ระงับหรือลบบัญชี', 'สามารถแก้ไขรหัสผ่าน หรือเปลี่ยนสถานะเป็นระงับการใช้งานได้ตลอดเวลา'),

          // ----------------------------------------------------
          // สรุปปิดท้าย
          // ----------------------------------------------------
          createHeading1('4. ข้อแนะนำและความปลอดภัยในการใช้งาน'),
          createBullet('การรักษาความลับของรหัสผ่าน', 'ห้ามเปิดเผยรหัสผ่านของบัญชีแอดมินหรือร้านค้าแก่บุคคลภายนอก'),
          createBullet('การออกจากระบบทุกครั้ง', 'เมื่อเสร็จสิ้นการทำงานหรือหมดกะ ให้กดปุ่ม "ออกจากระบบ" (Logout) ที่มุมขวาบนทุกครั้ง'),
          createBullet('การล้างข้อมูลขยะรูปภาพ', 'หากมีการทดสอบอัปโหลดรูปภาพจำนวนมาก สามารถใช้คำสั่ง npm run clean:images เพื่อล้างรูปภาพที่ไม่ได้ใช้คืนพื้นที่ฮาร์ดดิสก์ได้ทันที'),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const outputPath = path.resolve(__dirname, '..', '..', 'คู่มือการใช้งานระบบ_JJ_Mall.docx');
  const backupPath = path.resolve(__dirname, '..', '..', 'JJ_Mall_User_Manual.docx');
  const v2Path = path.resolve(__dirname, '..', '..', 'คู่มือการใช้งานระบบ_JJ_Mall_v2.docx');

  let savedPath = outputPath;
  try {
    fs.writeFileSync(outputPath, buffer);
    console.log(`Word Document generated successfully at: ${outputPath}`);
  } catch (err) {
    if (err.code === 'EBUSY') {
      fs.writeFileSync(v2Path, buffer);
      savedPath = v2Path;
      console.log(`Main file is open in Word. Saved to: ${v2Path}`);
    } else {
      throw err;
    }
  }

  try {
    fs.writeFileSync(backupPath, buffer);
    console.log(`Saved backup copy at: ${backupPath}`);
  } catch (err) {
    console.log(`Backup file also locked: ${err.message}`);
  }
}

async function run() {
  if (process.argv.includes('--doc-only')) {
    await buildWordManual();
  } else {
    await captureScreenshots();
    await buildWordManual();
  }
}

run().catch(console.error);
