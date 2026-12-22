/* Profile page */
(function () {
    'use strict';

    const ROLE_TEXT = { customer: 'مشتری', vendor: 'فروشنده', admin: 'مدیر' };

    function getStatusText(status) {
        return { pending: 'در انتظار', approved: 'تأیید شده', rejected: 'رد شده' }[status] || status;
    }

    function showFieldError(inputId, errorId, message) {
        const input = document.getElementById(inputId);
        const error = document.getElementById(errorId);
        if (input) input.setAttribute('aria-invalid', 'true');
        if (error) {
            error.innerHTML = Icon.icon('alertTriangle', { size: 14 }) + '<span>' + message + '</span>';
            error.classList.remove('hidden');
        }
    }

    function clearFieldError(inputId, errorId) {
        const input = document.getElementById(inputId);
        const error = document.getElementById(errorId);
        if (input) input.removeAttribute('aria-invalid');
        if (error) error.classList.add('hidden');
    }

    function renderProfile(user, vendor) {
        document.getElementById('profile-name').value = user.name || '';
        document.getElementById('profile-email').value = user.email || '';
        document.getElementById('profile-role').value = ROLE_TEXT[user.role] || user.role;

        if (vendor) {
            const section = document.getElementById('vendor-section');
            if (section) section.classList.remove('hidden');
            const display = document.getElementById('vendor-info-display');
            if (display) {
                const rows = [
                    ['نام فروشگاه', vendor.business_name || 'نامشخص'],
                    ['توضیحات', vendor.description || 'بدون توضیحات'],
                    ['تلفن', vendor.phone || 'ارائه نشده'],
                    ['آدرس', vendor.address || 'ارائه نشده'],
                    ['وضعیت', getStatusText(vendor.approval_status)],
                    ['موقعیت', vendor.latitude && vendor.longitude
                        ? UI.toFa(vendor.latitude.toFixed(6)) + '، ' + UI.toFa(vendor.longitude.toFixed(6))
                        : 'تعیین نشده']
                ];
                display.innerHTML = rows.map((r) =>
                    '<div class="readout-item"><dt>' + UI.escapeHtml(r[0]) + '</dt><dd>' + UI.escapeHtml(r[1]) + '</dd></div>'
                ).join('');
            }
        }
    }

    function initForms() {
        const profileForm = document.getElementById('profile-form');
        if (profileForm) {
            profileForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('profile-name').value.trim();
                if (name.length < 2) {
                    showFieldError('profile-name', 'profile-name-error', 'نام باید حداقل ۲ کاراکتر باشد');
                    return;
                }
                clearFieldError('profile-name', 'profile-name-error');
                UI.showToast('به‌روزرسانی حساب هنوز پیاده‌سازی نشده', 'info');
            });
        }

        const passwordForm = document.getElementById('password-form');
        if (passwordForm) {
            passwordForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const newP = document.getElementById('new-password').value;
                const confirmP = document.getElementById('confirm-new-password').value;
                if (newP !== confirmP) {
                    showFieldError('confirm-new-password', 'password-match-error', 'رمز عبورها یکسان نیستند');
                    return;
                }
                if (newP.length < 6) {
                    showFieldError('new-password', 'password-match-error', 'رمز عبور باید حداقل ۶ کاراکتر باشد');
                    return;
                }
                clearFieldError('new-password', 'password-match-error');
                UI.showToast('تغییر رمز عبور هنوز پیاده‌سازی نشده', 'info');
                passwordForm.reset();
            });
        }
    }

    /* ---------- Customer residential location (add / update later) ---------- */
    let profileMap = null;
    let picked = null;

    function locText(lat, lng) {
        return UI.toFa(Number(lat).toFixed(6)) + '، ' + UI.toFa(Number(lng).toFixed(6));
    }

    function renderLocationStatus(location) {
        const status = document.getElementById('location-status');
        const saveBtn = document.getElementById('profile-loc-save');
        const removeBtn = document.getElementById('profile-loc-remove');
        if (!status) return;

        if (!location) {
            status.innerHTML = '<div class="readout-item"><dt>وضعیت</dt><dd>محله سکونت ثبت نشده است. پیشنهادهای عمومی نمایش داده می‌شود.</dd></div>';
            if (removeBtn) removeBtn.classList.add('hidden');
            if (saveBtn) saveBtn.textContent = 'ذخیره محله سکونت';
            return;
        }

        status.innerHTML = [
            ['شهر / محله', location.city || 'ثبت نشده'],
            ['نشانی', location.address || 'ثبت نشده'],
            ['موقعیت', locText(location.latitude, location.longitude)]
        ].map((r) =>
            '<div class="readout-item"><dt>' + UI.escapeHtml(r[0]) + '</dt><dd>' + UI.escapeHtml(r[1]) + '</dd></div>'
        ).join('');

        if (removeBtn) removeBtn.classList.remove('hidden');
        if (saveBtn) saveBtn.textContent = 'به‌روزرسانی محله سکونت';
    }

    function initLocationPicker(existing) {
        const section = document.getElementById('customer-location-section');
        if (!section) return;
        section.classList.remove('hidden');

        const cityInput = document.getElementById('profile-loc-city');
        const addressInput = document.getElementById('profile-loc-address');
        const readout = document.getElementById('profile-loc-readout');

        if (existing) {
            cityInput.value = existing.city || '';
            addressInput.value = existing.address || '';
            picked = { latitude: Number(existing.latitude), longitude: Number(existing.longitude) };
            readout.textContent = 'موقعیت ذخیره‌شده: ' + locText(existing.latitude, existing.longitude);
        }

        const container = document.getElementById('profile-map');
        if (container && typeof VendorMap !== 'undefined') {
            const center = picked
                ? [picked.latitude, picked.longitude]
                : undefined;
            VendorMap.create({
                container,
                selectable: true,
                zoom: picked ? 15 : 12,
                onSelect: (lat, lng) => {
                    picked = { latitude: lat, longitude: lng };
                    readout.textContent = 'موقعیت انتخاب‌شده: ' + locText(lat, lng);
                }
            }).then((m) => {
                profileMap = m;
                if (picked && profileMap) profileMap.setLocation(picked.latitude, picked.longitude, 15);
            }).catch(() => { /* map unavailable; manual fields still usable */ });
        }

        const gpsBtn = document.getElementById('profile-loc-gps-btn');
        const gpsLabel = document.getElementById('profile-loc-gps-label');
        if (gpsBtn) {
            gpsBtn.addEventListener('click', () => {
                if (!navigator.geolocation) {
                    UI.showToast('مرورگر شما از موقعیت مکانی پشتیبانی نمی‌کند. روی نقشه کلیک کنید.', 'error');
                    return;
                }
                gpsBtn.disabled = true;
                gpsLabel.textContent = 'در حال دریافت موقعیت...';
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        const lat = position.coords.latitude;
                        const lng = position.coords.longitude;
                        picked = { latitude: lat, longitude: lng };
                        readout.textContent = 'موقعیت انتخاب‌شده: ' + locText(lat, lng);
                        if (profileMap) profileMap.setLocation(lat, lng, 15);
                        gpsBtn.disabled = false;
                        gpsLabel.textContent = 'دریافت موقعیت فعلی (GPS)';
                    },
                    (error) => {
                        let message = 'نمی‌توان موقعیت شما را دریافت کرد. روی نقشه کلیک کنید.';
                        if (error.code === error.PERMISSION_DENIED) {
                            message = 'دسترسی به موقعیت مکانی داده نشد. روی نقشه کلیک کنید.';
                        }
                        UI.showToast(message, 'error');
                        gpsBtn.disabled = false;
                        gpsLabel.textContent = 'دریافت موقعیت فعلی (GPS)';
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                );
            });
        }

        const clearBtn = document.getElementById('profile-loc-clear-btn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                picked = null;
                readout.textContent = 'روی نقشه کلیک کنید یا از GPS استفاده کنید.';
                if (profileMap) profileMap.clearLocation();
            });
        }

        const saveBtn = document.getElementById('profile-loc-save');
        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                if (!picked) {
                    UI.showToast('ابتدا روی نقشه کلیک کنید یا موقعیت GPS را دریافت کنید', 'warning');
                    return;
                }
                saveBtn.disabled = true;
                try {
                    const response = await api.updateCustomerLocation({
                        latitude: picked.latitude,
                        longitude: picked.longitude,
                        city: cityInput.value.trim() || undefined,
                        address: addressInput.value.trim() || undefined
                    });
                    if (response.success) {
                        UI.showToast('محله سکونت شما ذخیره شد', 'success');
                        renderLocationStatus(response.location);
                    } else {
                        throw new Error(response.error || 'ذخیره ناموفق بود');
                    }
                } catch (error) {
                    UI.showToast(error.message || 'ذخیره محله سکونت ناموفق بود', 'error');
                } finally {
                    saveBtn.disabled = false;
                }
            });
        }

        const removeBtn = document.getElementById('profile-loc-remove');
        if (removeBtn) {
            removeBtn.addEventListener('click', async () => {
                const ok = await UI.confirmAction({
                    title: 'حذف محله سکونت',
                    message: 'پس از حذف، پیشنهادهای عمومی نمایش داده می‌شود.',
                    confirmText: 'حذف',
                    cancelText: 'انصراف',
                    danger: true
                });
                if (!ok) return;
                try {
                    const response = await api.removeCustomerLocation();
                    if (response.success) {
                        picked = null;
                        renderLocationStatus(null);
                        document.getElementById('profile-loc-readout').textContent = 'روی نقشه کلیک کنید یا از GPS استفاده کنید.';
                        if (profileMap) profileMap.clearLocation();
                        UI.showToast('محله سکونت حذف شد', 'success');
                    }
                } catch (error) {
                    UI.showToast(error.message || 'حذف ناموفق بود', 'error');
                }
            });
        }
    }

    document.addEventListener('app:ready', async () => {
        const token = localStorage.getItem('authToken');
        if (!token) { window.location.href = '/login.html?next=' + encodeURIComponent(location.pathname); return; }
        try {
            const response = await api.getProfile();
            if (response.success) {
                renderProfile(response.user, response.vendor);
                if (response.user.role === 'customer') {
                    renderLocationStatus(response.location || null);
                    initLocationPicker(response.location || null);
                }
            } else {
                throw new Error('auth');
            }
        } catch (e) {
            localStorage.removeItem('authToken');
            window.location.href = '/login.html?next=' + encodeURIComponent(location.pathname);
            return;
        }
        initForms();
    });
})();
