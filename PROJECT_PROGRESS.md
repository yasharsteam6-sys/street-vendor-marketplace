# Street Vendor Marketplace - Project Progress

## Project Overview
A multi-vendor marketplace platform for local street vendors and customers, similar to Snap but focused on street vendors and their physical locations.

## Architecture
- **Type**: Centralized Multi-Vendor Marketplace
- **All vendors share one backend, one database, but have independent accounts, products, inventory, and orders**
- **Database**: SQLite (file-based, no separate server needed)
- **Mapping**: MapLibre GL JS + Geoapify Maps API (`GEOAPIFY_API_KEY` required, provider swappable)
- **Key Pattern**: Checkout → Multiple Orders (one per vendor)

## Technology Stack
- **Runtime**: Node.js v24.20.0
- **Framework**: Express.js
- **Database**: better-sqlite3 (SQLite)
- **Authentication**: bcryptjs + JWT
- **Mapping**: MapLibre GL JS + Geoapify Maps API (provider swappable)
- **Frontend**: Vanilla JS + Vazirmatn Persian font
- **Language**: Persian (fa) with RTL direction
- **Other**: dotenv, cors, helmet, morgan

## Phase 1: Foundation ✅ COMPLETED
- [x] Project structure setup
- [x] Database design and migration (SQLite schema created)
- [x] User authentication system (bcryptjs + JWT)
- [x] Role system (Customer, Vendor, Admin)
- [x] Multi-vendor architecture foundation
- [x] Role-based access control middleware
- [x] Auth routes (register, login, vendor registration)

## Phase 2: Vendor & Admin ✅ COMPLETED
- [x] Vendor registration flow (with GPS location & admin approval)
- [x] Admin vendor approval system
- [x] Admin panel (stats, vendor management)
- [x] Vendor product management (CRUD)
- [x] Vendor inventory management
- [x] Vendor location management (GPS + manual map selection)

## Phase 3: GPS & Map ✅ COMPLETED (Final verification: 2026-11-28)
- [x] Geolocation API integration
- [x] Map display with MapLibre GL JS + Geoapify
- [x] Manual location selection/editing on map
- [x] Vendor location display on map (vendor page, product page, vendor dashboard)
- [x] MapLibre/Geoapify migration with swappable tile provider and server-side API key
- [x] Final browser test: real Geoapify tiles, street detail, click selection, GPS, persistence, console/network clean (8/8 passed)

## Phase 4: Customer Website ✅ COMPLETED
- [x] Customer registration/login
- [x] Product search & browsing
- [x] Vendor search & browsing
- [x] Vendor detail pages with map
- [x] Product pages with add to cart
- [x] Multi-vendor shopping cart
- [x] Order history page
- [x] User profile page

## Phase 5: Multi-Vendor Checkout ✅ COMPLETED
- [x] Checkout implementation with database transactions
- [x] Order splitting per vendor (Checkout → Orders per vendor)
- [x] Independent Order creation per vendor
- [x] OrderItem management with snapshots (product name/price at time of order)
- [x] Inventory management with transactions
- [x] Overselling prevention (validates inventory before checkout)

## Phase 6: Persian/RTL Localization ✅ COMPLETED
- [x] All HTML pages converted to Persian (lang="fa", dir="rtl")
- [x] Vazirmatn Persian font integrated via Google Fonts
- [x] All UI text translated to Persian
- [x] CSS updated for RTL support (toast positioning, dropdowns, tables, forms)
- [x] Price formatting using Persian numerals and IRR currency
- [x] Date formatting using Persian calendar
- [x] Input fields with proper direction (LTR for email/phone/number, RTL for text)
- [x] Toast notifications RTL positioned
- [x] Dropdown menus RTL aligned
- [x] Status badges with Persian text

## Frontend Pages Created (All Persian/RTL)
- `index.html` - صفحه اصلی با فروشندگان/محصولات پیشنهادی و نقشه
- `login.html` - ورود کاربران
- `register.html` - ثبت‌نام مشتری
- `vendor-register.html` - ثبت‌نام فروشنده با GPS/نقشه
- `vendor-dashboard.html` - داشبورد فروشنده (نمای کلی، محصولات، سفارش‌ها، موقعیت)
- `admin.html` - پنل مدیریت (آمار، تأیید/رد فروشندگان)
- `product.html` - صفحه جزئیات محصول
- `vendor.html` - صفحه فروشنده با محصولات
- `cart.html` - سبد خرید چندفروشندگی
- `orders.html` - تاریخچه سفارشات مشتری
- `profile.html` - پروفایل کاربری

## API Endpoints (All Working)
### Auth
- `POST /api/auth/register` - ثبت‌نام مشتری
- `POST /api/auth/vendor/register` - ثبت‌نام فروشنده
- `POST /api/auth/login` - ورود
- `GET /api/auth/me` - پروفایل کاربر جاری

### Customer
- `GET /api/customer/products` - لیست محصولات
- `GET /api/customer/vendors/:id` - جزئیات فروشنده
- `POST /api/customer/checkout` - ایجاد Checkout ساده
- `GET /api/customer/checkout` - لیست Checkoutها
- `GET /api/customer/orders` - سفارشات کامل با جزئیات

### Vendor
- `GET /api/vendor/products` - محصولات فروشنده
- `POST /api/vendor/products` - افزودن محصول
- `PUT /api/vendor/products/:id` - ویرایش محصول
- `PUT /api/vendor/products/:id/status` - تغییر وضعیت محصول
- `GET /api/vendor/location` - دریافت موقعیت
- `PUT /api/vendor/location` - بروزرسانی موقعیت

### Multi-Vendor Checkout
- `POST /api/checkout` - Checkout چندفروشنده با Transaction

### Map
- `GET /api/map/config` - تنظیمات نقشه (style URL و Attribution) برای مرورگر

### Admin
- `GET /api/admin/dashboard/stats` - آمار داشبورد
- `GET /api/admin/vendors` - همه فروشندگان
- `GET /api/admin/vendors/status/:status` - فروشندگان بر اساس وضعیت
- `PUT /api/admin/vendors/:id/approve` - تأیید فروشنده
- `PUT /api/admin/vendors/:id/reject` - رد فروشنده
- `GET /api/admin/vendors/:id` - جزئیات فروشنده

## Database Models
- **User**: id, name, email, password_hash, role, created_at
- **Vendor**: id, user_id, business_name, description, phone, latitude, longitude, address, approval_status, created_at, updated_at
- **Product**: id, vendor_id, name, description, price, image, quantity, is_active, created_at, updated_at
- **Checkout**: id, customer_id, total_amount, status, created_at
- **Order**: id, checkout_id, customer_id, vendor_id, total_amount, status, created_at, updated_at
- **OrderItem**: id, order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, subtotal
- **VendorHistory**: id, vendor_id, action, description, created_at

## Acceptance Criteria Status
1. ✅ فروشنده جدید می‌تواند ثبت‌نام کند
2. ✅ ادمین می‌تواند ثبت‌نام فروشنده را تأیید کند
3. ✅ فروشنده می‌تواند موقعیت GPS واقعی ثبت کند
4. ✅ موقعیت فروشنده روی نقشه نمایش داده می‌شود
5. ✅ فروشنده می‌تواند محصولات خود را ثبت و مدیریت کند
6. ✅ مشتری می‌تواند فروشندگان و محصولات را پیدا کند
7. ✅ مشتری می‌تواند از حداقل ۲ فروشنده مختلف به سبد اضافه کند
8. ✅ مشتری می‌تواند همه محصولات را در یک Checkout ثبت کند
9. ✅ سیستم برای هر فروشنده یک Order مستقل ایجاد می‌کند
10. ✅ هر فروشنده فقط سفارش‌های خودش را می‌بیند
11. ✅ مشتری می‌تواند جزئیات کامل خرید و سفارش‌های تفکیک‌شده را ببیند
12. ✅ ادمین می‌تواند همه سفارش‌ها را ببیند
13. ✅ موجودی محصول بعد از سفارش به‌درستی تغییر می‌کند
14. ✅ فروش بیش از موجودی واقعی امکان‌پذیر نیست
15. ✅ اطلاعات سفارش بعد از تغییر قیمت/نام محصول تغییر نمی‌کند (snapshots)
16. ✅ عملکرد اصلی بدون داده‌های Mock کار می‌کند

## Phase 7: رفع اشکالات حیاتی و تست End-to-End ✅ COMPLETED

### اشکال ۱: عدم احراز هویت در مسیرهای محافظت‌شده (HTTP 403)
**علت**: همه routeها فقط `authorizeRole/authorizeVendor/authorizeCustomer` را استفاده می‌کردند بدون `authenticateToken`، بنابراین `req.user` هرگز مقداردهی نمی‌شد و هر درخواست احراز‌هویت‌شده 403 برمی‌گرداند.
**راه‌حل**: `authenticateToken` به همه مسیرهای محافظت‌شده اضافه شد:
- `src/routes/admin/dashboard.js` و `src/routes/admin/vendors.js`
- `src/routes/customer/index.js` و `src/routes/customer/orders.js`
- `src/routes/vendor/index.js`
- `src/routes/checkout.js`

### اشکال ۲: فروشنده قبل از تأیید ادمین می‌توانست محصول ثبت کند
**راه‌حل**: middleware جدید `authorizeApprovedVendor` در `src/middleware/auth.js` اضافه شد که `approval_status` را بررسی می‌کند. مسیرهای `/api/vendor/*` حالا نیاز به تأیید ادمین دارند.

### اشکال ۳: شکست Transaction در Checkout چندفروشنده
**علت**: تابع `transaction` در `src/db.js` نتیجه `db.transaction(fn)()` را برمی‌گرداند (اجرا شده) به‌ جای خود تابع قابل‌اجرا. سپس `checkout.js` آن را `()()` صدا می‌زد.
**راه‌حل**: `transaction` حالا `db.transaction(fn)` را برمی‌گرداند و `checkout.js` از الگوی صحیح `const runTxn = db.transaction(fn); runTxn()` استفاده می‌کند.

### نتایج تست End-to-End (همگی اجرا شدند)
 ### جریان ثبت‌نام فروشنده:
1. ✅ ورود ادمین → دریافت JWT
2. ✅ ثبت‌نام فروشنده → وضعیت `pending`
3. ✅ فروشنده قبل از تأیید 403 می‌گیرد («Vendor not approved by admin yet»)
4. ✅ تأیید فروشنده توسط ادمین → وضعیت `approved`
5. ✅ افزودن محصول بعد از تأیید
6. ✅ ثبت موقعیت GPS (lat 35.7219, lng 51.3347)

 ### جریان خرید چندفروشنده (سبد از ۲ فروشنده):
7. ✅ یک Checkout → **۲ سفارش مستقل** (یکی برای هر فروشنده)
8. ✅ محاسبه صحیح مبلغ: ۲×۳۰۰۰۰ + ۴×۲۰۰۰۰ = ۱۴۰۰۰۰
9. ✅ کاهش موجودی: سیب ۲۰→۱۸، هویج ۱۵→۱۱
10. ✅ جلوگیری از فروش بیش از موجودی (درخواست ۱۰۰ با ۷ موجود → 400)
11. ✅ یکپارچگی snapshot: بعد از تغییر محصول، مقادیر سفارش (نام/قیمت/تعداد) دست‌نخورده باقی ماند
12. ✅ مشتری جزئیات کامل checkout + سفارش‌های تفکیک‌شده را می‌بیند

## Known Issues
- رندر WebGL برداری در محیط تست (headless Chrome) سیاه بود؛ به همین دلیل  تنظیم شده است. کاشی‌های رستر با محتوای کامل بارگذاری می‌شوند و در مرورگر معمولی هر دو حالت کار می‌کنند.
- صفحات vendor-products.html، vendor-orders.html، vendor-location.html هنوز پیاده‌سازی نشده‌اند (مرتبط با vendor-dashboard.html)
- تغییر رمز عبور در پروفایل هنوز پیاده‌سازی نشده
- `totalRevenue` داشبورد فقط سفارش‌های `completed` را جمع می‌زند (سفارشها در حالت پیش‌فرض `pending` می‌مانند)

## Next Steps
1. پیاده‌سازی صفحات باقی‌مانده فروشنده
2. تغییر رمز عبور در پروفایل
3. مستندسازی نهایی