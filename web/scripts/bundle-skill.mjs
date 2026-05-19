import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const sourceCandidates = [
  resolve(webRoot, "china-ma-legal"),
  resolve(webRoot, "..", "china-ma-legal"),
];
const source = sourceCandidates.find((dir) => existsSync(resolve(dir, "SKILL.md")));
const target = resolve(webRoot, "china-ma-legal-bundled");

if (!source) {
  console.warn("[bundle-skill] 未找到 china-ma-legal skill 目录，跳过复制");
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
console.log("[bundle-skill] 已复制 skill 到", target);
