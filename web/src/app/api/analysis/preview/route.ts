import { NextResponse } from "next/server";

import { runFallbackAnalysis } from "@/lib/analysis";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      documentText?: string;
      transactionContext?: string;
      userQuestion?: string;
    };

    if (!body.documentText?.trim()) {
      return NextResponse.json({ error: "请提供待预览文本" }, { status: 400 });
    }

    const analysis = runFallbackAnalysis({
      documentText: body.documentText,
      transactionContext: body.transactionContext,
      userQuestion: body.userQuestion,
    });
    return NextResponse.json({ analysis });
  } catch (error) {
    const message = error instanceof Error ? error.message : "预览失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
