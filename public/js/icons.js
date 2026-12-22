/* Shared inline SVG icon set (stroke-based, 24px grid, currentColor).
   Replaces emoji used as functional UI icons. Decorative by default;
   callers pass label="..." to expose it to assistive tech. */
(function () {
    const paths = {
        cart: '<path d="M2.5 3h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L21 7H6"/><circle cx="9.5" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/>',
        search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c0-3.6 3.4-6 7.5-6s7.5 2.4 7.5 6"/>',
        package: '<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
        store: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V9"/><path d="M2 9h20l-1.2 3.4a2 2 0 0 1-1.9 1.4H5.1a2 2 0 0 1-1.9-1.4L2 9Z"/><path d="M5 13.8V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-5.2"/>',
        mapPin: '<path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
        map: '<path d="M9 3.5 3 5.8v14.7l6-2.3 6 2.3 6-2.3V3.5L15 5.8 9 3.5Z"/><path d="M9 3.5v14.7M15 5.8v14.7"/>',
        gps: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
        trash: '<path d="M4 7h16"/><path d="M6.5 7 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/><path d="M9.5 7V4.8A1 1 0 0 1 10.5 3.8h3a1 1 0 0 1 1 1V7"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        minus: '<path d="M5 12h14"/>',
        check: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
        checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.8 2.8L16.2 9.6"/>',
        x: '<path d="M6 6l12 12M18 6 6 18"/>',
        xCircle: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
        alertTriangle: '<path d="M10.3 3.6 2.6 17a1.8 1.8 0 0 0 1.6 2.7h15.6a1.8 1.8 0 0 0 1.6-2.7L13.7 3.6a1.8 1.8 0 0 0-3.4 0Z"/><path d="M12 9v4M12 16.4v.1"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.1"/>',
        chevronDown: '<path d="M6 9.5 12 15.5 18 9.5"/>',
        chevronLeft: '<path d="M14.5 6 8.5 12l6 6"/>',
        chevronRight: '<path d="M9.5 6 15.5 12l-6 6"/>',
        arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
        phone: '<path d="M6.2 3.5h3l1.4 4-2 1.4a10.5 10.5 0 0 0 5.5 5.5l1.4-2 4 1.4v3a1.5 1.5 0 0 1-1.7 1.5C10.6 18.4 5.6 13.4 4.7 5.2A1.5 1.5 0 0 1 6.2 3.5Z"/>',
        logout: '<path d="M15 4.5h2.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 8.5 13.5 12 10 15.5M13.5 12H4"/>',
        grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
        list: '<path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4.2" cy="6.5" r="1.2"/><circle cx="4.2" cy="12" r="1.2"/><circle cx="4.2" cy="17.5" r="1.2"/>',
        box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5 3.5 16.5v-9Z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>',
        tag: '<path d="M12.6 3.5H5.2A1.7 1.7 0 0 0 3.5 5.2v7.4l8.4 8.4a1.7 1.7 0 0 0 2.4 0l7.1-7.1a1.7 1.7 0 0 0 0-2.4l-8.8-8Z"/><circle cx="7.6" cy="7.6" r="1.4"/>',
        shoppingBag: '<path d="M4.5 8h15l-1 11.2a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3L4.5 8Z"/><path d="M8.8 8V6.2a3.2 3.2 0 0 1 6.4 0V8"/>',
        clipboardList: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M8.5 10h7M8.5 14h7M8.5 18h4"/>',
        chart: '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="6" rx="1"/><rect x="11" y="7" width="3" height="10" rx="1"/><rect x="16" y="13" width="3" height="4" rx="1"/>',
        users: '<circle cx="9" cy="8" r="3.6"/><path d="M2.6 20c0-3.5 2.9-5.8 6.4-5.8s6.4 2.3 6.4 5.8"/><path d="M16.4 5.2a3.6 3.6 0 0 1 0 6.9M18 20c0-2.6-.8-4.4-2-5.6"/>',
        cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3.2M12 18.3v3.2M4.3 7.5l2.8 1.6M16.9 14.9l2.8 1.6M4.3 16.5l2.8-1.6M16.9 9.1l2.8-1.6"/>',
        edit: '<path d="M4 20h4.5L19 9.5a2.1 2.1 0 0 0-3-3L5.5 17v3Z"/><path d="M14.5 6.5 17.5 9.5"/>',
        eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/>',
        share: '<path d="M12 15V4"/><path d="M8.5 7.5 12 4l3.5 3.5"/><path d="M4.5 13.5V19a1.5 1.5 0 0 0 1.5 1.5h12A1.5 1.5 0 0 0 19.5 19v-5.5"/>',
        heart: '<path d="M12 20s-7.5-4.4-7.5-9.6A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.5 3c0 5.2-7.5 9.6-7.5 9.6Z"/>',
        clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
        filter: '<path d="M3.5 6h17M6.5 12h11M10 18h4"/>',
        home: '<path d="M4 11 12 4l8 7v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 19v-8Z"/><path d="M9.5 20.5V14h5v6.5"/>',
        menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
        slash: '<path d="M5 5l14 14M19 5 5 19"/>',
        wallet: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M3 10h18M16.5 13.5h1.5"/>',
        star: '<path d="M12 3.5l2.7 5.6 6 .8-4.4 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.3 9.9l6-.8L12 3.5Z"/>',
        location: '<path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
        crosshair: '<circle cx="12" cy="12" r="8"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12H6M18 12h3.5"/>',
        refresh: '<path d="M20 11.5A8 8 0 0 0 6.3 6.4L4 8.7"/><path d="M4 4.5v4.2h4.2"/><path d="M4 12.5A8 8 0 0 0 17.7 17.6L20 15.3"/><path d="M20 19.5v-4.2h-4.2"/>',
        lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9"/>',
        mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.8 7 8.2 5.6L20.2 7"/>',
        phoneCircle: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.2h1.8l.9 2.6-1.2.9a6 6 0 0 0 3 3l.9-1.2 2.6.9v1.8a1 1 0 0 1-1.1 1A10.4 10.4 0 0 1 8.5 9.3a1 1 0 0 1 1-1.1Z"/>',
        redirect: '<path d="M12 4h6a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5v-13"/><path d="M15 6.5 12 4 15 1.5"/><path d="M8.5 12.5h7M11.5 9.5l3 3-3 3"/>',
        dashboard: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.5"/>',
        money: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>'
    };

    const stroke = {
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
    };
    const filled = {
        fill: 'currentColor',
        stroke: 'none'
    };

    function icon(name, options = {}) {
        const body = paths[name];
        if (!body) return '';
        const size = options.size || 20;
        const mode = options.variant === 'solid' ? filled : stroke;
        const attrs = Object.entries(mode)
            .map(([k, v]) => `${k}="${v}"`)
            .join(' ');
        const label = options.label;
        const a11y = label
            ? `role="img" aria-label="${label}"`
            : 'aria-hidden="true" focusable="false"';
        return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" ${attrs} ${a11y}>${body}</svg>`;
    }

    function iconEl(name, options = {}) {
        const wrapper = document.createElement('span');
        wrapper.className = 'icon-wrap';
        wrapper.style.display = 'inline-flex';
        wrapper.style.alignItems = 'center';
        wrapper.style.justifyContent = 'center';
        wrapper.style.flexShrink = '0';
        wrapper.innerHTML = icon(name, options);
        return wrapper;
    }

    window.Icon = { icon, iconEl, names: Object.keys(paths) };
})();
