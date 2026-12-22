#!/usr/bin/env node
'use strict';

/*
 * Persian fake-data seeder for the street-vendor marketplace.
 *
 * Generates realistic Persian stores and products from the hand-written
 * Tehran vendor catalogs in ./persian-catalog.js, with @faker-js/faker
 * (fa_IR locale) for owner names, phone numbers and addresses.
 *
 * Seeded rows are identified by the immutable email domain
 * @persian.seed.local (a TLD that cannot exist on the public internet),
 * never by business name, so real user data is never touched.
 *
 * Modes:
 *   node scripts/seed-persian-data.js            seed (idempotent)
 *   node scripts/seed-persian-data.js --purge    delete ONLY seeded rows
 *   node scripts/seed-persian-data.js --status   report seeded row counts
 *   node scripts/seed-persian-data.js --count 8  override store count
 *
 * Idempotency: each generated store is keyed by its unique business_name.
 * Re-running never duplicates a store or its products; existing stores are
 * skipped whole (user row, vendor row and products). A run is deterministic
 * for a given --count, so runs are reproducible.
 */

const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { Faker, fa_IR, fa, en } = require('@faker-js/faker');

const {
  STORE_TYPES, FIRST_NAMES, LAST_NAMES, NEIGHBORHOODS, STREET_NAMES
} = require('./persian-catalog');

const DB_PATH = path.resolve(__dirname, '..', 'database.sqlite');
const IMG_DIR = path.resolve(__dirname, '..', 'public', 'images', 'demo');
const PUBLIC_IMG_PREFIX = '/images/demo/';

const SEED_DOMAIN = '@persian.seed.local';
const SEED_PASSWORD = 'PersianSeed!1234';
const BCRYPT_ROUNDS = 10;
const DEFAULT_STORE_COUNT = 8;
const PRODUCTS_PER_STORE = [4, 8];
const EMAIL_LIKE = '%' + SEED_DOMAIN;

const KINDS = [' خیابان', ' کوچه', ' بلوار'];
const ADDR_PREFIX = 'تهران، ';

const faker = new Faker({ locale: [fa_IR, fa, en] });

// Deterministic PRNG: a run for a given --count is reproducible.
let seedState = 0;

function rand(n) {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return Math.floor((seedState / 4294967296) * n);
}

function pick(arr) { return arr[rand(arr.length)]; }

function pickOwnerName() {
  return FIRST_NAMES[rand(FIRST_NAMES.length)] + ' ' + LAST_NAMES[rand(LAST_NAMES.length)];
}

// Stable email derived from (owner, business) so re-runs match existing rows.
function buildEmail(ownerName, businessName) {
  let h = 0;
  const s = ownerName + '|' + businessName;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return 'store' + h + SEED_DOMAIN;
}

function buildPhone() {
  let body = '';
  for (let i = 0; i < 9; i++) body += String(rand(10));
  return '09' + body;
}

function buildAddress() {
  const neighborhood = NEIGHBORHOODS[rand(NEIGHBORHOODS.length)];
  const street = STREET_NAMES[rand(STREET_NAMES.length)];
  const kind = KINDS[rand(KINDS.length)];
  const plate = 1 + rand(180);
  return 'ADDR_PREFIX' + neighborhood + '، ' + kind + ' ' + street + '، پلاک ' + plate;
}


// ---------------------------------------------------------------------------
// SVG placeholder images (identical palette/shapes as scripts/seed-demo-data.js)
// ---------------------------------------------------------------------------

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



function connect() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

function ensureImageDir() {
  fs.mkdirSync(IMG_DIR, { recursive: true });
}

function seededUserIds(db) {
  return db.prepare('SELECT id FROM users WHERE email LIKE ?').all(EMAIL_LIKE).map((r) => r.id);
}

function seededVendorRows(db) {
  return db.prepare(
    'SELECT v.id, v.business_name FROM vendors v JOIN users u ON u.id = v.user_id WHERE u.email LIKE ?'
  ).all(EMAIL_LIKE);
}

function purgeSeeded(db) {
  const vendorIds = seededVendorRows(db).map((v) => v.id);
  if (!vendorIds.length) return { vendors: 0, products: 0, users: 0 };
  const placeholders = vendorIds.map(() => '?').join(',');
  const productCount = db
    .prepare('SELECT COUNT(*) AS c FROM products WHERE vendor_id IN (' + placeholders + ')')
    .get(...vendorIds).c;

  // Child-first deletes keep counts exact even if a foreign_keys pragma is
  // missing in a future open path.
  db.prepare('DELETE FROM order_items WHERE product_id IN (SELECT id FROM products WHERE vendor_id IN (' + placeholders + '))').run(...vendorIds);
  db.prepare('DELETE FROM products WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM vendor_history WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM orders WHERE vendor_id IN (' + placeholders + ')').run(...vendorIds);
  db.prepare('DELETE FROM vendors WHERE id IN (' + placeholders + ')').run(...vendorIds);

  const userIds = seededUserIds(db);
  if (userIds.length) {
    const up = userIds.map(() => '?').join(',');
    db.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id IN (' + up + '))').run(...userIds);
    db.prepare('DELETE FROM orders WHERE customer_id IN (' + up + ')').run(...userIds);
    db.prepare('DELETE FROM checkouts WHERE customer_id IN (' + up + ')').run(...userIds);
    db.prepare('DELETE FROM users WHERE id IN (' + up + ')').run(...userIds);
  }
  return { vendors: vendorIds.length, products: productCount, users: userIds.length };
}


// ---------------------------------------------------------------------------
// Store planning: deterministic from the catalog + a seeded PRNG.
// ---------------------------------------------------------------------------

// Tehran-centered coordinates with small deterministic jitter.
const TEHRAN_CENTER = { lat: 35.715, lng: 51.405 };
const JITTER = 0.06;

const CAT_TAG = 'دسته‌بندی:';
const DASH = '—';
const OF_STORE = 'از محصولات';

function tehranLat() { return TEHRAN_CENTER.lat + (rand(200) - 100) / 100 * JITTER; }
function tehranLng() { return TEHRAN_CENTER.lng + (rand(200) - 100) / 100 * JITTER; }

function buildPrice() {
  // Realistic IRR price: 15,000..980,000 rounded up to a single trade step.
  const steps = [500, 1000, 10000];
  const step = steps[rand(steps.length)];
  const base = 15000 + rand(965000);
  return Math.min(980000, Math.ceil(base / step) * step);
}
function buildQuantity() {
  // Mostly in stock, occasionally out of stock, never negative.
  const roll = rand(10);
  if (roll < 1) return 0;
  return 1 + rand(120);
}

function buildDescription(intro, categoryLabel) {
  const delivery = pick([
    'تحویل در محله رایگان است',
    'ارسال پیک در محدوده سه کیلومتری',
    'سفارش یک روز قبل تحویل داده می‌شود',
    'امکان تحویل درب منزل'
  ]);
  return intro + '. ' + CAT_TAG + ' ' + categoryLabel + '. ' + delivery + '.';
}

function buildProductDescription(productName, businessName, categoryLabel) {
  const note = pick([
    'تازه و باکیفیت',
    'تحویل روزانه',
    'بسته‌بندی بهداشتی',
    'کیفیت تضمینی'
  ]);
  return productName + ' ' + DASH + ' ' + note + '. ' + CAT_TAG + ' ' + categoryLabel +
    '. ' + OF_STORE + ' ' + businessName + '.';
}

function pickBusinessName(type, firstName) {
  const template = type.names[rand(type.names.length)];
  return template.replace('{fn}', firstName);
}

function pickProducts(type, count) {
  const pool = type.products.slice();
  const chosen = [];
  for (let i = 0; i < count && pool.length; i++) {
    const idx = rand(pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}


// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

function seed(db, count) {
  const existing = seededVendorRows(db).map((v) => v.business_name);
  const passwordHash = bcrypt.hashSync(SEED_PASSWORD, BCRYPT_ROUNDS);

  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)');
  const insertVendor = db.prepare(
    'INSERT INTO vendors (user_id, business_name, description, phone, latitude, longitude, address, approval_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertProduct = db.prepare(
    'INSERT INTO products (vendor_id, name, description, price, image, quantity, is_active, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );

  let storesCreated = 0;
  let productsCreated = 0;
  const imagesWritten = [];
  const skipped = [];

  for (const store of planStores(count)) {
    if (existing.includes(store.businessName)) {
      skipped.push(store.businessName);
      existing.push(store.businessName);
      continue;
    }

    const userId = insertUser.run(store.ownerName, store.email, passwordHash, 'vendor').lastInsertRowid;
    const vendorId = insertVendor.run(
      userId,
      store.businessName,
      buildDescription(store.type.intro[rand(store.type.intro.length)], store.type.label),
      buildPhone(),
      tehranLat(),
      tehranLng(),
      buildAddress(),
      'approved'
    ).lastInsertRowid;

    const productCount = PRODUCTS_PER_STORE[0] + rand(PRODUCTS_PER_STORE[1] - PRODUCTS_PER_STORE[0] + 1);
    const chosen = pickProducts(store.type, productCount);
    chosen.forEach((productName, i) => {
      const variant = Math.floor(i / 2);
      const imgFile = store.type.key + '-' + String(variant + 1).padStart(2, '0') + '.svg';
      const abs = path.join(IMG_DIR, imgFile);
      if (!fs.existsSync(abs)) {
        fs.writeFileSync(abs, svgFor(store.type.key, variant, store.type.label), 'utf8');
        imagesWritten.push(imgFile);
      }
      insertProduct.run(
        vendorId,
        productName,
        buildProductDescription(productName, store.businessName, store.type.label),
        buildPrice(),
        PUBLIC_IMG_PREFIX + imgFile,
        buildQuantity(),
        1,
        store.type.label
      );
      productsCreated++;
    });

    storesCreated++;
  }

  return { storesCreated, productsCreated, imagesWritten, skipped };
}

function planStores(count) {
  const stores = [];
  const usedBusinessNames = new Set();
  const usedEmails = new Set();
  for (let i = 0; i < count; i++) {
    const type = STORE_TYPES[i % STORE_TYPES.length];
    let attempts = 0;
    while (attempts < 50) {
      const firstName = FIRST_NAMES[rand(FIRST_NAMES.length)];
      const ownerName = firstName + ' ' + LAST_NAMES[rand(LAST_NAMES.length)];
      const businessName = pickBusinessName(type, firstName);
      const email = buildEmail(ownerName, businessName);
      if (!usedBusinessNames.has(businessName) && !usedEmails.has(email)) {
        usedBusinessNames.add(businessName);
        usedEmails.add(email);
        stores.push({ type, ownerName, businessName, email });
        break;
      }
      attempts++;
    }
  }
  return stores;
}

const STATUS_LABEL = 'وضعیت داده‌های فارسی دیتابیس:';
const USERS_LABEL = 'کاربران:      ';
const STORES_LABEL = 'فروشگاه‌ها:   ';
const PRODS_LABEL = 'محصولات:     ';
const SEP_COMMA = '، ';
const PURGE_TITLE = 'حذف داده‌های فارسی انجام شد:';
const PURGED_STORES = 'فروشگاه‌های حذف‌شده: ';
const PURGED_PRODS = 'محصولات حذف‌شده:    ';
const PURGED_USERS = 'کاربران حذف‌شده:     ';
const SEED_TITLE = 'خلاصه seeding فارسی:';
const CREATED_STORES = 'فروشگاه‌های ایجادشده: ';
const CREATED_PRODS = 'محصولات ایجادشده:    ';
const IMAGES_LINE = 'تصاویر نوشته‌شده:     ';
const SKIPPED_LINE = 'فروشگاه‌های ردشده:    ';
const EMAIL_LINE = 'ایمیل دمو:           *';
const PASS_LINE = 'رمز عبور:            ';
const TOTAL_LINE = 'مجموع فعلی: ';
const ALL_PRESENT = 'همه از قبل موجود بودند';
const DASH_NONE = '—';
const PURGE_MARKER = "'purge'";


// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function collectStatus(db) {
  const users = seededUserIds(db).length;
  const vendors = seededVendorRows(db);
  const products = vendors.length
    ? db.prepare('SELECT COUNT(*) AS c FROM products WHERE vendor_id IN (' + vendors.map(() => '?').join(',') + ')')
        .get(...vendors.map((v) => v.id)).c
    : 0;
  return { users, vendors: vendors.length, products, names: vendors.map((v) => v.business_name) };
}

function printResult(mode, r, db) {
  const line = '-'.repeat(60);
  console.log(line);
  if (mode === 'status') {
    console.log(STATUS_LABEL);
    console.log('  ' + USERS_LABEL + r.users);
    console.log('  ' + STORES_LABEL + r.vendors);
    console.log('  ' + PRODS_LABEL + r.products);
    if (r.names.length) console.log('  ' + STORES_LABEL + r.names.join(SEP_COMMA));
    console.log(line);
    return;
  }
  if (mode === 'purge') {
    console.log(PURGE_TITLE);
    console.log('  ' + PURGED_STORES + r.vendors);
    console.log('  ' + PURGED_PRODS + r.products);
    console.log('  ' + PURGED_USERS + r.users);
    console.log(line);
    return;
  }
  console.log(SEED_TITLE);
  console.log('  ' + CREATED_STORES + r.storesCreated);
  console.log('  ' + CREATED_PRODS + r.productsCreated);
  console.log('  ' + IMAGES_LINE + (r.imagesWritten.join(SEP_COMMA) || ALL_PRESENT));
  console.log('  ' + SKIPPED_LINE + (r.skipped.join(SEP_COMMA) || DASH_NONE));
  console.log('  ' + EMAIL_LINE + SEED_DOMAIN);
  console.log('  ' + PASS_LINE + SEED_PASSWORD);
  const after = collectStatus(db);
  console.log('  ' + TOTAL_LINE + after.vendors + ' / ' + after.products);
  console.log(line);
}

function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--purge') ? 'purge' : args.includes('--status') ? 'status' : 'seed';
  const countIdx = args.indexOf('--count');
  const count = countIdx !== -1 && Number(args[countIdx + 1]) > 0
    ? Math.min(50, Number(args[countIdx + 1]))
    : DEFAULT_STORE_COUNT;

  // Deterministic run for a given count.
  seedState = count;

  ensureImageDir();
  const db = connect();
  try {
    if (mode === 'status') {
      printResult(mode, collectStatus(db), db);
      return;
    }
    if (mode === 'purge') {
      const run = db.transaction(() => purgeSeeded(db));
      printResult(mode, run(), db);
      return;
    }
    const run = db.transaction(() => seed(db, count));
    printResult(mode, run(), db);
  } finally {
    db.close();
  }
}

main();
