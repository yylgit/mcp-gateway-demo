const { randomBytes } = require('crypto');

const codes = new Map();
const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function generateCode() {
  return randomBytes(24).toString('base64url');
}

function storeCode(data) {
  const code = generateCode();
  codes.set(code, {
    ...data,
    createdAt: Date.now(),
  });
  return code;
}

function consumeCode(code) {
  const entry = codes.get(code);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CODE_TTL_MS) {
    codes.delete(code);
    return null;
  }
  codes.delete(code);
  const { createdAt, ...rest } = entry;
  return rest;
}

module.exports = {
  storeCode,
  consumeCode,
};
