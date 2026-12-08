import sql from "mssql/msnodesqlv8.js";

const configuredRequestTimeoutMs = Number(process.env.MSSQL_REQUEST_TIMEOUT_MS);
const requestTimeoutMs = Number.isInteger(configuredRequestTimeoutMs) &&
  configuredRequestTimeoutMs >= 1000 && configuredRequestTimeoutMs <= 120000
  ? configuredRequestTimeoutMs
  : 30000;
const configuredPoolMax = Number(process.env.MSSQL_POOL_MAX);
const poolMax = Number.isInteger(configuredPoolMax) && configuredPoolMax >= 1 && configuredPoolMax <= 100
  ? configuredPoolMax
  : 20;

const config = {
  server: process.env.MSSQL_SERVER || "localhost",
  database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
  driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
  connectionTimeout: 15000,
  requestTimeout: requestTimeoutMs,
  options: {
    trustedConnection: true,
    encrypt: false,
    instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS",
  },
  pool: { max: poolMax, min: 0, idleTimeoutMillis: 30000, acquireTimeoutMillis: 30000 },
};

let poolPromise;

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
        const wrapped = new Error(`Unable to connect to MS SQL Server: ${error.message}`, { cause: error });
        wrapped.code = error.code;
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
  if (!poolPromise) {
    poolPromise = connectWithRetry()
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
        poolPromise = undefined;
        throw error;
      });
  }
  return poolPromise;
}

export const connectToDb = getDb;
export { sql };
