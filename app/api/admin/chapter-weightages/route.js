import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { ensureChapterWeightageRows, listChapterWeightages, saveChapterWeightages } from "@/lib/chapter-weightages";
import { parseExpectedQuestions } from "@/lib/chapter-weightage-validation";
import { getDb } from "@/lib/db";

const forbidden = () => NextResponse.json({ error: "Admin access required." }, { status: 403 });

export async function GET() {
  try {
    if (!(await getAdmin())) return forbidden();
    const pool = await getDb();
    await ensureChapterWeightageRows(pool);
    return NextResponse.json({ chapters: await listChapterWeightages(pool) });
  } catch (error) {
    console.error("Admin chapter weightages failed to load:", error);
    return NextResponse.json({ error: "Unable to load chapter weightages." }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const admin = await getAdmin();
    if (!admin) return forbidden();
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Provide chapter weightages to save." }, { status: 400 });
    }
    const isBatch = Array.isArray(body.chapters);
    const updates = isBatch ? body.chapters : [body];
    if (!updates.length) {
      return NextResponse.json({ error: "Provide at least one chapter weightage to save." }, { status: 400 });
    }

    const seenChapterIds = new Set();
    const chapters = [];
    try {
      for (const update of updates) {
        if (!update || typeof update !== "object" || Array.isArray(update)) {
          return NextResponse.json({ error: "Each chapter update must be an object." }, { status: 400 });
        }
        const chapterId = Number(update.chapterId);
        if (!Number.isInteger(chapterId) || chapterId <= 0 || seenChapterIds.has(chapterId)) {
          return NextResponse.json({ error: "Each update must have a unique, valid chapter." }, { status: 400 });
        }
        seenChapterIds.add(chapterId);
        const bodyFields = [
          ["jeeMain", "JEE Main"],
          ["jeeAdvanced", "JEE Advanced"],
          ["eamcet", "EAMCET"],
        ].filter(([field]) => Object.hasOwn(update, field));
        if (!bodyFields.length) {
          return NextResponse.json({ error: "Provide at least one exam weightage for each chapter." }, { status: 400 });
        }
        chapters.push({
          chapterId,
          ...Object.fromEntries(bodyFields.map(([field, label]) => [
            field,
            parseExpectedQuestions(update[field], label),
          ])),
        });
      }
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (!(await saveChapterWeightages(chapters, admin.id))) {
      return NextResponse.json({ error: "That chapter does not exist." }, { status: 404 });
    }

    const pool = await getDb();
    const updatedChapters = await listChapterWeightages(pool);
    const updated = chapters.map(({ chapterId }) =>
      updatedChapters.find((chapter) => chapter.chapterId === chapterId));
    if (updated.some((chapter) => !chapter)) {
      throw new Error("Saved chapter weightages could not be reloaded.");
    }
    return NextResponse.json(isBatch ? { chapters: updated } : { chapter: updated[0] });
  } catch (error) {
    console.error("Admin chapter weightage save failed:", error);
    return NextResponse.json({ error: "Unable to save chapter weightage." }, { status: 500 });
  }
}
