# 文件规范

## 根目录

- `codex.md`
  - 项目总导航
- `docs/`
  - 所有规范、需求、技术与执行文档
- `dev-logs/`
  - 每日开发日志
- `china-ma-legal/`
  - 核心并购 skill 包
- `web/`
  - Web 应用

## Web 应用目录

- `src/app/`
  - 页面与 API 路由
- `src/components/`
  - 页面级或可复用组件
- `src/lib/`
  - 解析、持久化、analysis、skill loader、类型定义
- `.data/`
  - 本地演示环境数据文件

## 命名原则

- 文档文件使用 kebab-case
- TypeScript 类型使用 PascalCase
- 工具函数使用 camelCase
- API 路径按资源命名，不用动词堆叠

## 日志模板

```markdown
# YYYY-MM-DD

## 今日完成

- 

## 遗留问题

- 

## 明日待办

- 

## 风险/决策

- 
```

## 组件拆分原则

- 页面只负责组合结构与初始数据。
- 客户端复杂交互放在 `src/components/`。
- 文件解析、analysis、store 不写进 route handler 本体。
