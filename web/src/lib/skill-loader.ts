import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

import type { ReferenceDocument, SkillBundle, SkillOverview } from "@/lib/types";

const bundledSkillCandidates = [
  resolve(process.cwd(), "china-ma-legal-bundled"),
  resolve(process.cwd(), "china-ma-legal"),
  resolve(process.cwd(), "..", "china-ma-legal"),
].filter((root, index, list) => list.indexOf(root) === index);
const bundledSkillRoot =
  bundledSkillCandidates.find((root) => existsSync(resolve(root, "SKILL.md"))) ||
  bundledSkillCandidates[0];
const externalSkillRoot = resolve(homedir(), ".codex/skills/contract-review");
const activeSkillRoot = existsSync(resolve(externalSkillRoot, "skill.md"))
  ? externalSkillRoot
  : bundledSkillRoot;
const skillFile = existsSync(resolve(activeSkillRoot, "skill.md"))
  ? resolve(activeSkillRoot, "skill.md")
  : resolve(activeSkillRoot, "SKILL.md");

const referenceConfig = [
  {
    key: "readme",
    title: "Skill README",
    path: resolve(activeSkillRoot, "README.md"),
  },
  {
    key: "example-nda",
    title: "NDA Example",
    path: resolve(activeSkillRoot, "examples/nda-review.md"),
  },
  {
    key: "example-saas",
    title: "SaaS Example",
    path: resolve(activeSkillRoot, "examples/saas-agreement-review.md"),
  },
  {
    key: "example-ma",
    title: "M&A Example",
    path: resolve(activeSkillRoot, "examples/ma-agreement-review.md"),
  },
].filter((item) => existsSync(item.path));

function readUtf8(path: string) {
  if (!existsSync(path)) {
    throw new Error(`未找到 skill 文件：${path}`);
  }
  return readFileSync(path, "utf8");
}

function extractSection(content: string, headings: string[]) {
  for (const heading of headings) {
    const marker = `## ${heading}`;
    const start = content.indexOf(marker);

    if (start < 0) {
      continue;
    }

    const tail = content.slice(start + marker.length);
    const nextHeadingOffset = tail.search(/\n## /);
    return nextHeadingOffset >= 0 ? tail.slice(0, nextHeadingOffset) : tail;
  }

  return "";
}

function extractYamlValue(content: string, key: string) {
  const match = content.match(new RegExp(`${key}:\\s*([^\\n]+)`));
  return match?.[1]?.trim().replace(/^["']|["']$/g, "") || "";
}

function extractYamlDescription(content: string) {
  const folded = content.match(/description:\s*>\s*([\s\S]*?)---/);
  if (folded) {
    return folded[1].replace(/\n/g, " ").replace(/\s+/g, " ").trim();
  }

  return extractYamlValue(content, "description");
}

function extractBulletSection(content: string, headings: string[]) {
  const section = extractSection(content, headings);
  return section
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.replace(/^-\s*/, ""));
}

function extractNumberedSection(content: string, headings: string[]) {
  const section = extractSection(content, headings);
  return section
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^\d+\./.test(line))
    .map((line) => line.replace(/^\d+\.\s*/, ""));
}

function buildOverview(skillContent: string): SkillOverview {
  const name = extractYamlValue(skillContent, "name") || "contract-review";
  const description =
    extractYamlDescription(skillContent) ||
    "Review legal contracts, identify unfavorable terms, and suggest redlines.";

  return {
    name,
    description,
    verificationDate: new Date().toISOString().slice(0, 10),
    sourcePath: skillFile,
    referencePaths: referenceConfig.map((item) => item.path),
    nonNegotiables: extractBulletSection(skillContent, ["Output Format", "Output Contract"]),
    triggerPatterns: extractBulletSection(skillContent, ["When to Activate", "Trigger Patterns"]),
    requiredIntake: extractNumberedSection(skillContent, [
      "Step 1: Pre-Review Checklist",
      "Required Intake",
    ]),
  };
}

export function loadSkillBundle(): SkillBundle {
  const skillContent = readUtf8(skillFile);
  const references: ReferenceDocument[] = referenceConfig.map((item) => ({
    key: item.key,
    title: item.title,
    path: item.path,
    content: readUtf8(item.path),
  }));

  return {
    overview: buildOverview(skillContent),
    skillContent,
    references,
  };
}

export function getSkillOverview() {
  return loadSkillBundle().overview;
}
