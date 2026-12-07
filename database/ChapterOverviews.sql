IF OBJECT_ID(N'dbo.ChapterOverviews', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ChapterOverviews (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChapterOverviews PRIMARY KEY,
        ChapterId INT NULL,
        TopicId INT NULL,
        OverviewJson NVARCHAR(MAX) NOT NULL,
        GeneratedByModel NVARCHAR(100) NOT NULL,
        PromptVersion VARCHAR(40) NOT NULL,
        GeneratedAt DATETIME2 NOT NULL CONSTRAINT DF_ChapterOverviews_GeneratedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_ChapterOverviews_PyqChapters FOREIGN KEY (ChapterId) REFERENCES dbo.PyqChapters(Id),
        CONSTRAINT FK_ChapterOverviews_PyqTopics FOREIGN KEY (TopicId) REFERENCES dbo.PyqTopics(Id),
        CONSTRAINT CK_ChapterOverviews_Target CHECK (
            (ChapterId IS NOT NULL AND TopicId IS NULL)
            OR (ChapterId IS NULL AND TopicId IS NOT NULL)
        ),
        CONSTRAINT CK_ChapterOverviews_Json CHECK (ISJSON(OverviewJson) = 1)
    );
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.ChapterOverviews')
      AND name = N'UX_ChapterOverviews_ChapterId'
)
    CREATE UNIQUE INDEX UX_ChapterOverviews_ChapterId
        ON dbo.ChapterOverviews(ChapterId)
        WHERE ChapterId IS NOT NULL;

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.ChapterOverviews')
      AND name = N'UX_ChapterOverviews_TopicId'
)
    CREATE UNIQUE INDEX UX_ChapterOverviews_TopicId
        ON dbo.ChapterOverviews(TopicId)
        WHERE TopicId IS NOT NULL;
