import { NextResponse } from "next/server";

import { deleteWorkspace, getWorkspaceDetail } from "@/lib/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const detail = await getWorkspaceDetail(id);

  if (!detail) {
    return NextResponse.json({ error: "工作区不存在" }, { status: 404 });
  }

  return NextResponse.json({ detail });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const workspaces = await deleteWorkspace(id);

  return NextResponse.json({ workspaces });
}
