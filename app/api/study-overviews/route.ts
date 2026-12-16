import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { getDb, sql } from "@/lib/db";
import { validateChapterOverview } from "@/lib/chapter-overview-validation.mjs";

export async function GET(request) {
  try {
    if (!(await getSession())) return NextResponse.json({ error: "You must be logged in." }, { status: 401 });

    const params = new URL(request.url).searchParams;
    const chapterId = params.has("chapterId") ? Number(params.get("chapterId")) : null;
    const topicId = params.has("topicId") ? Number(params.get("topicId")) : null;
    if ((chapterId !== null && (!Number.isInteger(chapterId) || chapterId <= 0))
      || (topicId !== null && (!Number.isInteger(topicId) || topicId <= 0))
      || (chapterId === null && topicId === null)) {
      return NextResponse.json({ error: "Provide a valid chapterId or topicId." }, { status: 400 });
    }

    const pool = await getDb();
    const query = await (topicId !== null
      ? pool.request()
        .input("topicId", sql.Int, topicId)
        .input("chapterId", sql.Int, chapterId)
        .query(`
          SELECT TOP (1) o.OverviewJson, s.Name AS SubjectName, c.Name AS ChapterName,
                 c.CategoryName, t.Name AS TopicName
          FROM dbo.ChapterOverviews o
          INNER JOIN dbo.PyqTopics t ON t.Id = o.TopicId
          INNER JOIN dbo.PyqChapters c ON c.Id = t.ChapterId
          INNER JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
          WHERE o.TopicId = @topicId AND (@chapterId IS NULL OR c.Id = @chapterId);
        `)
      : pool.request()
        .input("chapterId", sql.Int, chapterId)
        .query(`
          SELECT TOP (1) o.OverviewJson, s.Name AS SubjectName, c.Name AS ChapterName,
                 c.CategoryName, CAST(NULL AS NVARCHAR(200)) AS TopicName
          FROM dbo.ChapterOverviews o
          INNER JOIN dbo.PyqChapters c ON c.Id = o.ChapterId
          INNER JOIN dbo.PyqSubjects s ON s.Id = c.SubjectId
          WHERE o.ChapterId = @chapterId AND o.TopicId IS NULL;
        `));

    if (!query.recordset.length) {
      return NextResponse.json({ error: "No overview is available for this chapter or topic yet." }, { status: 404 });
    }

    const row = query.recordset[0];
    let overview;
    try {
      overview = validateChapterOverview(JSON.parse(row.OverviewJson));
    } catch (error) {
      console.error("Stored chapter overview is invalid:", error);
      return NextResponse.json({ error: "The stored overview is unavailable." }, { status: 500 });
    }
    return NextResponse.json({
      subject: row.SubjectName,
      chapter: row.ChapterName,
      category: row.CategoryName,
      topic: row.TopicName,
      overview,
    });
  } catch (error) {
    console.error("Study overview lookup failed:", error);
    return NextResponse.json({ error: "Unable to load the study overview." }, { status: 500 });
  }
}
