/* Admin management center — application shell.
 *
 * Sidebar navigation with collapse/expand, a mobile drawer below 1024px,
 * active-section indication, live notification counts, and section routing
 * via hash. Persian RTL is preserved throughout; no fake statistics.
 */
(function () {
    'use strict';

    const STORAGE_KEY = 'adminSidebarCollapsed';

    const SECTIONS = [
        { id: 'dashboard', label: 'داشبورد', icon: 'dashboard', sub: 'مرور کلی وضعیت بازارچه', group: 'اصلی' },
        { id: 'vendors', label: 'مدیریت فروشندگان', icon: 'store', sub: 'تأیید، رد و تعلیق فروشندگان', group: 'فروشندگان' },
        { id: 'products', label: 'مدیریت محصولات', icon: 'package', sub: 'محصولات همه فروشگاه‌ها', group: 'فروشندگان' },
        { id: 'orders', label: 'مدیریت سفارش‌ها', icon: 'clipboardList', sub: 'مشاهده و تغییر وضعیت سفارش‌ها', group: 'فروش' },
        { id: 'customers', label: 'مدیریت مشتریان', icon: 'users', sub: 'حساب‌ها و تاریخچه سفارش مشتریان', group: 'فروش' },
        { id: 'monitoring', label: 'مانیتورینگ', icon: 'chart', sub: 'سلامت فروشگاه‌ها و سیستم', group: 'مانیتورینگ' },
        { id: 'map', label: 'نقشه فروشگاه‌ها', icon: 'map', sub: 'موقعیت مکانی و اعتبارسنجی', group: 'مانیتورینگ' },
        { id: 'reports', label: 'گزارش‌ها و تحلیل', icon: 'chart', sub: 'گزارش‌های واقعی با خروجی CSV', group: 'گزارش' },
        { id: 'activity', label: 'تاریخچه فعالیت', icon: 'list', sub: 'لاگ ممیزی رویدادهای سیستم', group: 'گزارش' },
        { id: 'notifications', label: 'اعلان‌ها', icon: 'mail', sub: 'اعلان‌های عملیاتی', group: 'سیستم' },
        { id: 'settings', label: 'تنظیمات', icon: 'cog', sub: 'تنظیمات و کنترل دسترسی', group: 'سیستم' }
    ];

    const sectionById = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

    /* ---------- Sidebar rendering ---------- */
    function renderSidebar() {
        const nav = document.getElementById('admin-nav');
        if (!nav) return;
        const groups = [];
        for (const s of SECTIONS) {
            let g = groups.find((x) => x.label === s.group);
            if (!g) { g = { label: s.group, items: [] }; groups.push(g); }
            g.items.push(s);
        }
        nav.innerHTML = groups.map((g) => `
            <div class="admin-nav-group">
                <div class="admin-nav-group-label">${g.label}</div>
                ${g.items.map((s) => `
                    <button class="admin-nav-link" type="button" data-section="${s.id}" aria-current="false">
                        ${Icon.icon(s.icon, { size: 18 })}
                        <span class="label">${s.label}</span>
                        <span class="nav-count" data-count="${s.id}" hidden></span>
                    </button>`).join('')}
            </div>`).join('');
    }

    function setActiveSection(id) {
        // Detail sections (vendor-detail, order-detail, customer-detail) exist in
        // the DOM but not in SECTIONS; fall back to the DOM element when present.
        const domSection = document.getElementById('sec-' + id);
        const section = domSection ? { id } : (sectionById[id] || SECTIONS[0]);
        document.querySelectorAll('.admin-section').forEach((el) => {
            el.classList.toggle('is-active', el.id === 'sec-' + section.id);
        });
        document.querySelectorAll('[data-section]').forEach((el) => {
            const on = el.dataset.section === section.id;
            el.classList.toggle('is-active', on);
            el.setAttribute('aria-current', on ? 'page' : 'false');
        });
        if (!domSection) {
            document.getElementById('admin-page-title').textContent = section.label;
            document.getElementById('admin-page-sub').textContent = section.sub;
        }
    }

    function openSection(id) {
        if (!sectionById[id]) id = 'dashboard';
        setActiveSection(id);
        if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
        closeDrawer();
        window.dispatchEvent(new CustomEvent('admin:section', { detail: { id } }));
    }

    /* ---------- Collapse (desktop) ---------- */
    function applyCollapsed(collapsed) {
        const shell = document.getElementById('admin-shell');
        shell.classList.toggle('is-collapsed', collapsed);
        const btn = document.getElementById('admin-collapse');
        btn.setAttribute('aria-label', collapsed ? 'باز کردن منو' : 'جمع کردن منو');
        btn.querySelector('.collapse-label').textContent = collapsed ? '' : 'جمع کردن منو';
        try { UI.store.set(STORAGE_KEY, collapsed); } catch { /* storage blocked */ }
    }

    function isCollapsed() {
        return document.getElementById('admin-shell').classList.contains('is-collapsed');
    }

    /* ---------- Mobile drawer ---------- */
    function isMobile() { return window.matchMedia('(max-width: 1023px)').matches; }

    function openDrawer() {
        if (!isMobile()) return;
        document.getElementById('admin-sidebar').classList.add('is-open');
        document.getElementById('admin-scrim').classList.add('is-visible');
    }
    function closeDrawer() {
        document.getElementById('admin-sidebar').classList.remove('is-open');
        document.getElementById('admin-scrim').classList.remove('is-visible');
    }

    /* ---------- Notification counts ---------- */
    async function refreshCounts() {
        try {
            const res = await api.request('/admin/notifications');
            if (!res || !res.success) return;
            const unread = res.unreadCount || 0;
            const badge = document.querySelector('[data-count="notifications"]');
            if (badge) {
                badge.hidden = !unread;
                badge.textContent = UI.toFa(unread);
                badge.classList.toggle('is-alert', unread > 0);
            }
            // Pending vendor applications feed the vendor-section badge.
            const pending = (res.notifications || []).filter((n) => n.type === 'new_pending_vendor');
            const vbadge = document.querySelector('[data-count="vendors"]');
            if (vbadge) {
                vbadge.hidden = !pending.length;
                vbadge.textContent = UI.toFa(pending.length);
                vbadge.classList.toggle('is-alert', pending.length > 0);
            }
        } catch { /* counts are best-effort */ }
    }

    /* ---------- Init ---------- */
    function init() {
        renderSidebar();

        const stored = UI.store.get(STORAGE_KEY, false);
        applyCollapsed(!!stored && !isMobile());

        const initial = (location.hash || '').replace('#', '');
        setActiveSection(sectionById[initial] ? initial : 'dashboard');

        document.getElementById('admin-nav').addEventListener('click', (e) => {
            const link = e.target.closest('[data-section]');
            if (link) openSection(link.dataset.section);
        });
        document.getElementById('admin-collapse').addEventListener('click', () => applyCollapsed(!isCollapsed()));
        document.getElementById('admin-hamburger').addEventListener('click', openDrawer);
        document.getElementById('admin-scrim').addEventListener('click', closeDrawer);
        window.addEventListener('resize', () => { if (!isMobile()) closeDrawer(); });
        window.addEventListener('hashchange', () => {
            const id = (location.hash || '').replace('#', '');
            if (sectionById[id]) setActiveSection(id);
        });

        document.getElementById('admin-refresh')?.addEventListener('click', () => {
            window.dispatchEvent(new CustomEvent('admin:refresh'));
        });

        const refresh = document.getElementById('admin-refresh');
        if (refresh) refresh.innerHTML = Icon.icon('refresh', { size: 16 }) + '<span>بروزرسانی</span>';

        refreshCounts();
        setInterval(refreshCounts, 60000);
    }

    window.AdminShell = {
        init, openSection, setActiveSection, refreshCounts, SECTIONS, sectionById
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
