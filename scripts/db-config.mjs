const instanceName = process.env.MSSQL_INSTANCE?.trim();
const configuredRequestTimeout = Number(process.env.MSSQL_REQUEST_TIMEOUT_MS);
const configuredPoolMax = Number(process.env.MSSQL_POOL_MAX);

export const databaseConfig = {
  server: process.env.MSSQL_SERVER,
  database: process.env.MSSQL_DATABASE,
  user: process.env.MSSQL_USER,
  password: process.env.MSSQL_PASSWORD,
  port: 1433,
  connectionTimeout: 15000,
  requestTimeout: Number.isInteger(configuredRequestTimeout) && configuredRequestTimeout >= 1000 && configuredRequestTimeout <= 120000
    ? configuredRequestTimeout
    : 30000,
  options: {
    encrypt: true,
    trustServerCertificate: true,
    ...(instanceName ? { instanceName } : {}),
  },
  pool: {
    max: Number.isInteger(configuredPoolMax) && configuredPoolMax >= 1 && configuredPoolMax <= 100
      ? configuredPoolMax
      : 20,
    min: 0,
    idleTimeoutMillis: 30000,
    acquireTimeoutMillis: 30000,
  },
};
