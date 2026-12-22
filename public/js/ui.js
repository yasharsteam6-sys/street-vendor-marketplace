/* Shared UI runtime: header/nav injection, toasts, confirm dialog, helpers.
   Loaded after icons.js + api.js on every page. */
(function () {
    'use strict';

    const store = {
        get(key, fallback) {
            try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
            catch { return fallback; }
        },
        set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
        remove(key) { localStorage.removeItem(key); }
    };

    /* ---------- Toasts ---------- */
    const TITLES = {
        success: 'موفق',
        error: 'خطا',
        info: 'اطلاع',
        warning: 'هشدار'
    };
    const ICONS = {
        success: 'checkCircle',
        error: 'alertTriangle',
        info: 'info',
        warning: 'alertTriangle'
    };

    function toastContainer() {
        let el = document.getElementById('toast-container');
        if (!el) {
            el = document.createElement('div');
            el.id = 'toast-container';
            el.className = 'toast-container';
            el.setAttribute('role', 'region');
            el.setAttribute('aria-label', 'اعلان‌ها');
            document.body.appendChild(el);
        }
        return el;
    }

    function showToast(message, type = 'info', options = {}) {
        const container = toastContainer();
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

        const icon = Icon.icon(ICONS[type] || 'info', { size: 18, label: TITLES[type] });
        const title = options.title || TITLES[type];

        toast.innerHTML = `
            <span class="toast-icon">${icon}</span>
            <div class="toast-body">
                <div class="toast-title">${title}</div>
                <div>${message}</div>
            </div>
            <button class="toast-close" aria-label="بستن">${Icon.icon('x', { size: 16 })}</button>
        `;

        const dismiss = () => {
            if (!toast.isConnected) return;
            toast.classList.add('is-leaving');
            setTimeout(() => toast.remove(), 200);
        };
        toast.querySelector('.toast-close').addEventListener('click', dismiss);
        container.appendChild(toast);
        const ttl = options.duration || 4200;
        if (ttl > 0) setTimeout(dismiss, ttl);
        return dismiss;
    }

    /* ---------- Confirm dialog (replaces window.confirm) ---------- */
    function confirmAction({ title, message, confirmText = 'تأیید', cancelText = 'انصراف', danger = false }) {
        return new Promise((resolve) => {
            const backdrop = document.createElement('div');
            backdrop.className = 'modal-backdrop';
            backdrop.setAttribute('role', 'dialog');
            backdrop.setAttribute('aria-modal', 'true');
            backdrop.setAttribute('aria-labelledby', 'confirm-title');

            backdrop.innerHTML = `
                <div class="modal">
                    <div class="modal-head">
                        <div>
                            <h3 id="confirm-title">${title}</h3>
                            <p>${message}</p>
                        </div>
                        <button class="btn btn-ghost btn-icon" data-cancel aria-label="بستن">${Icon.icon('x', { size: 18 })}</button>
                    </div>
                    <div class="modal-foot">
                        <button class="btn btn-secondary" data-cancel>${cancelText}</button>
                        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${confirmText}</button>
                    </div>
                </div>`;

            let resolved = false;
            const close = (value) => {
                if (resolved) return;
                resolved = true;
                backdrop.remove();
                document.removeEventListener('keydown', onKey);
                resolve(value);
            };
            const onKey = (e) => {
                if (e.key === 'Escape') close(false);
                if (e.key === 'Tab') {
                    const focusables = backdrop.querySelectorAll('button');
                    const first = focusables[0];
                    const last = focusables[focusables.length - 1];
                    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
                }
            };

            document.addEventListener('keydown', onKey);
            backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });
            backdrop.querySelector('[data-cancel]').addEventListener('click', () => close(false));
            backdrop.querySelector('[data-ok]').addEventListener('click', () => close(true));

            document.body.appendChild(backdrop);
            backdrop.querySelector('[data-ok]').focus();
        });
    }

    /* ---------- persian helpers ---------- */
    const faDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    function toFa(value) {
        return String(value).replace(/\d/g, (d) => faDigits[+d]);
    }
    function formatPrice(price) {
        const value = Number(price || 0) / 100;
        return toFa(new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(value)) + ' تومان';
    }
    function formatDate(iso) {
        if (!iso) return '';
        try { return new Date(iso).toLocaleDateString('fa-IR'); }
        catch { return ''; }
    }

    /* ---------- Cart ---------- */
    function getCart() { return store.get('cart', []); }
    function setCart(items) { store.set('cart', items); updateCartBadges(); }
    function cartCount() { return getCart().reduce((s, i) => s + i.quantity, 0); }

    function addToCart(product, quantity = 1) {
        const cart = getCart();
        const idx = cart.findIndex((i) => i.id === product.id);
        if (idx !== -1) cart[idx].quantity += quantity;
        else cart.push({
            id: product.id,
            vendorId: product.vendor_id,
            vendorName: product.vendorName || `فروشگاه ${product.vendor_id}`,
            name: product.name,
            price: product.price,
            image: product.image,
            quantity
        });
        setCart(cart);
        return cart;
    }

    function updateCartBadges() {
        const count = cartCount();
        document.querySelectorAll('[data-cart-count]').forEach((el) => {
            el.textContent = toFa(count);
            el.classList.toggle('is-empty', count === 0);
        });
        document.querySelectorAll('[data-cart-count-text]').forEach((el) => {
            el.textContent = toFa(count);
        });
    }

    /* ---------- Escaping ---------- */
    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    window.UI = {
        store, showToast, confirmAction, toFa, formatPrice, formatDate,
        getCart, setCart, cartCount, addToCart, updateCartBadges, escapeHtml
    };
})();
