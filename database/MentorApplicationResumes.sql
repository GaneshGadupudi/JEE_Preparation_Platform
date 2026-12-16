IF OBJECT_ID(N'dbo.MentorApplicationResumes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.MentorApplicationResumes (
    ApplicationId INT NOT NULL,
    ResumeContent VARBINARY(MAX) NOT NULL,
    CONSTRAINT PK_MentorApplicationResumes PRIMARY KEY (ApplicationId),
    CONSTRAINT FK_MentorApplicationResumes_Application
      FOREIGN KEY (ApplicationId) REFERENCES dbo.MentorApplications(Id) ON DELETE CASCADE
  );
END;
