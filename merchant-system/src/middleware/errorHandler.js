class AppError extends Error {
  constructor(message, statusCode, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

const errorHandler = (err, req, res, next) => {
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        message: err.message,
        code: err.code || null,
      },
    });
  }

  // Postgres errors
  if (err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: { message: 'A record with that value already exists.', code: 'DUPLICATE_ENTRY' },
    });
  }
  if (err.code === '23503') {
    return res.status(400).json({
      success: false,
      error: { message: 'Referenced record not found.', code: 'FOREIGN_KEY_VIOLATION' },
    });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      error: { message: 'Invalid token.', code: 'INVALID_TOKEN' },
    });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      error: { message: 'Token expired.', code: 'TOKEN_EXPIRED' },
    });
  }

  // Validation errors from Joi
  if (err.isJoi) {
    return res.status(422).json({
      success: false,
      error: {
        message: 'Validation failed.',
        code: 'VALIDATION_ERROR',
        details: err.details.map(d => ({ field: d.path.join('.'), message: d.message })),
      },
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({
    success: false,
    error: { message: 'An internal server error occurred.', code: 'INTERNAL_ERROR' },
  });
};

module.exports = { AppError, errorHandler };
