import { NextResponse } from "next/server";

import { runFallbackAnalysis } from "@/lib/analysis";
import { getDocument, getWorkspace } from "@/lib/store";
import { saveWorkspaceAnalysis } from "@/lib/workspace-service";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      workspaceId?: string;
      documentId?: string;
      documentText?: string;
      transactionContext?: string;
      userQuestion?: string;
      requestNote?: string;
    };

    if (!body.workspaceId) {
      return NextResponse.json({ error: "缺少 workspaceId" }, { status: 400 });
    }

    if (!(await getWorkspace(body.workspaceId))) {
      return NextResponse.json({ error: "工作区不存在" }, { status: 404 });
    }

    if (!body.documentId) {
      return NextResponse.json({ error: "缺少 documentId" }, { status: 400 });
    }

    const document = await getDocument(body.documentId);
    const text = document?.extractedText || body.documentText || "";

    if (!text.trim()) {
      return NextResponse.json({ error: "缺少可分析文本" }, { status: 400 });
    }

    const analysis = runFallbackAnalysis({
      documentText: text,
      transactionContext: body.transactionContext,
      userQuestion: body.userQuestion,
      documentName: document?.name || body.documentId,
    });

    const detail = await saveWorkspaceAnalysis({
      workspaceId: body.workspaceId,
      documentId: document?.id || "",
      analysis,
      requestNote: body.requestNote || body.transactionContext || body.userQuestion,
    });

    return NextResponse.json({
      detail,
      analysis: detail.analyses[0],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "分析失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
