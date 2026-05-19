# 技术架构

## 总体结构

- 根目录保存治理文档、开发日志和核心 skill 包。
- `web/` 承载 Next.js Web 应用与 API 路由。
- 核心 skill 仍保存在根目录 `china-ma-legal/`，由 `web/` 中的服务层读取并调用。

## 技术选型

- 前端：`Next.js 16 + React 19 + TypeScript + Tailwind CSS 4`
- API：Next.js Route Handlers
- 文档解析：
  - `mammoth` 解析 `DOCX`
  - `pdf-parse` 解析 `PDF`
- 持久化：首版使用 `web/.data/state.json` 本地文件存储

## 核心数据模型

- `Workspace`
  - 一个游客态工作区
  - 包含最近文档、消息、最近一次分析引用
- `Document`
  - 原始名称、来源类型、文件类型、抽取文本、摘要、条款数量
- `Message`
  - 用户或助手消息
- `AnalysisRun`
  - 一次审阅执行记录
  - 包含摘要、风险项、待补充事实、下一步动作
- `Finding`
  - 结构化风险项
  - 包含分类、严重性、建议、法源、原文定位

## 长文本处理链路

1. 文档上传或粘贴文本。
2. 服务端解析出纯文本。
3. 按条款、段落和长度切分成 chunks。
4. 将 chunks 送入核心 skill 工作流。
5. 先做主路径识别，再叠加反垄断、外资、数据、劳动、税务等专题。
6. 汇总为统一分析摘要和 `Finding[]`。
7. 将结果写入 `AnalysisRun` 并反馈给 UI。

## 核心接口

- `POST /api/documents`
  - 上传文件或提交粘贴文本
- `POST /api/analysis`
  - 对指定文档发起审阅
- `POST /api/chat`
  - 基于工作区继续追问
- `GET /api/workspaces/:id`
  - 拉取工作区详情
- `GET /api/documents/:id/findings`
  - 拉取某文档最新结构化风险结果

## 当前限制

- 无模型 API key 时，系统使用启发式 fallback 生成结构化结果。
- 持久化仅面向本地演示环境，不适合直接上生产。
- 扫描件 OCR 暂未纳入。
