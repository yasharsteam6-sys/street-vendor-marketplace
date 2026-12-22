/* Orders history page */
(function () {
    'use strict';

    const STATUS_TEXT = {
        pending: 'در انتظار',
        confirmed: 'تأیید شده',
        preparing: 'در حال آماده‌سازی',
        ready: 'آماده تحویل',
        completed: 'تکمیل شده',
        cancelled: 'لغو شده'
    };

    function statusBadge(status) {
        const text = STATUS_TEXT[status] || status;
        return '<span class="badge badge-' + (STATUS_TEXT[status] ? status : 'neutral') + '">' +
            '<span class="dot"></span>' + text + '</span>';
    }

    function renderOrderCard(checkout) {
        const date = UI.formatDate(checkout.created_at);
        const orders = checkout.orders || [];

        return '<article class="order-card">' +
            '<div class="order-header">' +
                '<h3>سفارش #' + UI.toFa(checkout.id) + '</h3>' +
                statusBadge(checkout.status || 'pending') +
            '</div>' +
            (orders.length ? orders.map((order) => {
                const items = order.items || [];
                return '<div class="order-group">' +
                    '<div class="order-group-head">' +
                        '<span>' + Icon.icon('store', { size: 15 }) + ' ' +
                            UI.escapeHtml(order.vendor?.business_name || ('فروشگاه ' + order.vendor_id)) +
                        '</span>' +
                        statusBadge(order.status || 'pending') +
                    '</div>' +
                    '<div class="order-items">' +
                        (items.length ? items.map((item) =>
                            '<div class="order-item">' +
                                '<div class="order-item-info">' +
                                    '<h4>' + UI.escapeHtml(item.product_name || item.product_name_snapshot) + '</h4>' +
                                    '<p>' + UI.toFa(item.quantity) + ' × ' + UI.formatPrice(item.unit_price || item.unit_price_snapshot) + '</p>' +
                                '</div>' +
                                '<span class="order-item-price">' + UI.formatPrice(item.subtotal) + '</span>' +
                            '</div>'
                        ).join('') : '<p class="text-muted">محصولی وجود ندارد</p>') +
                    '</div>' +
                    '<div class="order-group-total">مجموع فروشگاه: ' + UI.formatPrice(order.total_amount) + '</div>' +
                '</div>';
            }).join('') : '<p class="text-muted" style="padding:20px">سفارش فروشگاهی وجود ندارد</p>') +
            '<div class="order-footer">' +
                '<span class="order-date">' + (date ? 'تاریخ ثبت: ' + date : '') + '</span>' +
                '<span class="order-total">مجموع: ' + UI.formatPrice(checkout.total_amount) + '</span>' +
            '</div>' +
        '</article>';
    }

    async function loadOrders(customerId) {
        const loading = document.getElementById('orders-loading');
        const content = document.getElementById('orders-content');
        const noOrders = document.getElementById('no-orders');
        const list = document.getElementById('orders-list');
        if (loading) loading.classList.add('hidden');

        try {
            const response = await api.getOrders(customerId);
            if (response.success && response.checkouts && response.checkouts.length > 0) {
                if (content) content.classList.remove('hidden');
                if (noOrders) noOrders.classList.add('hidden');
                if (list) list.innerHTML = response.checkouts.map(renderOrderCard).join('');
            } else {
                if (content) content.classList.add('hidden');
                if (noOrders) noOrders.classList.remove('hidden');
            }
        } catch (error) {
            console.error('Error loading orders:', error);
            if (content) content.classList.add('hidden');
            if (noOrders) noOrders.classList.remove('hidden');
            UI.showToast('بارگذاری سفارش‌ها ناموفق بود', 'error');
        }
    }

    document.addEventListener('app:ready', async () => {
        const token = localStorage.getItem('authToken');
        if (!token) { window.location.href = '/login.html?next=' + encodeURIComponent(location.pathname); return; }
        try {
            const response = await api.getProfile();
            if (response.success) loadOrders(response.user.id);
            else throw new Error('auth');
        } catch (e) {
            localStorage.removeItem('authToken');
            window.location.href = '/login.html?next=' + encodeURIComponent(location.pathname);
        }
    });
})();
