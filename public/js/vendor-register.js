/* Vendor registration with GPS + map location (logic preserved) */
(function () {
    'use strict';

    let vendorMap = null;

    async function initVendorMap() {
        const mapContainer = document.getElementById('vendor-map');
        if (!mapContainer) return;
        vendorMap = await VendorMap.create({
            container: mapContainer,
            selectable: true,
            onSelect: (lat, lng) => {
                setLocation(lat, lng);
                UI.showToast('موقعیت از روی نقشه تنظیم شد', 'success');
            }
        });
    }

    function initGPSButton() {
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
                    setLocation(position.coords.latitude, position.coords.longitude);
                    gpsBtn.disabled = false;
                    gpsBtn.innerHTML = original;
                    UI.showToast('موقعیت شما تشخیص داده شد!', 'success');
                },
                (error) => {
                    let message = 'نمی‌توان موقعیت شما را دریافت کرد';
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

    function initClearLocationButton() {
        const clearBtn = document.getElementById('clear-location-btn');
        if (!clearBtn) return;
        clearBtn.addEventListener('click', clearLocation);
    }

    function initCoordinateFields() {
        const latitudeInput = document.getElementById('latitude');
        const longitudeInput = document.getElementById('longitude');
        if (!latitudeInput || !longitudeInput) return;

        const applyManualCoordinates = () => {
            const lat = parseFloat(latitudeInput.value);
            const lng = parseFloat(longitudeInput.value);
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                vendorMap?.setLocation(lat, lng);
            }
        };
        latitudeInput.addEventListener('change', applyManualCoordinates);
        longitudeInput.addEventListener('change', applyManualCoordinates);
    }

    function setLocation(lat, lng) {
        document.getElementById('latitude').value = lat.toFixed(6);
        document.getElementById('longitude').value = lng.toFixed(6);
        vendorMap?.setLocation(lat, lng);
    }

    function clearLocation() {
        document.getElementById('latitude').value = '';
        document.getElementById('longitude').value = '';
        document.getElementById('address').value = '';
        vendorMap?.clearLocation();
        UI.showToast('موقعیت پاک شد', 'info');
    }

    function initFormSubmit() {
        const form = document.getElementById('vendor-register-form');
        if (!form) return;

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const name = document.getElementById('name').value.trim();
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const confirmPassword = document.getElementById('confirmPassword').value;
            const businessName = document.getElementById('businessName').value.trim();
            const description = document.getElementById('description').value;
            const phone = document.getElementById('phone').value;
            const address = document.getElementById('address').value;
            const latitude = document.getElementById('latitude').value;
            const longitude = document.getElementById('longitude').value;
            const submitBtn = form.querySelector('button[type="submit"]');

            if (name.length < 2) { UI.showToast('نام معتبر وارد کنید', 'error'); return; }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { UI.showToast('ایمیل معتبر وارد کنید', 'error'); return; }
            if (password !== confirmPassword) { UI.showToast('رمز عبورها یکسان نیستند', 'error'); return; }
            if (password.length < 6) { UI.showToast('رمز عبور باید حداقل ۶ کاراکتر باشد', 'error'); return; }
            if (!businessName) { UI.showToast('نام فروشگاه الزامی است', 'error'); return; }

            submitBtn.disabled = true;
            submitBtn.textContent = 'در حال ارسال...';

            try {
                const response = await api.vendorRegister({
                    name, email, password, businessName, description, phone,
                    latitude: latitude ? parseFloat(latitude) : null,
                    longitude: longitude ? parseFloat(longitude) : null,
                    address
                });

                if (response.success) {
                    api.setToken(response.token);
                    UI.showToast('درخواست ثبت‌نام فروشنده ارسال شد! در انتظار تأیید مدیر.', 'success', { duration: 6000 });
                    setTimeout(() => { window.location.href = '/vendor-dashboard.html'; }, 1500);
                } else {
                    throw new Error(response.error || 'ثبت‌نام ناموفق بود');
                }
            } catch (error) {
                UI.showToast(error.message || 'ثبت‌نام ناموفق بود', 'error');
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = 'ارسال برای تأیید';
            }
        });
    }

    document.addEventListener('app:ready', () => {
        initVendorMap();
        initGPSButton();
        initClearLocationButton();
        initCoordinateFields();
        initFormSubmit();
    });
})();
