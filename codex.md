# China M&A Legal Agent 项目协作说明

## 项目目标

本项目用于落地一个面向中国法上市公司并购场景的 Web SaaS 法务 Agent。首版目标是把 `上传/粘贴合同 -> 调用核心并购 skill -> 输出结构化风险清单与依据 -> 保留最近工作区` 跑通，并保持迭代节奏稳定、可追溯。

## 核心 Skill

- 核心 skill 包路径：`/Users/dylanqu/Documents/China-MA-Legal skill demo/china-ma-legal/SKILL.md`
- 法源与工作流参考目录：`/Users/dylanqu/Documents/China-MA-Legal skill demo/china-ma-legal/references/`
- 该 skill 是首版唯一核心审阅工作流，不与“普通聊天模式”并行竞争。
- 所有结构化风险输出都必须对齐 skill 中的输入要求、输出骨架、升级规则和法源标签规则。

## 标准文档索引

- 产品需求：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/product-requirements.md`
- 技术架构：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/technical-architecture.md`
- Agent 工作流：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/agent-workflow.md`
- 设计规范：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/design-guidelines.md`
- 开发步骤：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/development-steps.md`
- 文件规范：`/Users/dylanqu/Documents/China-MA-Legal skill demo/docs/file-conventions.md`

## 开发流程

1. 先确认改动是否符合 `docs/development-steps.md` 的当前阶段目标。
2. 涉及 agent 输出、法律分析骨架、风险标签、升级逻辑时，先核对 `docs/agent-workflow.md` 与核心 skill。
3. 涉及 UI 改动时，先核对 `docs/design-guidelines.md`，保持高效率、低噪音、SaaS 商务感。
4. 每次开发结束必须更新当日日志。
5. 如果新增重要假设、边界或技术取舍，要同步更新相关 `docs/` 文件，而不是只留在对话里。

## 日志要求

- 日志目录：`/Users/dylanqu/Documents/China-MA-Legal skill demo/dev-logs/`
- 文件名：`YYYY-MM-DD.md`
- 固定栏目：
  - `今日完成`
  - `遗留问题`
  - `明日待办`
  - `风险/决策`
- 首版“自动记录”解释为开发流程约束：每次开发收尾由 Codex 写入，不额外做定时任务。

## 修改原则

- 优先做小步稳定迭代，不跨阶段堆功能。
- 首版先保证上传、审阅、追问、最近工作区闭环，不先做账号、计费、团队权限。
- 所有法律分析结论一律表述为“分析草稿”或“律师复核底稿”。
- 不把通常交易做法伪装成法条结论；要明确区分法源标签。
- 如果没有模型 API key，也要保证本地有可运行 fallback，便于先验证产品交互和数据链路。

## 当前工作说明

- 项目应用位于：`/Users/dylanqu/Documents/China-MA-Legal skill demo/web`
- 根目录继续保留 skill 包与项目治理文档。
- 当前默认运行方式：
  - 开发：在 `web/` 下运行 `npm run dev`
  - 质量检查：在 `web/` 下运行 `npm run lint && npm run build`

## 验收口径

- 能上传或粘贴长文本并完成结构化审阅。
- 核心并购 skill 的输入、输出、升级提示能在产品内体现。
- 最近工作区可重新打开并继续追问。
- `docs/` 与 `dev-logs/` 齐全且内容可交接。
