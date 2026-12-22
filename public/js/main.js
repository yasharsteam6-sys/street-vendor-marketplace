/* Homepage + shared card renderers */
(function () {
    'use strict';

    let map = null;
    const productCache = new Map();

    /* Distance label in Persian, only ever built from a real calculated value.
       Guests never see a fabricated distance. */
    function distanceLabel(vendor) {
        if (vendor.distance == null) return '';
        const m = Number(vendor.distance);
        if (!Number.isFinite(m)) return '';
        const text = m < 1000
            ? UI.toFa(Math.round(m)) + ' متر'
            : UI.toFa((m / 1000).toFixed(1).replace(/\.0$/, '')) + ' کیلومتر';
        const far = vendor.withinRadius === false;
        return '<span class="meta-item distance' + (far ? ' is-far' : '') + '">' +
            Icon.icon('mapPin', { size: 14 }) + ' ' + text + ' فاصله</span>';
    }

    function vendorCard(vendor) {
        const id = vendor.id;
        // Accept camelCase from the recommendations endpoint and snake_case
        // from /api/customer/vendors/:id (search page).
        const name = UI.escapeHtml(vendor.businessName || vendor.business_name || ('فروشگاه ' + id));
        const category = vendor.category ? UI.escapeHtml(vendor.category) : '';
        const desc = UI.escapeHtml(vendor.description || 'فروشنده خیابانی محلی');
        const count = vendor.productCount != null ? vendor.productCount
            : (vendor.product_count != null ? vendor.product_count
            : (vendor.products ? vendor.products.length : 0));
        const hasPin = !!(vendor.latitude && vendor.longitude);
        const thumb = vendor.image
            ? '<img src="' + UI.escapeHtml(vendor.image) + '" alt="' + name + '" loading="lazy">'
            : '<div class="store-fallback" aria-hidden="true">' +
              Icon.icon('store', { size: 40 }) +
              (category ? '<span>' + category + '</span>' : '') + '</div>';

        return '<article class="vendor-card" tabindex="0" role="link" aria-label="فروشگاه ' + name + '"' +
            ' data-card-href="/vendor.html?id=' + id + '">' +
            '<div class="vendor-card-image" aria-hidden="true">' + thumb + '</div>' +
            '<div class="vendor-card-content">' +
            '<h3>' + name + '</h3>' +
            (category ? '<span class="vendor-card-category">' + Icon.icon('tag', { size: 13 }) + ' ' + category + '</span>' : '') +
            '<p>' + desc + '</p>' +
            '<div class="vendor-card-meta">' +
            '<span class="meta-item">' + Icon.icon('package', { size: 14 }) + ' ' + UI.toFa(count) + ' محصول</span>' +
            (hasPin && !vendor.distance ? '<span class="meta-item">' + Icon.icon('mapPin', { size: 14 }) + ' روی نقشه</span>' : '') +
            distanceLabel(vendor) +
            '</div>' +
            '</div>' +
            '</article>';
    }

    function productCard(product) {
        const name = UI.escapeHtml(product.name);
        const vendorLabel = UI.escapeHtml(product.vendorName || ('فروشگاه ' + product.vendor_id));
        const desc = UI.escapeHtml(product.description || '');
        const out = Number(product.quantity) <= 0;
        const image = product.image
            ? '<img src="' + UI.escapeHtml(product.image) + '" alt="' + name + '" loading="lazy">'
            : Icon.icon('package', { size: 40 });

        return '<article class="product-card" tabindex="0" role="link" aria-label="محصول ' + name + '"' +
            ' data-card-href="/product.html?id=' + product.id + '">' +
            '<div class="product-card-image" aria-hidden="true">' + image + '</div>' +
            '<div class="product-card-content">' +
            '<h3>' + name + '</h3>' +
            '<span class="vendor-name">' + Icon.icon('store', { size: 13 }) + ' ' + vendorLabel + '</span>' +
            (desc ? '<p class="product-desc">' + desc + '</p>' : '') +
            '<p class="price">' + UI.formatPrice(product.price) + '</p>' +
            '<div class="card-actions">' +
            '<button class="btn ' + (out ? 'btn-secondary' : 'btn-primary') + ' btn-block btn-sm"' +
            ' data-add-to-cart="' + product.id + '"' +
            (out ? ' disabled aria-disabled="true"' : '') +
            '>' +
            (out ? 'موجود نیست' : 'افزودن به سبد') +
            '</button>' +
            '</div>' +
            '</div>' +
            '</article>';
    }

    function skeletonCard() {
        return '<div class="skeleton-card" aria-hidden="true">' +
            '<div class="skeleton skeleton-thumb"></div>' +
            '<div class="skeleton skeleton-line w-60"></div>' +
            '<div class="skeleton skeleton-line w-40"></div>' +
            '</div>';
    }

    function fillSkeletons(container, count) {
        if (!container) return;
        container.innerHTML = new Array(count).fill(skeletonCard()).join('');
    }

    function emptyState(iconName, title, text, cta) {
        return '<div class="empty-state">' +
            '<span class="empty-icon">' + Icon.icon(iconName, { size: 32 }) + '</span>' +
            '<h3>' + title + '</h3><p>' + text + '</p>' + (cta || '') +
            '</div>';
    }

    async function loadProducts() {
        try {
            const response = await api.getProducts();
            if (response.success) {
                (response.products || []).forEach((p) => productCache.set(p.id, p));
                return response.products || [];
            }
        } catch (error) {
            console.error('Error loading products:', error);
        }
        return [];
    }

    async function loadVendorsMap() {
        const products = await loadProducts();
        const byVendor = new Map();
        products.forEach((p) => {
            if (!byVendor.has(p.vendor_id)) byVendor.set(p.vendor_id, []);
            byVendor.get(p.vendor_id).push(p);
        });
        return byVendor;
    }

    /* Recommended stores. The endpoint returns the general approved-store list
       for guests and a distance-sorted list for logged-in customers with a
       saved home location. One request — no per-card follow-up calls. */
    async function loadFeaturedVendors() {
        const container = document.getElementById('vendors-grid');
        if (!container) return;
        fillSkeletons(container, 3);

        const subtitle = document.querySelector('#vendors-title ~ p, .section-head p');

        try {
            const response = await api.getRecommendedStores();
            if (!response.success) throw new Error('recommendations failed');
            const stores = response.stores || [];

            if (subtitle) {
                subtitle.textContent = response.mode === 'nearby'
                    ? 'نزدیک‌ترین فروشندگان تأیید شده به محله شما'
                    : 'فروشندگان محلی تأیید شده';
            }

            if (stores.length === 0) {
                container.innerHTML = emptyState('store', 'فروشگاهی یافت نشد', 'هنوز فروشگاهی ثبت‌نام نکرده است.');
                return;
            }
            container.innerHTML = stores.map(vendorCard).join('');
        } catch (error) {
            console.error('Error loading recommended stores:', error);
            container.innerHTML = emptyState('store', 'بارگذاری ناموفق',
                'بارگذاری فروشگاه‌ها ناموفق بود.', '<button class="btn btn-primary" data-retry-vendors>تلاش مجدد</button>');
            const retry = container.querySelector('[data-retry-vendors]');
            if (retry) retry.addEventListener('click', () => loadFeaturedVendors());
        }
    }

    /* Map markers: approved stores from the same recommendation source, so the
       map and the cards can never disagree about what is listed. */
    async function loadMapVendors() {
        try {
            const response = await api.getRecommendedStores();
            if (!response.success) return [];
            return (response.stores || []).filter((v) => v.latitude && v.longitude);
        } catch (error) {
            console.error('Error loading map vendors:', error);
            return [];
        }
    }

    async function loadFeaturedProducts() {
        const container = document.getElementById('products-grid');
        if (!container) return;
        fillSkeletons(container, 8);

        const products = await loadProducts();
        const list = products.slice(0, 8);
        if (list.length === 0) {
            container.innerHTML = emptyState('package', 'محصولی یافت نشد', 'هنوز محصولی ثبت نشده است.');
            return;
        }
        container.innerHTML = list.map(productCard).join('');
    }

    async function loadHeroStats() {
        try {
            const response = await api.getRecommendedStores();
            if (!response.success) return;
            const stores = response.stores || [];
            const vendorsEl = document.getElementById('hero-vendors');
            const productsEl = document.getElementById('hero-products');
            if (vendorsEl) vendorsEl.textContent = UI.toFa(response.total != null ? response.total : stores.length);
            if (productsEl) {
                const products = await loadProducts();
                productsEl.textContent = UI.toFa(products.length);
            }
        } catch (error) {
            console.error('Error loading hero stats:', error);
        }
    }

    async function initHomeMap() {
        const container = document.getElementById('map');
        if (!container || typeof VendorMap === 'undefined') return;
        map = await VendorMap.create({ container, zoom: 11 });
        if (!map) return;
        const vendors = await loadMapVendors();
        vendors.slice(0, 12).forEach((v) => {
            try { map.addVendorMarker(v); } catch (e) { /* marker failure must not blank the map */ }
        });
    }

    function addToCart(productId) {
        const product = productCache.get(productId);
        if (!product) { UI.showToast('محصول یافت نشد', 'error'); return; }
        if (Number(product.quantity) <= 0) { UI.showToast('این محصول در دسترس نیست', 'warning'); return; }
        const cart = UI.getCart();
        const existing = cart.find((i) => i.id === productId);
        if (existing) existing.quantity += 1;
        else cart.push({
            id: product.id,
            vendorId: product.vendor_id,
            vendorName: 'فروشگاه ' + product.vendor_id,
            name: product.name,
            price: product.price,
            image: product.image,
            quantity: 1
        });
        UI.setCart(cart);
        UI.showToast(UI.escapeHtml(product.name) + ' به سبد خرید اضافه شد', 'success');
    }

    /* Delegated clicks for JS-rendered cards (keeps CSP script-src-attr happy) */
    function initCardDelegation() {
        document.addEventListener('click', (e) => {
            const addBtn = e.target.closest('[data-add-to-cart]');
            if (addBtn) {
                e.stopPropagation();
                addToCart(Number(addBtn.dataset.addToCart));
                return;
            }
            const card = e.target.closest('[data-card-href]');
            if (card) {
                window.location.href = card.dataset.cardHref;
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const card = e.target.closest('[data-card-href]');
            if (!card) return;
            e.preventDefault();
            window.location.href = card.dataset.cardHref;
        });
    }

    function initSearch() {        const form = document.getElementById('search-form');
        const input = document.getElementById('search-input');
        if (!form || !input) return;
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const q = input.value.trim();
            window.location.href = '/search.html' + (q ? ('?q=' + encodeURIComponent(q)) : '');
        });
    }

    /* Seller promotion — guests only, homepage only.
       Rendered here (not in header.js) so the section ships empty for
       logged-in visitors and never takes part in their layout. */
    const SELLER_PROMO_ID = 'seller-promo';

    function renderSellerPromo(user) {
        const section = document.getElementById(SELLER_PROMO_ID);
        if (!section) return;
        if (user) return; /* customers, vendors, admins: no guest promo */

        section.hidden = false;
        section.innerHTML = `
            <div class="container">
                <div class="seller-promo">
                    <div class="seller-promo-art" aria-hidden="true">
                        ${Icon.icon('store', { size: 44 })}
                        <span class="seller-promo-pin">${Icon.icon('mapPin', { size: 18 })}</span>
                    </div>
                    <div class="seller-promo-body">
                        <span class="seller-promo-eyebrow">عضو بازارچه شوید</span>
                        <h2 id="seller-promo-title">مغازه‌ات رو به بازارچه بیار!</h2>
                        <p>محصولاتت رو به مشتری‌های محله معرفی کن و کسب‌وکارت رو گسترش بده.</p>
                        <div class="seller-promo-actions">
                            <a class="btn btn-primary btn-lg" href="/vendor-register.html" data-seller-cta="promo">
                                ${Icon.icon('store', { size: 18 })}
                                <span>ثبت مغازه من</span>
                            </a>
                        </div>
                    </div>
                </div>
            </div>`;
    }

    document.addEventListener('app:ready', (e) => {
        initSearch();
        initCardDelegation();
        const path = location.pathname;
        const isHome = path === '/' || path === '/index.html' || path === '';
        if (isHome) {
            renderSellerPromo(e.detail && e.detail.user);
            loadFeaturedVendors();
            loadFeaturedProducts();
            loadHeroStats();
            setTimeout(initHomeMap, 120);
        }
    });

    window.Homepage = {
        addToCart: addToCart,
        productCard: productCard,
        vendorCard: vendorCard,
        fillSkeletons: fillSkeletons,
        emptyState: emptyState,
        loadProducts: loadProducts,
        loadVendorsMap: loadVendorsMap,
        productCache: productCache
    };
})();
