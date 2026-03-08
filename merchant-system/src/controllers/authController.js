const authService = require('../services/authService');

const login = async (req, res, next) => {
  try {
    const result = await authService.login(req.body.email, req.body.password);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

const refresh = async (req, res, next) => {
  try {
    const result = await authService.refreshAccessToken(req.body.refresh_token);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

const logout = async (req, res, next) => {
  try {
    if (req.body.refresh_token) {
      await authService.revokeRefreshToken(req.body.refresh_token);
    }
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) { next(err); }
};

const me = async (req, res) => {
  res.json({ success: true, data: req.operator });
};

module.exports = { login, refresh, logout, me };
