// Public, non-secret process settings shared by the SharkASP bootstrap and its tests.
export const fixedEnvironment = Object.freeze({
  APP_ENV: 'staging',
  NODE_ENV: 'production',
  // Real Flow actions stay closed until an explicitly authorized live validation.
  FLOW_PRODUCTION_ACTIONS_ENABLED: 'false',
  // SharkASP runs one Node process per site; combine web and sync roles here.
  PROCESS_ROLE: 'all',
  HOST: '127.0.0.1',
  DB_SSL: 'true',
  DB_SSL_MODE: 'SHARKASP_STAGING_COMPAT',
  DB_SSL_CA: '',
  DB_SSL_CA_SHA256: '',
  TRUST_PROXY_HOPS: '1',
  SYNC_SCHEDULER_ENABLED: 'true',
  ENRICHMENT_WORKER_ENABLED: 'false',
  ALERT_SCHEDULER_ENABLED: 'false',
  RATE_LIMIT_SHARED: 'true',
});
