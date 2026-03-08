const merchantService = require('../services/merchantService');
const webhookService = require('../services/webhookService');

const createMerchant = async (req, res, next) => {
  try {
    const merchant = await merchantService.createMerchant(req.body, req.operator.id);
    res.status(201).json({ success: true, data: merchant });
  } catch (err) { next(err); }
};

const getMerchant = async (req, res, next) => {
  try {
    const merchant = await merchantService.getMerchantById(req.params.id);
    res.json({ success: true, data: merchant });
  } catch (err) { next(err); }
};

const listMerchants = async (req, res, next) => {
  try {
    const result = await merchantService.listMerchants(req.query);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

const updateMerchant = async (req, res, next) => {
  try {
    const merchant = await merchantService.updateMerchant(req.params.id, req.body);
    res.json({ success: true, data: merchant });
  } catch (err) { next(err); }
};

const updatePricingTier = async (req, res, next) => {
  try {
    const merchant = await merchantService.updatePricingTier(req.params.id, req.body.pricing_tier);
    res.json({ success: true, data: merchant });
  } catch (err) { next(err); }
};

const deleteMerchant = async (req, res, next) => {
  try {
    await merchantService.deleteMerchant(req.params.id);
    res.json({ success: true, message: 'Merchant deleted.' });
  } catch (err) { next(err); }
};

const changeStatus = async (req, res, next) => {
  try {
    const { status, reason } = req.body;
    const result = await merchantService.changeMerchantStatus(req.params.id, status, req.operator.id, reason);

    // Fire webhook events asynchronously
    const merchant = await merchantService.getMerchantById(req.params.id);
    if (status === 'active') {
      webhookService.dispatchEvent('merchant.approved', { merchant_id: merchant.id, name: merchant.name, status: merchant.status });
    } else if (status === 'suspended') {
      webhookService.dispatchEvent('merchant.suspended', { merchant_id: merchant.id, name: merchant.name, status: merchant.status, reason });
    }

    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

const getHistory = async (req, res, next) => {
  try {
    const history = await merchantService.getMerchantHistory(req.params.id);
    res.json({ success: true, data: history });
  } catch (err) { next(err); }
};

module.exports = { createMerchant, getMerchant, listMerchants, updateMerchant, updatePricingTier, deleteMerchant, changeStatus, getHistory };
