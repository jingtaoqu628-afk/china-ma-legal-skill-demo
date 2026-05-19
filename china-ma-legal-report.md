# `china-ma-legal` 实现报告

## 1. 这次落成了什么

我把方案直接落成了一个可延展的 skill 包：

- [SKILL.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/SKILL.md)
- [source-map.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/source-map.md)
- [deal-intake.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/deal-intake.md)
- [workflows.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/workflows.md)
- [checklists.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/checklists.md)
- [output-templates.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/output-templates.md)
- [jurisdictional-guards.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/jurisdictional-guards.md)
- [update-policy.md](/Users/dylanqu/Documents/合同审核skill demo/china-ma-legal/references/update-policy.md)

## 2. 设计取向

这个版本不做“大而全法务插件”，而是按你最新要求，改成：

- `以上市公司并购为主`
- `国资作为叠加专题`
- `同时服务律师与企业法务`
- `对时效性强的规则统一标核验日期`

对标 Anthropic 新版 `claude-for-legal` 的地方，不是照搬美国法内容，而是复用了它更成熟的机制：

- 先做项目初始化访谈，而不是直接开分析
- 把知识分进 `references/`，让主 skill 保持轻量
- 用固定输出骨架保证律师工作流可复用
- 用法源标签和“待核验”边界控制幻觉风险

## 3. 已核验并写入的现行规则

本次按 `2026-05-18` 做了官方核验，主轴里已经写入的关键现行规则包括：

- `2025-05-16` 修订并施行的《上市公司重大资产重组管理办法》
- `2025-05-16` 发布并施行的《上市公司监管指引第9号——上市公司筹划和实施重大资产重组的监管要求》
- `2025-01-10` 发布并施行的《证券期货法律适用意见第19号——<上市公司收购管理办法>第十三条、第十四条的适用意见》
- `2025-03-28` 现行有效的《上海证券交易所上市公司自律监管指引第6号——重大资产重组（2025年3月修订）》
- `2025-05-16` 发布的《深圳证券交易所上市公司重大资产重组审核规则（2025年修订）》
- `2024-01-22` 修订后的《国务院关于经营者集中申报标准的规定》
- `2024-09-24` 公布、`2025-01-01` 施行的《网络数据安全管理条例》
- `2024-09-08` 发布、`2024-11-01` 施行的《外商投资准入特别管理措施（负面清单）（2024年版）》

说明：

- `上市公司收购管理办法` 在本包中按已核到的现行整合文本使用，并叠加 `2025-01-10` 的法律适用意见第19号。
- 国资规则没有作为第一版主轴展开，只在边界文件中保留升级提示，避免把 skill 重心拉偏。

## 4. 你现在可以怎么用

最直接的用法是把这个目录作为底稿继续打磨，或安装到你的技能目录后试跑真实问题。

建议先用这 3 类问题做 smoke test：

1. “某主板上市公司拟协议收购控制权，是否触发要约或豁免路径？”
2. “某创业板上市公司拟发行股份购买资产并募集配套资金，是否构成重大资产重组，核心程序是什么？”
3. “某上市公司并购互联网标的，经营者集中、数据合规和外资问题要怎么并联判断？”

如果你下一步要我继续，我建议直接做这两件事中的一个：

1. 把这套 skill 再升级成可安装版本，包括 `agents/openai.yaml` 和更贴近你工作流的触发描述。
2. 继续补“专项深挖包”，优先补你现在最关心的一条：`上市公司收购`、`重大资产重组`、`国资叠加`、`数据并购` 之一。
