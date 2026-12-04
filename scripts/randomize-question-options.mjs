// One-time, idempotent data migration; it keeps question/option rows and answer flags intact.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sql = require("mssql/msnodesqlv8");
const migrationName = "RandomizeQuestionBankOptionPositions-v1";
const pool = await sql.connect({
  server: process.env.MSSQL_SERVER || "localhost",
  database: process.env.MSSQL_DATABASE || "JEE_Preparation_Platform",
  driver: process.env.MSSQL_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
  options: { trustedConnection: true, encrypt: false, instanceName: process.env.MSSQL_INSTANCE || "SQLEXPRESS" },
});
const transaction = new sql.Transaction(pool);

try {
  await transaction.begin();
  await new sql.Request(transaction).query(`
    IF OBJECT_ID(N'dbo.QuestionOptionDataMigrations', N'U') IS NULL
    CREATE TABLE dbo.QuestionOptionDataMigrations (
      MigrationName NVARCHAR(100) NOT NULL CONSTRAINT PK_QuestionOptionDataMigrations PRIMARY KEY,
      AppliedAt DATETIME2(0) NOT NULL CONSTRAINT DF_QuestionOptionDataMigrations_AppliedAt DEFAULT SYSUTCDATETIME()
    );
  `);
  const applied = await new sql.Request(transaction)
    .input("name", sql.NVarChar(100), migrationName)
    .query("SELECT MigrationName FROM dbo.QuestionOptionDataMigrations WHERE MigrationName=@name");

  if (applied.recordset.length) {
    await transaction.commit();
    console.log("Question option randomization has already been applied.");
  } else {
    const daily = await new sql.Request(transaction).query(`
      SELECT Id, CAST(ROW_NUMBER() OVER (PARTITION BY QuestionId ORDER BY NEWID()) - 1 AS TINYINT) AS NewIndex
      INTO #DailyPracticeOptionMap
      FROM dbo.DailyPracticeOptions
      WHERE QuestionId IN (
        SELECT QuestionId FROM dbo.DailyPracticeOptions GROUP BY QuestionId HAVING COUNT(*)=4
      );
      SELECT COUNT(*) AS Total FROM #DailyPracticeOptionMap;
    `);
    const pyq = await new sql.Request(transaction).query(`
      SELECT Id, CAST(ROW_NUMBER() OVER (PARTITION BY QuestionId ORDER BY NEWID()) - 1 AS TINYINT) AS NewIndex
      INTO #PyqOptionMap
      FROM dbo.PyqOptions
      WHERE QuestionId IN (
        SELECT QuestionId FROM dbo.PyqOptions GROUP BY QuestionId HAVING COUNT(*)=4
      );
      SELECT COUNT(*) AS Total FROM #PyqOptionMap;
    `);

    await new sql.Request(transaction).query(`
      ALTER TABLE dbo.DailyPracticeOptions NOCHECK CONSTRAINT CK_DailyPracticeOptions_Index;
      UPDATE optionRow SET OptionIndex=OptionIndex+4
      FROM dbo.DailyPracticeOptions optionRow
      JOIN #DailyPracticeOptionMap optionMap ON optionMap.Id=optionRow.Id;
      UPDATE optionRow SET OptionIndex=optionMap.NewIndex
      FROM dbo.DailyPracticeOptions optionRow
      JOIN #DailyPracticeOptionMap optionMap ON optionMap.Id=optionRow.Id;
      ALTER TABLE dbo.DailyPracticeOptions WITH CHECK CHECK CONSTRAINT CK_DailyPracticeOptions_Index;

      UPDATE optionRow SET OptionIndex=OptionIndex+4
      FROM dbo.PyqOptions optionRow
      JOIN #PyqOptionMap optionMap ON optionMap.Id=optionRow.Id;
      UPDATE optionRow SET OptionIndex=optionMap.NewIndex
      FROM dbo.PyqOptions optionRow
      JOIN #PyqOptionMap optionMap ON optionMap.Id=optionRow.Id;

      INSERT INTO dbo.QuestionOptionDataMigrations (MigrationName) VALUES (N'${migrationName}');
    `);
    await transaction.commit();
    console.log(`Randomized ${daily.recordset[0]?.Total || 0} Daily Practice options and ${pyq.recordset[0]?.Total || 0} PYQ options.`);
  }
} catch (error) {
  await transaction.rollback();
  throw error;
} finally {
  await pool.close();
}
