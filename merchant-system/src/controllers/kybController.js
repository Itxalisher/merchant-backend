const kybService = require('../services/kybService');

const uploadDocument = async (req, res, next) => {
  try {
    const doc = await kybService.uploadDocument(req.params.merchantId, req.body, req.operator.id);
    res.status(201).json({ success: true, data: doc });
  } catch (err) { next(err); }
};

const getDocuments = async (req, res, next) => {
  try {
    const docs = await kybService.getDocuments(req.params.merchantId);
    res.json({ success: true, data: docs });
  } catch (err) { next(err); }
};

const verifyDocument = async (req, res, next) => {
  try {
    const doc = await kybService.verifyDocument(req.params.merchantId, req.params.documentId, req.operator.id);
    res.json({ success: true, data: doc });
  } catch (err) { next(err); }
};

const rejectDocument = async (req, res, next) => {
  try {
    const doc = await kybService.rejectDocument(req.params.merchantId, req.params.documentId, req.operator.id, req.body.notes);
    res.json({ success: true, data: doc });
  } catch (err) { next(err); }
};

module.exports = { uploadDocument, getDocuments, verifyDocument, rejectDocument };
