import test from "node:test";
import assert from "node:assert/strict";
import { getDatabaseErrorDetails } from "../lib/db-errors.mjs";

test("preserves the exact SQL driver timeout and explains its configured deadline", () => {
  const driverError = Object.assign(
    new Error("[Microsoft][ODBC Driver 18 for SQL Server]Query timeout expired"),
    { name: "RequestError", code: "ETIMEOUT" },
  );
  const wrappedError = new Error(`Unable to connect to MS SQL Server: ${driverError.message}`, { cause: driverError });

  const details = getDatabaseErrorDetails(wrappedError);

  assert.equal(details.status, 504);
  assert.equal(details.error, driverError.message);
  assert.match(details.technicalExplanation, /\d+ ms request timeout/);
  assert.equal(details.code, "ETIMEOUT");
});

test("reports connection failures separately from query timeouts", () => {
  const details = getDatabaseErrorDetails(Object.assign(
    new Error("SQL Server connection refused"),
    { name: "ConnectionError", code: "ESOCKET" },
  ));

  assert.equal(details.status, 503);
  assert.match(details.technicalExplanation, /could not establish or reuse its SQL Server connection/);
});

test("explains when concurrent requests exhaust the SQL connection pool", () => {
  const details = getDatabaseErrorDetails(Object.assign(
    new Error("operation timed out"),
    { name: "TimeoutError" },
  ));

  assert.equal(details.status, 504);
  assert.match(details.technicalExplanation, /connection pool could not provide a connection/);
});

test("does not classify application errors as database failures", () => {
  assert.equal(getDatabaseErrorDetails(new Error("Invalid question payload")), null);
});
