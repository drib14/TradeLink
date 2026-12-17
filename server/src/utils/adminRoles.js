const env = require('../config/env');

const ROOT_ADMIN_IDS = new Set(['user-admin-main', 'user-admin']);

function getRootAdminEmail() {
  return (env.rootAdminEmail || 'uc.tradelink@gmail.com').toLowerCase().trim();
}

function isRootAdmin(user) {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase().trim();
  return (email && email === getRootAdminEmail()) || ROOT_ADMIN_IDS.has(user.id);
}

module.exports = {
  ROOT_ADMIN_IDS,
  getRootAdminEmail,
  isRootAdmin
};
