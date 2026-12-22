/* Vendor detail page */
(function () {
    'use strict';

    let vendorMap = null;

    function getVendorId() {
        return new URLSearchParams(location.search).get('id');
    }

    function getStatusText(status) {
        return { pending: 'در انتظار', approved: 'تأیید شده', rejected: 'رد شده' }[status] || status;
    }

    async function loadVendor() {
        const vendorId = getVendorId();
        const loading = document.getElementById('vendor-loading');
        const content = document.getElementById('vendor-content');
        const error = document.getElementById('vendor-error');
        if (!vendorId) {
            if (loading) loading.classList.add('hidden');
            if (error) error.classList.remove('hidden');
            return;
        }
        try {
            const response = await api.getVendor(vendorId);
            if (response.success) {
                renderVendor(response.vendor);
                loadVendorProducts(vendorId);
            } else {
                throw new Error('Vendor not found');
            }
        } catch (err) {
            console.error('Error loading vendor:', err);
            if (loading) loading.classList.add('hidden');
            if (error) error.classList.remove('hidden');
        }
    }

    function setChip(id, icon, text) {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = Icon.icon(icon, { size: 14 }) + '<span>' + UI.escapeHtml(text) + '</span>';
    }

    function renderVendor(vendor) {
        document.getElementById('vendor-loading').classList.add('hidden');
        document.getElementById('vendor-error').classList.add('hidden');
        document.getElementById('vendor-content').classList.remove('hidden');

        document.title = (vendor.business_name || 'فروشگاه') + ' - بازارچه خیابانی';
        document.getElementById('vendor-name-breadcrumb').textContent = vendor.business_name || 'فروشگاه';
        document.getElementById('vendor-business-name').textContent = vendor.business_name || 'فروشگاه بدون نام';
        document.getElementById('vendor-description').textContent = vendor.description || 'توضیحات ارائه نشده.';

        const avatar = document.getElementById('vendor-avatar');
        if (vendor.image) {
            avatar.innerHTML = '<img src="' + UI.escapeHtml(vendor.image) + '" alt="' + UI.escapeHtml(vendor.business_name || '') + '">';
        } else {
            avatar.innerHTML = Icon.icon('store', { size: 40 });
        }

        setChip('vendor-phone-chip', 'phone', vendor.phone || 'ارائه نشده');
        setChip('vendor-address-chip', 'mapPin', vendor.address || 'آدرس ارائه نشده');
        setChip('vendor-status-chip', 'checkCircle', getStatusText(vendor.approval_status));

        initVendorMap(vendor);
    }

    async function initVendorMap(vendor) {
        const mapContainer = document.getElementById('vendor-map');
        if (!mapContainer) return;
        if (!vendor.latitude || !vendor.longitude) {
            mapContainer.innerHTML = '<p class="loading" style="min-height:200px">موقعیت توسط فروشگاه تعیین نشده</p>';
            return;
        }
        vendorMap = await VendorMap.create({
            container: mapContainer,
            center: [vendor.latitude, vendor.longitude],
            zoom: 15
        });
        if (vendorMap) vendorMap.addVendorMarker(vendor, true);
    }

    async function loadVendorProducts(vendorId) {
        const container = document.getElementById('vendor-products');
        const countEl = document.getElementById('vendor-products-count');
        if (!container) return;
        container.innerHTML = new Array(4).fill(
            '<div class="skeleton-card" aria-hidden="true"><div class="skeleton skeleton-thumb"></div>' +
            '<div class="skeleton skeleton-line w-60"></div><div class="skeleton skeleton-line w-40"></div></div>'
        ).join('');
        try {
            const response = await api.getProducts(vendorId);
            if (response.success) {
                const products = (response.products || []).filter((p) => p.is_active);
                if (products.length === 0) {
                    container.innerHTML = Homepage.emptyState('package', 'محصولی در دسترس نیست',
                        'این فروشگاه هنوز محصولی ثبت نکرده است.');
                } else {
                    // populate the shared cache so addToCart can look these up.
                    // On the homepage main.js does this via loadProducts(); here
                    // the same rows come from the per-vendor endpoint.
                    products.forEach((p) => Homepage.productCache.set(p.id, p));
                    if (countEl) countEl.textContent = UI.toFa(products.length) + ' محصول';
                    container.innerHTML = products.map(Homepage.productCard).join('');
                }
            }
        } catch (error) {
            console.error('Error loading vendor products:', error);
            container.innerHTML = Homepage.emptyState('alertTriangle', 'بارگذاری ناموفق',
                'بارگذاری محصولات این فروشگاه ناموفق بود.');
        }
    }

    document.addEventListener('app:ready', loadVendor);
})();
