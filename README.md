# China MA Legal Skill Demo

中国并购（M&A）法律技能演示项目，包含 Cursor Agent Skill 与 Next.js Web 应用。

## 结构

- `china-ma-legal/` — Agent Skill（`SKILL.md` 与参考资料）
- `web/` — Next.js 16 应用（部署根目录为 `web/`）
- `docs/` — 项目文档
- `agent.md` / `codex.md` — Agent 说明

## 本地开发

```bash
cd web
npm install
npm run dev
```

## 部署

Vercel 项目根目录应设置为 **`web`**（非仓库根目录）。
