const CONNECTION_CODES = new Set([
  "ECONNCLOSED",
  "EINSTLOOKUP",
  "ENOCONN",
  "ENOTOPEN",
  "ESOCKET",
]);

function errorChain(error) {
  const chain = [];
  const seen = new Set();
  let current = error;
  while (current && !seen.has(current) && chain.length < 6) {
    chain.push(current);
    seen.add(current);
    current = current.originalError || current.cause || current.precedingErrors?.[0];
  }
  return chain;
}

export function isDatabaseError(error) {
  return errorChain(error).some((entry) => {
    const code = String(entry.code || "").toUpperCase();
    const name = String(entry.name || "");
    const message = String(entry.message || "");
    return code === "ETIMEOUT" ||
      CONNECTION_CODES.has(code) ||
      (name === "TimeoutError" && /timed out|timeout/i.test(message)) ||
      /^(Request|Connection|Transaction)Error$/.test(name) ||
      /\[Microsoft\]\[ODBC Driver .+\](Query timeout expired|Login timeout expired)/i.test(message);
  });
}

export function getDatabaseErrorDetails(error) {
  if (!isDatabaseError(error)) return null;

  const chain = errorChain(error);
  const exactError = [...chain].reverse().find((entry) => entry.message?.trim()) || error;
  const message = String(exactError.message || error.message || "Unknown SQL Server error").trim();
  const code = String(chain.find((entry) => entry.code)?.code || "");
  const poolAcquireTimedOut = chain.some((entry) =>
    entry.name === "TimeoutError" && /timed out|timeout/i.test(String(entry.message || "")));
  const timedOut = /query timeout expired|request timeout/i.test(message) ||
    (code.toUpperCase() === "ETIMEOUT" && !/connect|login/i.test(message)) ||
    poolAcquireTimedOut;
  const connectionFailed = CONNECTION_CODES.has(code.toUpperCase()) ||
    /login timeout expired|unable to connect to ms sql server|connection.*(?:failed|closed|refused)|(?:connect|login).*timeout/i.test(message);
  const configuredTimeoutMs = Number(process.env.MSSQL_REQUEST_TIMEOUT_MS);
  const requestTimeoutMs = Number.isInteger(configuredTimeoutMs) &&
    configuredTimeoutMs >= 1000 && configuredTimeoutMs <= 120000
    ? configuredTimeoutMs
    : 30000;
  let technicalExplanation;
  if (poolAcquireTimedOut) {
    technicalExplanation = "The SQL connection pool could not provide a connection within its 30,000 ms acquisition timeout. This usually means all pooled connections were busy with long-running requests or the configured pool size is too small for concurrent demand; check operation-duration logs and database capacity.";
  } else if (timedOut) {
    technicalExplanation = `SQL Server did not finish this request within the configured ${requestTimeoutMs} ms request timeout. The query may be waiting on locks, scanning more rows than expected, or competing for database resources; the server log includes the operation and duration.`;
  } else if (connectionFailed) {
    technicalExplanation = "The application could not establish or reuse its SQL Server connection. Check that the SQL Server service and configured instance are reachable, the ODBC Driver is installed, and Windows Trusted Authentication is permitted.";
  } else {
    technicalExplanation = "SQL Server rejected or could not complete this database operation. The exact driver error is shown above; the server log records its operation and error code.";
  }

  return {
    status: timedOut ? 504 : connectionFailed ? 503 : 500,
    error: message,
    technicalExplanation,
    ...(code ? { code } : {}),
  };
}
