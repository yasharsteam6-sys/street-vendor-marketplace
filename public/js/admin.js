/* Admin management center — section views.
 *
 * All data comes from the real backend; nothing is fabricated. Every
 * sensitive action goes through UI.confirmAction and the backend audit-logs it.
 */
(function () {
    'use strict';

    const STATUS_TEXT = { pending: 'در انتظار', approved: 'تأیید شده', rejected: 'رد شده', suspended: 'تعلیق شده' };
    const STATUS_CLASS = { pending: 'badge-warning', approved: 'badge-success', rejected: 'badge-danger', suspended: 'badge-danger' };
    const ORDER_TEXT = { pending: 'در انتظار', completed: 'تکمیل شده', cancelled: 'لغو شده' };
    const ORDER_CLASS = { pending: 'badge-warning', completed: 'badge-success', cancelled: 'badge-danger' };

    const PER_PAGE = 12;

    function badge(status, map, cls) {
        return '<span class="badge ' + (cls[status] || 'badge-neutral') + '">' +
            '<span class="dot"></span>' + (map[status] || status) + '</span>';
    }
    function vendorBadge(s) { return badge(s, STATUS_TEXT, STATUS_CLASS); }
    function orderBadge(s) { return badge(s, ORDER_TEXT, ORDER_CLASS); }

    function emptyRow(cols, text) {
        return '<tr><td colspan="' + cols + '"><div class="table-empty">' +
            Icon.icon('users', { size: 26 }) +
            '<p style="margin-top:10px">' + text + '</p></div></td></tr>';
    }

    function rowLoading(cols) { return emptyRow(cols, 'در حال بارگذاری...'); }

    function esc(value) { return UI.escapeHtml(value === null || value === undefined ? '' : value); }
    function num(value) { return UI.toFa(value === null || value === undefined ? '—' : value); }
    function price(value) { return value === null || value === undefined ? '—' : UI.formatPrice(value); }
    function date(value) { return value ? UI.formatDate(value) : '—'; }
    function datetime(value) {
        if (!value) return '—';
        const d = new Date(String(value).includes('T') ? value : value.replace(' ', 'T'));
        if (isNaN(d)) return esc(value);
        return UI.toFa(d.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }));
    }

    /* Filter bar builder: { group, type, key, label, options:[{value,label}], placeholder } */
    function filterBar(groups, onBind) {
        return groups.map((g) => {
            if (g.type === 'search') {
                return '<div class="form-group search-box"><label for="' + g.key + '">' + g.label + '</label>' +
                    '<input class="form-control" id="' + g.key + '" type="search" placeholder="' + (g.placeholder || 'جستجو...') + '"></div>';
            }
            if (g.type === 'button') {
                return '<div class="form-group"><label>&nbsp;</label><button class="btn ' + (g.btnClass || 'btn-primary') + '" id="' + g.key + '" type="button">' + g.label + '</button></div>';
            }
            if (g.type === 'date') {
                return '<div class="form-group"><label for="' + g.key + '">' + g.label + '</label>' +
                    '<input class="form-control" id="' + g.key + '" type="date"></div>';
            }
            const opts = (g.options || []).map((o) =>
                '<option value="' + esc(o.value) + '"' + (o.selected ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('');
            return '<div class="form-group"><label for="' + g.key + '">' + g.label + '</label>' +
                '<select class="form-control select-control" id="' + g.key + '">' + opts + '</select></div>';
        }).join('');
    }

    /* Pagination renderer */
    function renderPagination(root, page, limit, total, onGo) {
        const el = document.getElementById(root);
        if (!el) return;
        const pages = Math.max(1, Math.ceil(total / limit));
        const clamped = Math.min(page, pages);
        if (total <= 0) { el.innerHTML = ''; return; }
        const from = (clamped - 1) * limit + 1;
        const to = Math.min(total, clamped * limit);
        el.innerHTML = '<span class="pg-info">' + UI.toFa(from) + '–' + UI.toFa(to) + ' از ' + UI.toFa(total) + '</span>' +
            (clamped > 1 ? '<button class="btn btn-sm btn-secondary" data-pg="' + (clamped - 1) + '">قبلی</button>' : '') +
            '<span class="pg-current">' + UI.toFa(clamped) + ' / ' + UI.toFa(pages) + '</span>' +
            (clamped < pages ? '<button class="btn btn-sm btn-secondary" data-pg="' + (clamped + 1) + '">بعدی</button>' : '');
        el.querySelectorAll('[data-pg]').forEach((b) =>
            b.addEventListener('click', () => onGo(Number(b.dataset.pg))));
    }

    /* Shared filter state per section */
    const filters = {
        vendors: { status: 'pending', search: '', page: 1 },
        products: { vendorId: '', search: '', category: '', availability: '', page: 1 },
        orders: { status: '', orderId: '', search: '', from: '', to: '', page: 1 },
        customers: { status: '', search: '', page: 1 },
        activity: { action: '', entityType: '', success: '', page: 1 },
        storeMonitor: { flag: '', search: '' },
        reports: { from: '', to: '' }
    };

    /* ============================================================
       DASHBOARD
       ============================================================ */
    async function loadDashboard() {
        try {
            const res = await api.request('/admin/dashboard/metrics');
            if (!res.success) throw new Error('metrics');
            renderDashboard(res.metrics);
        } catch (err) {
            console.error('Dashboard load failed', err);
            UI.showToast('بارگذاری داشبورد ناموفق بود', 'error');
        }
    }

    function statCard(id, value, label, icon, tone, section) {
        return '<button class="stat-card ' + (tone || '') + ' is-clickable" type="button" data-goto="' + section + '">' +
            '<span class="stat-icon">' + Icon.icon(icon, { size: 18 }) + '</span>' +
            '<h3 id="' + id + '">' + value + '</h3><p>' + label + '</p></button>';
    }

    function renderDashboard(m) {
        const root = document.getElementById('dashboard-stats');
        root.innerHTML =
            statCard('st-approved', UI.toFa(m.vendors.approved), 'فروشندگان تأیید شده', 'store', 'stat-success', 'vendors') +
            statCard('st-pending', UI.toFa(m.vendors.pending), 'درخواست‌های در انتظار', 'clock', 'stat-warning', 'vendors') +
            statCard('st-suspended', UI.toFa(m.vendors.suspended), 'فروشندگان تعلیق شده', 'slash', '', 'vendors') +
            statCard('st-products', UI.toFa(m.products.total), 'کل محصولات', 'package', 'stat-info', 'products') +
            statCard('st-outofstock', UI.toFa(m.products.outOfStock), 'محصولات ناموجود', 'alertTriangle', 'stat-warning', 'products') +
            statCard('st-customers', UI.toFa(m.customers.total), 'مشتریان', 'users', '', 'customers') +
            statCard('st-orders', UI.toFa(m.orders.total), 'کل سفارش‌ها', 'clipboardList', 'stat-info', 'orders') +
            statCard('st-active-products', UI.toFa(m.products.active), 'محصولات فعال', 'checkCircle', 'stat-success', 'products');

        root.querySelectorAll('[data-goto]').forEach((card) =>
            card.addEventListener('click', () => AdminShell.openSection(card.dataset.goto)));

        // Alerts
        const alertsRoot = document.getElementById('dashboard-alerts');
        const alerts = [];
        if (m.vendors.pending > 0) {
            alerts.push('<div class="admin-alert alert-warning"><span>' + Icon.icon('clock', { size: 18 }) + '</span><div>' +
                '<div class="alert-title">' + UI.toFa(m.vendors.pending) + ' درخواست فروشنده در انتظار بررسی</div>' +
                '<a href="#vendors" data-goto-link="vendors">مشاهده درخواست‌ها</a></div></div>');
        }
        for (const s of m.alerts.storesWithNoActiveProducts || []) {
            alerts.push('<div class="admin-alert alert-danger"><span>' + Icon.icon('alertTriangle', { size: 18 }) + '</span><div>' +
                '<div class="alert-title">فروشگاه بدون محصول فعال</div>' +
                '<span>' + esc(s.business_name) + '</span> — <a href="#vendors" data-goto-vendor="' + s.id + '">مشاهده فروشگاه</a></div></div>');
        }
        alertsRoot.innerHTML = alerts.length ? alerts.join('') :
            '<div class="admin-alert alert-info"><span>' + Icon.icon('checkCircle', { size: 18 }) + '</span><div>' +
            '<div class="alert-title">هشداری وجود ندارد</div>وضعیت فروشگاه‌ها عادی است.</div></div>';
        alertsRoot.querySelectorAll('[data-goto-link]').forEach((a) =>
            a.addEventListener('click', (e) => { e.preventDefault(); AdminShell.openSection(a.dataset.gotoLink); }));
        alertsRoot.querySelectorAll('[data-goto-vendor]').forEach((a) =>
            a.addEventListener('click', (e) => {
                e.preventDefault();
                openVendorDetail(Number(a.dataset.gotoVendor));
            }));

        // Orders by status
        const ordersRoot = document.getElementById('dashboard-orders');
        const entries = Object.entries(m.orders.byStatus || {});
        const maxCount = Math.max(1, ...entries.map((e) => e[1].count));
        ordersRoot.innerHTML = entries.length ? '<div class="admin-bars">' + entries.map(([status, info]) => {
            const pct = Math.round((info.count / maxCount) * 100);
            const cls = status === 'completed' ? 'bar-success' : status === 'cancelled' ? 'bar-danger' : 'bar-warning';
            return '<div class="admin-bar-row"><span>' + (ORDER_TEXT[status] || status) + '</span>' +
                '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + pct + '%"></div></div>' +
                '<span class="bar-value">' + UI.toFa(info.count) + '</span></div>';
        }).join('') + '</div>' : '<p class="page-subtitle">سفارشی وجود ندارد</p>';
        if (entries.length) {
            const totalAmt = entries.reduce((s, [, i]) => s + (i.total_amount || 0), 0);
            ordersRoot.innerHTML += '<p class="page-subtitle" style="margin-top:10px">مجموع کل: ' + price(totalAmt) + '</p>';
        }

        renderActivityList('dashboard-admin-activity', (m.recentAdminActivity || []).map((a) => ({
            title: esc(a.description || a.action),
            meta: (a.actor_name || a.actor_role || '—') + ' · ' + datetime(a.created_at),
            failed: a.success === 0,
            icon: a.success === 0 ? 'alertTriangle' : 'checkCircle'
        })), 'فعالیتی ثبت نشده است');

        renderActivityList('dashboard-vendor-activity', (m.recentVendorActivity || []).map((a) => ({
            title: esc(a.description || a.action),
            meta: esc(a.business_name || '—') + ' · ' + datetime(a.created_at),
            icon: 'store'
        })), 'فعالیتی ثبت نشده است');
    }

    function renderActivityList(root, items, emptyText) {
        const el = document.getElementById(root);
        if (!el) return;
        if (!items.length) {
            el.innerHTML = '<p class="page-subtitle">' + emptyText + '</p>';
            return;
        }
        el.innerHTML = '<ul class="activity-list">' + items.map((i) =>
            '<li class="activity-item"><span class="activity-dot' + (i.failed ? ' is-failure' : '') + '">' +
            Icon.icon(i.icon || 'checkCircle', { size: 16 }) + '</span>' +
            '<div class="activity-main"><div class="activity-title">' + i.title + '</div>' +
            '<div class="activity-meta">' + i.meta + '</div></div></li>').join('') + '</ul>';
    }

    /* ============================================================
       VENDORS
       ============================================================ */
    function initVendorFilters() {
        const root = document.getElementById('vendor-filters');
        root.innerHTML = filterBar([
            { type: 'select', key: 'v-status', label: 'وضعیت', options: [
                { value: 'pending', label: 'در انتظار تأیید', selected: true },
                { value: 'approved', label: 'تأیید شده' },
                { value: 'rejected', label: 'رد شده' },
                { value: 'suspended', label: 'تعلیق شده' }
            ] },
            { type: 'search', key: 'v-search', label: 'جستجو', placeholder: 'نام فروشگاه، صاحب، ایمیل یا تلفن' },
            { type: 'select', key: 'v-sort', label: 'مرتب‌سازی', options: [
                { value: 'newest', label: 'جدیدترین', selected: true },
                { value: 'oldest', label: 'قدیمی‌ترین' },
                { value: 'name', label: 'نام فروشگاه' },
                { value: 'products', label: 'بیشترین محصول' },
                { value: 'activity', label: 'آخرین فعالیت' }
            ] }
        ]);
        const statusSel = document.getElementById('v-status');
        const search = document.getElementById('v-search');
        const sort = document.getElementById('v-sort');
        statusSel.addEventListener('change', () => { filters.vendors.status = statusSel.value; filters.vendors.page = 1; loadVendors(); });
        let timer;
        search.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(() => { filters.vendors.search = search.value.trim(); filters.vendors.page = 1; loadVendors(); }, 350);
        });
        sort.addEventListener('change', () => { filters.vendors.sort = sort.value; loadVendors(); });
    }

    async function loadVendors() {
        const tbody = document.getElementById('vendors-table-body');
        tbody.innerHTML = rowLoading(8);
        try {
            const f = filters.vendors;
            const params = new URLSearchParams({ status: f.status, page: String(f.page), limit: String(PER_PAGE) });
            if (f.search) params.set('search', f.search);
            if (f.sort) params.set('sort', f.sort);
            const res = await api.request('/admin/vendors/status/' + f.status + '?' + params.toString());
            renderVendors(res.items || [], f.status);
            renderPagination('vendor-pagination', res.page, res.limit, res.total, (p) => { filters.vendors.page = p; loadVendors(); });
        } catch (err) {
            console.error('Vendors load failed', err);
            tbody.innerHTML = emptyRow(8, 'بارگذاری ناموفق بود');
        }
    }

    function renderVendors(vendors) {
        const tbody = document.getElementById('vendors-table-body');
        if (!vendors.length) { tbody.innerHTML = emptyRow(8, 'فروشنده‌ای در این وضعیت وجود ندارد'); return; }
        tbody.innerHTML = vendors.map((v) => '<tr>' +
            '<td><div class="cell-vendor"><span class="vendor-thumb">' + Icon.icon('store', { size: 18 }) + '</span>' +
                '<span class="cell-vendor-info"><strong>' + esc(v.business_name) + '</strong></span></div></td>' +
            '<td>' + esc(v.owner_name) + '</td>' +
            '<td class="col-num" dir="ltr">' + esc(v.owner_email) + '</td>' +
            '<td class="col-num" dir="ltr">' + esc(v.phone || '—') + '</td>' +
            '<td>' + vendorBadge(v.approval_status) + '</td>' +
            '<td class="col-num">' + UI.toFa(v.product_count || 0) + '</td>' +
            '<td>' + datetime(v.last_activity_at) + '</td>' +
            '<td><div class="cell-actions">' + vendorActions(v) + '</div></td>' +
        '</tr>').join('');
    }

    function vendorActions(v) {
        const out = ['<button class="btn btn-sm btn-secondary" data-vview="' + v.id + '">' + Icon.icon('eye', { size: 15 }) + ' مشاهده</button>'];
        if (v.approval_status === 'pending') {
            out.push('<button class="btn btn-sm btn-success" data-approve="' + v.id + '">' + Icon.icon('check', { size: 15 }) + ' تأیید</button>');
            out.push('<button class="btn btn-sm btn-danger" data-reject="' + v.id + '">' + Icon.icon('x', { size: 15 }) + ' رد</button>');
        }
        if (v.approval_status === 'rejected') {
            out.push('<button class="btn btn-sm btn-success" data-approve="' + v.id + '">' + Icon.icon('check', { size: 15 }) + ' تأیید</button>');
        }
        if (v.approval_status === 'approved') {
            out.push('<button class="btn btn-sm btn-danger" data-suspend="' + v.id + '">' + Icon.icon('slash', { size: 15 }) + ' تعلیق</button>');
        }
        if (v.approval_status === 'suspended') {
            out.push('<button class="btn btn-sm btn-success" data-reactivate="' + v.id + '">' + Icon.icon('refresh', { size: 15 }) + ' فعال‌سازی</button>');
        }
        return out.join('');
    }

    /* ============================================================
       VENDOR DETAIL (with Products tab — Phase 5)
       ============================================================ */
    let locationMap = null;

    function parseLatLng(vendor) {
        const rawLat = vendor && vendor.latitude;
        const rawLng = vendor && vendor.longitude;
        const missing = rawLat === null || rawLat === undefined || rawLat === '' ||
            rawLng === null || rawLng === undefined || rawLng === '';
        if (missing) return null;
        const lat = Number(rawLat);
        const lng = Number(rawLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
            lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return { invalid: true, rawLat, rawLng };
        }
        return { lat, lng };
    }

    function closeLocationMap() {
        if (locationMap) { locationMap.remove(); locationMap = null; }
    }

    async function openVendorDetail(vendorId) {
        AdminShell.setActiveSection('vendor-detail');
        document.getElementById('admin-page-title').textContent = 'جزئیات فروشنده';
        document.getElementById('admin-page-sub').textContent = 'اطلاعات کسب‌وکار، محصولات، سفارش‌ها و فعالیت‌ها';
        const root = document.getElementById('vendor-detail-root');
        root.innerHTML = '<div class="panel"><div class="card-body"><p>در حال بارگذاری...</p></div></div>';
        try {
            const res = await api.request('/admin/vendors/' + vendorId);
            renderVendorDetail(res);
        } catch (err) {
            console.error('Vendor detail failed', err);
            root.innerHTML = '<div class="panel"><div class="card-body"><p class="page-subtitle">بارگذاری ناموفق بود. <a href="#vendors" data-back>بازگشت</a></p></div></div>';
        }
    }

    function renderVendorDetail(res) {
        const v = res.vendor;
        const root = document.getElementById('vendor-detail-root');
        const coords = parseLatLng(v);

        root.innerHTML =
            '<div style="display:flex;gap:var(--space-3);flex-wrap:wrap;margin-bottom:var(--space-4);align-items:center">' +
                '<button class="btn btn-secondary btn-sm" data-back>' + Icon.icon('arrowLeft', { size: 16 }) + ' بازگشت به فروشندگان</button>' +
                vendorBadge(v.approval_status) +
            '</div>' +
            '<div class="admin-tabs" id="vendor-tabs">' +
                '<button class="admin-tab is-active" type="button" data-vtab="info">اطلاعات کسب‌وکار</button>' +
                '<button class="admin-tab" type="button" data-vtab="products">محصولات (' + UI.toFa(res.products.length) + ')</button>' +
                '<button class="admin-tab" type="button" data-vtab="orders">سفارش‌ها (' + UI.toFa(res.orders.length) + ')</button>' +
                '<button class="admin-tab" type="button" data-vtab="history">تاریخچه فعالیت</button>' +
                '<button class="admin-tab" type="button" data-vtab="location">موقعیت مکانی</button>' +
            '</div>' +
            '<div id="vtab-info">' + vendorInfoPane(v, res) + '</div>' +
            '<div id="vtab-products" hidden>' + vendorProductsPane(v, res.products) + '</div>' +
            '<div id="vtab-orders" hidden>' + vendorOrdersPane(res.orders) + '</div>' +
            '<div id="vtab-history" hidden>' + vendorHistoryPane(res.history) + '</div>' +
            '<div id="vtab-location" hidden>' + vendorLocationPane(v, coords) + '</div>';

        root.querySelector('[data-back]').addEventListener('click', () => AdminShell.openSection('vendors'));
        root.querySelectorAll('[data-vtab]').forEach((tab) => {
            tab.addEventListener('click', () => {
                root.querySelectorAll('[data-vtab]').forEach((t) => t.classList.toggle('is-active', t === tab));
                ['info', 'products', 'orders', 'history', 'location'].forEach((p) => {
                    const el = root.querySelector('#vtab-' + p);
                    if (el) el.hidden = p !== tab.dataset.vtab;
                });
                if (tab.dataset.vtab === 'location') requestAnimationFrame(() => initVendorLocationMap(v, coords));
                else closeLocationMap();
            });
        });
        wireVendorProductActions(res);
    }

    function vendorInfoPane(v, res) {
        return '<div class="admin-kv">' +
            kv('نام فروشگاه', v.business_name) +
            kv('صاحب کسب‌وکار', v.owner_name) +
            kv('ایمیل', v.owner_email, true) +
            kv('تلفن', v.phone || '—', true) +
            kv('وضعیت', STATUS_TEXT[v.approval_status] || v.approval_status) +
            kv('کل محصولات', UI.toFa(res.products.length)) +
            kv('محصولات فعال', UI.toFa(res.products.filter((p) => p.is_active === 1).length)) +
            kv('سفارش‌ها', UI.toFa(res.orders.length)) +
            kv('تاریخ ثبت', date(v.created_at)) +
            kv('آخرین به‌روزرسانی', datetime(v.updated_at)) +
            kv('آخرین فعالیت', datetime(v.last_activity_at)) +
        '</div>' +
        (v.description ? '<p class="page-subtitle" style="margin-top:var(--space-4)">' + esc(v.description) + '</p>' : '') +
        '<div style="margin-top:var(--space-5);display:flex;gap:var(--space-2);flex-wrap:wrap">' +
            vendorDetailActions(v) +
        '</div>';
    }

    function kv(label, value, ltr) {
        return '<div class="kv-item"><dt>' + esc(label) + '</dt><dd' + (ltr ? ' dir="ltr"' : '') + '>' + esc(value) + '</dd></div>';
    }

    function vendorDetailActions(v) {
        const out = [];
        if (v.approval_status === 'pending') {
            out.push('<button class="btn btn-success" data-approve="' + v.id + '">' + Icon.icon('check', { size: 16 }) + ' تأیید فروشنده</button>');
            out.push('<button class="btn btn-danger" data-reject="' + v.id + '">' + Icon.icon('x', { size: 16 }) + ' رد فروشنده</button>');
        }
        if (v.approval_status === 'rejected') {
            out.push('<button class="btn btn-success" data-approve="' + v.id + '">' + Icon.icon('check', { size: 16 }) + ' تأیید مجدد</button>');
        }
        if (v.approval_status === 'approved') {
            out.push('<button class="btn btn-danger" data-suspend="' + v.id + '">' + Icon.icon('slash', { size: 16 }) + ' تعلیق فروشنده</button>');
        }
        if (v.approval_status === 'suspended') {
            out.push('<button class="btn btn-success" data-reactivate="' + v.id + '">' + Icon.icon('refresh', { size: 16 }) + ' فعال‌سازی مجدد</button>');
        }
        return out.join('');
    }

    function vendorProductsPane(vendor, products) {
        if (!products.length) {
            return '<div class="panel"><div class="card-body"><div class="table-empty">' +
                Icon.icon('package', { size: 26 }) + '<p style="margin-top:10px">این فروشگاه محصولی ثبت نکرده است</p></div></div></div>';
        }
        const rows = products.map((p) => '<tr>' +
            '<td><strong>' + esc(p.name) + '</strong>' + (p.description ? '<br><small class="page-subtitle">' + esc(String(p.description).slice(0, 60)) + '</small>' : '') + '</td>' +
            '<td class="col-num">' + price(p.price) + '</td>' +
            '<td class="col-num">' + UI.toFa(p.quantity) + '</td>' +
            '<td>' + (p.category ? esc(p.category) : '<span class="page-subtitle">—</span>') + '</td>' +
            '<td>' + (p.is_active === 1
                ? '<span class="badge badge-success"><span class="dot"></span>فعال</span>'
                : '<span class="badge badge-neutral"><span class="dot"></span>غیرفعال</span>') + '</td>' +
            '<td>' + datetime(p.updated_at) + '<br><small class="page-subtitle">' + modifiedBy(p) + '</small></td>' +
            '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-secondary" data-pedit="' + p.id + '">' + Icon.icon('edit', { size: 15 }) + ' ویرایش</button>' +
                '<button class="btn btn-sm ' + (p.is_active === 1 ? 'btn-soft' : 'btn-success') + '" data-ptoggle="' + p.id + '">' +
                    (p.is_active === 1 ? 'غیرفعال‌کردن' : 'فعال‌کردن') + '</button>' +
                '<button class="btn btn-sm btn-danger" data-pdelete="' + p.id + '">' + Icon.icon('trash', { size: 15 }) + ' حذف</button>' +
            '</div></td></tr>').join('');

        return '<div class="admin-filter-bar">' +
            '<div class="form-group search-box"><label for="vp-search">جستجوی محصول</label>' +
            '<input class="form-control" id="vp-search" type="search" placeholder="نام محصول..."></div>' +
            '<div class="form-group"><label for="vp-avail">موجودی</label><select class="select-control" id="vp-avail">' +
                '<option value="">همه</option><option value="in_stock">موجود</option><option value="out_of_stock">ناموجود</option>' +
                '<option value="active">فعال</option><option value="inactive">غیرفعال</option></select></div>' +
        '</div>' +
        '<section class="panel"><div class="table-wrap"><table class="data-table">' +
            '<thead><tr><th scope="row">محصول</th><th scope="row">قیمت</th><th scope="row">موجودی</th>' +
            '<th scope="row">دسته‌بندی</th><th scope="row">وضعیت</th><th scope="row">آخرین تغییر</th><th scope="row">عملیات</th></tr></thead>' +
            '<tbody id="vp-body">' + rows + '</tbody></table></div></section>';
    }

    function modifiedBy(p) {
        if (!p.last_modified_by_role) return 'بدون تغییر ثبت‌شده';
        const who = p.last_modified_by_role === 'admin'
            ? (p.last_modified_by_name ? 'ادمین (' + p.last_modified_by_name + ')' : 'ادمین')
            : 'فروشنده';
        return 'توسط: ' + who;
    }

    function vendorOrdersPane(orders) {
        if (!orders.length) return '<div class="panel"><div class="card-body"><p class="page-subtitle">این فروشگاه سفارشی ندارد</p></div></div>';
        const rows = orders.map((o) => '<tr>' +
            '<td class="col-num">#' + UI.toFa(o.id) + '</td>' +
            '<td>' + esc(o.customer_name || '—') + '</td>' +
            '<td class="col-num">' + price(o.total_amount) + '</td>' +
            '<td>' + orderBadge(o.status) + '</td>' +
            '<td>' + datetime(o.created_at) + '</td>' +
            '<td><button class="btn btn-sm btn-secondary" data-oview="' + o.id + '">مشاهده</button></td></tr>').join('');
        return '<section class="panel"><div class="table-wrap"><table class="data-table">' +
            '<thead><tr><th scope="row">شناسه</th><th scope="row">مشتری</th><th scope="row">مبلغ</th>' +
            '<th scope="row">وضعیت</th><th scope="row">تاریخ</th><th scope="row">عملیات</th></tr></thead>' +
            '<tbody>' + rows + '</tbody></table></div></section>';
    }

    function vendorHistoryPane(history) {
        if (!history || !history.length) {
            return '<div class="panel"><div class="card-body"><p class="page-subtitle">تاریخچه‌ای ثبت نشده است</p></div></div>';
        }
        return '<section class="panel"><div class="card-body"><ul class="activity-list">' +
            history.map((h) => '<li class="activity-item"><span class="activity-dot">' + Icon.icon('store', { size: 16 }) + '</span>' +
                '<div class="activity-main"><div class="activity-title">' + esc(h.description || h.action) + '</div>' +
                '<div class="activity-meta">' + datetime(h.created_at) + '</div></div></li>').join('') +
            '</ul></div></section>';
    }

    function vendorLocationPane(v, coords) {
        return '<div class="admin-kv" style="margin-bottom:var(--space-4)">' +
            kv('موقفیت', coords ? (coords.invalid ? 'مختصات نامعتبر' : 'ثبت شده') : 'ثبت نشده') +
            kv('آدرس', v.address || '—') +
        '</div>' +
        '<div class="map-canvas" id="vendor-detail-map" style="height:400px"></div>';
    }

    async function initVendorLocationMap(v, coords) {
        closeLocationMap();
        const container = document.getElementById('vendor-detail-map');
        if (!container || !coords || coords.invalid) return;
        try {
            locationMap = await VendorMap.create({ container, center: [coords.lat, coords.lng], zoom: 15 });
            if (locationMap) locationMap.addVendorMarker(v, true);
        } catch (err) { console.error('vendor map failed', err); }
    }

    /* ---- Vendor product tab actions (Phase 5) ---- */
    function wireVendorProductActions(vendor) {
        const root = document.getElementById('vendor-detail-root');
        if (!root) return;
        const body = root.querySelector('#vp-body');
        if (body) {
            const search = root.querySelector('#vp-search');
            const avail = root.querySelector('#vp-avail');
            const apply = () => filterVendorProducts(body, search, avail);
            if (search) {
                let t;
                search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 350); });
            }
            if (avail) avail.addEventListener('change', apply);
        }
        root.querySelectorAll('[data-oview]').forEach((b) =>
            b.addEventListener('click', () => openOrderDetail(Number(b.dataset.oview))));
        root.querySelectorAll('[data-pedit]').forEach((b) =>
            b.addEventListener('click', () => openProductEditModal(vendor, Number(b.dataset.pedit))));
        root.querySelectorAll('[data-ptoggle]').forEach((b) =>
            b.addEventListener('click', () => toggleVendorProduct(vendor, Number(b.dataset.ptoggle))));
        root.querySelectorAll('[data-pdelete]').forEach((b) =>
            b.addEventListener('click', () => deleteVendorProduct(vendor, Number(b.dataset.pdelete))));
    }

    // Client-side filtering of the already-loaded vendor product rows is a
    // convenience only — the backend still enforces ownership on every write.
    function filterVendorProducts(body, search, avail) {
        const q = (search && search.value || '').trim().toLowerCase();
        const mode = avail && avail.value || '';
        body.querySelectorAll('tr').forEach((tr) => {
            const name = (tr.querySelector('td strong') || {}).textContent || '';
            const cells = tr.querySelectorAll('td');
            const qtyTxt = (cells[2] || {}).textContent || '';
            const statusTxt = (cells[4] || {}).textContent || '';
            let show = !q || name.toLowerCase().includes(q);
            if (show && mode === 'in_stock') show = parseInt(qtyTxt.replace(/[^\d]/g, ''), 10) > 0;
            if (show && mode === 'out_of_stock') show = parseInt(qtyTxt.replace(/[^\d]/g, ''), 10) <= 0;
            if (show && mode === 'active') show = statusTxt.includes('فعال') && !statusTxt.includes('غیرفعال');
            if (show && mode === 'inactive') show = statusTxt.includes('غیرفعال');
            tr.style.display = show ? '' : 'none';
        });
    }


    /* ============================================================
       PRODUCT EDIT MODAL (Phase 5) — admin edits a store's product
       ============================================================ */
    function openProductEditModal(vendor, productId) {
        const product = (vendor && vendor.products ? vendor.products : []).find((p) => p.id === productId);
        if (!product) { UI.showToast('محصول یافت نشد', 'error'); return; }

        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-labelledby', 'product-edit-title');

        backdrop.innerHTML = '<div class="modal">' +
            '<div class="modal-head"><div><h3 id="product-edit-title">ویرایش محصول</h3>' +
            '<p>' + esc(product.name) + ' — فروشگاه ' + esc(vendor.vendor.business_name) + '</p></div>' +
            '<button class="btn btn-ghost btn-icon" data-close aria-label="بستن">' + Icon.icon('x', { size: 18 }) + '</button></div>' +
            '<div class="modal-body"><form id="product-edit-form">' +
                '<div class="form-group"><label for="pe-name">نام محصول</label>' +
                '<input class="form-control" id="pe-name" type="text" value="' + esc(product.name) + '" required></div>' +
                '<div class="form-group"><label for="pe-desc">توضیحات</label>' +
                '<textarea class="form-control" id="pe-desc" rows="3">' + esc(product.description || '') + '</textarea></div>' +
                '<div class="product-edit-grid">' +
                    '<div class="form-group"><label for="pe-price">قیمت (ریال)</label>' +
                    '<input class="form-control" id="pe-price" type="number" min="0" step="1" value="' + product.price + '"></div>' +
                    '<div class="form-group"><label for="pe-qty">موجودی</label>' +
                    '<input class="form-control" id="pe-qty" type="number" min="0" step="1" value="' + product.quantity + '"></div>' +
                '</div>' +
                '<div class="product-edit-grid">' +
                    '<div class="form-group"><label for="pe-cat">دسته‌بندی</label>' +
                    '<input class="form-control" id="pe-cat" type="text" value="' + esc(product.category || '') + '"></div>' +
                    '<div class="form-group"><label for="pe-active">وضعیت</label>' +
                    '<select class="form-control select-control" id="pe-active">' +
                        '<option value="1"' + (product.is_active === 1 ? ' selected' : '') + '>فعال</option>' +
                        '<option value="0"' + (product.is_active === 0 ? ' selected' : '') + '>غیرفعال</option>' +
                    '</select></div>' +
                '</div>' +
                '<p class="form-hint">این تغییر توسط ادمین انجام می‌شود و در لاگ ممیزی ثبت خواهد شد. مقادیر قیمت و موجودی روی سرور اعتبارسنجی می‌شوند.</p>' +
            '</form></div>' +
            '<div class="modal-foot"><button class="btn btn-secondary" data-close>انصراف</button>' +
            '<button class="btn btn-primary" id="pe-save">ذخیره تغییرات</button></div></div>';

        document.body.appendChild(backdrop);
        const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
        backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
        backdrop.querySelector('#pe-save').addEventListener('click', () => saveProductEdit(vendor, product, backdrop, close));
        backdrop.querySelector('#pe-name').focus();
    }

    async function saveProductEdit(vendor, product, backdrop, close) {
        const saveBtn = backdrop.querySelector('#pe-save');
        const name = backdrop.querySelector('#pe-name').value.trim();
        const description = backdrop.querySelector('#pe-desc').value;
        const priceVal = backdrop.querySelector('#pe-price').value;
        const qtyVal = backdrop.querySelector('#pe-qty').value;
        const category = backdrop.querySelector('#pe-cat').value.trim();
        const isActive = backdrop.querySelector('#pe-active').value === '1';

        if (!name) { UI.showToast('نام محصول الزامی است', 'error'); return; }
        const parsedPrice = Number(priceVal);
        if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
            UI.showToast('قیمت باید عدد صحیح نامنفی باشد', 'error');
            return;
        }
        const parsedQty = Number(qtyVal);
        if (!Number.isInteger(parsedQty) || parsedQty < 0) {
            UI.showToast('موجودی باید عدد صحیح نامنفی باشد', 'error');
            return;
        }

        saveBtn.disabled = true;
        saveBtn.classList.add('is-loading');
        try {
            const res = await api.request('/admin/vendors/' + vendor.vendor.id + '/products/' + product.id, {
                method: 'PUT',
                body: JSON.stringify({ name, description, price: parsedPrice, quantity: parsedQty, category, isActive })
            });
            if (res.success) {
                UI.showToast('محصول بروزرسانی شد', 'success');
                close();
                openVendorDetail(vendor.vendor.id);
            }
        } catch (err) {
            UI.showToast(err.message || 'بروزرسانی ناموفق بود', 'error');
        } finally {
            saveBtn.disabled = false;
            saveBtn.classList.remove('is-loading');
        }
    }

    async function toggleVendorProduct(vendor, productId) {
        const product = (vendor.products || []).find((p) => p.id === productId);
        if (!product) return;
        const next = product.is_active !== 1;
        const ok = await UI.confirmAction({
            title: next ? 'فعال‌سازی محصول' : 'غیرفعال‌سازی محصول',
            message: 'آیا وضعیت محصول «' + product.name + '» تغییر کند?',
            confirmText: 'تأیید', cancelText: 'انصراف'
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendor.vendor.id + '/products/' + productId + '/status', {
                method: 'PUT', body: JSON.stringify({ isActive: next })
            });
            if (res.success) {
                UI.showToast('وضعیت محصول تغییر کرد', 'success');
                openVendorDetail(vendor.vendor.id);
            }
        } catch (err) { UI.showToast(err.message || 'تغییر وضعیت ناموفق بود', 'error'); }
    }

    async function deleteVendorProduct(vendor, productId) {
        const product = (vendor.products || []).find((p) => p.id === productId);
        if (!product) return;
        const ok = await UI.confirmAction({
            title: 'حذف محصول',
            message: 'آیا محصول «' + product.name + '» حذف شود? این عمل قابل بازگشت نیست. آیتم‌های سفارش تاریخی دست‌نخورده باقی می‌مانند.',
            confirmText: 'حذف', cancelText: 'انصراف', danger: true
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendor.vendor.id + '/products/' + productId, { method: 'DELETE' });
            if (res.success) {
                UI.showToast('محصول حذف شد', 'success');
                openVendorDetail(vendor.vendor.id);
            }
        } catch (err) { UI.showToast(err.message || 'حذف ناموفق بود', 'error'); }
    }

    /* ============================================================
       GLOBAL PRODUCTS SECTION
       ============================================================ */
    async function loadProductCategories() {
        try {
            const res = await api.request('/admin/products/categories');
            return res.success ? (res.categories || []).map((c) => ({ value: c.category, label: c.category + ' (' + UI.toFa(c.count) + ')' })) : [];
        } catch { return []; }
    }

    async function initProductFilters() {
        const root = document.getElementById('product-filters');
        const cats = await loadProductCategories();
        root.innerHTML = filterBar([
            { type: 'search', key: 'p-search', label: 'جستجو', placeholder: 'نام محصول...' },
            { type: 'select', key: 'p-vendor', label: 'فروشگاه', options: [{ value: '', label: 'همه فروشگاه‌ها', selected: true}] },
            { type: 'select', key: 'p-cat', label: 'دسته‌بندی', options: [{ value: '', label: 'همه', selected: true }].concat(cats) },
            { type: 'select', key: 'p-avail', label: 'موجودی', options: [
                { value: '', label: 'همه', selected: true },
                { value: 'in_stock', label: 'موجود' },
                { value: 'out_of_stock', label: 'ناموجود' },
                { value: 'active', label: 'فعال' },
                { value: 'inactive', label: 'غیرفعال' }
            ] },
            { type: 'select', key: 'p-sort', label: 'مرتب‌سازی', options: [
                { value: 'newest', label: 'جدیدترین', selected: true },
                { value: 'oldest', label: 'قدیمی‌ترین' },
                { value: 'name', label: 'نام' },
                { value: 'price_asc', label: 'ارزان‌ترین' },
                { value: 'price_desc', label: 'گران‌ترین' },
                { value: 'stock', label: 'بیشترین موجودی' }
            ] }
        ]);
        // Vendor dropdown from real data
        try {
            const res = await api.request('/admin/vendors?limit=200');
            if (res.success) {
                const sel = document.getElementById('p-vendor');
                (res.items || []).forEach((v) => {
                    const opt = document.createElement('option');
                    opt.value = v.id;
                    opt.textContent = v.business_name;
                    sel.appendChild(opt);
                });
                sel.addEventListener('change', () => { filters.products.vendorId = sel.value; filters.products.page = 1; loadProducts(); });
            }
        } catch { /* vendor filter optional */ }

        const search = document.getElementById('p-search');
        let t;
        search.addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => { filters.products.search = search.value.trim(); filters.products.page = 1; loadProducts(); }, 350);
        });
        document.getElementById('p-cat').addEventListener('change', (e) => { filters.products.category = e.target.value; filters.products.page = 1; loadProducts(); });
        document.getElementById('p-avail').addEventListener('change', (e) => { filters.products.availability = e.target.value; filters.products.page = 1; loadProducts(); });
        document.getElementById('p-sort').addEventListener('change', (e) => { filters.products.sort = e.target.value; loadProducts(); });
    }

    async function loadProducts() {
        const tbody = document.getElementById('products-table-body');
        tbody.innerHTML = rowLoading(8);
        try {
            const f = filters.products;
            const params = new URLSearchParams({ page: String(f.page), limit: String(PER_PAGE) });
            if (f.search) params.set('search', f.search);
            if (f.vendorId) params.set('vendorId', f.vendorId);
            if (f.category) params.set('category', f.category);
            if (f.availability) params.set('availability', f.availability);
            if (f.sort) params.set('sort', f.sort);
            const res = await api.request('/admin/products?' + params.toString());
            renderProducts(res.items || []);
            renderPagination('product-pagination', res.page, res.limit, res.total, (p) => { filters.products.page = p; loadProducts(); });
        } catch (err) {
            console.error('Products load failed', err);
            tbody.innerHTML = emptyRow(8, 'بارگذاری ناموفق بود');
        }
    }

    function renderProducts(products) {
        const tbody = document.getElementById('products-table-body');
        if (!products.length) { tbody.innerHTML = emptyRow(8, 'محصولی وجود ندارد'); return; }
        tbody.innerHTML = products.map((p) => '<tr>' +
            '<td><strong>' + esc(p.name) + '</strong></td>' +
            '<td>' + esc(p.vendor_name || '—') + '</td>' +
            '<td class="col-num">' + price(p.price) + '</td>' +
            '<td class="col-num">' + UI.toFa(p.quantity) + '</td>' +
            '<td>' + (p.category ? esc(p.category) : '<span class="page-subtitle">—</span>') + '</td>' +
            '<td>' + (p.is_active === 1
                ? '<span class="badge badge-success"><span class="dot"></span>فعال</span>'
                : '<span class="badge badge-neutral"><span class="dot"></span>غیرفعال</span>') + '</td>' +
            '<td>' + datetime(p.updated_at) + '<br><small class="page-subtitle">' + modifiedBy(p) + '</small></td>' +
            '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-secondary" data-pgo="' + p.vendor_id + '">' + Icon.icon('store', { size: 15 }) + ' فروشگاه</button>' +
            '</div></td>' +
        '</tr>').join('');
        tbody.querySelectorAll('[data-pgo]').forEach((b) =>
            b.addEventListener('click', () => openVendorDetail(Number(b.dataset.pgo))));
    }

    /* ============================================================
       ORDERS
       ============================================================ */
    function initOrderFilters() {
        const root = document.getElementById('order-filters');
        root.innerHTML = filterBar([
            { type: 'search', key: 'o-search', label: 'جستجو', placeholder: 'نام فروشگاه یا مشتری...' },
            { type: 'search', key: 'o-id', label: 'شناسه سفارش', placeholder: 'مثلا ۸' },
            { type: 'select', key: 'o-status', label: 'وضعیت', options: [
                { value: '', label: 'همه', selected: true },
                { value: 'pending', label: 'در انتظار' },
                { value: 'completed', label: 'تکمیل شده' },
                { value: 'cancelled', label: 'لغو شده' }
            ] },
            { type: 'date', key: 'o-from', label: 'از تاریخ' },
            { type: 'date', key: 'o-to', label: 'تا تاریخ' },
            { type: 'select', key: 'o-sort', label: 'مرتب‌سازی', options: [
                { value: 'newest', label: 'جدیدترین', selected: true },
                { value: 'oldest', label: 'قدیمی‌ترین' },
                { value: 'total_desc', label: 'بیشترین مبلغ' },
                { value: 'total_asc', label: 'کمترین مبلغ' }
            ] }
        ]);
        const bind = (id, key, isNum) => {
            const el = document.getElementById(id);
            el.addEventListener(el.type === 'search' || el.type === 'date' ? 'input' : 'change', () => {
                let val = el.value.trim();
                filters.orders[key] = val;
                if (isNum) val = val;
                filters.orders.page = 1;
                loadOrders();
            });
        };
        let t1, t2;
        document.getElementById('o-search').addEventListener('input', () => {
            clearTimeout(t1);
            t1 = setTimeout(() => { filters.orders.search = document.getElementById('o-search').value.trim(); filters.orders.page = 1; loadOrders(); }, 350);
        });
        document.getElementById('o-id').addEventListener('input', () => {
            clearTimeout(t2);
            t2 = setTimeout(() => { filters.orders.orderId = document.getElementById('o-id').value.trim(); filters.orders.page = 1; loadOrders(); }, 350);
        });
        document.getElementById('o-status').addEventListener('change', (e) => { filters.orders.status = e.target.value; filters.orders.page = 1; loadOrders(); });
        document.getElementById('o-from').addEventListener('change', (e) => { filters.orders.from = e.target.value; filters.orders.page = 1; loadOrders(); });
        document.getElementById('o-to').addEventListener('change', (e) => { filters.orders.to = e.target.value; filters.orders.page = 1; loadOrders(); });
        document.getElementById('o-sort').addEventListener('change', (e) => { filters.orders.sort = e.target.value; loadOrders(); });
    }

    async function loadOrders() {
        const tbody = document.getElementById('orders-table-body');
        tbody.innerHTML = rowLoading(8);
        try {
            const f = filters.orders;
            const params = new URLSearchParams({ page: String(f.page), limit: String(PER_PAGE) });
            if (f.search) params.set('search', f.search);
            if (f.orderId) params.set('orderId', f.orderId);
            if (f.status) params.set('status', f.status);
            if (f.from) params.set('from', f.from);
            if (f.to) params.set('to', f.to);
            if (f.sort) params.set('sort', f.sort);
            const res = await api.request('/admin/orders?' + params.toString());
            renderOrders(res.items || []);
            renderPagination('order-pagination', res.page, res.limit, res.total, (p) => { filters.orders.page = p; loadOrders(); });
        } catch (err) {
            console.error('Orders load failed', err);
            tbody.innerHTML = emptyRow(8, 'بارگذاری ناموفق بود');
        }
    }

    function renderOrders(orders) {
        const tbody = document.getElementById('orders-table-body');
        if (!orders.length) { tbody.innerHTML = emptyRow(8, 'سفارشی وجود ندارد'); return; }
        tbody.innerHTML = orders.map((o) => '<tr>' +
            '<td class="col-num">#' + UI.toFa(o.id) + '</td>' +
            '<td>' + esc(o.customer_name || '—') + '</td>' +
            '<td>' + esc(o.vendor_name || '—') + '</td>' +
            '<td class="col-num">' + price(o.total_amount) + '</td>' +
            '<td class="col-num">' + UI.toFa(o.item_count || 0) + '</td>' +
            '<td>' + orderBadge(o.status) + '</td>' +
            '<td>' + datetime(o.created_at) + '</td>' +
            '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-secondary" data-oview="' + o.id + '">' + Icon.icon('eye', { size: 15 }) + ' مشاهده</button>' +
            '</div></td>' +
        '</tr>').join('');
        tbody.querySelectorAll('[data-oview]').forEach((b) =>
            b.addEventListener('click', () => openOrderDetail(Number(b.dataset.oview))));
    }

    async function openOrderDetail(orderId) {
        AdminShell.setActiveSection('order-detail');
        document.getElementById('admin-page-title').textContent = 'سفارش #' + UI.toFa(orderId);
        document.getElementById('admin-page-sub').textContent = 'جزئیات سفارش، آیتم‌ها و تاریخچه وضعیت';
        const root = document.getElementById('order-detail-root');
        root.innerHTML = '<div class="panel"><div class="card-body"><p>در حال بارگذاری...</p></div></div>';
        try {
            const res = await api.request('/admin/orders/' + orderId);
            renderOrderDetail(res);
        } catch (err) {
            console.error('Order detail failed', err);
            root.innerHTML = '<div class="panel"><div class="card-body"><p class="page-subtitle">بارگذاری ناموفق بود</p></div></div>';
        }
    }

    function renderOrderDetail(res) {
        const o = res.order;
        const root = document.getElementById('order-detail-root');
        const items = (res.items || []).map((i) => '<tr>' +
            '<td>' + esc(i.product_name_snapshot) + '</td>' +
            '<td class="col-num">' + price(i.unit_price_snapshot) + '</td>' +
            '<td class="col-num">' + UI.toFa(i.quantity) + '</td>' +
            '<td class="col-num">' + price(i.subtotal) + '</td></tr>').join('');

        const siblings = (res.siblingOrders || []).map((s) => '<tr>' +
            '<td class="col-num">#' + UI.toFa(s.id) + '</td>' +
            '<td>' + esc(s.vendor_name || '—') + '</td>' +
            '<td class="col-num">' + price(s.total_amount) + '</td>' +
            '<td>' + orderBadge(s.status) + '</td></tr>').join('');

        root.innerHTML =
            '<div style="margin-bottom:var(--space-4)"><button class="btn btn-secondary btn-sm" data-oback>' +
            Icon.icon('arrowLeft', { size: 16 }) + ' بازگشت به سفارش‌ها</button></div>' +
            '<div class="admin-kv" style="margin-bottom:var(--space-5)">' +
                kv('شناسه سفارش', '#' + UI.toFa(o.id)) +
                kv('مشتری', o.customer_name || '—') +
                kv('ایمیل مشتری', o.customer_email || '—', true) +
                kv('فروشنده', o.vendor_name || '—') +
                kv('مبلغ کل', price(o.total_amount)) +
                kv('وضعیت', ORDER_TEXT[o.status] || o.status) +
                kv('تاریخ', datetime(o.created_at)) +
                kv('شناسه Checkout', o.checkout_id ? UI.toFa(o.checkout_id) : '—') +
            '</div>' +
            '<section class="panel" style="margin-bottom:var(--space-5)"><div class="card-head"><h2>آیتم‌های سفارش</h2></div>' +
            '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="row">محصول</th><th scope="row">قیمت واحد</th>' +
            '<th scope="row">تعداد</th><th scope="row">جمع</th></tr></thead><tbody>' + items + '</tbody></table></div></section>' +
            (res.siblingOrders && res.siblingOrders.length
                ? '<section class="panel" style="margin-bottom:var(--space-5)"><div class="card-head"><h2>سفارش‌های هم‌мещان (Checkout مشترک)</h2></div>' +
                  '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="row">شناسه</th><th scope="row">فروشنده</th>' +
                  '<th scope="row">مبلغ</th><th scope="row">وضعیت</th></tr></thead><tbody>' + siblings + '</tbody></table></div></section>'
                : '') +
            '<section class="panel" style="margin-bottom:var(--space-5)"><div class="card-head"><h2>تغییر وضعیت</h2></div>' +
            '<div class="card-body">' + orderStatusForm(o) + '</div></section>' +
            '<section class="panel"><div class="card-head"><h2>تاریخچه وضعیت (از لاگ ممیزی)</h2></div>' +
            '<div class="card-body" id="order-status-history">' + orderStatusHistory(res.statusHistory) + '</div></section>';

        root.querySelector('[data-oback]').addEventListener('click', () => AdminShell.openSection('orders'));
        const form = root.querySelector('#osf-new');
        if (form) form.addEventListener('change', () => {
            root.querySelector('#osf-note-label').style.display = form.value ? '' : 'none';
        });
        const apply = root.querySelector('#osf-apply');
        if (apply) apply.addEventListener('click', () => applyOrderStatus(o.id, root));
    }

    function orderStatusForm(o) {
        return '<div class="admin-filter-bar" style="align-items:flex-end">' +
            '<div class="form-group"><label for="osf-new">وضعیت جدید</label>' +
            '<select class="select-control" id="osf-new">' +
                ['pending', 'completed', 'cancelled'].map((s) =>
                    '<option value="' + s + '"' + (s === o.status ? ' selected' : '') + '>' + ORDER_TEXT[s] + '</option>').join('') +
            '</select></div>' +
            '<div class="form-group" id="osf-note-label" style="display:none"><label for="osf-note">یادداشت</label>' +
            '<input class="form-control" id="osf-note" type="text" maxlength="300" placeholder="دلیل تغییر (اختیاری)"></div>' +
            '<div class="form-group"><label>&nbsp;</label>' +
            '<button class="btn btn-primary" id="osf-apply" type="button">اعمال وضعیت</button></div>' +
        '</div>' +
        '<p class="form-hint">وضعیت‌های مجاز همان مقادیر موجود در سیستم هستند. هر تغییر در لاگ ممیزی ثبت می‌شود.</p>';
    }

    function orderStatusHistory(history) {
        if (!history || !history.length) return '<p class="page-subtitle">تغییر وضعیتی ثبت نشده است</p>';
        return '<ul class="activity-list">' + history.map((h) => '<li class="activity-item">' +
            '<span class="activity-dot' + (h.success === 0 ? ' is-failure' : '') + '">' + Icon.icon('clipboardList', { size: 16 }) + '</span>' +
            '<div class="activity-main"><div class="activity-title">' + esc(h.description || h.action) + '</div>' +
            '<div class="activity-meta">' + esc(h.actor_name || h.actor_role || '—') + ' · ' + datetime(h.created_at) + '</div></div>' +
        '</li>').join('') + '</ul>';
    }

    async function applyOrderStatus(orderId, root) {
        const status = root.querySelector('#osf-new').value;
        const note = root.querySelector('#osf-note') ? root.querySelector('#osf-note').value.trim() : '';
        const ok = await UI.confirmAction({
            title: 'تغییر وضعیت سفارش',
            message: 'آیا وضعیت سفارش #' + orderId + ' به «' + ORDER_TEXT[status] + '» تغییر کند?',
            confirmText: 'تأیید', cancelText: 'انصراف',
            danger: status === 'cancelled'
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/orders/' + orderId + '/status', {
                method: 'PUT', body: JSON.stringify({ status, note })
            });
            if (res.success) {
                UI.showToast('وضعیت سفارش تغییر کرد', 'success');
                openOrderDetail(orderId);
            }
        } catch (err) { UI.showToast(err.message || 'تغییر وضعیت ناموفق بود', 'error'); }
    }


    /* ============================================================
       CUSTOMERS
       ============================================================ */
    function initCustomerFilters() {
        const root = document.getElementById('customer-filters');
        root.innerHTML = filterBar([
            { type: 'search', key: 'c-search', label: 'جستجو', placeholder: 'نام یا ایمیل مشتری...' },
            { type: 'select', key: 'c-status', label: 'وضعیت حساب', options: [
                { value: '', label: 'همه', selected: true },
                { value: 'active', label: 'فعال' },
                { value: 'suspended', label: 'تعلیق شده' }
            ] },
            { type: 'select', key: 'c-sort', label: 'مرتب‌سازی', options: [
                { value: 'newest', label: 'جدیدترین', selected: true },
                { value: 'oldest', label: 'قدیمی‌ترین' },
                { value: 'name', label: 'نام' },
                { value: 'orders', label: 'بیشترین سفارش' }
            ] }
        ]);
        let t;
        document.getElementById('c-search').addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => { filters.customers.search = document.getElementById('c-search').value.trim(); filters.customers.page = 1; loadCustomers(); }, 350);
        });
        document.getElementById('c-status').addEventListener('change', (e) => { filters.customers.status = e.target.value; filters.customers.page = 1; loadCustomers(); });
        document.getElementById('c-sort').addEventListener('change', (e) => { filters.customers.sort = e.target.value; loadCustomers(); });
    }

    async function loadCustomers() {
        const tbody = document.getElementById('customers-table-body');
        tbody.innerHTML = rowLoading(8);
        try {
            const f = filters.customers;
            const params = new URLSearchParams({ page: String(f.page), limit: String(PER_PAGE) });
            if (f.search) params.set('search', f.search);
            if (f.status) params.set('status', f.status);
            if (f.sort) params.set('sort', f.sort);
            const res = await api.request('/admin/customers?' + params.toString());
            renderCustomers(res.items || []);
            renderPagination('customer-pagination', res.page, res.limit, res.total, (p) => { filters.customers.page = p; loadCustomers(); });
        } catch (err) {
            console.error('Customers load failed', err);
            tbody.innerHTML = emptyRow(8, 'بارگذاری ناموفق بود');
        }
    }

    function renderCustomers(customers) {
        const tbody = document.getElementById('customers-table-body');
        if (!customers.length) { tbody.innerHTML = emptyRow(8, 'مشتری‌ای وجود ندارد'); return; }
        tbody.innerHTML = customers.map((c) => '<tr>' +
            '<td><strong>' + esc(c.name) + '</strong></td>' +
            '<td class="col-num" dir="ltr">' + esc(c.email) + '</td>' +
            '<td>' + (c.status === 'suspended'
                ? '<span class="badge badge-danger"><span class="dot"></span>تعلیق شده</span>'
                : '<span class="badge badge-success"><span class="dot"></span>فعال</span>') + '</td>' +
            '<td class="col-num">' + UI.toFa(c.order_count || 0) + '</td>' +
            '<td class="col-num">' + price(c.total_spent || 0) + '</td>' +
            '<td>' + date(c.last_order_at) + '</td>' +
            '<td>' + date(c.created_at) + '</td>' +
            '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-secondary" data-cview="' + c.id + '">' + Icon.icon('eye', { size: 15 }) + ' مشاهده</button>' +
                (c.status === 'suspended'
                    ? '<button class="btn btn-sm btn-success" data-creactivate="' + c.id + '">فعال‌سازی</button>'
                    : '<button class="btn btn-sm btn-danger" data-csuspend="' + c.id + '">تعلیق</button>') +
            '</div></td>' +
        '</tr>').join('');
        tbody.querySelectorAll('[data-cview]').forEach((b) =>
            b.addEventListener('click', () => openCustomerDetail(Number(b.dataset.cview))));
        tbody.querySelectorAll('[data-csuspend]').forEach((b) =>
            b.addEventListener('click', () => suspendCustomer(Number(b.dataset.csuspend))));
        tbody.querySelectorAll('[data-creactivate]').forEach((b) =>
            b.addEventListener('click', () => reactivateCustomer(Number(b.dataset.creactivate))));
    }

    async function openCustomerDetail(customerId) {
        AdminShell.setActiveSection('customer-detail');
        document.getElementById('admin-page-title').textContent = 'جزئیات مشتری';
        document.getElementById('admin-page-sub').textContent = 'حساب و تاریخچه سفارش';
        const root = document.getElementById('customer-detail-root');
        root.innerHTML = '<div class="panel"><div class="card-body"><p>در حال بارگذاری...</p></div></div>';
        try {
            const res = await api.request('/admin/customers/' + customerId);
            renderCustomerDetail(res);
        } catch (err) {
            console.error('Customer detail failed', err);
            root.innerHTML = '<div class="panel"><div class="card-body"><p class="page-subtitle">بارگذاری ناموفق بود</p></div></div>';
        }
    }

    function renderCustomerDetail(res) {
        const c = res.customer;
        const root = document.getElementById('customer-detail-root');
        const orders = (res.orders || []).map((o) => '<tr>' +
            '<td class="col-num">#' + UI.toFa(o.id) + '</td>' +
            '<td>' + esc(o.vendor_name || '—') + '</td>' +
            '<td class="col-num">' + price(o.total_amount) + '</td>' +
            '<td>' + orderBadge(o.status) + '</td>' +
            '<td class="col-num">' + UI.toFa(o.item_count || 0) + '</td>' +
            '<td>' + datetime(o.created_at) + '</td>' +
            '<td><button class="btn btn-sm btn-secondary" data-oview="' + o.id + '">مشاهده</button></td></tr>').join('');

        root.innerHTML =
            '<div style="margin-bottom:var(--space-4)"><button class="btn btn-secondary btn-sm" data-cback>' +
            Icon.icon('arrowLeft', { size: 16 }) + ' بازگشت به مشتریان</button></div>' +
            '<div class="admin-kv" style="margin-bottom:var(--space-5)">' +
                kv('نام', c.name) +
                kv('ایمیل', c.email, true) +
                kv('وضعیت حساب', c.status === 'suspended' ? 'تعلیق شده' : 'فعال') +
                kv('تعداد سفارش', UI.toFa(res.orderStats.order_count || 0)) +
                kv('مجموع خرید', price(res.orderStats.total_spent || 0)) +
                kv('آخرین سفارش', date(res.orderStats.last_order_at)) +
                kv('تاریخ ثبت‌نام', date(c.created_at)) +
            '</div>' +
            (c.status === 'suspended' ? '<div class="admin-alert alert-danger" style="margin-bottom:var(--space-5)">' +
                '<span>' + Icon.icon('slash', { size: 18 }) + '</span><div><div class="alert-title">حساب تعلیق شده</div>' +
                (c.suspended_reason ? 'دلیل: ' + esc(c.suspended_reason) : '') + '</div></div>' : '') +
            '<div style="margin-bottom:var(--space-5);display:flex;gap:var(--space-2)">' +
                (c.status === 'suspended'
                    ? '<button class="btn btn-success" data-creactivate="' + c.id + '">' + Icon.icon('refresh', { size: 16 }) + ' فعال‌سازی مجدد</button>'
                    : '<button class="btn btn-danger" data-csuspend="' + c.id + '">' + Icon.icon('slash', { size: 16 }) + ' تعلیق حساب</button>') +
            '</div>' +
            '<section class="panel"><div class="card-head"><h2>تاریخچه سفارش‌ها</h2></div>' +
            '<div class="table-wrap"><table class="data-table">' +
            '<thead><tr><th scope="row">شناسه</th><th scope="row">فروشنده</th><th scope="row">مبلغ</th>' +
            '<th scope="row">وضعیت</th><th scope="row">آیتم</th><th scope="row">تاریخ</th><th scope="row">عملیات</th></tr></thead>' +
            '<tbody>' + (orders || '<tr><td colspan="7"><p class="page-subtitle" style="padding:var(--space-4)">سفارشی وجود ندارد</p></td></tr>') + '</tbody>' +
            '</table></div></section>' +
            '<p class="form-hint" style="margin-top:var(--space-4)">موقعیت مکانی مسکونی مشتری هرگز در جدول‌های مدیریت نمایش داده نمی‌شود. ' +
            'دسترسی به آن تنها از مسیر اختصاصی و با ثبت لاگ ممیزی امکان‌پذیر است.</p>';

        root.querySelector('[data-cback]').addEventListener('click', () => AdminShell.openSection('customers'));
        root.querySelectorAll('[data-oview]').forEach((b) =>
            b.addEventListener('click', () => openOrderDetail(Number(b.dataset.oview))));
        root.querySelectorAll('[data-csuspend]').forEach((b) =>
            b.addEventListener('click', () => suspendCustomer(Number(b.dataset.csuspend), () => openCustomerDetail(c.id))));
        root.querySelectorAll('[data-creactivate]').forEach((b) =>
            b.addEventListener('click', () => reactivateCustomer(Number(b.dataset.creactivate), () => openCustomerDetail(c.id))));
    }

    async function suspendCustomer(customerId, after) {
        const ok = await UI.confirmAction({
            title: 'تعلیق حساب مشتری',
            message: 'آیا حساب این مشتری تعلیق شود؟',
            confirmText: 'تعلیق', cancelText: 'انصراف', danger: true
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/customers/' + customerId + '/suspend', { method: 'PUT', body: JSON.stringify({}) });
            if (res.success) {
                UI.showToast('حساب مشتری تعلیق شد', 'success');
                if (after) after(); else loadCustomers();
            }
        } catch (err) { UI.showToast(err.message || 'تعلیق ناموفق بود', 'error'); }
    }

    async function reactivateCustomer(customerId, after) {
        const ok = await UI.confirmAction({
            title: 'فعال‌سازی مجدد حساب',
            message: 'آیا حساب این مشتری دوباره فعال شود?',
            confirmText: 'فعال‌سازی', cancelText: 'انصراف'
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/customers/' + customerId + '/reactivate', { method: 'PUT', body: JSON.stringify({}) });
            if (res.success) {
                UI.showToast('حساب مشتری فعال شد', 'success');
                if (after) after(); else loadCustomers();
            }
        } catch (err) { UI.showToast(err.message || 'فعال‌سازی ناموفق بود', 'error'); }
    }


    /* ============================================================
       MONITORING (stores + system health)
       ============================================================ */
    function initStoreMonitorFilters() {
        const root = document.getElementById('store-monitor-filters');
        root.innerHTML = filterBar([
            { type: 'select', key: 'sm-flag', label: 'حالت نمایش', options: [
                { value: '', label: 'همه فروشگاه‌های تأیید شده', selected: true },
                { value: 'no_products', label: 'بدون محصول فعال' },
                { value: 'all_out_of_stock', label: 'همه محصولات ناموجود' },
                { value: 'no_coords', label: 'مختصات نامعتبر' },
                { value: 'inactive', label: 'فعالیت قدیمی' }
            ] },
            { type: 'search', key: 'sm-search', label: 'جستجو', placeholder: 'نام فروشگاه...' }
        ]);
        document.getElementById('sm-flag').addEventListener('change', (e) => { filters.storeMonitor.flag = e.target.value; renderStoreMonitoring(); });
        let t;
        document.getElementById('sm-search').addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => { filters.storeMonitor.search = document.getElementById('sm-search').value.trim(); renderStoreMonitoring(); }, 350);
        });
    }

    let storeMonitorData = null;

    async function loadStoreMonitoring() {
        const tbody = document.getElementById('store-monitor-body');
        tbody.innerHTML = rowLoading(8);
        try {
            const res = await api.request('/admin/monitoring/stores');
            storeMonitorData = res;
            renderStoreMonitoring();
        } catch (err) {
            console.error('Store monitoring failed', err);
            tbody.innerHTML = emptyRow(8, 'بارگذاری ناموفق بود');
        }
    }

    function renderStoreMonitoring() {
        if (!storeMonitorData) return;
        const summary = document.getElementById('monitoring-store-summary');
        const approved = storeMonitorData.approved || [];
        const noProducts = approved.filter((s) => s.active_product_count === 0);
        const allOut = approved.filter((s) => s.total_products > 0 && s.out_of_stock_products >= s.total_products);
        const invalid = storeMonitorData.invalidCoords || [];

        summary.innerHTML =
            kv('فروشگاه‌های تأیید شده', UI.toFa(approved.length)) +
            kv('بدون محصول فعال', UI.toFa(noProducts.length)) +
            kv('همه محصولات ناموجود', UI.toFa(allOut.length)) +
            kv('مختصات نامعتبر', UI.toFa(invalid.length));

        const flag = filters.storeMonitor.flag;
        const q = (filters.storeMonitor.search || '').toLowerCase();
        let rows = approved;
        if (flag === 'no_products') rows = noProducts;
        if (flag === 'all_out_of_stock') rows = allOut;
        if (flag === 'no_coords') rows = approved.filter((s) => !(s.latitude && s.longitude));
        if (flag === 'inactive') rows = approved.filter((s) => !s.last_activity_at && !s.last_order_at);
        if (q) rows = rows.filter((s) => String(s.business_name || '').toLowerCase().includes(q));

        const tbody = document.getElementById('store-monitor-body');
        if (!rows.length) { tbody.innerHTML = emptyRow(8, 'فروشگاه‌ای در این دسته وجود ندارد'); return; }
        tbody.innerHTML = rows.map((s) => '<tr>' +
            '<td><strong>' + esc(s.business_name) + '</strong></td>' +
            '<td>' + (s.latitude && s.longitude
                ? '<span class="badge badge-success"><span class="dot"></span>معتبر</span>'
                : '<span class="badge badge-danger"><span class="dot"></span>نامعتبر</span>') + '</td>' +
            '<td class="col-num">' + UI.toFa(s.product_count || 0) + '</td>' +
            '<td class="col-num">' + UI.toFa(s.active_product_count || 0) + '</td>' +
            '<td class="col-num">' + UI.toFa(s.out_of_stock_products || 0) + '</td>' +
            '<td>' + datetime(s.last_activity_at) + '</td>' +
            '<td>' + datetime(s.last_order_at) + '</td>' +
            '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-secondary" data-mview="' + s.id + '">مشاهده</button>' +
            '</div></td></tr>').join('');
        tbody.querySelectorAll('[data-mview]').forEach((b) =>
            b.addEventListener('click', () => openVendorDetail(Number(b.dataset.mview))));
    }

    async function loadSystemMonitoring() {
        const grid = document.getElementById('system-health-grid');
        grid.innerHTML = '<div class="health-card"><div class="health-name">در حال بارگذاری...</div></div>';
        try {
            const res = await api.request('/admin/monitoring/system');
            const checks = res.checks || [];
            grid.innerHTML = checks.map((c) => '<div class="health-card ' + (c.status === 'ok' ? 'is-ok' : 'is-error') + '">' +
                '<div class="health-name">' + esc(c.key) + '</div>' +
                '<div class="health-status ' + (c.status === 'ok' ? '' : '') + '" style="color:' +
                    (c.status === 'ok' ? 'var(--color-success)' : 'var(--color-danger)') + '">' +
                    '<span class="dot"></span>' + (c.status === 'ok' ? 'سالم' : 'خطا') + '</div>' +
                '<div class="health-msg">' + esc(c.message) + '</div></div>').join('') +
                '<div class="health-card"><div class="health-name">زمان فعالیت سرور</div>' +
                '<div class="health-msg admin-mono">' + UI.toFa(Math.floor(res.uptimeSeconds / 60)) + ' دقیقه</div></div>' +
                '<div class="health-card"><div class="health-name">نسخه Node</div>' +
                '<div class="health-msg admin-mono">' + esc(res.nodeVersion) + '</div></div>' +
                '<div class="health-card"><div class="health-name">محیط اجرا</div>' +
                '<div class="health-msg">' + esc(res.environment) + '</div></div>';

            const failed = await api.request('/admin/monitoring/failed-operations?limit=10');
            const failedRoot = document.getElementById('failed-operations');
            const items = failed.items || [];
            failedRoot.innerHTML = items.length
                ? '<ul class="activity-list">' + items.map((f) => '<li class="activity-item">' +
                    '<span class="activity-dot is-failure">' + Icon.icon('alertTriangle', { size: 16 }) + '</span>' +
                    '<div class="activity-main"><div class="activity-title">' + esc(f.description || f.action) + '</div>' +
                    '<div class="activity-meta">' + datetime(f.created_at) + '</div></div></li>').join('') + '</ul>'
                : '<p class="page-subtitle">عملیات ناموفقی ثبت نشده است</p>';
        } catch (err) {
            console.error('System monitoring failed', err);
            grid.innerHTML = '<div class="health-card is-error"><div class="health-name">خطا</div>' +
                '<div class="health-msg">بارگذاری وضعیت سیستم ناموفق بود</div></div>';
        }
    }

    /* ============================================================
       MAP — store locations + validation
       ============================================================ */
    let adminStoreMap = null;

    async function loadMapSection() {
        try {
            const res = await api.request('/admin/monitoring/stores');
            const approved = res.approved || [];
            const withCoords = approved.filter((s) => s.latitude && s.longitude);
            const invalid = res.invalidCoords || [];

            document.getElementById('map-summary').innerHTML =
                kv('فروشگاه‌های دارای مختصات معتبر', UI.toFa(withCoords.length)) +
                kv('مختصات نامعتبر یا نامشخص', UI.toFa(invalid.length)) +
                kv('کل فروشگاه‌های تأیید شده', UI.toFa(approved.length));

            const tbody = document.getElementById('map-invalid-body');
            tbody.innerHTML = invalid.length ? invalid.map((v) => '<tr>' +
                '<td><strong>' + esc(v.business_name) + '</strong></td>' +
                '<td class="col-num" dir="ltr">' + esc(v.latitude === null ? 'null' : v.latitude) + ', ' +
                    esc(v.longitude === null ? 'null' : v.longitude) + '</td>' +
                '<td><button class="btn btn-sm btn-secondary" data-mapview="' + v.id + '">مشاهده</button></td></tr>').join('')
                : emptyRow(3, 'همه فروشگاه‌های تأیید شده مختصات معتبر دارند');

            tbody.querySelectorAll('[data-mapview]').forEach((b) =>
                b.addEventListener('click', () => openVendorDetail(Number(b.dataset.mapview))));

            // One marker per valid store on the shared MapLibre architecture.
            if (!adminStoreMap) {
                const container = document.getElementById('admin-store-map');
                if (container && withCoords.length) {
                    const first = withCoords[0];
                    adminStoreMap = await VendorMap.create({ container, center: [first.latitude, first.longitude], zoom: 11 });
                    if (adminStoreMap) withCoords.forEach((s) => adminStoreMap.addVendorMarker(s));
                }
            }
        } catch (err) {
            console.error('Map section failed', err);
        }
    }

    /* ============================================================
       REPORTS
       ============================================================ */
    function initReportFilters() {
        const root = document.getElementById('report-filters');
        root.innerHTML = filterBar([
            { type: 'date', key: 'r-from', label: 'از تاریخ' },
            { type: 'date', key: 'r-to', label: 'تا تاریخ' },
            { type: 'button', key: 'r-apply', label: 'اعمال بازه', btnClass: 'btn-primary' },
            { type: 'button', key: 'r-clear', label: 'پاک‌کردن', btnClass: 'btn-secondary' }
        ]) +
            '<div class="form-group"><label>&nbsp;</label><div style="display:flex;gap:var(--space-2);flex-wrap:wrap">' +
            '<button class="btn btn-secondary btn-sm" type="button" data-export="vendors">CSV فروشندگان</button>' +
            '<button class="btn btn-secondary btn-sm" type="button" data-export="orders">CSV سفارش‌ها</button>' +
            '<button class="btn btn-secondary btn-sm" type="button" data-export="products">CSV محصولات</button>' +
            '</div></div>';

        document.getElementById('r-apply').addEventListener('click', () => {
            filters.reports.from = document.getElementById('r-from').value;
            filters.reports.to = document.getElementById('r-to').value;
            loadReports();
        });
        document.getElementById('r-clear').addEventListener('click', () => {
            document.getElementById('r-from').value = '';
            document.getElementById('r-to').value = '';
            filters.reports = { from: '', to: '' };
            loadReports();
        });
        root.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', async () => {
            const kind = b.dataset.export;
            const params = new URLSearchParams();
            if (filters.reports.from) params.set('from', filters.reports.from);
            if (filters.reports.to) params.set('to', filters.reports.to);
            // The export routes require an Authorization header (window.open
            // cannot send one), so fetch the CSV and download it as a blob.
            try {
                const response = await fetch('/api/admin/reports/export/' + kind + '?' + params.toString(), {
                    headers: { Authorization: 'Bearer ' + (localStorage.getItem('authToken') || '') }
                });
                if (!response.ok) throw new Error('export failed');
                const blob = await response.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = kind + '-report.csv';
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                UI.showToast('خروجی CSV آماده شد', 'success');
            } catch (err) {
                UI.showToast('خروجی CSV ناموفق بود', 'error');
            }
        }));
    }

    async function loadReports() {
        const root = document.getElementById('reports-root');
        root.innerHTML = '<div class="panel"><div class="card-body"><p>در حال بارگذاری...</p></div></div>';
        try {
            const params = new URLSearchParams();
            if (filters.reports.from) params.set('from', filters.reports.from);
            if (filters.reports.to) params.set('to', filters.reports.to);
            const res = await api.request('/admin/reports?' + params.toString());
            renderReports(res);
        } catch (err) {
            console.error('Reports failed', err);
            root.innerHTML = '<div class="panel"><div class="card-body"><p class="page-subtitle">بارگذاری گزارش‌ها ناموفق بود</p></div></div>';
        }
    }

    function renderReports(r) {
        const root = document.getElementById('reports-root');
        const avail = r.productAvailability || {};
        const storeRows = (r.storePerformance || []).slice(0, 10);
        const maxStoreOrders = Math.max(1, ...storeRows.map((s) => s.order_count));
        const topRows = (r.topProducts || []).slice(0, 10);
        const maxTop = Math.max(1, ...topRows.map((p) => p.units_sold));
        const cust = r.customerActivity || {};

        root.innerHTML =
            '<div class="admin-kv" style="margin-bottom:var(--space-5)">' +
                kv('کل محصولات', UI.toFa(avail.total || 0)) +
                kv('محصولات فعال', UI.toFa(avail.active || 0)) +
                kv('محصولات ناموجود', UI.toFa(avail.out_of_stock || 0)) +
                kv('موجودی کم (۵ یا کمتر)', UI.toFa(avail.low_stock || 0)) +
                kv('کل مشتریان', UI.toFa(cust.total_customers || 0)) +
                kv('مشتریان با سفارش', UI.toFa(cust.with_orders || 0)) +
            '</div>' +
            '<div class="admin-grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">' +
                '<section class="panel"><div class="card-head"><h2>عملکرد فروشگاه‌ها</h2></div><div class="card-body">' +
                    (storeRows.length ? '<div class="admin-bars">' + storeRows.map((s) =>
                        '<div class="admin-bar-row"><span title="' + esc(s.business_name) + '">' + esc(String(s.business_name).slice(0, 16)) + '</span>' +
                        '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round((s.order_count / maxStoreOrders) * 100) + '%"></div></div>' +
                        '<span class="bar-value">' + UI.toFa(s.order_count) + ' سفارش</span></div>').join('') + '</div>'
                        : '<p class="page-subtitle">داده‌ای وجود ندارد</p>') +
                '</div></section>' +
                '<section class="panel"><div class="card-head"><h2>پرفروش‌ترین محصولات</h2></div><div class="card-body">' +
                    (topRows.length ? '<div class="admin-bars">' + topRows.map((p) =>
                        '<div class="admin-bar-row"><span title="' + esc(p.name) + '">' + esc(String(p.name).slice(0, 16)) + '</span>' +
                        '<div class="bar-track"><div class="bar-fill bar-success" style="width:' + Math.round((p.units_sold / maxTop) * 100) + '%"></div></div>' +
                        '<span class="bar-value">' + UI.toFa(p.units_sold) + ' واحد</span></div>').join('') + '</div>'
                        : '<p class="page-subtitle">داده‌ای وجود ندارد</p>') +
                '</div></section>' +
            '</div>' +
            '<section class="panel" style="margin-top:var(--space-5)"><div class="card-head"><h2>روند ثبت‌نام فروشندگان</h2></div>' +
            '<div class="table-wrap"><table class="data-table"><thead><tr>' +
            '<th scope="row">تاریخ</th><th scope="row">تعداد ثبت‌نام</th></tr></thead><tbody>' +
            (r.vendorGrowth && r.vendorGrowth.length ? r.vendorGrowth.map((g) => '<tr><td>' + date(g.day) + '</td>' +
                '<td class="col-num">' + UI.toFa(g.count) + '</td></tr>').join('')
                : '<tr><td colspan="2"><p class="page-subtitle" style="padding:var(--space-4)">داده‌ای وجود ندارد</p></td></tr>') +
            '</tbody></table></div></section>';
    }


    /* ============================================================
       ACTIVITY (audit log — read-only)
       ============================================================ */
    function initActivityFilters(actions) {
        const root = document.getElementById('activity-filters');
        const actionOpts = [{ value: '', label: 'همه عملیات‌ها', selected: true }]
            .concat((actions || []).map((a) => ({ value: a, label: a })));
        root.innerHTML = filterBar([
            { type: 'select', key: 'a-action', label: 'عملیات', options: actionOpts },
            { type: 'select', key: 'a-entity', label: 'نوع موجودیت', options: [
                { value: '', label: 'همه', selected: true },
                { value: 'vendor', label: 'فروشنده' },
                { value: 'product', label: 'محصول' },
                { value: 'order', label: 'سفارش' },
                { value: 'customer', label: 'مشتری' },
                { value: 'user', label: 'کاربر' },
                { value: 'notification', label: 'اعلان' },
                { value: 'setting', label: 'تنظیمات' }
            ] },
            { type: 'select', key: 'a-success', label: 'نتیجه', options: [
                { value: '', label: 'همه', selected: true },
                { value: '1', label: 'موفق' },
                { value: '0', label: 'ناموفق' }
            ] }
        ]);
        document.getElementById('a-action').addEventListener('change', (e) => { filters.activity.action = e.target.value; filters.activity.page = 1; loadActivity(); });
        document.getElementById('a-entity').addEventListener('change', (e) => { filters.activity.entityType = e.target.value; filters.activity.page = 1; loadActivity(); });
        document.getElementById('a-success').addEventListener('change', (e) => { filters.activity.success = e.target.value; filters.activity.page = 1; loadActivity(); });
    }

    async function loadActivity() {
        const tbody = document.getElementById('activity-table-body');
        tbody.innerHTML = rowLoading(6);
        try {
            const f = filters.activity;
            const params = new URLSearchParams({ page: String(f.page), limit: String(PER_PAGE) });
            if (f.action) params.set('action', f.action);
            if (f.entityType) params.set('entityType', f.entityType);
            if (f.success) params.set('success', f.success);
            const res = await api.request('/admin/activity?' + params.toString());
            if (!f.action && (res.actions || []).length) initActivityFilters(res.actions);
            renderActivity(res.items || []);
            renderPagination('activity-pagination', res.page, res.limit, res.total, (p) => { filters.activity.page = p; loadActivity(); });
        } catch (err) {
            console.error('Activity load failed', err);
            tbody.innerHTML = emptyRow(6, 'بارگذاری ناموفق بود');
        }
    }

    function renderActivity(items) {
        const tbody = document.getElementById('activity-table-body');
        if (!items.length) { tbody.innerHTML = emptyRow(6, 'رویدادی ثبت نشده است'); return; }
        tbody.innerHTML = items.map((a) => '<tr>' +
            '<td>' + datetime(a.created_at) + '</td>' +
            '<td>' + esc(a.actor_role || '—') + '</td>' +
            '<td class="admin-mono">' + esc(a.action || '—') + '</td>' +
            '<td>' + (a.entity_type ? esc(a.entity_type) + ' #' + UI.toFa(a.entity_id) : '—') + '</td>' +
            '<td>' + (a.success === 1
                ? '<span class="badge badge-success"><span class="dot"></span>موفق</span>'
                : '<span class="badge badge-danger"><span class="dot"></span>ناموفق</span>') + '</td>' +
            '<td>' + esc(a.description || '—') + '</td>' +
        '</tr>').join('');
    }

    function exportActivityCsv() {
        const f = filters.activity;
        const params = new URLSearchParams();
        if (f.action) params.set('action', f.action);
        if (f.entityType) params.set('entityType', f.entityType);
        if (f.success) params.set('success', f.success);
        window.open('/api/admin/activity/export?' + params.toString(), '_blank');
    }

    /* ============================================================
       NOTIFICATIONS
       ============================================================ */
    async function loadNotifications() {
        const root = document.getElementById('notifications-root');
        root.innerHTML = '<p class="page-subtitle" style="padding:var(--space-4)">در حال بارگذاری...</p>';
        try {
            const res = await api.request('/admin/notifications');
            const items = res.notifications || [];
            root.innerHTML = items.length ? items.map((n) => '<div class="notif-item' + (n.is_read ? '' : ' is-unread') + '">' +
                '<span class="notif-dot">' + Icon.icon(n.type === 'error' ? 'alertTriangle' : 'mail', { size: 16 }) + '</span>' +
                '<div class="notif-main"><div class="notif-title">' + esc(n.title) + '</div>' +
                (n.body ? '<div class="notif-body">' + esc(n.body) + '</div>' : '') +
                '<div class="notif-time">' + datetime(n.created_at) + '</div></div>' +
                (n.is_read ? '' : '<button class="btn btn-sm btn-secondary" data-nread="' + n.id + '">خوانده شد</button>') +
                '</div>').join('')
                : '<p class="page-subtitle" style="padding:var(--space-4)">اعلانی وجود ندارد</p>';
            root.querySelectorAll('[data-nread]').forEach((b) => b.addEventListener('click', async () => {
                try {
                    await api.request('/admin/notifications/' + b.dataset.nread + '/read', { method: 'PUT' });
                    loadNotifications();
                    AdminShell.refreshCounts();
                } catch (err) { UI.showToast('ثبت وضعیت خوانده‌شده ناموفق بود', 'error'); }
            }));
        } catch (err) {
            console.error('Notifications failed', err);
            root.innerHTML = '<p class="page-subtitle" style="padding:var(--space-4)">بارگذاری ناموفق بود</p>';
        }
    }

    /* ============================================================
       SETTINGS
       ============================================================ */
    async function loadSettings() {
        const root = document.getElementById('settings-root');
        root.innerHTML = '<div class="panel"><div class="card-body"><p>در حال بارگذاری...</p></div></div>';
        try {
            const res = await api.request('/admin/settings');
            const s = res.settings || {};
            const roles = res.roles || [];
            root.innerHTML =
                '<section class="panel" style="margin-bottom:var(--space-5)"><div class="card-head"><h2>اعلان‌ها</h2></div>' +
                '<div class="card-body"><form id="settings-form">' +
                    settingToggle('notifications.pending_vendors', 'اعلان درخواست فروشنده جدید', s['notifications.pending_vendors']) +
                    settingToggle('notifications.store_all_unavailable', 'اعلان فروشگاه با همه محصولات ناموجود', s['notifications.store_all_unavailable']) +
                    settingToggle('notifications.failed_operations', 'اعلان عملیات ناموفق', s['notifications.failed_operations']) +
                '<div style="margin-top:var(--space-4)"><button class="btn btn-primary" type="submit">ذخیره تنظیمات</button></div></form></div></section>' +
                '<section class="panel"><div class="card-head"><h2>معماری دسترسی آینده</h2></div>' +
                '<div class="card-body">' +
                '<p class="page-subtitle" style="margin-bottom:var(--space-4)">نقش‌های زیر برای راه‌اندازی کنترل دسترسی مبتنی بر نقش (RBAC) طراحی شده‌اند. ' +
                'در حال حاضر سیستم از نقش واحد ادمین استفاده می‌کند و همه دسترسی‌ها روی سرور اعمال می‌شوند. ' +
                'هیچ کاربر یا نقش فیکسی ساخته نمی‌شود.</p>' +
                '<div class="table-wrap"><table class="data-table"><thead><tr>' +
                '<th scope="row">نقش</th><th scope="row">توضیحات</th><th scope="row">وضعیت</th></tr></thead><tbody>' +
                roles.map((r) => '<tr><td><strong>' + esc(r.label) + '</strong><br><small class="page-subtitle admin-mono">' + esc(r.name) + '</small></td>' +
                    '<td>' + esc(r.description) + '</td>' +
                    '<td>' + (r.active
                        ? '<span class="badge badge-success"><span class="dot"></span>فعال</span>'
                        : '<span class="badge badge-neutral"><span class="dot"></span>غیرفعال (آینده)</span>') + '</td></tr>').join('') +
                '</tbody></table></div></div></section>';

            root.querySelector('#settings-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                const settings = {};
                ['notifications.pending_vendors', 'notifications.store_all_unavailable', 'notifications.failed_operations'].forEach((k) => {
                    const el = root.querySelector('#set-' + k.replace(/\./g, '-'));
                    if (el) settings[k] = el.checked ? 'enabled' : 'disabled';
                });
                try {
                    const res2 = await api.request('/admin/settings', { method: 'PUT', body: JSON.stringify({ settings }) });
                    if (res2.success) UI.showToast('تنظیمات ذخیره شد', 'success');
                } catch (err) { UI.showToast(err.message || 'ذخیره تنظیمات ناموفق بود', 'error'); }
            });
        } catch (err) {
            console.error('Settings failed', err);
            root.innerHTML = '<div class="panel"><div class="card-body"><p class="page-subtitle">بارگذاری ناموفق بود</p></div></div>';
        }
    }

    function settingToggle(key, label, value) {
        const id = 'set-' + key.replace(/\./g, '-');
        return '<div class="form-group" style="display:flex;align-items:center;gap:var(--space-3);margin-bottom:var(--space-3)">' +
            '<input type="checkbox" id="' + id + '" style="width:18px;height:18px"' + (value === 'enabled' ? ' checked' : '') + '>' +
            '<label for="' + id + '" style="margin:0">' + esc(label) + '</label></div>';
    }

    /* ============================================================
       VENDOR ACTION WIRING (approve / reject / suspend / reactivate)
       ============================================================ */
    async function approveVendor(vendorId) {
        const ok = await UI.confirmAction({
            title: 'تأیید فروشنده', message: 'آیا این فروشنده تأیید می‌شود؟', confirmText: 'تأیید', cancelText: 'انصراف'
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendorId + '/approve', { method: 'PUT' });
            if (res.success) { UI.showToast('فروشنده تأیید شد', 'success'); reloadCurrent(); }
        } catch (err) { UI.showToast(err.message || 'تأیید ناموفق بود', 'error'); }
    }

    async function rejectVendor(vendorId) {
        const ok = await UI.confirmAction({
            title: 'رد فروشنده', message: 'آیا این فروشنده رد می‌شود؟', confirmText: 'رد کردن', cancelText: 'انصراف', danger: true
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendorId + '/reject', { method: 'PUT' });
            if (res.success) { UI.showToast('فروشنده رد شد', 'success'); reloadCurrent(); }
        } catch (err) { UI.showToast(err.message || 'رد ناموفق بود', 'error'); }
    }

    async function suspendVendor(vendorId) {
        const ok = await UI.confirmAction({
            title: 'تعلیق فروشنده',
            message: 'این فروشنده از لیست فروشگاه‌های مشتری حذف می‌شود. ادامه می‌دهید؟',
            confirmText: 'تعلیق', cancelText: 'انصراف', danger: true
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendorId + '/suspend', { method: 'PUT', body: JSON.stringify({}) });
            if (res.success) { UI.showToast('فروشنده تعلیق شد', 'success'); reloadCurrent(); }
        } catch (err) { UI.showToast(err.message || 'تعلیق ناموفق بود', 'error'); }
    }

    async function reactivateVendor(vendorId) {
        const ok = await UI.confirmAction({
            title: 'فعال‌سازی مجدد فروشنده', message: 'این فروشنده دوباره در لیست فروشگاه‌ها ظاهر می‌شود.',
            confirmText: 'فعال‌سازی', cancelText: 'انصراف'
        });
        if (!ok) return;
        try {
            const res = await api.request('/admin/vendors/' + vendorId + '/reactivate', { method: 'PUT' });
            if (res.success) { UI.showToast('فروشنده فعال شد', 'success'); reloadCurrent(); }
        } catch (err) { UI.showToast(err.message || 'فعال‌سازی ناموفق بود', 'error'); }
    }

    function reloadCurrent() {
        const active = document.querySelector('.admin-section.is-active');
        if (!active) return;
        const id = active.id.replace('sec-', '');
        if (id === 'vendors') loadVendors();
        else if (id === 'vendor-detail') {
            const title = document.getElementById('admin-page-title').textContent;
            // stay on detail: re-fetch via the vendor id kept on the root element
            const root = document.getElementById('vendor-detail-root');
            const back = root && root.querySelector('[data-back]');
            if (back) loadVendors();
        }
        else if (id === 'dashboard') loadDashboard();
        else if (id === 'customers') loadCustomers();
        AdminShell.refreshCounts();
    }

    /* ============================================================
       BOOTSTRAP
       ============================================================ */
    const SECTION_LOADERS = {
        dashboard: loadDashboard,
        vendors: () => { if (!filters.vendors.initialized) { initVendorFilters(); filters.vendors.initialized = true; } loadVendors(); },
        products: () => { if (!filters.products.initialized) { initProductFilters(); filters.products.initialized = true; } loadProducts(); },
        orders: () => { if (!filters.orders.initialized) { initOrderFilters(); filters.orders.initialized = true; } loadOrders(); },
        customers: () => { if (!filters.customers.initialized) { initCustomerFilters(); filters.customers.initialized = true; } loadCustomers(); },
        monitoring: () => { loadStoreMonitoring(); loadSystemMonitoring(); },
        map: loadMapSection,
        reports: () => { if (!filters.reports.initialized) { initReportFilters(); filters.reports.initialized = true; } loadReports(); },
        activity: () => { if (!filters.activity.initialized) { initActivityFilters(); filters.activity.initialized = true; } loadActivity(); },
        notifications: loadNotifications,
        settings: loadSettings
    };

    async function checkAuthAndLoadAdmin() {
        const token = localStorage.getItem('authToken');
        if (!token) { window.location.href = '/login.html?next=/admin.html'; return; }
        try {
            const response = await api.getProfile();
            if (!response.success) throw new Error('auth');
            if (response.user.role !== 'admin') {
                UI.showToast('دسترسی غیرمجاز. نیاز به حساب مدیر است.', 'error');
                setTimeout(() => { window.location.href = '/'; }, 1000);
                return;
            }
            // Section loader for the hash the user landed on
            const initial = (location.hash || '').replace('#', '');
            const target = AdminShell.sectionById[initial] ? initial : 'dashboard';
            const loader = SECTION_LOADERS[target];
            if (loader) loader();

            window.addEventListener('admin:section', (e) => {
                const loader2 = SECTION_LOADERS[e.detail.id];
                if (loader2) loader2();
            });
            window.addEventListener('admin:refresh', () => {
                const active = document.querySelector('.admin-section.is-active');
                if (!active) return;
                const loader3 = SECTION_LOADERS[active.id.replace('sec-', '')];
                if (loader3) loader3();
            });

            // Global delegated actions
            document.addEventListener('click', (e) => {
                const vview = e.target.closest('[data-vview]');
                if (vview) { openVendorDetail(Number(vview.dataset.vview)); return; }
                const approve = e.target.closest('[data-approve]');
                if (approve) { approveVendor(Number(approve.dataset.approve)); return; }
                const reject = e.target.closest('[data-reject]');
                if (reject) { rejectVendor(Number(reject.dataset.reject)); return; }
                const suspend = e.target.closest('[data-suspend]');
                if (suspend) { suspendVendor(Number(suspend.dataset.suspend)); return; }
                const reactivate = e.target.closest('[data-reactivate]');
                if (reactivate) { reactivateVendor(Number(reactivate.dataset.reactivate)); return; }
            });

            // Monitoring tabs
            document.getElementById('monitoring-tabs').addEventListener('click', (e) => {
                const tab = e.target.closest('[data-mtab]');
                if (!tab) return;
                document.querySelectorAll('[data-mtab]').forEach((t) => t.classList.toggle('is-active', t === tab));
                const stores = document.getElementById('monitoring-stores');
                const system = document.getElementById('monitoring-system');
                stores.hidden = tab.dataset.mtab !== 'stores';
                system.hidden = tab.dataset.mtab !== 'system';
                if (tab.dataset.mtab === 'system') loadSystemMonitoring();
            });

            const exportBtn = document.getElementById('activity-export');
            if (exportBtn) {
                exportBtn.innerHTML = Icon.icon('share', { size: 15 }) + ' خروجی CSV';
                exportBtn.addEventListener('click', exportActivityCsv);
            }
            const readAll = document.getElementById('notif-read-all');
            if (readAll) {
                readAll.innerHTML = Icon.icon('check', { size: 15 }) + ' خواندن همه';
                readAll.addEventListener('click', async () => {
                    try {
                        await api.request('/admin/notifications/read-all', { method: 'PUT' });
                        loadNotifications();
                        AdminShell.refreshCounts();
                    } catch (err) { UI.showToast('عملیات ناموفق بود', 'error'); }
                });
            }

            // Store-monitor filters (built once)
            initStoreMonitorFilters();
        } catch (error) {
            localStorage.removeItem('authToken');
            window.location.href = '/login.html?next=/admin.html';
        }
    }

    document.addEventListener('app:ready', checkAuthAndLoadAdmin);
})();

