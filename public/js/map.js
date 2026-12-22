(function () {
    const DEFAULT_CENTER = [35.6892, 51.3890];
    const GEOAPIFY_ORIGIN = 'https://maps.geoapify.com';
    let configPromise;

    function getConfig() {
        if (!configPromise) {
            configPromise = fetch('/api/map/config').then(async response => {
                if (!response.ok) {
                    const body = await response.json().catch(() => null);
                    const error = new Error('CONFIG_LOAD_FAILED');
                    error.status = response.status;
                    error.error = body?.error;
                    throw error;
                }
                return response.json();
            });
        }
        return configPromise;
    }

    function getErrorMessage(error) {
        const status = error?.status || error?.error?.status;
        const message = error?.message || error?.error?.message || '';

        if (error?.code === 'MISSING_API_KEY') {
            return 'کلید Geoapify تنظیم نشده است. GEOAPIFY_API_KEY را در فایل .env قرار دهید و سرور را دوباره اجرا کنید.';
        }
        if (status === 401 || status === 403 || /invalid apiKey/i.test(message)) {
            return 'کلید Geoapify نامعتبر است یا دسترسی ندارد. GEOAPIFY_API_KEY را بررسی کنید.';
        }
        if (status === 429) {
            return 'سهمیه استفاده از سرویس نقشه تمام شده است. سهمیه Geoapify را بررسی کنید.';
        }
        return 'بارگذاری نقشه ناموفق بود. اتصال اینترنت و تنظیمات سرویس نقشه را بررسی کنید.';
    }

    function showError(container, message) {
        if (!container) return;
        let errorElement = container.querySelector('.map-error');
        if (!errorElement) {
            errorElement = document.createElement('div');
            errorElement.className = 'map-error';
            errorElement.setAttribute('role', 'alert');
            container.appendChild(errorElement);
        }
        errorElement.textContent = message;
    }

    function createPopupContent(vendor) {
        const content = document.createElement('div');
        const title = document.createElement('strong');
        // The recommendations endpoint sends businessName while other vendor
        // endpoints send business_name; accept both.
        title.textContent = vendor.business_name || vendor.businessName || vendor.name || 'فروشنده';
        content.appendChild(title);

        if (vendor.address) {
            content.appendChild(document.createElement('br'));
            content.appendChild(document.createTextNode(vendor.address));
        }

        if (vendor.id) {
            content.appendChild(document.createElement('br'));
            const link = document.createElement('a');
            link.href = `/vendor.html?id=${encodeURIComponent(vendor.id)}`;
            link.textContent = 'مشاهده محصولات';
            content.appendChild(link);
        }

        return content;
    }

    function isValidLatLng(latitude, longitude) {
        if (latitude === null || latitude === undefined || latitude === '') return false;
        if (longitude === null || longitude === undefined || longitude === '') return false;
        const lat = Number(latitude);
        const lng = Number(longitude);
        return Number.isFinite(lat) && Number.isFinite(lng) &&
            lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }

    class AppMap {
        constructor(container, options) {
            this.container = container;
            this.options = options;
            this.map = null;
            this.locationMarker = null;
            this.loaded = false;
            this.errorShown = false;
            this.resizeObserver = null;
        }

        async initialize() {
            const config = await getConfig();
            if (!config.styleUrl) {
                const error = new Error('Geoapify API key is not configured');
                error.code = 'MISSING_API_KEY';
                throw error;
            }

            const renderMode = (this.options.renderMode || config.renderMode || 'auto').toLowerCase();
            const styleResponse = await fetch(config.styleUrl);
            if (!styleResponse.ok) {
                const error = new Error(`Style request failed with ${styleResponse.status}`);
                error.status = styleResponse.status;
                throw error;
            }
            const style = await styleResponse.json();

            if (renderMode === 'raster') {
                return this.initializeRaster(style, config);
            }

            this.map = new maplibregl.Map({
                container: this.container,
                style,
                center: [this.options.center[1], this.options.center[0]],
                zoom: this.options.zoom,
                dragRotate: false,
                pitchWithRotate: false,
                touchPitch: false,
                preserveDrawingBuffer: true,
                attributionControl: {
                    compact: true,
                    ...(config.attribution ? { customAttribution: config.attribution } : {})
                }
            });

            this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
            this.map.on('load', () => {
                this.loaded = true;
                this.container.querySelector('.map-error')?.remove();
            });
            this.map.on('styledata', () => {
                this.styleLoaded = true;
            });
            this.map.on('error', event => this.handleError(event));

            if (this.options.selectable) {
                this.map.on('click', event => {
                    const { lat, lng } = event.lngLat;
                    this.setLocation(lat, lng);
                    this.options.onSelect?.(lat, lng);
                });
                this.map.on('contextmenu', event => {
                    event.preventDefault();
                });
            }

            if (window.ResizeObserver) {
                this.resizeObserver = new ResizeObserver(() => this.map?.resize());
                this.resizeObserver.observe(this.container);
            }

            return this;
        }

        initializeRaster(style, config) {
            const source = style.sources.default;
            const tileSize = source.tileSize || 256;
            const apiKey = (config.styleUrl.split('apiKey=')[1] || '');

            // The vector source exposes /tile/vector/{z}/{x}/{y}.pbf, while
            // Geoapify raster tiles live at /tile/{style}/{z}/{x}/{y}.png.
            const styleName = (config.styleUrl.match(/\/styles\/([^/]+)\//) || [])[1] || 'osm-bright';
            const baseUrl = `${GEOAPIFY_ORIGIN}/v1/tile/${styleName}/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(apiKey)}`;

            const rasterStyle = {
                version: 8,
                name: style.name || 'geoapify-raster',
                sources: {
                    default: {
                        type: 'raster',
                        tiles: [baseUrl],
                        tileSize,
                        maxzoom: source.maxzoom || 20,
                        attribution: source.attribution || ''
                    }
                },
                layers: [
                    {
                        id: 'raster-tiles',
                        type: 'raster',
                        source: 'default',
                        minzoom: 0,
                        maxzoom: 22
                    }
                ]
            };

            this.map = new maplibregl.Map({
                container: this.container,
                style: rasterStyle,
                center: [this.options.center[1], this.options.center[0]],
                zoom: this.options.zoom,
                dragRotate: false,
                pitchWithRotate: false,
                touchPitch: false,
                attributionControl: {
                    compact: true,
                    ...(config.attribution ? { customAttribution: config.attribution } : {})
                }
            });

            this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
            this.map.on('load', () => {
                this.loaded = true;
                this.container.querySelector('.map-error')?.remove();
            });
            this.map.on('error', event => this.handleError(event));

            if (this.options.selectable) {
                this.map.on('click', event => {
                    const { lat, lng } = event.lngLat;
                    this.setLocation(lat, lng);
                    this.options.onSelect?.(lat, lng);
                });
                this.map.on('contextmenu', event => {
                    event.preventDefault();
                });
            }

            if (window.ResizeObserver) {
                this.resizeObserver = new ResizeObserver(() => this.map?.resize());
                this.resizeObserver.observe(this.container);
            }

            return this;
        }

        handleError(event) {
            const error = event?.error || event;
            const message = getErrorMessage(error);
            console.error('Map loading error:', error);
            if (!this.loaded && !this.errorShown) {
                this.errorShown = true;
                showError(this.container, message);
            } else if (typeof showToast === 'function') {
                showToast(message, 'error');
            }
        }

        setLocation(latitude, longitude, zoom = 16) {
            if (!this.map) return;
            const coordinates = [longitude, latitude];
            if (this.locationMarker) {
                this.locationMarker.setLngLat(coordinates);
            } else {
                this.locationMarker = new maplibregl.Marker().setLngLat(coordinates).addTo(this.map);
            }
            this.map.easeTo({ center: coordinates, zoom });
        }

        clearLocation() {
            this.locationMarker?.remove();
            this.locationMarker = null;
            this.map?.easeTo({ center: [DEFAULT_CENTER[1], DEFAULT_CENTER[0]], zoom: 13 });
        }

        addVendorMarker(vendor, openPopup = false) {
            if (!this.map) return null;
            if (!isValidLatLng(vendor?.latitude, vendor?.longitude)) return null;
            const popup = new maplibregl.Popup({ offset: 25 }).setDOMContent(createPopupContent(vendor));
            const marker = new maplibregl.Marker()
                .setLngLat([vendor.longitude, vendor.latitude])
                .setPopup(popup)
                .addTo(this.map);
            if (openPopup) marker.togglePopup();
            return marker;
        }

        resize() {
            this.map?.resize();
        }

        remove() {
            this.resizeObserver?.disconnect();
            this.locationMarker?.remove();
            this.map?.remove();
            this.map = null;
        }
    }

    async function createMap(options = {}) {
        const container = typeof options.container === 'string'
            ? document.getElementById(options.container)
            : options.container;
        if (!container) return null;

        try {
            const instance = new AppMap(container, {
                center: options.center || DEFAULT_CENTER,
                zoom: options.zoom ?? 13,
                selectable: options.selectable || false,
                renderMode: options.renderMode || null,
                onSelect: options.onSelect
            });
            const initialized = await instance.initialize();
            window.__vendorMapInstance = initialized || null;
            return initialized;
        } catch (error) {
            console.error('Map initialization error:', error);
            showError(container, getErrorMessage(error));
            return null;
        }
    }

    let lastInstance = null;
    Object.defineProperty(window, '__vendorMapInstance', {
        get() {
            return lastInstance;
        },
        set(value) {
            lastInstance = value;
        }
    });

    window.VendorMap = { create: createMap, getErrorMessage, isValidLatLng };
})();
