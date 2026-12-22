/* Search & discovery page */
(function () {
    'use strict';

    let allProducts = [];
    let allVendors = [];
    let currentTab = 'products';

    function readParams() {
        const params = new URLSearchParams(location.search);
        return {
            q: (params.get('q') || '').trim(),
            type: params.get('type') === 'vendors' ? 'vendors' : 'products'
        };
    }

    async function loadData() {
        const [productsResp] = await Promise.all([api.getProducts()]);
        if (productsResp.success) allProducts = productsResp.products || [];

        const vendorIds = Array.from(new Set(allProducts.map((p) => p.vendor_id)));
        const vendorResults = await Promise.all(
            vendorIds.map((id) => api.getVendor(id).catch(() => null))
        );
        allVendors = vendorResults
            .filter((r) => r && r.success && r.vendor)
            .map((r) => {
                const v = r.vendor;
                v.productCount = allProducts.filter((p) => p.vendor_id === v.id).length;
                return v;
            });

        // attach vendor names to products for display + search
        const vendorNames = new Map(allVendors.map((v) => [v.id, v.business_name || ('فروشگاه ' + v.id)]));
        allProducts.forEach((p) => { p.vendorName = vendorNames.get(p.vendor_id) || p.vendorName; });
    }

    function normalize(text) {
        return String(text || '')
            .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    function filterProducts(q) {
        const query = normalize(q);
        if (!query) return allProducts;
        return allProducts.filter((p) =>
            normalize(p.name).includes(query) ||
            normalize(p.description).includes(query) ||
            normalize(p.vendorName).includes(query)
        );
    }

    function filterVendors(q) {
        const query = normalize(q);
        if (!query) return allVendors;
        return allVendors.filter((v) =>
            normalize(v.business_name).includes(query) ||
            normalize(v.description).includes(query) ||
            normalize(v.address).includes(query)
        );
    }

    function render(q) {
        const container = document.getElementById('search-results');
        const summary = document.getElementById('search-summary');
        if (!container) return;

        if (currentTab === 'products') {
            const results = filterProducts(q);
            if (results.length === 0) {
                container.className = '';
                container.innerHTML = Homepage.emptyState('search', 'نتیجه‌ای یافت نشد',
                    'عبارت دیگری را جستجو کنید یا همه محصولات را ببینید.',
                    '<a class="btn btn-secondary" href="/search.html">پاک کردن جستجو</a>');
            } else {
                container.className = 'products-grid';
                container.innerHTML = results.map(Homepage.productCard).join('');
            }
            if (summary) summary.textContent = UI.toFa(results.length) + ' محصول' + (q ? ' برای «' + q + '»' : '');
        } else {
            const results = filterVendors(q);
            if (results.length === 0) {
                container.className = '';
                container.innerHTML = Homepage.emptyState('store', 'فروشگاهی یافت نشد',
                    'عبارت دیگری را جستجو کنید.',
                    '<a class="btn btn-secondary" href="/search.html?type=vendors">پاک کردن جستجو</a>');
            } else {
                container.className = 'vendors-grid';
                container.innerHTML = results.map(Homepage.vendorCard).join('');
            }
            if (summary) summary.textContent = UI.toFa(results.length) + ' فروشگاه' + (q ? ' برای «' + q + '»' : '');
        }
    }

    function initTabs(initialTab) {
        currentTab = initialTab;
        const tabs = document.querySelectorAll('.search-tab');
        tabs.forEach((tab) => {
            const active = tab.dataset.tab === initialTab;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', String(active));
            tab.addEventListener('click', () => {
                currentTab = tab.dataset.tab;
                tabs.forEach((t) => {
                    const on = t === tab;
                    t.classList.toggle('active', on);
                    t.setAttribute('aria-selected', String(on));
                });
                const q = document.getElementById('search-input').value.trim();
                render(q);
            });
        });
    }

    function initSearchForm(initialQ) {
        const form = document.getElementById('search-form');
        const input = document.getElementById('search-input');
        if (!form || !input) return;
        if (initialQ) input.value = initialQ;

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            render(input.value.trim());
        });

        let debounce;
        input.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => render(input.value.trim()), 250);
        });
    }

    document.addEventListener('app:ready', async () => {
        const { q, type } = readParams();
        initTabs(type);
        initSearchForm(q);

        const container = document.getElementById('search-results');
        if (container) {
            container.innerHTML = new Array(6).fill(
                '<div class="skeleton-card" aria-hidden="true"><div class="skeleton skeleton-thumb"></div>' +
                '<div class="skeleton skeleton-line w-60"></div><div class="skeleton skeleton-line w-40"></div></div>'
            ).join('');
        }

        try {
            await loadData();
            render(q);
        } catch (error) {
            console.error('Search load failed:', error);
            if (container) {
                container.className = '';
                container.innerHTML = Homepage.emptyState('alertTriangle', 'بارگذاری ناموفق',
                    'بارگذاری محصولات ناموفق بود. دوباره تلاش کنید.',
                    '<button class="btn btn-primary" data-retry>تلاش مجدد</button>');
            const retry = container.querySelector('[data-retry]');
            if (retry) retry.addEventListener('click', () => location.reload());
            }
        }
    });
})();
