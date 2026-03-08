const express = require('express');
const router = express.Router();
const merchantController = require('../controllers/merchantController');
const kybController = require('../controllers/kybController');
const { authenticate, requireAdmin } = require('../middleware/auth');
const {
  validate,
  createMerchantSchema,
  updateMerchantSchema,
  updatePricingTierSchema,
  merchantQuerySchema,
  uploadDocumentSchema,
  verifyDocumentSchema,
  rejectDocumentSchema,
  changeStatusSchema,
} = require('../middleware/validate');

// All routes require authentication
router.use(authenticate);

// Merchant CRUD
router.post('/', validate(createMerchantSchema), merchantController.createMerchant);
router.get('/', validate(merchantQuerySchema, 'query'), merchantController.listMerchants);
router.get('/:id', merchantController.getMerchant);
router.patch('/:id', validate(updateMerchantSchema), merchantController.updateMerchant);
router.delete('/:id', requireAdmin, merchantController.deleteMerchant);

// Pricing tier — admin only
router.patch('/:id/pricing-tier', requireAdmin, validate(updatePricingTierSchema), merchantController.updatePricingTier);

// KYB Status & History
router.patch('/:id/status', validate(changeStatusSchema), merchantController.changeStatus);
router.get('/:id/history', merchantController.getHistory);

// KYB Documents
router.post('/:merchantId/documents', validate(uploadDocumentSchema), kybController.uploadDocument);
router.get('/:merchantId/documents', kybController.getDocuments);
router.patch('/:merchantId/documents/:documentId/verify', kybController.verifyDocument);
router.patch('/:merchantId/documents/:documentId/reject', validate(rejectDocumentSchema), kybController.rejectDocument);

module.exports = router;
