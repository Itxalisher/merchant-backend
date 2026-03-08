const webhookService = require('../services/webhookService');
const { AppError } = require('../middleware/errorHandler');

const createSubscription = async (req, res, next) => {
  try {
    const sub = await webhookService.createSubscription(req.body.url, req.body.events, req.operator.id);
    res.status(201).json({ success: true, data: sub, note: 'Save the secret — it will not be shown again.' });
  } catch (err) { next(err); }
};

const listSubscriptions = async (req, res, next) => {
  try {
    const subs = await webhookService.listSubscriptions();
    res.json({ success: true, data: subs });
  } catch (err) { next(err); }
};

const deleteSubscription = async (req, res, next) => {
  try {
    const deleted = await webhookService.deleteSubscription(req.params.id);
    if (!deleted) throw new AppError('Webhook subscription not found.', 404, 'NOT_FOUND');
    res.json({ success: true, message: 'Subscription deleted.' });
  } catch (err) { next(err); }
};

module.exports = { createSubscription, listSubscriptions, deleteSubscription };
