// Public, non-secret process settings shared by the SharkASP bootstrap and its tests.
export const fixedEnvironment = Object.freeze({
  APP_ENV: 'staging',
  NODE_ENV: 'production',
  // SharkASP runs one Node process per site; combine web and sync roles here.
  PROCESS_ROLE: 'all',
  HOST: '127.0.0.1',
  // Canonical origin is first because emailService uses the first configured origin.
  // Keep Leasy canonical and both legacy/provider origins allowed until their dependencies are retired.
  CLIENT_ORIGIN: 'https://leasy.cl,https://www.leasy.cl,https://tailflow.pro,https://www.tailflow.pro,https://luminiadev-001-site5.ltempurl.com',
  DB_HOST: 'mysql1002.site4now.net',
  DB_PORT: '3306',
  DB_NAME: 'db_ac9392_licitapp',
  DB_USER: 'ac9392_licitapp',
  DB_SSL: 'true',
  DB_SSL_MODE: 'SHARKASP_STAGING_COMPAT',
  DB_SSL_SHARKASP_COMPAT: 'true',
  DB_SSL_CA: '',
  DB_SSL_CA_SHA256: '',
  TRUST_PROXY_HOPS: '1',
  SYNC_SCHEDULER_ENABLED: 'true',
  ENRICHMENT_WORKER_ENABLED: 'false',
  ALERT_SCHEDULER_ENABLED: 'false',
  RATE_LIMIT_SHARED: 'true',
});
