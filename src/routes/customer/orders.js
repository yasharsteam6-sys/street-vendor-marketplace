const express = require('express');
const router = express.Router();
const db = require('../../db');
const { authenticateToken, authorizeCustomer } = require('../../middleware/auth');

// GET customer orders (including all checkouts and their vendor orders)
router.get('/', authenticateToken, authorizeCustomer, async (req, res) => {
    try {
        const customerId = req.user.id;

        // Get all checkouts for this customer
        const checkouts = db.findCheckoutsByCustomerId(customerId);

        // For each checkout, get the vendor orders
        const result = [];
        for (const checkout of checkouts) {
            const orders = db.findOrdersByCheckoutId(checkout.id);

            const checkoutData = {
                ...checkout,
                orders: []
            };

            for (const order of orders) {
                const orderItems = db.findOrderItemsByOrderId(order.id);
                const vendor = db.findVendorById(order.vendor_id);

                checkoutData.orders.push({
                    ...order,
                    vendor: vendor ? { business_name: vendor.business_name, id: vendor.id } : null,
                    items: orderItems.map(item => ({
                        ...item,
                        product_name: item.product_name_snapshot,
                        unit_price: item.unit_price_snapshot
                    }))
                });
            }

            result.push(checkoutData);
        }

        res.json({ success: true, checkouts: result });
    } catch (err) {
        console.error('Error fetching customer orders:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;