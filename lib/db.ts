import sql from "mssql";

const configuredRequestTimeoutMs = Number(process.env.MSSQL_REQUEST_TIMEOUT_MS);
const requestTimeoutMs = Number.isInteger(configuredRequestTimeoutMs) &&
  configuredRequestTimeoutMs >= 1000 && configuredRequestTimeoutMs <= 120000
  ? configuredRequestTimeoutMs
  : 30000;
const configuredPoolMax = Number(process.env.MSSQL_POOL_MAX);
const poolMax = Number.isInteger(configuredPoolMax) && configuredPoolMax >= 1 && configuredPoolMax <= 100
  ? configuredPoolMax
  : 20;

const instanceName = process.env.MSSQL_INSTANCE?.trim();
const config = {
  server: process.env.MSSQL_SERVER,
  database: process.env.MSSQL_DATABASE,
  user: process.env.MSSQL_USER,
  password: process.env.MSSQL_PASSWORD,
  port: 1433,
  connectionTimeout: 15000,
  requestTimeout: requestTimeoutMs,
  options: {
    encrypt: true,
    trustServerCertificate: true,
    ...(instanceName ? { instanceName } : {}),
  },
  pool: { max: poolMax, min: 0, idleTimeoutMillis: 30000, acquireTimeoutMillis: 30000 },
};

const poolKey = Symbol.for("jee-main-resources.sqlPoolPromise");
const globalWithPool = globalThis;

function getPoolPromise() {
  return globalWithPool[poolKey];
}

function setPoolPromise(value) {
  globalWithPool[poolKey] = value;
}

function retryableConnectionError(error) {
  const code = String(error?.code || "").toUpperCase();
  return ["ECONNCLOSED", "EINSTLOOKUP", "ENOCONN", "ENOTOPEN", "ESOCKET", "ETIMEOUT"].includes(code) ||
    /connection.*(?:failed|closed|refused)|login timeout expired/i.test(String(error?.message || ""));
}

async function connectWithRetry() {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await sql.connect(config);
    } catch (error) {
      if (!retryableConnectionError(error) || attempt === maxAttempts) {
        const wrapped = Object.assign(new Error(`Unable to connect to MS SQL Server: ${error.message}`, { cause: error }), { code: error.code });
        throw wrapped;
      }
      const delayMs = attempt * 250;
      console.warn("SQL Server connection attempt failed; retrying.", {
        attempt,
        maxAttempts,
        code: error.code,
        message: error.message,
        retryInMs: delayMs,
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error("SQL Server connection failed after retries.");
}

export function getDb() {
  if (!getPoolPromise()) {
    setPoolPromise(connectWithRetry()
      .then((pool) => {
        pool.on("error", (error) => {
          console.error("SQL Server connection pool error.", {
            code: error?.code,
            message: error?.message,
          });
        });
        return pool;
      })
      .catch((error) => {
        setPoolPromise(undefined);
        throw error;
      }));
  }
  return getPoolPromise();
}

export const connectToDb = getDb;
export { sql };
