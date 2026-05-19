import { NextResponse } from "next/server";

import { readState } from "@/lib/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const state = await readState();
  const document = state.documents.find((item) => item.id === id);

  if (!document) {
    return NextResponse.json({ error: "文档不存在" }, { status: 404 });
  }

  const analyses = state.analyses.filter((analysis) => analysis.documentId === id);

  return NextResponse.json({ document, analyses });
}
