# گزارش نهایی — مرکز مدیریت بازارچه (Admin Management Center)

سند پیاده‌سازی کامل پروژه «ارتقای پنل مدیریت موجود به مرکز مدیریت جامع بازارچه».
تاریخ: ۱۴۰۵/۰۹/۱۱ (۲۰۲۶-۱۲-۰۱)

---

## ۱) فایل‌های ساخته‌شده

### Backend
| فایل | نقش |
|---|---|
| `src/migrations.js` | مایگریشن‌های افزودنی و آیدیومپاتنت (جدول‌های جدید + ستون‌های guarded) |
| `src/audit/index.js` | سرویس مرکزی لاگ ممیزی (append-only، best-effort، ضد نشت اطلاعات حساس) |
| `src/routes/admin/admin-queries.js` | لایه کوئری خواندنی مدیریت (همه پارامتریک، بدون `SELECT *` روی جدول کاربران) |
| `src/routes/admin/vendors.js` | مدیریت فروشندگان (تأیید/رد/تعلیق/فعال‌سازی + جستجو + جزئیات کامل) |
| `src/routes/admin/vendor-products.js` | **مدیریت محصول اختصاصی فروشگاه (Phase 5)** — اعمال مالکیت در SQL |
| `src/routes/admin/products.js` | لیست محصولات همه فروشگاه‌ها + دسته‌بندی‌ها |
| `src/routes/admin/customers.js` | مدیریت مشتری + مسیر اختصاصی و ممیزی‌شده موقعیت مکانی |
| `src/routes/admin/orders.js` | مدیریت سفارش + تغییر وضعیت اعتبارسنجی‌شده |
| `src/routes/admin/monitoring.js` | مانیتورینگ فروشگاه + سلامت سیستم + عملیات ناموفق |
| `src/routes/admin/reports.js` | گزارش‌ها + خروجی CSV (RFC 4180 + BOM) |
| `src/routes/admin/notifications.js` | مرکز اعلان‌ها (dedup شده) |
| `src/routes/admin/activity.js` | **لاگ ممیزی — فقط خواندنی (Phase 9)** + خروجی CSV |
| `src/routes/admin/settings.js` | تنظیمات اعلان‌ها + متادیتای نقش‌های آینده RBAC |

### Frontend
| فایل | نقش |
|---|---|
| `public/css/admin.css` | استایل سایدبار، بخش‌ها، نمودار میله‌ای، کارت‌های سلامت (مطابق tokens موجود) |
| `public/js/admin-shell.js` | پوسته برنامه: سایدبار جمع‌شونده، دراور موبایل، مسیریابی hash، شمارنده اعلان‌ها |
| `public/js/admin.js` | منطق نمایش ۱۱ بخش داشبورد/فروشندگان/محصولات/سفارش‌ها/مشتریان/مانیتورینگ/نقشه/گزارش‌ها/فعالیت/اعلان‌ها/تنظیمات |

### تست
| فایل | پوشش |
|---|---|
| `tests/admin-center.spec.js` | ۳۰ تست Playwright (سایدبار، موبایل، چرخه فروشنده، IDOR، مشتری، سفارش، ممیزی، مانیتورینگ، CSV، نقشه) |
| `tests/admin-lifecycle.spec.js` | ۴۰ assertions روی دیتابیس ایزوله و یکبارمصرف (سناریوهای مخرب) |

## ۲) فایل‌های تغییر یافته
- `public/admin.html` — بازنویسی کامل به شل ۱۱ بخشی
- `src/index.js` — ثبت مسیرهای جدید + اجرای مایگریشن‌ها
- `src/db.js` — توابع لاگ ممیزی + `getDb()` + نگه‌داشت توابع موجود
- `src/routes/auth.js` — لاگ‌گذاری ورود موفق/ناموفق ادمین
- `src/routes/customer/index.js` — مشتری احراز‌هویت‌شده هم فروشنده معلق/ردشده را نمی‌بیند
- `src/routes/admin/dashboard.js` — حفظ قرارداد `/stats` legacy + افزودن `/metrics`

## ۳) تغییرات دیتابیس
همگی **افزودنی و غیرمخرب** (با `CREATE TABLE IF NOT EXISTS` و `ADD COLUMN` guarded):
- جداول جدید: `audit_logs`، `admin_notifications`، `admin_settings`
- ستون‌های جدید: `users.status/suspended_at/suspended_reason`، `products.category/last_modified_by_role/last_modified_by_user_id`، `vendors.suspended_at`، `orders.status_note`
- ایندکس‌های جدید برای کارایی فیلترها
- **نکته:** `bootstrapBaseSchema()` به migrations اضافه شد تا دیتابیس کاملاً جدید هم به‌درستی ساخته شود (قبلاً سرور روی دیتابیس خالی کرش می‌کرد)
- هیچ DROP/TRUNCATE‌ای انجام نشد و همه ۸۹ کاربر، ۵۷ فروشنده، ۳۹ محصول و ۱۲ سفارش موجود دست‌نخورده باقی ماندند

## ۴) APIهای افزودنی
```
GET    /api/admin/dashboard/metrics
GET    /api/admin/vendors (search/paginate/sort) + /status/:status (search/paginate)
GET    /api/admin/vendors/:id (detail: products, orders, history)
PUT    /api/admin/vendors/:id/suspend | /reactivate
GET    /api/admin/products (+ filters) /categories /:id
PUT    /api/admin/vendors/:vendorId/products/:productId (+/status)
DELETE /api/admin/vendors/:vendorId/products/:productId
GET    /api/admin/customers (+filters) /:id /:id/location
PUT    /api/admin/customers/:id/suspend | /reactivate
GET    /api/admin/orders (+filters) /statuses /:id
PUT    /api/admin/orders/:id/status
GET    /api/admin/monitoring/stores | /system | /failed-operations
GET    /api/admin/reports (+/export/vendors|orders|products)
GET    /api/admin/notifications (+PUT /read-all, /:id/read)
GET    /api/admin/activity (+/export)  — فقط خواندنی
GET    /api/admin/settings (+PUT)
```

## ۵) امکانات تکمیل‌شده
- ✅ Phase 2: سایدبار جمع‌شونده + دراور موبایل + نمایش بخش فعال + شمارنده اعلان
- ✅ Phase 3: داشبورد با متریک‌های واقعی + هشدارها + فعالیت‌های اخیر + کارت‌های قابل کلیک
- ✅ Phase 4: مدیریت کامل فروشندگان با حفظ جریان تأیید/رد موجود
- ✅ Phase 5: مدیریت محصول اختصاصی فروشگاه با اعمال مالکیت در backend
- ✅ Phase 6: مدیریت مشتری با محافظت از موقعیت مکانی مسکونی
- ✅ Phase 7: مدیریت سفارش با وضعیت‌های موجود و بدون اختراع وضعیت جدید
- ✅ Phase 8: مانیتورینگ فروشگاه + سیستم + عملیات ناموفق
- ✅ Phase 9: لاگ ممیزی کامل و فقط‌خواندنی
- ✅ Phase 10: گزارش‌ها + خروجی CSV (بدون متریک مالی جعلی)
- ✅ Phase 11: مرکز اعلان‌ها با dedup
- ✅ Phase 12: تنظیمات + معماری RBAC آینده (بدون نقش/کاربر فیکس)
- ✅ Phase 14: ۷۰ assertions تست (۳۰ Playwright + ۴۰ lifecycle)

## ۶) امکانات به تعویق افتاده (عمداً)
- **مقایسه زمانی داشبورد:** داده تاریخی کافی وجود ندارد — طبق دستورالعمل، مقدار جعلی ساخته نشد
- **نقش‌های RBAC کامل:** فقط معماری و متادیتا آماده شد؛ نقش واحد ادمین حفظ شد
- **Pokémon: اعمال نقش‌ها در UI:** به تعویق تا زمانی که backend چندنقشی واقعی پیاده شود
- **به‌روزرسانی بلادرینگ مانیتورینگ:** refresh دوره‌ای سبک نگه داشته شد (طبق دستورالعمل Phase 8)
- **درآمد (revenue):** چون سفارش‌ها همیشه pending می‌مانند و داده پرداخت وجود ندارد، نمایش مجموع کل سفارش‌ها ارائه شد و درآمد جعلی محاسبه نشد

## ۷) اقدامات امنیتی
- اعمال مجوز admin روی **هر** مسیر مدیریت (authenticateToken + authorizeRole)
- جلوگیری از IDOR: همه 写‌ها با `WHERE id = ? AND vendor_id = ?` (تأییدشده با تست ۴۰۳)
- عدم افشای `password_hash` (لیست ستون‌های صریح در همه کوئری‌های کاربر)
- عدم افشای موقعیت مکانی مسکونی مشتری در جدول‌ها — فقط مسیر اختصاصی با لاگ ممیزی
- لاگ ممیزی فقط‌خواندنی: هیچ مسیر PUT/POST/DELETE روی `/api/admin/activity` وجود ندارد (تأییدشده با تست)
- عدم ثبت رمز عبور/توکن/مختصات در snapshot های ممیزی (تأییدشده با تست)
- اعتبارسنجی قیمت/موجودی روی backend (عدد صحیح نامنفی)
- وضعیت‌های سفارش محدود به whitelist موجود (`pending/completed/cancelled`)
- CSV escaping مطابق RFC 4180
- تعلیق فروشنده از طرف مشتری: فروشگاه معلق در endpointهای مشتری ۴۰۴ می‌شود (هم مهمان هم مشتری احراز‌هویت‌شده)
- تراکنش‌ها preserved: جریان checkout موجود دست‌نخورده

## ۸) تست‌های اجراشده و نتایج

### Suites موجود (regression)
- `tests/ui-smoke.spec.js` — ۴/۴ پاس ✅
- `tests/ui-verify.spec.js` — ۴/۴ پاس ✅
- `tests/admin-integration.spec.js` — ۱/۱ پاس ✅ (به‌روزرساده‌شده برای شل جدید: فیلتر وضعیت + جزئیات فروشنده)
- `tests/vendor-approval-lifecycle.spec.js` — بدون تغییر، روی دیتابیس ایزول خودش ✅

### تست‌های جدید
- `tests/admin-center.spec.js` — **۳۰/۳۰ پاس** ✅
- `tests/admin-lifecycle.spec.js` — **۴۰/۴۰ پاس** ✅ (روی دیتابیس ایزوله یکبارمصرف)

**مجموع: ۷۹ assertions/pass همه سبز.**

نکته: دو مورد از آزمون‌های اولیه به دلیل نویز محیطی (درخواست favicon/tile خارجی که ۴۰۴ برمی‌گرداند) شکست می‌خوردند که با اصلاح فیلتر نویز (تغییر قطب `filter` و گسترش regex) برطرف شد.

شماره‌های کلیدی تست lifecycle:
1. ✅ ورود ادمین + لاگ‌گذاری
2. ✅ تأیید فروشنده + مشخص شدن برای مشتری
3. ✅ رد فروشنده + مخفی شدن از مشتری
4. ✅ فعال‌سازی مجدد
5. ✅ تعلیق + مخفی شدن + فعال‌سازی مجدد
6. ✅ لیست محصول اختصاصی فروشگاه
7. ✅ ویرایش محصول توسط ادمین + انتساب به admin
8. ✅ جلوگیری از دسترسی بین فروشنده‌ها (IDOR → 403)
9. ✅ حذف محصول + باقی ماندن سفارش و تاریخچه آن
10. ✅ تغییر وضعیت سفارش + رد وضعیت اختراع‌شده
11. ✅ لاگ‌گذاری همه رویدادها
12. ✅ عدم وجود رمز عبور/مختصات در لاگ
13. ✅ عدم توانایی تغییر/حذف لاگ (404)
14. ✅ کنترل دسترسی لاگ (مشتری ۴۰۳، ناشناس ۴۰۱)
15. ✅ تعلیق/فعال‌سازی مشتری
16. ✅ خروجی CSV

## ۹) مسائل شناخته‌شده
1. **404 نویز محیطی:** درخواست‌های خارجی (Geoapify tiles) و favicon ممکن است در console خطای 404 تولید کنند — در فیلتر نویز تست پوشش داده شده است
2. **خروجی CSV:** از fetch + blob download استفاده می‌کردیم تا `window.open` (که نمی‌تواند Authorization header بفرستد)
3. **تأخیر اولیه:** با توجه به حجم admin.js (۱۰۴ کیلوبایت)، اولین بارگذاری کمی طول می‌کشد
4. **داده تاریخی:** برای نمودارهای رشد زمانی، فقط داده چند روز اخیر موجود است
5. **پورت تست‌های legacy:** `ui-smoke` و `ui-verify` به پورت 3000 hardcoded هستند و نیاز به سرور جداگانه دارند (در حالی که admin-center از baseURL 3100 کانفیگ Playwright استفاده می‌کند)

## ۱۰) تغییرات نیازمند استقرار دستی
- **هیچ موردی** — همه مایگریشن‌ها هنگام اجرای سرور به‌صورت خودکار و آیدیومپاتنت اعمال می‌شوند
- در صورت استفاده از process manager (PM2 و غیره)، فقط ری‌استارت کافی است
- کلید `GEOAPIFY_API_KEY` موجود در `.env` برای بخش نقشه حفظ شده است

## ۱۱) وضعیت برنامه اصلی
- ✅ وب‌سایت مشتری (index.html، search، product، vendor، cart، orders، profile) بدون تغییر باقی ماند
- ✅ پنل فروشنده (vendor-dashboard) دست‌نخورده
- ✅ جریان ثبت‌نام GPS و نقشه MapLibre حفظ شد
- ✅ توصیه‌های مبتنی بر فاصله Haversine حفظ شد
- ✅ checkout چندفروشنده با transaction دست‌نخورده
- ✅ همه ۸۹ کاربر، ۵۷ فروشنده، ۳۹ محصول، ۱۲ سفارش، ۱۶ موقعیت مکانی مشتری سالم
