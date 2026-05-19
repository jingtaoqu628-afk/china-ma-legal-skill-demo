import { NextResponse } from "next/server";

import { buildChatReply, buildStandaloneReply } from "@/lib/analysis";
import { selectInteractionMode } from "@/lib/response-mode";
import { getLatestAnalysisForWorkspace, getWorkspace } from "@/lib/store";
import { appendWorkspaceMessage } from "@/lib/workspace-service";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      workspaceId?: string;
      question?: string;
    };

    if (!body.workspaceId || !body.question?.trim()) {
      return NextResponse.json({ error: "缺少工作区或追问内容" }, { status: 400 });
    }

    const workspace = await getWorkspace(body.workspaceId);

    if (!workspace) {
      return NextResponse.json({ error: "工作区不存在" }, { status: 404 });
    }

    const analysis = await getLatestAnalysisForWorkspace(body.workspaceId);
    const mode = selectInteractionMode({
      question: body.question,
      hasUploadedFile: false,
      hasAnalysisContext: Boolean(analysis),
    });

    if (mode === "document-review" && !analysis) {
      return NextResponse.json(
        { error: "当前还没有可审查的文件结果；请先上传、粘贴或明确要审查的材料。" },
        { status: 400 },
      );
    }

    const answer =
      mode === "document-review"
        ? buildChatReply({
            question: body.question,
            analysis: analysis!,
          })
        : buildStandaloneReply({
            question: body.question,
            mode,
          });

    const detail = await appendWorkspaceMessage({
      workspaceId: body.workspaceId,
      question: body.question,
      answer,
      documentId: mode === "document-review" ? analysis?.documentId : undefined,
      analysisRunId: mode === "document-review" ? analysis?.id : undefined,
    });

    return NextResponse.json({ detail, reply: answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "追问失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
