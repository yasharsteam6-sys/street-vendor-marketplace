/* Login page */
(function () {
    'use strict';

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

    document.addEventListener('app:ready', () => {
        const form = document.getElementById('login-form');
        if (!form) return;

        if (localStorage.getItem('authToken')) {
            const next = new URLSearchParams(location.search).get('next');
            window.location.href = next || '/';
            return;
        }

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const submitBtn = form.querySelector('button[type="submit"]');

            let valid = true;
            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showFieldError('email', 'email-error', 'ایمیل معتبر وارد کنید');
                valid = false;
            } else clearFieldError('email', 'email-error');
            if (!password) {
                showFieldError('password', 'password-error', 'رمز عبور را وارد کنید');
                valid = false;
            } else clearFieldError('password', 'password-error');
            if (!valid) return;

            submitBtn.disabled = true;
            submitBtn.textContent = 'در حال ورود...';
            try {
                const response = await api.login(email, password);
                if (response.success && response.token) {
                    api.setToken(response.token);
                    UI.showToast('ورود موفقیت‌آمیز بود!', 'success');
                    const next = new URLSearchParams(location.search).get('next');
                    setTimeout(() => {
                        if (next) window.location.href = next;
                        else if (response.user.role === 'admin') window.location.href = '/admin.html';
                        else if (response.user.role === 'vendor') window.location.href = '/vendor-dashboard.html';
                        else window.location.href = '/';
                    }, 600);
                } else {
                    throw new Error(response.error || 'ورود ناموفق بود');
                }
            } catch (error) {
                UI.showToast(error.message || 'ورود ناموفق بود', 'error');
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = 'ورود';
            }
        });
    });
})();
