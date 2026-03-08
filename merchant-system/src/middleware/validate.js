const Joi = require('joi');

const validate = (schema, property = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[property], { abortEarly: false, stripUnknown: true });
  if (error) {
    error.isJoi = true;
    return next(error);
  }
  req[property] = value;
  next();
};

// Auth schemas
const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

const refreshTokenSchema = Joi.object({
  refresh_token: Joi.string().required(),
});

// Merchant schemas
const createMerchantSchema = Joi.object({
  name: Joi.string().min(2).max(255).required(),
  category: Joi.string().min(2).max(100).required(),
  city: Joi.string().min(2).max(100).required(),
  contact_email: Joi.string().email().required(),
  contact_phone: Joi.string().max(50).optional(),
  address: Joi.string().max(500).optional(),
  pricing_tier: Joi.string().valid('standard', 'premium', 'enterprise').default('standard'),
});

const updateMerchantSchema = Joi.object({
  name: Joi.string().min(2).max(255),
  category: Joi.string().min(2).max(100),
  city: Joi.string().min(2).max(100),
  contact_email: Joi.string().email(),
  contact_phone: Joi.string().max(50).allow('', null),
  address: Joi.string().max(500).allow('', null),
}).min(1);

const updatePricingTierSchema = Joi.object({
  pricing_tier: Joi.string().valid('standard', 'premium', 'enterprise').required(),
});

const merchantQuerySchema = Joi.object({
  status: Joi.string().valid('pending_kyb', 'active', 'suspended'),
  city: Joi.string(),
  category: Joi.string(),
  search: Joi.string(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

// KYB schemas
const uploadDocumentSchema = Joi.object({
  document_type: Joi.string().valid('business_registration', 'owner_identity', 'bank_account_proof').required(),
  file_name: Joi.string().required(),
  file_url: Joi.string().uri().required(),
  notes: Joi.string().max(500).optional(),
});

const verifyDocumentSchema = Joi.object({
  notes: Joi.string().max(500).optional(),
});

const rejectDocumentSchema = Joi.object({
  notes: Joi.string().max(500).required(),
});

const changeStatusSchema = Joi.object({
  status: Joi.string().valid('pending_kyb', 'active', 'suspended').required(),
  reason: Joi.string().max(500).optional(),
});

// Webhook schemas
const createWebhookSchema = Joi.object({
  url: Joi.string().uri().required(),
  events: Joi.array().items(Joi.string().valid('merchant.approved', 'merchant.suspended')).min(1).default(['merchant.approved', 'merchant.suspended']),
});

module.exports = {
  validate,
  loginSchema,
  refreshTokenSchema,
  createMerchantSchema,
  updateMerchantSchema,
  updatePricingTierSchema,
  merchantQuerySchema,
  uploadDocumentSchema,
  verifyDocumentSchema,
  rejectDocumentSchema,
  changeStatusSchema,
  createWebhookSchema,
};
