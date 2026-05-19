import { NextResponse } from "next/server";

import { getSkillOverview } from "@/lib/skill-loader";

export async function GET() {
  return NextResponse.json({ overview: getSkillOverview() });
}
