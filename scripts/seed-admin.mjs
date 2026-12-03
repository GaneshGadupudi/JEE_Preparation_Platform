import bcrypt from "bcryptjs";
import sql from "mssql/msnodesqlv8.js";

const config = {
  server: process.env.MSSQL_SERVER || "localhost",
  database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
  driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
  options: {
    trustedConnection: true,
    encrypt: false,
    instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS",
  },
};

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email) {
    throw new Error("Set ADMIN_EMAIL before running this script.");
  }
  const normalizedEmail = email.trim().toLowerCase();

  if (password && password.length < 12) {
    throw new Error("ADMIN_PASSWORD must be at least 12 characters.");
  }

  const pool = await sql.connect(config);
  try {
    const existingRes = await pool.request()
      .input("email", sql.NVarChar(320), normalizedEmail)
      .query("SELECT TOP (1) Id FROM dbo.Users WHERE Email = @email");

    let created = false;
    if (existingRes.recordset.length > 0) {
      const userId = existingRes.recordset[0].Id;
      const request = pool.request().input("id", sql.Int, userId);
      if (password) {
        const passwordHash = await bcrypt.hash(password, 12);
        request.input("passwordHash", sql.NVarChar(255), passwordHash);
        await request.query("UPDATE dbo.Users SET Role = 'admin', PasswordHash = @passwordHash WHERE Id = @id");
      } else {
        await request.query("UPDATE dbo.Users SET Role = 'admin' WHERE Id = @id");
      }
    } else {
      if (!password) {
        throw new Error("Set ADMIN_PASSWORD to create the admin account.");
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await pool.request()
        .input("name", sql.NVarChar(200), "Platform Administrator")
        .input("email", sql.NVarChar(320), normalizedEmail)
        .input("passwordHash", sql.NVarChar(255), passwordHash)
        .input("role", sql.VarChar(20), "admin")
        .query("INSERT INTO dbo.Users (Name, Email, PasswordHash, Role) VALUES (@name, @email, @passwordHash, @role)");
      created = true;
    }

    const verifyRes = await pool.request()
      .input("email", sql.NVarChar(320), normalizedEmail)
      .query("SELECT TOP (1) PasswordHash, Role FROM dbo.Users WHERE Email = @email");

    const verified = verifyRes.recordset[0];
    if (!verified || verified.Role !== "admin") {
      throw new Error("Admin account verification failed.");
    }
    if (password && !(await bcrypt.compare(password, verified.PasswordHash))) {
      throw new Error("Admin account password verification failed.");
    }

    console.log(`Admin account ${created ? "created" : "verified"} in dbo.Users; ${password ? "password hash stored" : "existing password retained"}.`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error("Admin seed failed:", err);
  process.exit(1);
});
