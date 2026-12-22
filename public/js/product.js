/* Product detail page */
(function () {
    'use strict';

    let productMap = null;

    function getProductId() {
        return new URLSearchParams(location.search).get('id');
    }

    async function loadProduct() {
        const productId = getProductId();
        const loading = document.getElementById('product-loading');
        const content = document.getElementById('product-content');
        const error = document.getElementById('product-error');
        if (!productId) {
            if (loading) loading.classList.add('hidden');
            if (error) error.classList.remove('hidden');
            return;
        }
        try {
            const response = await api.getProducts();
            if (response.success) {
                const product = (response.products || []).find((p) => p.id == productId);
                if (product) renderProduct(product);
                else throw new Error('Product not found');
            }
        } catch (err) {
            console.error('Error loading product:', err);
            if (loading) loading.classList.add('hidden');
            if (error) error.classList.remove('hidden');
        }
    }

    function getStatusText(status) {
        return { pending: 'در انتظار', approved: 'تأیید شده', rejected: 'رد شده' }[status] || status;
    }

    function renderProduct(product) {
        document.getElementById('product-loading').classList.add('hidden');
        document.getElementById('product-error').classList.add('hidden');
        document.getElementById('product-content').classList.remove('hidden');

        document.title = product.name + ' - بازارچه خیابانی';
        document.getElementById('product-title').textContent = product.name;
        document.getElementById('product-name').textContent = product.name;
        document.getElementById('product-price').textContent = UI.formatPrice(product.price);
        document.getElementById('product-description').textContent = product.description || 'توضیحات موجود نیست.';
        document.getElementById('product-vendor').textContent = 'فروشگاه: ' + product.vendor_id;

        const vendorLink = document.getElementById('vendor-link');
        if (vendorLink) {
            vendorLink.href = '/vendor.html?id=' + product.vendor_id;
            vendorLink.textContent = 'فروشگاه ' + product.vendor_id;
        }
        const vendorPageLink = document.getElementById('vendor-page-link');
        if (vendorPageLink) vendorPageLink.href = '/vendor.html?id=' + product.vendor_id;

        const productImage = document.getElementById('product-image');
        if (product.image) {
            productImage.innerHTML = '<img src="' + UI.escapeHtml(product.image) + '" alt="' + UI.escapeHtml(product.name) + '">';
        } else {
            productImage.innerHTML = Icon.icon('package', { size: 72, label: 'تصویر محصول' });
        }

        const stockInfo = document.getElementById('stock-info');
        const qty = Number(product.quantity);
        if (qty > 0) {
            stockInfo.textContent = UI.toFa(qty) + ' عدد در دسترس';
            stockInfo.className = 'stock-pill';
        } else {
            stockInfo.textContent = 'در دسترس نیست';
            stockInfo.className = 'stock-pill is-out';
        }

        const addToCartBtn = document.getElementById('add-to-cart-btn');
        const buyNowBtn = document.getElementById('buy-now-btn');
        if (qty <= 0) {
            addToCartBtn.disabled = true;
            addToCartBtn.textContent = 'موجود نیست';
            buyNowBtn.disabled = true;
            buyNowBtn.textContent = 'موجود نیست';
        }

        initQuantityControls(qty);
        initBuyActions(product);
        loadVendorInfo(product.vendor_id);
    }

    function initQuantityControls(maxQuantity) {
        const qtyInput = document.getElementById('quantity');
        const decreaseBtn = document.getElementById('qty-decrease');
        const increaseBtn = document.getElementById('qty-increase');
        if (maxQuantity > 0) qtyInput.max = maxQuantity;

        function set(value) {
            let v = parseInt(value, 10);
            if (isNaN(v)) v = 1;
            if (v < 1) v = 1;
            if (maxQuantity > 0 && v > maxQuantity) v = maxQuantity;
            qtyInput.value = v;
            if (decreaseBtn) decreaseBtn.disabled = v <= 1;
            if (increaseBtn) increaseBtn.disabled = maxQuantity > 0 && v >= maxQuantity;
        }

        if (decreaseBtn) decreaseBtn.addEventListener('click', () => set(parseInt(qtyInput.value, 10) - 1));
        if (increaseBtn) increaseBtn.addEventListener('click', () => set(parseInt(qtyInput.value, 10) + 1));
        if (qtyInput) {
            qtyInput.addEventListener('change', () => set(qtyInput.value));
            set(1);
        }
    }

    function initBuyActions(product) {
        const qty = () => parseInt(document.getElementById('quantity').value, 10) || 1;
        const addBtn = document.getElementById('add-to-cart-btn');
        if (addBtn) addBtn.addEventListener('click', () => {
            UI.addToCart(product, qty());
            UI.showToast(UI.escapeHtml(product.name) + ' به سبد خرید اضافه شد', 'success');
        });
        const buyBtn = document.getElementById('buy-now-btn');
        if (buyBtn) buyBtn.addEventListener('click', () => {
            UI.addToCart(product, qty());
            setTimeout(() => { window.location.href = '/cart.html'; }, 400);
        });
    }

    async function loadVendorInfo(vendorId) {
        try {
            const response = await api.getVendor(vendorId);
            if (response.success) {
                renderVendorInfo(response.vendor);
                initVendorMap(response.vendor);
            }
        } catch (error) {
            console.error('Error loading vendor:', error);
        }
    }

    function renderVendorInfo(vendor) {
        const container = document.getElementById('vendor-info');
        if (!container) return;
        const rows = [
            ['نام فروشگاه', vendor.business_name || 'فروشگاه بدون نام'],
            ['تلفن', vendor.phone || 'ارائه نشده'],
            ['آدرس', vendor.address || 'ارائه نشده'],
            ['وضعیت', getStatusText(vendor.approval_status)]
        ];
        container.innerHTML = rows.map((r) =>
            '<div class="readout-item"><dt>' + UI.escapeHtml(r[0]) + '</dt><dd>' + UI.escapeHtml(r[1]) + '</dd></div>'
        ).join('');
    }

    async function initVendorMap(vendor) {
        const mapContainer = document.getElementById('vendor-map');
        if (!mapContainer) return;
        if (!vendor.latitude || !vendor.longitude) {
            mapContainer.innerHTML = '<p class="loading" style="min-height:200px">موقعیت توسط فروشگاه تعیین نشده</p>';
            return;
        }
        productMap = await VendorMap.create({
            container: mapContainer,
            center: [vendor.latitude, vendor.longitude],
            zoom: 15
        });
        if (productMap) productMap.addVendorMarker(vendor, true);
    }

    document.addEventListener('app:ready', loadProduct);
})();
