/* Cart page — multi-vendor grouped cart + checkout */
(function () {
    'use strict';

    async function guardAuth() {
        const token = localStorage.getItem('authToken');
        if (!token) {
            window.location.href = '/login.html?next=' + encodeURIComponent(location.pathname);
            return false;
        }
        return true;
    }

    function groupByVendor(cart) {
        const groups = new Map();
        cart.forEach((item) => {
            if (!groups.has(item.vendorId)) groups.set(item.vendorId, []);
            groups.get(item.vendorId).push(item);
        });
        return groups;
    }

    function loadCart() {
        const cart = UI.getCart();
        const cartItems = document.getElementById('cart-items');
        const cartEmpty = document.getElementById('cart-empty');
        const cartContent = document.getElementById('cart-content');
        const checkoutBtn = document.getElementById('checkout-btn');
        if (!cartItems) return;

        if (cart.length === 0) {
            if (cartEmpty) cartEmpty.classList.remove('hidden');
            if (cartContent) cartContent.classList.add('hidden');
            return;
        }
        if (cartEmpty) cartEmpty.classList.add('hidden');
        if (cartContent) cartContent.classList.remove('hidden');

        const groups = groupByVendor(cart);
        let subtotal = 0;

        cartItems.innerHTML = Array.from(groups.entries()).map(([vendorId, items]) => {
            const vendorTotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
            subtotal += vendorTotal;
            const vendorName = items[0].vendorName || ('فروشگاه ' + vendorId);

            return '<section class="vendor-cart-section" aria-label="سفارش ' + UI.escapeHtml(vendorName) + '">' +
                '<div class="vendor-cart-head">' +
                    '<h3>' + Icon.icon('store', { size: 16 }) + ' ' + UI.escapeHtml(vendorName) + '</h3>' +
                    '<span class="vendor-total">' + UI.formatPrice(vendorTotal) + '</span>' +
                '</div>' +
                items.map((item) => cartItemRow(item)).join('') +
            '</section>';
        }).join('');

        document.getElementById('subtotal').textContent = UI.formatPrice(subtotal);
        document.getElementById('total').textContent = UI.formatPrice(subtotal);

        if (checkoutBtn) {
            checkoutBtn.disabled = false;
            checkoutBtn.onclick = processCheckout;
        }
    }

    function cartItemRow(item) {
        const image = item.image
            ? '<img src="' + UI.escapeHtml(item.image) + '" alt="' + UI.escapeHtml(item.name) + '">'
            : Icon.icon('package', { size: 28 });
        return '<div class="cart-item">' +
            '<div class="cart-item-image" aria-hidden="true">' + image + '</div>' +
            '<div class="cart-item-details">' +
                '<h4>' + UI.escapeHtml(item.name) + '</h4>' +
                '<span class="unit-price">' + UI.formatPrice(item.price) + ' برای هر عدد</span>' +
            '</div>' +
            '<div class="cart-item-aside">' +
                '<div class="cart-item-quantity">' +
                    '<button type="button" data-qty-dec="' + item.id + '" aria-label="کاهش تعداد" ' +
                        (item.quantity <= 1 ? 'disabled' : '') + '>' + Icon.icon('minus', { size: 16 }) + '</button>' +
                    '<span class="qty-value">' + UI.toFa(item.quantity) + '</span>' +
                    '<button type="button" data-qty-inc="' + item.id + '" aria-label="افزایش تعداد">' + Icon.icon('plus', { size: 16 }) + '</button>' +
                '</div>' +
                '<span class="cart-item-total">' + UI.formatPrice(item.price * item.quantity) + '</span>' +
                '<button class="btn btn-ghost btn-sm" data-remove="' + item.id + '" aria-label="حذف ' + UI.escapeHtml(item.name) + '">' +
                    Icon.icon('trash', { size: 16 }) + '</button>' +
            '</div>' +
        '</div>';
    }

    document.addEventListener('click', (e) => {
        const dec = e.target.closest('[data-qty-dec]');
        if (dec) { updateQuantity(Number(dec.dataset.qtyDec), -1); return; }
        const inc = e.target.closest('[data-qty-inc]');
        if (inc) { updateQuantity(Number(inc.dataset.qtyInc), 1); return; }
        const rm = e.target.closest('[data-remove]');
        if (rm) removeFromCart(Number(rm.dataset.remove));
    });

    function updateQuantity(productId, delta) {
        const cart = UI.getCart();
        const item = cart.find((i) => i.id === productId);
        if (!item) return;
        const next = item.quantity + delta;
        if (next < 1) return;
        item.quantity = next;
        UI.setCart(cart);
        loadCart();
    }

    function removeFromCart(productId) {
        let cart = UI.getCart();
        cart = cart.filter((i) => i.id !== productId);
        UI.setCart(cart);
        loadCart();
        UI.showToast('آیتم از سبد خرید حذف شد', 'info');
    }

    async function processCheckout() {
        const checkoutBtn = document.getElementById('checkout-btn');
        const cart = UI.getCart();
        if (cart.length === 0) { UI.showToast('سبد خرید خالی است', 'error'); return; }

        const ok = await UI.confirmAction({
            title: 'ثبت سفارش',
            message: 'آیا از ثبت سفارش مطمئن هستید؟ برای هر فروشنده یک سفارش مستقل ایجاد می‌شود.',
            confirmText: 'ثبت سفارش',
            cancelText: 'انصراف'
        });
        if (!ok) return;

        checkoutBtn.disabled = true;
        checkoutBtn.textContent = 'در حال پردازش...';

        try {
            const profile = await api.getProfile();
            if (!profile.success) throw new Error('احراز هویت ناموفق بود');

            const items = cart.map((i) => ({ productId: i.id, vendorId: i.vendorId, quantity: i.quantity }));
            const response = await api.createMultiVendorCheckout(profile.user.id, items);

            if (response.success) {
                UI.store.remove('cart');
                UI.updateCartBadges();
                const orderCount = (response.createdOrders || []).length;
                UI.showToast('سفارش با موفقیت ثبت شد! ' + UI.toFa(orderCount) +
                    ' سفارش جداگانه برای هر فروشنده ایجاد شد.', 'success', { duration: 6000 });
                setTimeout(() => { window.location.href = '/orders.html'; }, 1500);
            }
        } catch (error) {
            UI.showToast(error.message || 'پرداخت ناموفق بود', 'error');
            checkoutBtn.disabled = false;
            checkoutBtn.textContent = 'تسویه حساب';
        }
    }

    document.addEventListener('app:ready', async () => {
        if (!(await guardAuth())) return;
        loadCart();
    });
})();
