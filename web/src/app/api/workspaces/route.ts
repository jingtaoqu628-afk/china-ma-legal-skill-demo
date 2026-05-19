import { NextResponse } from "next/server";

import { listWorkspaces } from "@/lib/store";
import { createEmptyWorkspace } from "@/lib/workspace-service";

export async function GET() {
  return NextResponse.json({ workspaces: listWorkspaces() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
  };
  const detail = createEmptyWorkspace(body.title?.trim() || "新建合同审阅");

  return NextResponse.json({ detail }, { status: 201 });
}
