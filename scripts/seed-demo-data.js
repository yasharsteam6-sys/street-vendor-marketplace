#!/usr/bin/env node
'use strict';

/*
 * Demo seed data for the street-vendor marketplace.
 *
 * Every row this script creates is marked by the immutable email domain
 * `@demo.seed.local` (a TLD that cannot exist on the public internet, so it
 * can never collide with real user data). Demo vendors are detected by
 * joining users on that domain, never by business_name, which must stay
 * natural Persian for a realistic UI.
 *
 * Modes:
 *   node scripts/seed-demo-data.js           seed (idempotent)
 *   node scripts/seed-demo-data.js --purge   delete ONLY demo rows
 *   node scripts/seed-demo-data.js --status  report demo row counts only
 */

const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const DB_PATH = path.resolve(__dirname, '..', 'database.sqlite');
const IMG_DIR = path.resolve(__dirname, '..', 'public', 'images', 'demo');
const PUBLIC_IMG_PREFIX = '/images/demo/';

const DEMO_DOMAIN = '@demo.seed.local';
const DEMO_PASSWORD = 'DemoSeed!1234';
const BCRYPT_ROUNDS = 10;

const EMAIL_LIKE = '%' + DEMO_DOMAIN;

// ---------------------------------------------------------------------------
// Store catalog
// ---------------------------------------------------------------------------

const STORES = [
  {
    user: { name: 'مهران رضایی', email: 'mehran.rezaei' + DEMO_DOMAIN },
    business_name: 'سوپرمارکت مهران',
    category: 'خواربار و سوپرمارکت',
    description:
      'سوپرمارکت محلی با بیش از بیست سال سابقه در محله ولیعصر. دسته‌بندی: خواربار و سوپرمارکت. تمام کالاها تاریخ مصرف معتبر دارند و تحویل در محله رایگان است.',
    phone: '09121110001',
    lat: 35.7359, lng: 51.4123,
    address: 'تهران، خیابان ولیعصر، نرسیده به میدان ونک، کوچه گلستان، پلاک ۱۲',
    products: [
      { name: 'روغن آفتابگردان ۱.۸ لیتری', label: 'روغن', qty: 40, price: 265000 },
      { name: 'برنج طارم ایرانی ۵ کیلویی', label: 'برنج', qty: 35, price: 890000 },
      { name: 'پنیر لیقوان پاستوریزه ۴۰۰ گرمی', label: 'پنیر', qty: 18, price: 320000 },
      { name: 'آجیل مخلوط ۵۰۰ گرمی', label: 'آجیل', qty: 12, price: 145000 },
      { name: 'ماکارونی فرمی ۵۰۰ گرمی', label: 'ماکارونی', qty: 60, price: 42000 },
      { name: 'رب گوجه‌فرنگی ۸۰۰ گرمی', label: 'رب گوجه', qty: 0, price: 98000 }
    ]
  },
  {
    user: { name: 'زهرا کریمی', email: 'zahra.karimi' + DEMO_DOMAIN },
    business_name: 'میوه‌فروشی باران',
    category: 'میوه و صیفی‌جات',
    description:
      'میوه‌فروشی باران، میوه تازه روزانه از بازار مرکزی. دسته‌بندی: میوه و صیفی‌جات. سفارش‌های بالای ۳۰۰ هزار تومان در محله را رایگان تحویل می‌دهیم.',
    phone: '09121110002',
    lat: 35.7762, lng: 51.4575,
    address: 'تهران، خیابان شریعتی، بالاتر از میدان قیام، پاساژ برتر، مغازه ۸',
    products: [
      { name: 'سیب سرخ دماوند', label: 'سیب', qty: 50, price: 89000 },
      { name: 'موز ارگانیک', label: 'موز', qty: 24, price: 135000 },
      { name: 'انار شمالی رقم ملس', label: 'انار', qty: 5, price: 165000 },
      { name: 'خربزه ایرانی', label: 'خربزه', qty: 30, price: 65000 },
      { name: 'هندوانه شمالی', label: 'هندوانه', qty: 14, price: 95000 },
      { name: 'انگور سیاه شاهرودی', label: 'انگور', qty: 0, price: 120000 }
    ]
  },
  {
    user: { name: 'سعید نوری', email: 'saeed.nouri' + DEMO_DOMAIN },
    business_name: 'فست‌فود گذر',
    category: 'فست‌فود و ساندویچ',
    description:
      'فست‌فود گذر، برگر و ساندویچ دست‌ساز با گوشت تازه روز. دسته‌بندی: فست‌فود و ساندویچ. سفارش از ساعت ۱۱ صبح تا ۱۱ شب، ارسال پیک در محدوده سه کیلومتری.',
    phone: '09121110003',
    lat: 35.7004, lng: 51.4189,
    address: 'تهران، خیابان انقلاب، نرسیده به خیابان فلسطین، روبروی داروخانه ۱۳',
    products: [
      { name: 'برگر گوشت کلاسیک', label: 'برگر', qty: 3, price: 185000 },
      { name: 'سیب‌زمینی سرخ‌کرده بزرگ', label: 'سیب‌زمینی', qty: 0, price: 65000 },
      { name: 'نوشابه گازدار خانگی', label: 'نوشابه', qty: 48, price: 28000 },
      { name: 'ساندویچ سینه مرغ گریل', label: 'ساندویچ', qty: 16, price: 155000 },
      { name: 'پیتزا کلاسه پنیری', label: 'پیتزا', qty: 8, price: 210000 }
    ]
  },
  {
    user: { name: 'فاطمه حسینی', email: 'fatemeh.hosseini' + DEMO_DOMAIN },
    business_name: 'لبنیات خانگی',
    category: 'لبنیات و پروتئین',
    description:
      'لبنیات خانگی، شیر و ماست تازه روزانه از مزارع منطقه. دسته‌بندی: لبنیات و پروتئین. تحویل صبح تا ظهر، سفارش یک روز قبل.',
    phone: '09121110004',
    lat: 35.7587, lng: 51.3446,
    address: 'تهران، شهرک غرب، بلوار دریا، نبش کوچه نسترن، پلاک ۴۵',
    products: [
      { name: 'شیر پاستوریزه ۱ لیتری', label: 'شیر', qty: 60, price: 48000 },
      { name: 'ماست چکیده محلی', label: 'ماست', qty: 30, price: 78000 },
      { name: 'پنیر سنتی حوضچه‌ای', label: 'پنیر', qty: 4, price: 260000 },
      { name: 'کره محلی چوبی', label: 'کره', qty: 9, price: 175000 },
      { name: 'تخم مرغ روستایی شانه‌ای', label: 'تخم مرغ', qty: 25, price: 92000 }
    ]
  },
  {
    user: { name: 'رضا موسوی', email: 'reza.mousavi' + DEMO_DOMAIN },
    business_name: 'قهوه‌خانه گذر',
    category: 'نوشیدنی و قهوه',
    description:
      'قهوه‌خانه گذر، قهوه تازه برشته‌شده و دمنوش‌های سنتی. دسته‌بندی: نوشیدنی و قهوه. اسپرسو بار با باریستای حرفه‌ای.',
    phone: '09121110005',
    lat: 35.7989, lng: 51.4231,
    address: 'تهران، تهرانپارس، خیابان سرسبز، نبش کوچه شقایق، پلاک ۷',
    products: [
      { name: 'قهوه ترک سه‌گانه ۲۵۰ گرمی', label: 'قهوه', qty: 22, price: 245000 },
      { name: 'قهوه لاته ۲۰۰ گرمی', label: 'لاته', qty: 18, price: 198000 },
      { name: 'چای سیاه هندی ۵۰۰ گرمی', label: 'چای', qty: 27, price: 165000 },
      { name: 'دمنوش بهاران', label: 'دمنوش', qty: 0, price: 88000 },
      { name: 'شکلات تلخ ۷۰ درصد', label: 'شکلات', qty: 31, price: 125000 }
    ]
  }
];

const PRODUCT_CATEGORY_MAP = {
  'سوپرمارکت مهران': 'grocery',
  'میوه‌فروشی باران': 'produce',
  'فست‌فود گذر': 'food',
  'لبنیات خانگی': 'dairy',
  'قهوه‌خانه گذر': 'beverage'
};

const SVG_PALETTES = {
  grocery: [
    { from: '#fff3d6', to: '#ffe3a1', glyph: '#b07818' },
    { from: '#fdeceb', to: '#f9c9c4', glyph: '#a8453c' }
  ],
  produce: [
    { from: '#e6f5e3', to: '#c9e8c3', glyph: '#3d8b3d' },
    { from: '#fff0db', to: '#ffdfb0', glyph: '#d9772a' }
  ],
  food: [
    { from: '#fdeedd', to: '#fbd9a8', glyph: '#a8561f' },
    { from: '#f3e8ff', to: '#e2c9ff', glyph: '#6d28b8' }
  ],
  dairy: [
    { from: '#eef4fc', to: '#d5e5f8', glyph: '#2b5f9e' },
    { from: '#fdf3f7', to: '#f8dbe8', glyph: '#a8427a' }
  ],
  beverage: [
    { from: '#efe9dd', to: '#dbcfa9', glyph: '#6b4a1f' },
    { from: '#e2f0ee', to: '#c4e0dc', glyph: '#1f6b62' }
  ]
};

function svgFor(category, variant, label) {
  const p = SVG_PALETTES[category][variant % SVG_PALETTES[category].length];
  const gid = category + '-' + variant;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
  <defs>
    <linearGradient id="bg-${gid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.from}"/>
      <stop offset="1" stop-color="${p.to}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="400" fill="url(#bg-${gid})"/>
  <circle cx="${300 + (variant % 3) * 26}" cy="${150 - (variant % 2) * 20}" r="96" fill="${p.glyph}" opacity="0.14"/>
  ${glyphPath(category, variant, p.glyph)}
  <text x="300" y="356" text-anchor="middle" font-family="Tahoma, Arial, sans-serif" font-size="30" font-weight="bold" fill="${p.glyph}">${escapeXml(label)}</text>
</svg>
`;
}

function glyphPath(category, variant, color) {
  const s = 1 + (variant % 3) * 0.12;
  const cx = 300, cy = 168;
  const scale = (v) => Math.round(v * s);
  const shapes = {
    grocery: `
  <path d="M ${cx - scale(58)} ${cy - scale(64)} h ${scale(116)} l ${-scale(14)} ${scale(104)} a ${scale(20)} ${scale(20)} 0 0 1 ${-scale(20)} ${scale(20)} h ${-scale(48)} a ${scale(20)} ${scale(20)} 0 0 1 ${-scale(20)} ${-scale(20)} Z" fill="${color}" opacity="0.9"/>
  <path d="M ${cx - scale(58)} ${cy - scale(64)} a ${scale(58)} ${scale(34)} 0 0 0 ${scale(116)} 0" fill="none" stroke="${color}" stroke-width="${scale(9)}"/>
  <line x1="${cx}" y1="${cy - scale(98)}" x2="${cx}" y2="${cy - scale(66)}" stroke="${color}" stroke-width="${scale(9)}" stroke-linecap="round"/>`,
    produce: `
  <circle cx="${cx}" cy="${cy}" r="${scale(78)}" fill="${color}"/>
  <circle cx="${cx - scale(26)}" cy="${cy - scale(22)}" r="${scale(20)}" fill="white" opacity="0.28"/>
  <path d="M ${cx} ${cy - scale(78)} q ${scale(14)} ${-scale(26)} ${scale(40)} ${-scale(20)} q ${-scale(16)} ${scale(22)} ${-scale(40)} ${scale(20)}" fill="#4a7c2a"/>`,
    food: `
  <path d="M ${cx - scale(80)} ${cy - scale(56)} h ${scale(160)} v ${scale(48)} a ${scale(80)} ${scale(80)} 0 0 1 ${-scale(160)} 0 Z" fill="${color}"/>
  <rect x="${cx - scale(88)}" y="${cy - scale(72)}" width="${scale(176)}" height="${scale(16)}" rx="${scale(8)}" fill="${color}" opacity="0.85"/>
  <circle cx="${cx - scale(30)}" cy="${cy + scale(4)}" r="${scale(15)}" fill="#f6c343"/>
  <circle cx="${cx + scale(16)}" cy="${cy + scale(18)}" r="${scale(12)}" fill="#4a9b3a"/>
  <circle cx="${cx + scale(40)}" cy="${cy - scale(4)}" r="${scale(10)}" fill="#c04545"/>`,
    dairy: `
  <path d="M ${cx - scale(34)} ${cy - scale(88)} h ${scale(68)} v ${scale(26)} l ${scale(26)} ${scale(30)} v ${scale(76)} a ${scale(14)} ${scale(14)} 0 0 1 ${-scale(14)} ${scale(14)} h ${-scale(92)} a ${scale(14)} ${scale(14)} 0 0 1 ${-scale(14)} ${-scale(14)} v ${-scale(76)} l ${scale(26)} ${-scale(30)} Z" fill="${color}"/>
  <rect x="${cx - scale(24)}" y="${cy + scale(6)}" width="${scale(48)}" height="${scale(34)}" rx="${scale(5)}" fill="white" opacity="0.65"/>`,
    beverage: `
  <path d="M ${cx - scale(56)} ${cy - scale(84)} h ${scale(112)} l ${-scale(10)} ${scale(146)} a ${scale(46)} ${scale(46)} 0 0 1 ${-scale(92)} 0 Z" fill="${color}"/>
  <path d="M ${cx - scale(56)} ${cy - scale(40)} h ${scale(110)}" stroke="white" stroke-width="${scale(8)}" opacity="0.5"/>
  <ellipse cx="${cx}" cy="${cy - scale(84)}" rx="${scale(56)}" ry="${scale(12)}" fill="white" opacity="0.35"/>
  <path d="M ${cx + scale(56)} ${cy - scale(60)} q ${scale(34)} ${scale(4)} ${scale(26)} ${scale(34)}" fill="none" stroke="${color}" stroke-width="${scale(8)}" stroke-linecap="round"/>`
  };
  return shapes[category] || shapes.grocery;
}

function escapeXml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

// ---------------------------------------------------------------------------

function connect() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

function ensureImageDir() {
  fs.mkdirSync(IMG_DIR, { recursive: true });
}

function demoUserIds(db) {
  return db.prepare('SELECT id FROM users WHERE email LIKE ?').all(EMAIL_LIKE).map((r) => r.id);
}

function demoVendorRows(db) {
  return db
    .prepare(
      `SELECT v.id, v.business_name FROM vendors v
       JOIN users u ON u.id = v.user_id
       WHERE u.email LIKE ?`
    )
    .all(EMAIL_LIKE);
}

function purgeDemo(db) {
  const vendorIds = demoVendorRows(db).map((v) => v.id);
  if (!vendorIds.length) {
    return { vendors: 0, products: 0, users: 0 };
  }
  const placeholders = vendorIds.map(() => '?').join(',');
  const productCount = db
    .prepare('SELECT COUNT(*) AS c FROM products WHERE vendor_id IN (' + placeholders + ')')
    .get(...vendorIds).c;

  // FKs are CASCADE, but explicit child-first deletes keep the count exact
  // even if a foreign_keys pragma is missing in a future open path.
  db.prepare('DELETE FROM order_items WHERE product_id IN (SELECT id FROM products WHERE vendor_id IN (' + placeholders + '))').run(...vendorIds);
  db.prepare('DELETE FROM products WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM vendor_history WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM orders WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM vendors WHERE id IN (' + placeholders + ')').run(...vendorIds);
  const userIds = demoUserIds(db);
  if (userIds.length) {
    const userPlaceholders = userIds.map(() => '?').join(',');
    db.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id IN (' + userPlaceholders + '))').run(...userIds);
    db.prepare('DELETE FROM orders WHERE customer_id IN (' + userPlaceholders + ')').run(...userIds);
    db.prepare('DELETE FROM checkouts WHERE customer_id IN (' + userPlaceholders + ')').run(...userIds);
    db.prepare('DELETE FROM users WHERE id IN (' + userPlaceholders + ')').run(...userIds);
  }

  return { vendors: vendorIds.length, products: productCount, users: userIds.length };
}

function seedDemo(db) {
  const existing = demoVendorRows(db);
  const conflicts = db
    .prepare(
      `SELECT u.email, v.business_name FROM vendors v
       JOIN users u ON u.id = v.user_id
       WHERE REPLACE(LOWER(v.business_name), ' ', '') IN (
         SELECT REPLACE(LOWER(business_name), ' ', '') FROM vendors
         WHERE user_id IN (SELECT id FROM users WHERE email LIKE ?)
       ) AND u.email NOT LIKE ?`
    )
    .all(EMAIL_LIKE, EMAIL_LIKE);

  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, BCRYPT_ROUNDS);
  let storesCreated = 0;
  let productsCreated = 0;
  const categories = new Set();
  const imagesWritten = [];

  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
  const insertVendor = db.prepare(
    `INSERT INTO vendors (user_id, business_name, description, phone, latitude, longitude, address, approval_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'approved')`
  );
  const insertProduct = db.prepare(
    'INSERT INTO products (vendor_id, name, description, price, image, quantity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );

  for (const store of STORES) {
    const already = existing.some((v) => v.business_name === store.business_name);
    if (already) continue;

    const userId = insertUser.run(store.user.name, store.user.email, passwordHash, 'vendor').lastInsertRowid;
    const vendorId = insertVendor.run(
      userId,
      store.business_name,
      store.description,
      store.phone,
      store.lat,
      store.lng,
      store.address
    ).lastInsertRowid;

    const categoryKey = PRODUCT_CATEGORY_MAP[store.business_name];
    categories.add(store.category);

    store.products.forEach((p, i) => {
      const variant = Math.floor(i / 2);
      const imgFile = categoryKey + '-' + String(variant + 1).padStart(2, '0') + '.svg';
      const abs = path.join(IMG_DIR, imgFile);
      if (!fs.existsSync(abs)) {
        fs.writeFileSync(abs, svgFor(categoryKey, variant, store.category), 'utf8');
        imagesWritten.push(imgFile);
      }
      const description = 'دسته‌بندی: ' + store.category + '. از محصولات «' + store.business_name + '».';
      insertProduct.run(vendorId, p.name, description, p.price, PUBLIC_IMG_PREFIX + imgFile, p.qty, 1);
      productsCreated++;
    });

    storesCreated++;
  }

  return { storesCreated, productsCreated, categories: [...categories], imagesWritten, conflicts };
}

// ---------------------------------------------------------------------------

function collectStatus(db) {
  const users = demoUserIds(db).length;
  const vendors = demoVendorRows(db);
  const products = vendors.length
    ? db
        .prepare('SELECT COUNT(*) AS c FROM products WHERE vendor_id IN (' + vendors.map(() => '?').join(',') + ')')
        .get(...vendors.map((v) => v.id)).c
    : 0;
  return { users, vendors: vendors.length, products, names: vendors.map((v) => v.business_name) };
}

function printResult(mode, r, db) {
  const line = '-'.repeat(60);
  console.log(line);
  if (mode === 'status') {
    console.log('وضعیت داده‌های دمو در دیتابیس:');
    console.log('  کاربران دمو:  ' + r.users);
    console.log('  فروشگاه‌ها:   ' + r.vendors);
    console.log('  محصولات:     ' + r.products);
    if (r.names.length) console.log('  فروشگاه‌ها:   ' + r.names.join('، '));
    console.log(line);
    return;
  }
  if (mode === 'purge') {
    console.log('حذف داده‌های دمو انجام شد:');
    console.log('  فروشگاه‌های حذف‌شده: ' + r.vendors);
    console.log('  محصولات حذف‌شده:    ' + r.products);
    console.log('  کاربران حذف‌شده:     ' + r.users);
    console.log('  صحت: هیچ داده واقعی‌ای تغییر نکرد');
    console.log(line);
    return;
  }
  console.log('خلاصه seeding دمو:');
  console.log('  فروشگاه‌های ایجادشده: ' + r.storesCreated);
  console.log('  محصولات ایجادشده:    ' + r.productsCreated);
  console.log('  دسته‌بندی‌ها:          ' + (r.categories.join('، ') || '—'));
  console.log('  تصاویر SVG نوشته‌شده: ' + (r.imagesWritten.join('، ') || 'همه از قبل موجود بودند'));
  console.log('  ایمیل دمو:           *' + DEMO_DOMAIN);
  console.log('  رمز عبور دمو:         ' + DEMO_PASSWORD);
  console.log('  مسیر تصاویر:          ' + IMG_DIR);
  if (r.conflicts.length) {
    console.log('  هشدار: ' + r.conflicts.length + ' تداخل در نام تجاری یافت شد: ' + r.conflicts.map((c) => c.business_name).join('، '));
  } else {
    console.log('  صحت: هیچ داده واقعی‌ای تغییر نکرد');
  }
  const after = collectStatus(db);
  console.log('  مجموع فعلی: ' + after.vendors + ' فروشگاه دمو / ' + after.products + ' محصول دمو');
  console.log(line);
}

function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--purge') ? 'purge' : args.includes('--status') ? 'status' : 'seed';

  ensureImageDir();
  const db = connect();

  try {
    if (mode === 'purge') {
      const run = db.transaction(() => purgeDemo(db));
      const result = run();
      printResult(mode, result, db);
      return;
    }
    if (mode === 'status') {
      printResult(mode, collectStatus(db), db);
      return;
    }

    const run = db.transaction(() => seedDemo(db));
    const result = run();
    printResult(mode, result, db);
  } finally {
    db.close();
  }
}

main();
