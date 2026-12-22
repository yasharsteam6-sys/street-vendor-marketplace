const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, authorizeCustomer } = require('../middleware/auth');

// POST process multi-vendor checkout
router.post('/', authenticateToken, authorizeCustomer, async (req, res) => {
    const customerId = req.user.id;
    const { items } = req.body;

    if (!customerId || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Missing required fields: customerId and items array' });
    }

    // Group items by vendor
    const vendorGroups = {};
    for (const item of items) {
        if (!item.productId || !item.quantity || item.quantity <= 0) {
            return res.status(400).json({ error: 'Invalid item data: productId and quantity required' });
        }
        if (!vendorGroups[item.vendorId]) {
            vendorGroups[item.vendorId] = [];
        }
        vendorGroups[item.vendorId].push(item);
    }

    try {
        // Use transaction for atomicity
        const runTxn = db.transaction(() => {
            // Verify all products exist and have sufficient inventory
            for (const [vendorId, vendorItems] of Object.entries(vendorGroups)) {
                for (const item of vendorItems) {
                    const product = db.findProductById(item.productId);
                    if (!product) {
                        throw new Error(`Product ${item.productId} not found`);
                    }
                    if (product.vendor_id != vendorId) {
                        throw new Error(`Product ${item.productId} does not belong to vendor ${vendorId}`);
                    }
                    if (!product.is_active) {
                        throw new Error(`Product ${product.name} is not available`);
                    }
                    if (product.quantity < item.quantity) {
                        throw new Error(`Insufficient inventory for ${product.name}. Available: ${product.quantity}, Requested: ${item.quantity}`);
                    }
                }
            }

            // Calculate totals
            let totalAmount = 0;
            const orderData = {};

            for (const [vendorId, vendorItems] of Object.entries(vendorGroups)) {
                let vendorTotal = 0;
                const orderItems = [];

                for (const item of vendorItems) {
                    const product = db.findProductById(item.productId);
                    const subtotal = product.price * item.quantity;
                    vendorTotal += subtotal;

                    orderItems.push({
                        productId: product.id,
                        productNameSnapshot: product.name,
                        unitPriceSnapshot: product.price,
                        quantity: item.quantity,
                        subtotal
                    });
                }

                totalAmount += vendorTotal;
                orderData[vendorId] = { vendorTotal, orderItems };
            }

            // Create checkout
            const checkout = db.createCheckout(customerId, totalAmount);

            // Create orders and order items for each vendor
            const createdOrders = [];

            for (const [vendorId, data] of Object.entries(orderData)) {
                // Create order for this vendor
                const order = db.createOrder(checkout.id, customerId, parseInt(vendorId), data.vendorTotal);

                // Create order items
                for (const item of data.orderItems) {
                    db.createOrderItem(order.id, item.productId, item.productNameSnapshot, item.unitPriceSnapshot, item.quantity);
                }

                // Decrement inventory
                for (const item of data.orderItems) {
                    const product = db.findProductById(item.productId);
                    const newQuantity = product.quantity - item.quantity;
                    db.updateProductQuantity(item.productId, newQuantity);
                }

                createdOrders.push({ orderId: order.id, vendorId: parseInt(vendorId), total: data.vendorTotal });
            }

            return { checkout, createdOrders };
        });

        const result = runTxn();
        res.json({ success: true, ...result });

    } catch (error) {
        console.error('Checkout error:', error);
        res.status(400).json({ error: error.message || 'Checkout failed' });
    }
});

module.exports = router;