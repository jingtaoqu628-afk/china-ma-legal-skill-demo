import { NextResponse } from "next/server";

import { parsePastedText, parseUploadedFile } from "@/lib/document-parser";
import { createWorkspaceDocument } from "@/lib/workspace-service";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const workspaceId = formData.get("workspaceId")?.toString();

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "请上传文件" }, { status: 400 });
      }

      const parsed = await parseUploadedFile(file);

      if (!parsed.text) {
        return NextResponse.json(
          { error: "文件解析成功，但未提取到可分析文本" },
          { status: 400 },
        );
      }

      const detail = await createWorkspaceDocument({
        text: parsed.text,
        name: parsed.name,
        fileType: parsed.fileType,
        sourceType: "upload",
        workspaceId,
      });

      return NextResponse.json({ detail });
    }

    const body = (await request.json()) as {
      text?: string;
      name?: string;
      workspaceId?: string;
    };

    if (!body.text?.trim()) {
      return NextResponse.json({ error: "请提供要审阅的文本" }, { status: 400 });
    }

    const parsed = parsePastedText(body.text, body.name);
    const detail = await createWorkspaceDocument({
      text: parsed.text,
      name: parsed.name,
      fileType: parsed.fileType,
      sourceType: "paste",
      workspaceId: body.workspaceId,
    });

    return NextResponse.json({ detail });
  } catch (error) {
    const message = error instanceof Error ? error.message : "文档保存失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
