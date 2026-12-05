export function getAiServiceUrl() {
  return (process.env.AI_SERVICE_URL || 'http://localhost:5000').replace(/\/$/, '');
}
export function getInternalApiKey() {
  return process.env.INTERNAL_API_KEY || '';
}
export function getAiTimeoutMs() {
  return Number(process.env.AI_SERVICE_TIMEOUT_MS || process.env.AI_TIMEOUT_MS || 30000);
}

export function validateAiConfigForStartup() {
  const env = (process.env.NODE_ENV || '').toLowerCase();
  if (env === 'production') {
    const key = getInternalApiKey();
    if (!key || key === 'dev-internal-key' || key === 'change-me-in-production') {
      throw new Error('INTERNAL_API_KEY must be set to a strong secret in production (not missing, not dev default).');
    }
  }
}
