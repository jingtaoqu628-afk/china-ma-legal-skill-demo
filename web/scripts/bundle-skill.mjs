import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const source = resolve(webRoot, "..", "china-ma-legal");
const target = resolve(webRoot, "china-ma-legal-bundled");

if (!existsSync(resolve(source, "SKILL.md"))) {
  console.warn("[bundle-skill] 未找到 ../china-ma-legal，跳过复制");
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
console.log("[bundle-skill] 已复制 skill 到", target);
