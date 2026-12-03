// Usage: node --env-file=.env.local scripts/seed-mentor.mjs
// Creates or updates a local test mentor account using TEST_MENTOR_* environment variables.
import { createRequire } from "node:module";
import bcrypt from "bcryptjs";

const sql = createRequire(import.meta.url)("mssql/msnodesqlv8");
const email = process.env.TEST_MENTOR_EMAIL?.trim();
const password = process.env.TEST_MENTOR_PASSWORD;
const name = process.env.TEST_MENTOR_NAME?.trim() || "Test Mentor";

if (!email) {
  throw new Error("Set TEST_MENTOR_EMAIL before running this script.");
}
if (password && password.length < 12) {
  throw new Error("TEST_MENTOR_PASSWORD must be at least 12 characters.");
}

async function main() {
  const pool = await sql.connect({
    server: process.env.MSSQL_SERVER || "localhost",
    database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
    driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
    options: { trustedConnection: true, encrypt: false, instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS" },
  });

  try {
    const existing = await pool.request()
      .input("email", sql.NVarChar(320), email)
      .query("SELECT TOP (1) Id FROM dbo.Users WHERE Email = @email");

    if (existing.recordset.length > 0) {
      const request = pool.request()
        .input("email", sql.NVarChar(320), email)
        .input("role", sql.VarChar(10), "mentor");
      if (password) {
        const passwordHash = await bcrypt.hash(password, 12);
        request.input("passwordHash", sql.NVarChar(255), passwordHash);
        await request.query("UPDATE dbo.Users SET Role = @role, PasswordHash = @passwordHash WHERE Email = @email");
      } else {
        await request.query("UPDATE dbo.Users SET Role = @role WHERE Email = @email");
      }
      console.log(`Test mentor account updated in dbo.Users; ${password ? "password hash stored" : "existing password retained"}.`);
    } else {
      if (!password) {
        throw new Error("Set TEST_MENTOR_PASSWORD to create the test mentor account.");
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await pool.request()
        .input("name", sql.NVarChar(200), name)
        .input("email", sql.NVarChar(320), email)
        .input("passwordHash", sql.NVarChar(255), passwordHash)
        .input("role", sql.VarChar(10), "mentor")
        .query("INSERT INTO dbo.Users (Name, Email, PasswordHash, Role) VALUES (@name, @email, @passwordHash, @role)");
      console.log("Test mentor account created in dbo.Users; password hash stored.");
    }
  } finally {
    await pool.close();
  }
}

main().catch((error) => {
  console.error("Test mentor seed failed:", error);
  process.exit(1);
});
