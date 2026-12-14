-- AI-generated Daily Practice content. PYQs remain in dbo.PyqQuestions.
IF OBJECT_ID(N'dbo.DailyPracticeSubtopics', N'U') IS NULL
CREATE TABLE dbo.DailyPracticeSubtopics (
  Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DailyPracticeSubtopics PRIMARY KEY,
  TopicId INT NOT NULL CONSTRAINT FK_DailyPracticeSubtopics_Topic REFERENCES dbo.PyqTopics(Id),
  Name NVARCHAR(150) NOT NULL,
  CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyPracticeSubtopics_CreatedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_DailyPracticeSubtopics_Topic_Name UNIQUE (TopicId, Name),
  CONSTRAINT UQ_DailyPracticeSubtopics_Id_Topic UNIQUE (Id, TopicId)
);

IF OBJECT_ID(N'dbo.DailyPracticeQuestions', N'U') IS NULL
CREATE TABLE dbo.DailyPracticeQuestions (
  Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DailyPracticeQuestions PRIMARY KEY,
  TopicId INT NOT NULL CONSTRAINT FK_DailyPracticeQuestions_Topic REFERENCES dbo.PyqTopics(Id),
  SubtopicId INT NULL,
  QuestionText NVARCHAR(MAX) NOT NULL,
  CorrectExplanation NVARCHAR(MAX) NOT NULL,
  Hint NVARCHAR(1200) NULL,
  Difficulty TINYINT NOT NULL CONSTRAINT CK_DailyPracticeQuestions_Difficulty CHECK (Difficulty BETWEEN 1 AND 3),
  Status VARCHAR(16) NOT NULL CONSTRAINT DF_DailyPracticeQuestions_Status DEFAULT 'PendingReview'
    CONSTRAINT CK_DailyPracticeQuestions_Status CHECK (Status IN ('PendingReview','Approved','Published','Rejected')),
  SolutionImageFileName NVARCHAR(255) NULL,
  SolutionImageMimeType NVARCHAR(100) NULL,
  TargetExam NVARCHAR(30) NULL,
  MetadataJson NVARCHAR(MAX) NULL CONSTRAINT CK_DailyPracticeQuestions_Metadata CHECK (MetadataJson IS NULL OR ISJSON(MetadataJson) = 1),
  GenerationBatchId UNIQUEIDENTIFIER NULL,
  AIModel NVARCHAR(100) NULL,
  PromptVersion NVARCHAR(40) NULL,
  ReviewedBy INT NULL CONSTRAINT FK_DailyPracticeQuestions_ReviewedBy REFERENCES dbo.Users(Id),
  ReviewedAt DATETIME2(0) NULL,
  PublishedAt DATETIME2(0) NULL,
  RejectionReason NVARCHAR(500) NULL,
  CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyPracticeQuestions_CreatedAt DEFAULT SYSUTCDATETIME(),
  UpdatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyPracticeQuestions_UpdatedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_DailyPracticeQuestions_Subtopic_Topic
    FOREIGN KEY (SubtopicId, TopicId) REFERENCES dbo.DailyPracticeSubtopics(Id, TopicId)
);

IF COL_LENGTH(N'dbo.DailyPracticeQuestions', N'Hint') IS NULL
  ALTER TABLE dbo.DailyPracticeQuestions ADD Hint NVARCHAR(1200) NULL;
IF COL_LENGTH(N'dbo.DailyPracticeQuestions', N'SolutionImageFileName') IS NULL
  ALTER TABLE dbo.DailyPracticeQuestions ADD SolutionImageFileName NVARCHAR(255) NULL;
IF COL_LENGTH(N'dbo.DailyPracticeQuestions', N'SolutionImageMimeType') IS NULL
  ALTER TABLE dbo.DailyPracticeQuestions ADD SolutionImageMimeType NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_DailyPracticeQuestions_Published')
CREATE INDEX IX_DailyPracticeQuestions_Published
  ON dbo.DailyPracticeQuestions (Status, TopicId, Difficulty, Id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_DailyPracticeQuestions_Topic')
CREATE INDEX IX_DailyPracticeQuestions_Topic
  ON dbo.DailyPracticeQuestions (TopicId, Id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_DailyPracticeQuestions_AdminStatusCreatedAt')
CREATE INDEX IX_DailyPracticeQuestions_AdminStatusCreatedAt
  ON dbo.DailyPracticeQuestions (Status, CreatedAt DESC, Id DESC)
  INCLUDE (TopicId, SubtopicId, Difficulty);

IF OBJECT_ID(N'dbo.DailyPracticeOptions', N'U') IS NULL
CREATE TABLE dbo.DailyPracticeOptions (
  Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DailyPracticeOptions PRIMARY KEY,
  QuestionId BIGINT NOT NULL CONSTRAINT FK_DailyPracticeOptions_Question REFERENCES dbo.DailyPracticeQuestions(Id) ON DELETE CASCADE,
  OptionIndex TINYINT NOT NULL CONSTRAINT CK_DailyPracticeOptions_Index CHECK (OptionIndex BETWEEN 0 AND 3),
  OptionText NVARCHAR(MAX) NOT NULL,
  IsCorrect BIT NOT NULL CONSTRAINT DF_DailyPracticeOptions_IsCorrect DEFAULT 0,
  Explanation NVARCHAR(MAX) NULL,
  CONSTRAINT UQ_DailyPracticeOptions_Question_Index UNIQUE (QuestionId, OptionIndex)
);

IF OBJECT_ID(N'dbo.DailyPracticeAttempts', N'U') IS NULL
CREATE TABLE dbo.DailyPracticeAttempts (
  Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DailyPracticeAttempts PRIMARY KEY,
  UserId INT NOT NULL CONSTRAINT FK_DailyPracticeAttempts_User REFERENCES dbo.Users(Id) ON DELETE CASCADE,
  QuestionId BIGINT NOT NULL CONSTRAINT FK_DailyPracticeAttempts_Question REFERENCES dbo.DailyPracticeQuestions(Id),
  SelectedOption TINYINT NOT NULL,
  IsCorrect BIT NOT NULL,
  AttemptedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyPracticeAttempts_At DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_DailyPracticeAttempts_UserQuestion')
CREATE INDEX IX_DailyPracticeAttempts_UserQuestion
  ON dbo.DailyPracticeAttempts (UserId, QuestionId, AttemptedAt DESC);

IF OBJECT_ID(N'dbo.DailyPracticeQuestionSetSnapshots', N'U') IS NULL
CREATE TABLE dbo.DailyPracticeQuestionSetSnapshots (
  PracticeDate DATE NOT NULL CONSTRAINT PK_DailyPracticeQuestionSetSnapshots PRIMARY KEY,
  QuestionsJson NVARCHAR(MAX) NOT NULL CONSTRAINT CK_DailyPracticeQuestionSetSnapshots_Json CHECK (ISJSON(QuestionsJson) = 1),
  CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DailyPracticeQuestionSetSnapshots_CreatedAt DEFAULT SYSUTCDATETIME()
);
