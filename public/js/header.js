/* Shared header + mobile nav injection.
   Reads the page's <body data-area="customer|vendor|admin"> to pick nav links.
   Preserves every existing route (no backend changes). */
(function () {
    'use strict';

    const BRAND = 'بازارچه خیابانی';
    const SHORT = 'بازارچه';
    const SELLER_REGISTER_URL = '/vendor-register.html';

    /* Seller acquisition CTA — guests only, customer-facing pages.
       Vendors already sell; admins manage; so neither sees it. */
    function showSellerCta(area, user) {
        return !user && area === 'customer';
    }

    function sellerCtaHtml(extraClass) {
        return `<a class="btn btn-primary ${extraClass}" href="${SELLER_REGISTER_URL}"
             data-seller-cta="header">${Icon.icon('store', { size: 16 })}<span>ثبت مغازه</span></a>`;
    }

    function navFor(area, user, vendor) {
        const items = [];
        if (area === 'vendor') {
            items.push({ href: '/vendor-dashboard.html', icon: 'dashboard', label: 'پنل فروشنده' });
            items.push({ href: '/vendor-dashboard.html#products', icon: 'package', label: 'محصولات' });
            items.push({ href: '/vendor-dashboard.html#location', icon: 'mapPin', label: 'موقعیت' });
        } else if (area === 'admin') {
            items.push({ href: '/admin.html', icon: 'dashboard', label: 'پنل مدیریت' });
            items.push({ href: '/admin.html#vendors', icon: 'users', label: 'فروشندگان' });
        } else {
            items.push({ href: '/', icon: 'home', label: 'خانه' });
            items.push({ href: '/search.html', icon: 'search', label: 'جستجو در بازار' });
            items.push({ href: '/orders.html', icon: 'clipboardList', label: 'سفارش‌ها' });
        }
        return items;
    }

    function userMenuItems(area, user, vendor) {
        const items = [];
        if (user?.role === 'vendor' || vendor) {
            items.push({ href: '/vendor-dashboard.html', icon: 'dashboard', label: 'پنل فروشنده' });
        }
        if (user?.role === 'admin') {
            items.push({ href: '/admin.html', icon: 'dashboard', label: 'پنل مدیریت' });
            return items;
        }
        items.push({ href: '/cart.html', icon: 'cart', label: 'سبد خرید' });
        items.push({ href: '/orders.html', icon: 'package', label: 'سفارش‌های من' });
        items.push({ href: '/profile.html', icon: 'user', label: 'حساب من' });
        return items;
    }

    function mobileNavFor(area, user, vendor) {
        if (area === 'vendor') {
            return [
                { href: '/', icon: 'home', label: 'خانه' },
                { href: '/vendor-dashboard.html', icon: 'dashboard', label: 'پنل فروشنده' },
                { href: '/vendor-dashboard.html#products', icon: 'package', label: 'محصولات' },
                { href: '/vendor-dashboard.html#location', icon: 'mapPin', label: 'موقعیت' }
            ];
        }
        if (area === 'admin') {
            return [
                { href: '/', icon: 'home', label: 'خانه' },
                { href: '/admin.html', icon: 'dashboard', label: 'مدیریت' },
                { href: '/admin.html#vendors', icon: 'users', label: 'فروشندگان' }
            ];
        }
        return [
            { href: '/', icon: 'home', label: 'خانه' },
            { href: '/search.html', icon: 'search', label: 'جستجو' },
            { href: '/cart.html', icon: 'cart', label: 'سبد', badge:  true },
            { href: '/orders.html', icon: 'clipboardList', label: 'سفارش‌ها' },
            /* Seller CTA closes the bottom bar for guests (5 slots max). */
            ...(showSellerCta(area, user)
                ? [{ href: SELLER_REGISTER_URL, icon: 'store', label: 'ثبت مغازه', sellerCta: true }]
                : [])
        ];
    }

    function renderHeader(area, user, vendor) {
        const header = document.querySelector('header.header');
        if (!header) return;

        const nav = navFor(area, user, vendor);
        const menu = userMenuItems(area, user, vendor);
        const greeting = user ? UI.escapeHtml(user.name) : '';

        const navHtml = nav.map((i) =>
            `<a class="nav-link" href="${i.href}">${Icon.icon(i.icon, { size: 18 })}<span>${i.label}</span></a>`
        ).join('');

        const menuHtml = menu.map((i) =>
            `<a class="dropdown-item" href="${i.href}">${Icon.icon(i.icon, { size: 18 })}<span>${i.label}</span></a>`
        ).join('');

        const avatarText = user ? UI.escapeHtml((user.name || '?').trim().charAt(0)) : '؟';

        header.innerHTML = `
        <div class="container">
            <a class="logo" href="/" aria-label="${BRAND}">
                <span class="logo-mark">${Icon.icon('store', { size: 20 })}</span>
                <span class="logo-text">${BRAND}<small>بازار محله شما</small></span>
            </a>
            <nav class="nav" aria-label="ناوبری اصلی">
                <div class="nav-links">${navHtml}</div>
                <div class="nav-actions"></div>
            </nav>
        </div>`;

        const actions = header.querySelector('.nav-actions');
        actions.style.cssText = 'display:flex;align-items:center;gap:12px';

        if (user) {
            const cartHtml = (area !== 'vendor' && area !== 'admin')
                ? `<a class="cart-link" href="/cart.html" aria-label="سبد خرید">
                     ${Icon.icon('cart', { size: 20 })}
                     <span class="cart-badge is-empty" data-cart-count>۰</span>
                   </a>`
                : '';
            actions.innerHTML = `
                <div class="user-menu">
                    ${cartHtml}
                    <div class="dropdown">
                        <button class="dropdown-toggle" id="dropdown-toggle" aria-haspopup="true" aria-expanded="false">
                            <span class="user-chip">
                                <span class="user-avatar">${avatarText}</span>
                                <span class="user-name">${greeting}</span>
                            </span>
                            ${Icon.icon('chevronDown', { size: 16 })}
                        </button>
                        <div class="dropdown-menu" id="dropdown-menu" role="menu">
                            ${menuHtml}
                            <div class="dropdown-divider"></div>
                            <button class="dropdown-item is-danger" id="logout-btn" type="button" role="menuitem">
                                ${Icon.icon('logout', { size: 18 })}<span>خروج</span>
                            </button>
                        </div>
                    </div>
                </div>`;
        } else if (showSellerCta(area, user)) {
            /* One primary per view: the seller CTA carries the orange fill,
               sign-up / log-in stay reachable but step back to secondary. */
            actions.innerHTML = `
                <div class="auth-buttons auth-buttons--seller">
                    <a class="btn btn-secondary" href="/login.html">ورود</a>
                    <a class="btn btn-secondary" href="/register.html">ثبت‌نام</a>
                    ${sellerCtaHtml('btn-seller')}
                </div>`;
        } else {
            actions.innerHTML = `
                <div class="auth-buttons">
                    <a class="btn btn-secondary" href="/login.html">ورود</a>
                    <a class="btn btn-primary" href="/register.html">ثبت‌نام</a>
                </div>`;
        }

        wireDropdown(header);
        wireLogout();
    }

    function renderMobileNav(area, user, vendor) {
        const existing = document.querySelector('.mobile-nav');
        if (existing) existing.remove();

        const items = mobileNavFor(area, user, vendor);
        const nav = document.createElement('nav');
        nav.className = 'mobile-nav';
        nav.setAttribute('aria-label', 'ناوبری موبایل');
        nav.innerHTML = `<ul>${items.map((i) => `
            <li><a href="${i.href}" ${i.badge ? 'data-mob-cart' : ''}
                ${i.sellerCta ? 'data-seller-cta="mobile" class="is-seller-cta"' : ''}>
                ${Icon.icon(i.icon, { size: 22 })}
                <span>${i.label}</span>
                ${i.badge ? `<span class="mob-badge is-empty" data-cart-count>۰</span>` : ''}
            </a></li>`).join('')}</ul>`;

        document.body.appendChild(nav);
        document.body.classList.add('has-mobile-nav');
        markActive(nav);
    }

    function markActive(scope) {
        const path = location.pathname;
        scope.querySelectorAll('a[href]').forEach((a) => {
            const href = a.getAttribute('href').split('#')[0];
            if (!href || href === '#') return;
            const normalized = href === '/' ? '/index.html' : href;
            const current = path === '/' ? '/index.html' : path;
            if (normalized === current) a.classList.add('is-active');
        });
    }

    function wireDropdown(scope) {
        const toggle = scope.querySelector('#dropdown-toggle');
        const menu = document.getElementById('dropdown-menu');
        if (!toggle || !menu) return;

        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = menu.classList.toggle('show');
            toggle.setAttribute('aria-expanded', String(open));
        });
        document.addEventListener('click', (e) => {
            if (!menu.contains(e.target) && !toggle.contains(e.target)) {
                menu.classList.remove('show');
                toggle.setAttribute('aria-expanded', 'false');
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && menu.classList.contains('show')) {
                menu.classList.remove('show');
                toggle.setAttribute('aria-expanded', 'false');
                toggle.focus();
            }
        });
    }

    function wireLogout() {
        const btn = document.getElementById('logout-btn');
        if (!btn || btn.dataset.wired) return;
        btn.dataset.wired = '1';
        btn.addEventListener('click', async () => {
            await UI.confirmAction({
                title: 'خروج از حساب',
                message: 'آیا از حساب کاربری خود خارج می‌شوید؟',
                confirmText: 'خروج',
                cancelText: 'انصراف',
                danger: true
            }).then((ok) => {
                if (!ok) return;
                api.setToken(null);
                localStorage.removeItem('cart');
                localStorage.removeItem('checkouts');
                window.location.href = '/login.html';
            });
        });
    }

    function renderFooter() {
        const footer = document.querySelector('footer.footer');
        if (!footer || footer.dataset.rendered === '1') return;
        footer.dataset.rendered = '1';
        footer.innerHTML = `
        <div class="container">
            <div class="footer-brand">
                <span class="logo-mark">${Icon.icon('store', { size: 18 })}</span>
                <span>${BRAND}</span>
            </div>
            <nav class="footer-links" aria-label="پیوندها">
                <a href="/">خانه</a>
                <a href="/search.html">جستجو</a>
                <a href="/vendor-register.html">ثبت‌نام فروشنده</a>
                <a href="/login.html">ورود</a>
            </nav>
            <p>&copy; ${UI.toFa(1405)} ${BRAND}. کلیه حقوق محفوظ است.</p>
        </div>`;
    }

    /* ---------- Auth bootstrap ---------- */
    async function bootstrap() {
        const area = document.body.dataset.area || 'customer';
        const token = localStorage.getItem('authToken');

        let user = null;
        let vendor = null;
        if (token) {
            try {
                const response = await api.getProfile();
                if (response.success) {
                    user = response.user;
                    vendor = response.vendor || null;
                }
            } catch {
                localStorage.removeItem('authToken');
            }
        }

        renderHeader(area, user, vendor);
        renderMobileNav(area, user, vendor);
        renderFooter();
        UI.updateCartBadges();

        document.dispatchEvent(new CustomEvent('app:ready', { detail: { user, vendor, area } }));
    }

    function init() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootstrap);
        } else {
            bootstrap();
        }
    }

    window.AppHeader = { bootstrap, renderHeader, renderMobileNav };
    init();
})();
