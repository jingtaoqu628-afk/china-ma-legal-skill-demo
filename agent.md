# Agent Handoff

## Current Goal

本项目是一个本地法务合同审阅 Agent 演示应用。目标体验对齐 **ChatGPT / Codex / DeepSeek**：

- 进入页面只看到对话框
- 用户上传合同、粘贴正文，或输入法律问题
- Agent 自动审阅并在对话流中返回结果
- 使用 `china-ma-legal` skill，并对齐 `~/.codex/skills/contract-review` 的双交付物契约

## User Feedback So Far

- 第一版 UI 太密、不直观。
- 希望像主流 AI 工具：上传即反馈，不要复杂工作台。
- 早期审阅输出太浅；原 `contract-review` skill 能给出带标记合同 + 报告，项目最初丢失了这一深度。
- 用户要求按 `https://github.com/evolsb/claude-legal-skill` 优化 skill，使 Codex 与本项目 Agent 效果一致。
- **法域误报**：不能把「中国法律不含港澳台」里的「香港」误判为「全体主体应改香港法」；各有各的法域。
- **UI 再次反馈**：交互太复杂，希望一进去只有对话框，再渐进展开上传/法律咨询/对话。
- **最新硬反馈**：普通法律咨询不能再误进“风险审查/核验点识别”模式；无文件的一般法律问答必须自然回答，只有明确审查文件时才展示风险卡片。
- **最新确认规则**：默认交互必须是“自然对话式法律助手”，风格对齐 ChatGPT，而不是卡片式风控系统。风险卡片、风险表、checklist 仅作为用户明确要求时的可选输出格式。

## Interaction Mode Rules

必须区分以下三种模式，且属于产品硬规则：

### Mode A：Legal Q&A 普通法律问答

适用：

- 用户问概念、流程、审批程序、规则适用、法律后果、怎么做、需要哪些步骤
- 用户**没有上传文件**
- 用户问题不要求审查某一份具体文本、合同、公告或草稿

输出规则：

- 必须直接回答问题，不得进入风险审查模式
- 必须像律师/法务顾问一样先给结论，再分层解释
- 可以使用自然段、短标题、编号，但整体语气必须自然、连贯、有判断
- 默认模板：

```text
【直接结论】
先用 1-2 句话直接回答。

【分类说明】
按交易类型、程序类型或规则层次拆分说明。

【实务提示】
说明结论仍取决于交易结构、金额、标的资产、是否关联交易、是否发行股份、是否导致控制权变更、是否触发经营者集中申报等因素。
```

禁止出现以下表达：

- `已识别 X 项风险`
- `当前草稿优先按……主线处理`
- `高优先级风险或待核验点`
- `文本命中`
- `段落 1`

特别提示：

- 对“上市公司并购需要哪些审批程序？”这类问题，至少区分：
  1. 普通现金资产收购/出售
  2. 重大资产重组
  3. 发行股份购买资产
  4. 关联交易
  5. 控制权收购 / 要约收购
  6. 国资、外资、反垄断、行业监管等专项审批

### Mode B：Document Review 文件审查

适用：

- 用户上传合同、公告、协议、term sheet、备忘录
- 用户明确要求：`审查`、`核验`、`识别风险`、`检查文件`、`帮我看这份文件`、`修改意见`

输出规则：

- 默认输出也应是自然语言审查意见，而不是卡片墙
- 推荐结构：
  1. `总体判断`
  2. `重点问题`
  3. `修改建议`
  4. `后续核验事项`（仅确有必要时）
- 每个重点问题至少要说明：
  1. 问题是什么
  2. 为什么有风险
  3. 建议怎么改
- 可以输出红线、修订建议、谈判优先级，但这些应作为审查内容的一部分自然呈现
- 只有在用户明确要求“风险清单 / 风险表 / 审查表 / checklist / 按高中低分类 / 生成审查报告”时，才切换成表格、清单或风险分级展示

### Mode C：Drafting 起草 / 改写

适用：

- 用户要求起草公告、条款、memo、邮件、会议纪要
- 用户要求改写、重写、润色现有文本

输出规则：

- 不走风险卡片
- 直接进入起草/改写思路或给出可用初稿

## Routing Hard Rules

- 当用户**没有上传文件**，且问题属于一般法律咨询、流程咨询、概念解释时，**不得**进入审查模式。
- 只有在用户明确要求审查某份文本、文件或草稿时，才进入风险识别模式。
- 如果没有上传文件，默认优先判断 `Legal Q&A` 或 `Drafting`，不是 `Document Review`。
- 如果用户问题中不包含 `审查、核验、风险、修改、检查、帮我看这份文件` 等词，不展示风险卡片。
- 普通问答结果必须使用自然段 + 标题结构，不使用卡片式 findings / redlines 结果。
- 文件审查完成后的短追问，例如“第4条怎么改”“这条付款条款改成买方版”，可继续沿用 `Document Review` 上下文。
- 上传文件后，不得因为“已有 analysis”就强制走卡片式 renderer；默认仍应在对话流中输出自然审查意见。
- 前端不得把 assistant 回答默认拆成 findings cards、risk cards、priority cards。
- `risk-card renderer`、`answer mode=review/card`、`uploaded file -> force card layout` 只能作为可选显示能力，不能是默认交互。

## Important External Skill

```bash
git clone https://github.com/evolsb/claude-legal-skill ~/.codex/skills/contract-review
```

本地路径（已存在且 up to date）：

```text
/Users/dylanqu/.codex/skills/contract-review
origin https://github.com/evolsb/claude-legal-skill
```

核心文件：`skill.md`（v3.0.0）

参考 skill 要点（必须对齐，不可自行发明规则）：

- Pre-review checklist：空字段、缺附件、签署状态、页码完整性
- 文档类型与用户立场决定何为「风险」
- Red flags quick scan + 市场基准 + 谈判优先级
- **Jurisdiction matters**：各方法域分别判断，不得一刀切
- 输出为 Markdown 审阅报告，含 Critical / Important / Acceptable 分级

本项目在 skill 层额外固化的契约：**双交付物**

1. **交付物 A — 带标记合同稿**：`[CRITICAL]` / `[IMPORTANT]` + 原文 + redline + 可谈性
2. **交付物 B — 法律审阅报告**：预签警示、关键条款表、红旗快扫、风险分析、缺失条款、谈判优先级

## Skill Files（已优化）

```text
china-ma-legal/SKILL.md                          # Mode 5 对齐 contract-review + 双交付物 + 法域防线
china-ma-legal/references/contract-review.md     # 完整红旗清单 + 法域与主体规则
china-ma-legal/references/output-templates.md    # 第 5 节：双交付物模板
china-ma-legal/references/jurisdictional-guards.md  # 合同审阅法域防线
```

关键法域规则（写入 skill，禁止违反）：

- 逐方核对设立法域与组织形式
- 「不包括香港/澳门/台湾」是范围排除，**不是**香港法问题
- 仅当一方确为香港设立主体时，才审查香港公司法英文表述
- 中国法投资协议优先于 VC Term Sheet 关键词（避免「投资」「估值」「清算优先权」误触发）

## Analysis / Engine（已实现）

### 文档画像 `web/src/lib/document-profile.ts`

- `china-investment-agreement` vs `vc-term-sheet` vs `generic-contract`
- `isOnlyExclusionaryHongKongMention()`：排除性「香港」不提香港法建议
- `hasActualHongKongEntity()`：仅真实香港主体才触发 HK 表述检查

### 分析引擎 `web/src/lib/analysis.ts`

- 多路径：并购监管、合同审阅、VC Term Sheet（严格触发）
- **已删除**错误的「全体主体改香港法」规则
- 中国法投资协议专项：`标的公司主体类型前后不一致`（股份有限公司 vs 有限合伙混用）
- `buildEntityJurisdictionFindings()`：多法域并存时逐方核对

### 双交付物 `web/src/lib/contract-review-engine.ts`

- `redlines[]`：修订建议列表
- `markedDocument`：带标记正文
- `reviewReport`：完整 Markdown 报告
- 挂载在 `AnalysisDraft.deliverables`

### DOCX 解析 `web/src/lib/document-parser.ts`

- `mammoth` 正文 + `jszip` 读取 Word 批注/修订层
- 输出 `## Word 批注`，保留 `[CRITICAL]` 等信号

### 报告下载 `web/src/app/api/reports/route.ts`

```text
GET /api/reports?workspaceId=...&type=report|marked
```

返回 `.md` 附件。

## UI（ChatGPT 式 — 当前版本）

文件：`web/src/components/legal-workbench.tsx`

### 欢迎态（首屏）

- 居中：「有什么可以帮你的？」
- 底部单一圆角输入框（附件 + 发送）
- 三条建议话术 chip
- **无**常驻侧边栏、上传区、审阅按钮、粘贴区

### 对话态（展开后）

- 用户消息：右侧深色气泡
- 助手消息：左侧头像 + 自然语言回复
- 上传合同 → 自动审阅；进度在对话内展示
- 审阅结果默认以自然审查意见呈现，不再默认拆成风险卡片、折叠 findings 或 tab 切换
- 如需底稿，提供下载入口：审阅报告、标记稿

### 渐进式能力

| 操作 | 行为 |
|------|------|
| 回形针上传 | 自动开始审阅 |
| 粘贴 ≥280 字 | 当作合同正文审阅 |
| 审阅完成后输入 | 若是短句追问条款修改，沿用审查上下文；否则仍按自然问答处理 |
| 短句且无文件 | 按普通法律问答处理，不默认要求上传合同 |

### 历史对话

- 左上角菜单 → 侧栏（默认隐藏）
- 新对话、切换、删除工作区
- 启动时**不**自动加载旧工作区内容（保持欢迎页干净）

### 样式

- 背景 `#f7f7f8`，类似 ChatGPT 浅色
- `web/src/app/globals.css`、`layout.tsx` 标题改为「法律顾问」

## Important User Sample Files

```text
/Users/dylanqu/Desktop/屈靖涛的文件/interviewtestforgobilegalassociate/ABC Company Term Sheet-qjt修订v1.docx
/Users/dylanqu/Desktop/屈靖涛的文件/interviewtestforgobilegalassociate/ABC Company Term Sheet - 修订v2 (Gobi Complete).docx
```

用户实际在测的中国法投资协议（大恒科技 & 宏泰）：

- 「香港」仅出现在：定义「中国」排除港澳台、适用法律排除港澳台
- **不应**输出香港法域全体修正
- **应**输出：标的公司主体类型前后不一致（股份有限公司 vs 有限合伙）

## Current Key Files

```text
web/src/components/legal-workbench.tsx   # ChatGPT 式 UI
web/src/lib/analysis.ts
web/src/lib/contract-review-engine.ts
web/src/lib/document-profile.ts
web/src/lib/document-parser.ts
web/src/lib/skill-loader.ts
web/src/lib/types.ts                    # deliverables, RedlineItem
web/src/app/api/reports/route.ts
web/src/app/api/analysis/route.ts
web/src/app/api/documents/route.ts
web/src/app/api/chat/route.ts
web/src/app/api/workspaces/route.ts

china-ma-legal/SKILL.md
china-ma-legal/references/contract-review.md
china-ma-legal/references/output-templates.md
china-ma-legal/references/jurisdictional-guards.md
```

## Local Server

```text
http://localhost:3000
```

```bash
pgrep -fl "next dev"   # 检查是否已在跑
cd web && npm run dev
```

## Verification

```bash
cd web
npm run lint
npm run build
```

法域误报回归（对大恒投资协议文本）：

```bash
cd web && npx tsx -e "
import { runFallbackAnalysis } from './src/lib/analysis.ts';
import { readFileSync } from 'fs';
const text = JSON.parse(readFileSync('.data/state.json','utf8')).documents[0].extractedText;
const r = runFallbackAnalysis({ documentText: text, documentName: '投资协议测试' });
console.log(r.findings.map(f => f.title));
console.log('HK误报:', r.findings.some(f => f.title.includes('香港法域描述')));
"
```

期望：

- 无「公司主体和香港法域描述需要精确修正」
- 含「标的公司主体类型前后不一致」

## Current Limitations / Next Priorities

1. **Word `.docx` 导出**：当前仅 Markdown 下载；用户仍可能需要 Word 法律意见或写回 DOCX 批注。
2. **LLM 层**：审阅仍为规则引擎 + skill 模板；更深 redline 可接 LLM。
3. **OCR**：扫描 PDF 无文本时无法审阅，需空文本提示或 OCR。
4. **历史对话重命名 / 删除确认**：侧栏删除无二次确认。
5. **深色主题 / 移动端**：可按用户指定产品再微调。
6. **结构化导出与默认对话分离**：报告、标记稿、checklist、风险表要保留，但只能作为下载件或明确请求后的可选格式。

## Tone / Product Direction

- 直接、实用，不要营销文案或密集仪表盘
- 产品感 = 打开即聊 → 上传/提问 → 对话里出结果 → 可下载报告
- skill 必须对齐 reference repo，**禁止**把样本 Term Sheet 规则套用到中国法投资协议

## Session Changelog（2026-05-18）

1. 对齐 `contract-review` skill：双交付物、完整 `contract-review.md`、`output-templates.md`
2. 新增 `contract-review-engine.ts`、`/api/reports`
3. 修复法域误报：`document-profile.ts`、删除 HK 一刀切、中国法主体一致性检查
4. UI 重构为 ChatGPT 式对话优先（`legal-workbench.tsx` 重写）

## Session Changelog（2026-05-19）

1. 默认输出从“卡片式风险识别”调整为“自然对话式法律助手”
2. 普通法律问答改为直接结论 + 分层解释，不再默认走审查/风险识别模式
3. 文件审查改为在消息流中输出自然语言审查意见，卡片/表格/清单降级为可选格式
4. 前端默认 findings/redlines/tab 渲染已移除，改为自然回复 + 可选导出入口
