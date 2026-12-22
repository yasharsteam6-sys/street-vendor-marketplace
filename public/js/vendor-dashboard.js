/* Vendor dashboard: products CRUD, orders, location (logic preserved) */
(function () {
    'use strict';

    let vendorMap = null;
    let currentVendor = null;
    let editingProductId = null;
    let products = [];

    async function checkAuthAndLoadDashboard() {
        const token = localStorage.getItem('authToken');
        if (!token) { window.location.href = '/login.html?next=/vendor-dashboard.html'; return; }
        try {
            const response = await api.getProfile();
            if (!response.success) throw new Error('auth');
            if (response.user.role !== 'vendor') {
                UI.showToast('دسترسی غیرمجاز. نیاز به حساب فروشنده است.', 'error');
                setTimeout(() => { window.location.href = '/'; }, 1000);
                return;
            }
            currentVendor = response.vendor;
            renderVendorStatus();
            initTabs();
            loadDashboardData();
            initProductForm();
            initLocationTab();
            renderOrders();
        } catch (error) {
            localStorage.removeItem('authToken');
            window.location.href = '/login.html?next=/vendor-dashboard.html';
        }
    }

    function renderVendorStatus() {
        const badge = document.getElementById('vendor-status');
        if (!badge || !currentVendor) return;
        const status = currentVendor.approval_status;
        const text = status === 'approved' ? 'تأیید شده' : (status === 'rejected' ? 'رد شده' : 'در انتظار تأیید');
        const cls = status === 'approved' ? 'badge-success' : (status === 'rejected' ? 'badge-danger' : 'badge-warning');
        badge.className = 'badge ' + cls;
        badge.innerHTML = '<span class="dot"></span>' + text;

        const notice = document.getElementById('approval-notice');
        if (notice) {
            const pending = status !== 'approved';
            notice.classList.toggle('hidden', !pending);
            if (pending) notice.querySelector('.confirm-icon').innerHTML = Icon.icon('clock', { size: 22 });
        }
    }

    function initTabs() {
        const tabs = document.querySelectorAll('.dashboard-tab');
        const activate = (tabId) => {
            tabs.forEach((t) => {
                const on = t.dataset.tab === tabId;
                t.classList.toggle('active', on);
                t.setAttribute('aria-selected', String(on));
            });
            document.querySelectorAll('.dashboard-tab-content').forEach((c) => {
                c.classList.toggle('active', c.id === 'tab-' + tabId);
            });
            if (tabId === 'location') setTimeout(() => vendorMap && vendorMap.resize(), 60);
        };

        tabs.forEach((tab) => tab.addEventListener('click', () => activate(tab.dataset.tab)));
        document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
            btn.addEventListener('click', () => activate(btn.dataset.gotoTab));
        });

        const hash = location.hash.replace('#', '');
        if (['overview', 'products', 'orders', 'location'].includes(hash)) activate(hash);
    }

    async function loadDashboardData() {
        try {
            const response = await api.getVendorProducts();
            if (response.success) {
                products = response.products || [];
                renderProductsTable(products);
                updateStats(products);
            }
        } catch (error) {
            console.error('Error loading dashboard:', error);
            UI.showToast('بارگذاری پنل فروشنده ناموفق بود', 'error');
        }
    }

    function updateStats(items) {
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = UI.toFa(value);
        };
        set('stat-products', items.length);
        set('stat-active-products', items.filter((p) => p.is_active).length);
        set('stat-orders', 0);
        set('stat-pending-orders', 0);

        [['stat-products', 'package'], ['stat-active-products', 'checkCircle'],
         ['stat-orders', 'clipboardList'], ['stat-pending-orders', 'clock']].forEach(([id, name]) => {
            const card = document.getElementById(id) && document.getElementById(id).closest('.stat-card');
            if (card) card.querySelector('.stat-icon').innerHTML = Icon.icon(name, { size: 18 });
        });
    }

    function renderProductsTable(items) {
        const tbody = document.getElementById('products-table-body');
        if (!tbody) return;
        if (!items || items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6"><div class="table-empty">' +
                Icon.icon('package', { size: 28 }) +
                '<p style="margin-top:12px">هنوز محصولی ندارید. اولین محصول خود را در بالا اضافه کنید!</p>' +
                '</div></td></tr>';
            return;
        }
        tbody.innerHTML = items.map((product) => {
            const image = product.image
                ? '<img src="' + UI.escapeHtml(product.image) + '" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid var(--color-border)">'
                : '<span class="vendor-thumb">' + Icon.icon('package', { size: 18 }) + '</span>';
            const active = !!product.is_active;
            return '<tr>' +
                '<td>' + image + '</td>' +
                '<td><strong>' + UI.escapeHtml(product.name) + '</strong></td>' +
                '<td class="col-num">' + UI.formatPrice(product.price) + '</td>' +
                '<td class="col-num">' + UI.toFa(product.quantity) + '</td>' +
                '<td><span class="badge ' + (active ? 'badge-success' : 'badge-neutral') + '"><span class="dot"></span>' +
                    (active ? 'فعال' : 'غیرفعال') + '</span></td>' +
                '<td><div class="cell-actions">' +
                    '<button class="btn btn-sm btn-secondary" data-edit="' + product.id + '">' + Icon.icon('edit', { size: 15 }) + ' ویرایش</button>' +
                    '<button class="btn btn-sm ' + (active ? 'btn-danger' : 'btn-success') + '" data-toggle="' + product.id + '" data-active="' + !active + '">' +
                        (active ? 'غیرفعال کردن' : 'فعال کردن') + '</button>' +
                    '<button class="btn btn-sm btn-ghost" data-delete="' + product.id + '">' + Icon.icon('trash', { size: 15 }) + '</button>' +
                '</div></td>' +
            '</tr>';
        }).join('');
    }

    document.addEventListener('click', (e) => {
        const editBtn = e.target.closest('[data-edit]');
        if (editBtn) { editProduct(Number(editBtn.dataset.edit)); return; }
        const toggleBtn = e.target.closest('[data-toggle]');
        if (toggleBtn) { toggleProductStatus(Number(toggleBtn.dataset.toggle), toggleBtn.dataset.active === 'true'); return; }
        const deleteBtn = e.target.closest('[data-delete]');
        if (deleteBtn) { deleteProduct(Number(deleteBtn.dataset.delete)); }
    });

    function findProduct(id) { return products.find((p) => p.id === id); }

    function editProduct(id) {
        const product = findProduct(id);
        if (!product) return;
        editingProductId = id;
        document.getElementById('product-name').value = product.name || '';
        document.getElementById('product-price').value = product.price || '';
        document.getElementById('product-description').value = product.description || '';
        document.getElementById('product-quantity').value = product.quantity || 0;
        document.getElementById('product-image').value = product.image || '';
        document.getElementById('product-category').value = product.category || '';

        document.getElementById('product-form-title').textContent = 'ویرایش محصول';
        document.getElementById('cancel-product-btn').classList.remove('hidden');
        document.querySelector('#product-form button[type="submit"]').textContent = 'به‌روزرسانی محصول';
        document.getElementById('product-form-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function deleteProduct(productId) {
        const product = findProduct(productId);
        const label = product ? product.name : '';
        if (!window.confirm('حذف «' + label + '»؟ این عمل قابل بازگشت نیست.')) return;
        try {
            const response = await api.deleteProduct(productId);
            if (response.success) {
                UI.showToast('محصول حذف شد', 'success');
                if (editingProductId === productId) cancelEdit();
                loadDashboardData();
            }
        } catch (error) {
            UI.showToast(error.message || 'حذف محصول ناموفق بود', 'error');
        }
    }

    function cancelEdit() {
        editingProductId = null;
        document.getElementById('product-form').reset();
        document.getElementById('product-quantity').value = 0;
        document.getElementById('product-form-title').textContent = 'افزودن محصول جدید';
        document.getElementById('cancel-product-btn').classList.add('hidden');
        document.querySelector('#product-form button[type="submit"]').textContent = 'افزودن محصول';
    }

    async function toggleProductStatus(productId, isActive) {
        try {
            const response = await api.updateProductStatus(productId, isActive);
            if (response.success) {
                UI.showToast('محصول ' + (isActive ? 'فعال' : 'غیرفعال') + ' شد', 'success');
                loadDashboardData();
            }
        } catch (error) {
            UI.showToast(error.message || 'به‌روزرسانی محصول ناموفق بود', 'error');
        }
    }

    function initProductForm() {
        const form = document.getElementById('product-form');
        const cancelBtn = document.getElementById('cancel-product-btn');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('product-name').value.trim();
                const price = parseInt(document.getElementById('product-price').value, 10);
                const description = document.getElementById('product-description').value;
                const quantity = parseInt(document.getElementById('product-quantity').value, 10);
                const image = document.getElementById('product-image').value;
                const category = document.getElementById('product-category').value.trim();
                const submitBtn = form.querySelector('button[type="submit"]');

                if (!name || isNaN(price) || isNaN(quantity)) {
                    UI.showToast('لطفاً تمام فیلدهای الزامی را پر کنید', 'error');
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.textContent = editingProductId ? 'در حال به‌روزرسانی...' : 'در حال افزودن...';

                try {
                    let response;
                    const payload = { name: name, price: price, description: description, quantity: quantity, image: image, category: category || null };
                    if (editingProductId) {
                        response = await api.updateProduct(editingProductId, payload);
                    } else {
                        response = await api.createProduct(payload);
                    }

                    if (response.success) {
                        UI.showToast(editingProductId ? 'محصول به‌روزرسانی شد!' : 'محصول اضافه شد!', 'success');
                        cancelEdit();
                        loadDashboardData();
                    } else {
                        throw new Error(response.error || 'ذخیره محصول ناموفق بود');
                    }
                } catch (error) {
                    UI.showToast(error.message || 'ذخیره محصول ناموفق بود', 'error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.textContent = editingProductId ? 'به‌روزرسانی محصول' : 'افزودن محصول';
                }
            });
        }
        if (cancelBtn) cancelBtn.addEventListener('click', cancelEdit);
    }

    function renderOrders() {
        const container = document.getElementById('orders-container');
        if (!container) return;
        container.innerHTML = '<div class="empty-state">' +
            '<span class="empty-icon">' + Icon.icon('clipboardList', { size: 30 }) + '</span>' +
            '<h3>سفارش‌ها</h3>' +
            '<p>هنوز سفارشی برای شما ثبت نشده است.</p>' +
            '</div>';
    }

    async function initLocationTab() {
        await initVendorLocationMap();
        initVendorGPSButton();
        initVendorClearLocationButton();
        initSaveLocationButton();
        initManualCoordinateFields();

        if (currentVendor && currentVendor.latitude && currentVendor.longitude) {
            setVendorLocation(currentVendor.latitude, currentVendor.longitude);
            const address = document.getElementById('address');
            if (address) address.value = currentVendor.address || '';
        }
    }

    async function initVendorLocationMap() {
        const mapContainer = document.getElementById('vendor-location-map');
        if (!mapContainer) return;
        vendorMap = await VendorMap.create({
            container: mapContainer,
            selectable: true,
            onSelect: (lat, lng) => {
                setVendorLocation(lat, lng);
                UI.showToast('موقعیت از روی نقشه تنظیم شد', 'success');
            }
        });
    }

    function initManualCoordinateFields() {
        const latitudeInput = document.getElementById('latitude');
        const longitudeInput = document.getElementById('longitude');
        if (!latitudeInput || !longitudeInput) return;

        const applyManualCoordinates = () => {
            const lat = parseFloat(latitudeInput.value);
            const lng = parseFloat(longitudeInput.value);
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                if (vendorMap) vendorMap.setLocation(lat, lng);
            }
        };
        latitudeInput.addEventListener('change', applyManualCoordinates);
        longitudeInput.addEventListener('change', applyManualCoordinates);
    }

    function initVendorGPSButton() {
        const gpsBtn = document.getElementById('get-gps-btn');
        if (!gpsBtn) return;
        const original = gpsBtn.innerHTML;

        gpsBtn.addEventListener('click', () => {
            if (!navigator.geolocation) {
                UI.showToast('مرورگر شما از موقعیت مکانی پشتیبانی نمی‌کند', 'error');
                return;
            }
            gpsBtn.disabled = true;
            gpsBtn.textContent = 'در حال دریافت موقعیت...';

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setVendorLocation(position.coords.latitude, position.coords.longitude);
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = original;
                    UI.showToast('موقعیت تشخیص داده شد!', 'success');
                },
                (error) => {
                    let message = 'نمی‌توان موقعیت را گرفت. روی نقشه کلیک کنید.';
                    if (error.code === error.PERMISSION_DENIED) {
                        message = 'دسترسی به موقعیت مکانی رد شد. لطفاً دسترسی را فعال کنید یا روی نقشه کلیک کنید.';
                    } else if (error.code === error.TIMEOUT) {
                        message = 'درخواست موقعیت منقضی شد. دوباره تلاش کنید یا روی نقشه کلیک کنید.';
                    }
                    UI.showToast(message, 'error');
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = original;
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            );
        });
    }

    function initVendorClearLocationButton() {
        const clearBtn = document.getElementById('clear-location-btn');
        if (!clearBtn) return;
        clearBtn.addEventListener('click', clearVendorLocation);
    }

    function setVendorLocation(lat, lng) {
        const latitude = document.getElementById('latitude');
        const longitude = document.getElementById('longitude');
        if (latitude) latitude.value = lat.toFixed(6);
        if (longitude) longitude.value = lng.toFixed(6);
        if (vendorMap) vendorMap.setLocation(lat, lng);
    }

    function clearVendorLocation() {
        const latitude = document.getElementById('latitude');
        const longitude = document.getElementById('longitude');
        const address = document.getElementById('address');
        if (latitude) latitude.value = '';
        if (longitude) longitude.value = '';
        if (address) address.value = '';
        if (vendorMap) vendorMap.clearLocation();
        UI.showToast('موقعیت پاک شد', 'info');
    }

    function initSaveLocationButton() {
        const saveBtn = document.getElementById('save-location-btn');
        if (!saveBtn) return;
        const original = saveBtn.innerHTML;

        saveBtn.addEventListener('click', async () => {
            const latitude = document.getElementById('latitude').value;
            const longitude = document.getElementById('longitude').value;
            const address = document.getElementById('address').value;

            if (!latitude || !longitude) {
                UI.showToast('ابتدا موقعیت را تعیین کنید', 'error');
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = 'در حال ذخیره...';

            try {
                const response = await api.updateVendorLocation({
                    latitude: parseFloat(latitude),
                    longitude: parseFloat(longitude),
                    address: address
                });

                if (response.success) {
                    UI.showToast('موقعیت ذخیره شد!', 'success');
                    if (currentVendor) {
                        currentVendor.latitude = parseFloat(latitude);
                        currentVendor.longitude = parseFloat(longitude);
                        currentVendor.address = address;
                    }
                }
            } catch (error) {
                UI.showToast(error.message || 'ذخیره موقعیت ناموفق بود', 'error');
            } finally {
                saveBtn.disabled = false;
                saveBtn.innerHTML = original;
            }
        });
    }

    document.addEventListener('app:ready', checkAuthAndLoadDashboard);
})();
