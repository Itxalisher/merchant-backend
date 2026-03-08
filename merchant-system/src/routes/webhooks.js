const express = require('express');
const router = express.Router();
const webhookController = require('../controllers/webhookController');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { validate, createWebhookSchema } = require('../middleware/validate');

router.use(authenticate);

router.post('/subscriptions', validate(createWebhookSchema), webhookController.createSubscription);
router.get('/subscriptions', webhookController.listSubscriptions);
router.delete('/subscriptions/:id', requireAdmin, webhookController.deleteSubscription);

module.exports = router;
