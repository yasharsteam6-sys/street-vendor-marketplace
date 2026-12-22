/* Customer registration page with optional residential location picker */
(function () {
    'use strict';

    let registerMap = null;
    let chosen = null; /* { latitude, longitude } */

    const DEFAULT_LOCATION = [35.6892, 51.3890]; // Tehran — matches map.js default

    function $(id) { return document.getElementById(id); }

    function readoutHtml(lat, lng) {
        return 'موقعیت انتخاب‌شده: ' + UI.toFa(lat.toFixed(6)) +
            '، ' + UI.toFa(lng.toFixed(6));
    }

    /* Confirm the picked point. Selection is not committed to the form until
       the customer confirms, and stays editable afterwards. */
    function setLocation(lat, lng, source) {
        chosen = { latitude: lat, longitude: lng };
        $('loc-readout').textContent = readoutHtml(lat, lng);
        const confirm = $('loc-confirm');
        confirm.classList.remove('hidden');
        $('loc-confirm-text').textContent = readoutHtml(lat, lng);
        if (source === 'gps') {
            UI.showToast('موقعیت شما تشخیص داده شد', 'success');
        } else if (source === 'map') {
            UI.showToast('موقعیت روی نقشه تنظیم شد', 'success');
        }
    }

    function clearLocation() {
        chosen = null;
        $('loc-readout').textContent = 'روی نقشه کلیک کنید یا از GPS استفاده کنید. موقعیت انتخاب شده اینجا نشان داده می‌شود.';
        $('loc-confirm').classList.add('hidden');
        $('loc-confirm-text').textContent = '';
        if (registerMap) registerMap.clearLocation();
    }

    async function initMap() {
        const container = $('register-map');
        if (!container || typeof VendorMap === 'undefined') return;
        registerMap = await VendorMap.create({
            container,
            selectable: true,
            zoom: 12,
            onSelect: (lat, lng) => setLocation(lat, lng, 'map')
        });
    }

    function initGpsButton() {
        const btn = $('loc-gps-btn');
        const label = $('loc-gps-label');
        if (!btn) return;

        btn.addEventListener('click', () => {
            if (!navigator.geolocation) {
                UI.showToast('مرورگر شما از موقعیت مکانی پشتیبانی نمی‌کند. می‌توانید روی نقشه انتخاب کنید.', 'error');
                return;
            }
            btn.disabled = true;
            label.textContent = 'در حال دریافت موقعیت...';

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    setLocation(lat, lng, 'gps');
                    if (registerMap) registerMap.setLocation(lat, lng, 15);
                    btn.disabled = false;
                    label.textContent = 'دریافت موقعیت فعلی (GPS)';
                },
                (error) => {
                    let message = 'نمی‌توان موقعیت شما را دریافت کرد. می‌توانید روی نقشه انتخاب کنید.';
                    if (error.code === error.PERMISSION_DENIED) {
                        message = 'دسترسی به موقعیت مکانی داده نشد. روی نقشه کلیک کنید یا نشانی را دستی وارد کنید.';
                    } else if (error.code === error.TIMEOUT) {
                        message = 'درخواست موقعیت منقضی شد. دوباره تلاش کنید یا روی نقشه کلیک کنید.';
                    }
                    UI.showToast(message, 'error');
                    btn.disabled = false;
                    label.textContent = 'دریافت موقعیت فعلی (GPS)';
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            );
        });
    }

    function initClearButton() {
        const btn = $('loc-clear-btn');
        if (!btn) return;
        btn.addEventListener('click', clearLocation);
    }

    function initEditButton() {
        const btn = $('loc-edit-btn');
        if (!btn) return;
        /* Re-opening selection: map clicks/GPS simply overwrite the pick. */
        btn.addEventListener('click', () => {
            UI.showToast('برای اصلاح، روی نقشه کلیک کنید یا دوباره GPS را بزنید', 'info');
        });
    }

    document.addEventListener('app:ready', () => {
        const form = $('register-form');
        if (!form) return;

        initMap();
        initGpsButton();
        initClearButton();
        initEditButton();

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = $('name').value.trim();
            const email = $('email').value.trim();
            const password = $('password').value;
            const confirmPassword = $('confirmPassword').value;
            const city = $('loc-city').value.trim();
            const address = $('loc-address').value.trim();
            const submitBtn = form.querySelector('button[type="submit"]');

            if (name.length < 2) { UI.showToast('نام معتبر وارد کنید', 'error'); return; }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { UI.showToast('ایمیل معتبر وارد کنید', 'error'); return; }
            if (password.length < 6) { UI.showToast('رمز عبور باید حداقل ۶ کاراکتر باشد', 'error'); return; }
            if (password !== confirmPassword) { UI.showToast('رمز عبورها یکسان نیستند', 'error'); return; }

            /* Location is optional: a customer without it gets the general
               recommendations and can add it later from the profile page. */
            const location = chosen
                ? Object.assign({}, chosen, {
                    city: city || undefined,
                    address: address || undefined
                })
                : undefined;

            submitBtn.disabled = true;
            submitBtn.textContent = 'در حال ثبت‌نام...';

            try {
                const response = await api.register(name, email, password, 'customer', location);
                if (response.success && response.token) {
                    api.setToken(response.token);
                    UI.showToast('ثبت‌نام موفقیت‌آمیز بود!', 'success');
                    setTimeout(() => { window.location.href = '/'; }, 700);
                } else {
                    throw new Error(response.error || 'ثبت‌نام ناموفق بود');
                }
            } catch (error) {
                UI.showToast(error.message || 'ثبت‌نام ناموفق بود', 'error');
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = 'ثبت‌نام';
            }
        });
    });
})();
