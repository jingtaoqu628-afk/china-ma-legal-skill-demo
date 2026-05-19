import { NextResponse } from "next/server";

import { markdownToDocxBuffer } from "@/lib/report-export";
import { getLatestAnalysisForWorkspace } from "@/lib/store";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get("workspaceId");
    const type = searchParams.get("type") || "report";
    const format = searchParams.get("format") || "md";

    if (!workspaceId) {
      return NextResponse.json({ error: "缺少 workspaceId" }, { status: 400 });
    }

    const analysis = await getLatestAnalysisForWorkspace(workspaceId);

    if (!analysis?.deliverables) {
      return NextResponse.json(
        { error: "当前工作区尚无审阅报告，请先完成合同审阅" },
        { status: 404 },
      );
    }

    if (type === "marked") {
      return NextResponse.json(
        {
          error:
            "已不再生成 Word/正文标记稿。请下载审阅报告（type=report），其中含条款定位与修改建议。",
        },
        { status: 410 },
      );
    }

    const content = analysis.deliverables.reviewReport;
    const filename = `contract-review-report-${workspaceId.slice(0, 8)}`;

    if (format === "docx") {
      const buffer = await markdownToDocxBuffer(filename, content);

      return new NextResponse(buffer, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${filename}.docx"`,
        },
      });
    }

    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.md"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导出失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
