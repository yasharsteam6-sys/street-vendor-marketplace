// API utility functions
class API {
    constructor() {
        this.baseURL = '/api';
        this.token = localStorage.getItem('authToken');
    }

    setToken(token) {
        this.token = token;
        if (token) {
            localStorage.setItem('authToken', token);
        } else {
            localStorage.removeItem('authToken');
        }
    }

    getHeaders() {
        const headers = {
            'Content-Type': 'application/json'
        };
        if (this.token) {
            headers['Authorization'] = `Bearer ${this.token}`;
        }
        return headers;
    }

    async request(endpoint, options = {}) {
        const url = `${this.baseURL}${endpoint}`;
        const config = {
            headers: this.getHeaders(),
            ...options
        };

        try {
            const response = await fetch(url, config);
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'درخواست ناموفق بود');
            }

            return data;
        } catch (error) {
            console.error('API Error:', error);
            throw error;
        }
    }

    // Auth
    // `location` is the optional customer residential location collected at
    // registration: { latitude, longitude, address?, city? }
    async register(name, email, password, role = 'customer', location = undefined) {
        return this.request('/auth/register', {
            method: 'POST',
            body: JSON.stringify(Object.assign({ name, email, password, role },
                location ? { location } : {}))
        });
    }

    async vendorRegister(data) {
        return this.request('/auth/vendor/register', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }

    async login(email, password) {
        return this.request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
    }

    async getProfile() {
        return this.request('/auth/me');
    }

    // Customer
    async getProducts(vendorId = null) {
        const url = vendorId ? `/customer/products?vendorId=${vendorId}` : '/customer/products';
        return this.request(url);
    }

    async getVendor(vendorId) {
        return this.request(`/customer/vendors/${vendorId}`);
    }

    // Recommended stores. Public: send no token (guest) or the customer token
    // (nearby-first Haversine ranking + distance on each card).
    async getRecommendedStores() {
        return this.request('/customer/recommendations/stores');
    }

    // The customer's own residential location (never another customer's).
    async getCustomerLocation() {
        return this.request('/customer/location');
    }

    async updateCustomerLocation(data) {
        return this.request('/customer/location', {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    async removeCustomerLocation() {
        return this.request('/customer/location', {
            method: 'DELETE'
        });
    }

    async createCheckout(customerId, totalAmount) {
        return this.request('/customer/checkout', {
            method: 'POST',
            body: JSON.stringify({ customerId, totalAmount })
        });
    }

    async createMultiVendorCheckout(customerId, items) {
        return this.request('/checkout', {
            method: 'POST',
            body: JSON.stringify({ customerId, items })
        });
    }

    async getCheckouts() {
        return this.request('/customer/checkout');
    }

    async getOrders(customerId) {
        return this.request(`/customer/orders?customerId=${customerId}`);
    }

    // Vendor
    async getVendorProducts() {
        return this.request('/vendor/products');
    }

    async createProduct(data) {
        return this.request('/vendor/products', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }

    async updateProduct(productId, data) {
        return this.request(`/vendor/products/${productId}`, {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    async updateProductStatus(productId, isActive) {
        return this.request(`/vendor/products/${productId}/status`, {
            method: 'PUT',
            body: JSON.stringify({ isActive })
        });
    }

    async deleteProduct(productId) {
        return this.request(`/vendor/products/${productId}`, {
            method: 'DELETE'
        });
    }

    async getVendorLocation() {
        return this.request('/vendor/location');
    }

    async updateVendorLocation(data) {
        return this.request('/vendor/location', {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    // Admin
    async getDashboardStats() {
        return this.request('/admin/dashboard/stats');
    }

    async getAllVendors() {
        return this.request('/admin/vendors');
    }

    async getVendorsByStatus(status) {
        return this.request(`/admin/vendors/status/${status}`);
    }

    async approveVendor(vendorId) {
        return this.request(`/admin/vendors/${vendorId}/approve`, {
            method: 'PUT'
        });
    }

    async rejectVendor(vendorId) {
        return this.request(`/admin/vendors/${vendorId}/reject`, {
            method: 'PUT'
        });
    }

    // Admin-only vendor detail (returns vendors of ANY approval status).
    // Do not confuse with getVendor() — the public approved-customer view.
    async getAdminVendor(vendorId) {
        return this.request(`/admin/vendors/${vendorId}`);
    }
}

window.api = new API();