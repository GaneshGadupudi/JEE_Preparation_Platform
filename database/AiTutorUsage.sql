-- One completed AI Tutor session per student per India-local day.
IF OBJECT_ID(N'dbo.AiTutorUsage', N'U') IS NULL
CREATE TABLE dbo.AiTutorUsage (
  UserId INT NOT NULL CONSTRAINT FK_AiTutorUsage_User REFERENCES dbo.Users(Id) ON DELETE CASCADE,
  UsageDate DATE NOT NULL,
  ClaimToken UNIQUEIDENTIFIER NOT NULL,
  StartedAt DATETIME2(0) NOT NULL,
  CompletedAt DATETIME2(0) NULL,
  CONSTRAINT PK_AiTutorUsage PRIMARY KEY (UserId, UsageDate)
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AiTutorUsage_UsageDate')
CREATE INDEX IX_AiTutorUsage_UsageDate ON dbo.AiTutorUsage (UsageDate, CompletedAt);
