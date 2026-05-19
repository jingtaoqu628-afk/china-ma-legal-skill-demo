import type {
  ClauseChunk,
  ContractReviewDeliverables,
  Finding,
  PathAssessment,
  RedlineItem,
  Severity,
} from "@/lib/types";

function severityToMark(severity: Severity): RedlineItem["markLevel"] {
  if (severity === "high") return "CRITICAL";
  if (severity === "medium") return "IMPORTANT";
  return "NOTE";
}

function severityToRiskLabel(severity: Severity) {
  if (severity === "high") return "高";
  if (severity === "medium") return "中";
  return "低";
}

function severityToChineseLabel(severity: Severity) {
  if (severity === "high") return "关键";
  if (severity === "medium") return "重要";
  return "一般";
}

function inferNegotiability(finding: Finding): RedlineItem["negotiability"] {
  const text = `${finding.title} ${finding.recommendation} ${finding.category}`.toLowerCase();
  if (/不可谈|监管|强制|牌照|network rules/i.test(text)) return "none";
  if (/单方|sole discretion|清算优先|估值|cap table|主体|critical/i.test(text)) return "medium";
  if (/便利终止|数据导出|补救期|通知期|双方便利/i.test(text)) return "high";
  return "medium";
}

function buildSuggestedRedline(finding: Finding): string {
  const excerpt = finding.chunkRefs[0]?.excerpt || "";
  const lower = finding.category.toLowerCase();

  if (/责任|liability/i.test(lower) && /三个月|3\s*个月|three\s*\(?3\)?\s*months/i.test(excerpt)) {
    return '将 "three (3) months" / "三个月" 改为 "twelve (12) months" / "十二个月"；并明确保密、欺诈、故意违约等例外不受上限约束。';
  }

  if (/单方|sole discretion/i.test(lower)) {
    return '将 "sole discretion" / "自行决定" 改为 "acting reasonably" / "不得无理拒绝或延迟"；关键事项保留客观触发条件与书面通知。';
  }

  if (/清算优先|liquidation/i.test(lower)) {
    return '补入 "1x non-participating liquidation preference" 或双方确认的经济结构，并定义 deemed liquidation event。';
  }

  if (/估值|esop|cap table/i.test(lower)) {
    return "补充交割前后 fully diluted cap table；明确 ESOP 是否计入 pre-money；列明可转债/SAFE/股东借款/side letter。";
  }

  if (/空字段|占位/i.test(lower)) {
    return "签署前逐项补齐金额、日期、主体与附件编号；无法确认的事项改为明确条件或待补清单。";
  }

  return finding.recommendation;
}

function extractKeyTerms(text: string): Array<{ term: string; value: string; location: string }> {
  const rows: Array<{ term: string; value: string; location: string }> = [];
  const patterns: Array<{ term: string; regex: RegExp }> = [
    { term: "Initial Term / 期限", regex: /(initial term|term of|期限为|合同期限)[^\n]{0,80}/i },
    { term: "Auto-Renewal / 自动续期", regex: /(auto-?renew|automatic renewal|自动续期)[^\n]{0,80}/i },
    { term: "Liability Cap / 责任上限", regex: /(liability|责任限制|cap on liability|赔偿上限)[^\n]{0,100}/i },
    { term: "Governing Law / 适用法律", regex: /(governing law|适用法律|管辖)[^\n]{0,80}/i },
    { term: "Pre-money Valuation", regex: /(pre-money|post-money|valuation|估值)[^\n]{0,80}/i },
    { term: "ESOP", regex: /(ESOP|option pool|期权池)[^\n]{0,80}/i },
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern.regex);
    if (match) {
      rows.push({
        term: pattern.term,
        value: match[0].trim().slice(0, 120),
        location: "正文",
      });
    }
  }

  return rows.slice(0, 8);
}

function buildRedlineItems(findings: Finding[]): RedlineItem[] {
  return findings.map((finding, index) => ({
    id: finding.id || `redline-${index + 1}`,
    markLevel: severityToMark(finding.severity),
    title: finding.title,
    location: finding.chunkRefs[0]?.label || finding.category,
    originalQuote: finding.chunkRefs[0]?.excerpt || finding.summary,
    issue: finding.summary,
    suggestedRedline: buildSuggestedRedline(finding),
    negotiability: inferNegotiability(finding),
    impact: finding.impact,
    chunkId: finding.chunkRefs[0]?.chunkId,
  }));
}

function buildModificationTable(redlines: RedlineItem[]): string {
  if (redlines.length === 0) {
    return "- 当前未识别需列示的条款级修改事项；仍建议按合同类型核对标准条款包。";
  }

  const header = [
    "| 序号 | 条款位置 | 风险等级 | 问题摘要 | 修改建议 |",
    "| --- | --- | --- | --- | --- |",
  ];

  const rows = redlines.map((item, index) => {
    const location = item.location.replace(/\|/g, "/");
    const issue = item.issue.replace(/\|/g, "/").slice(0, 120);
    const suggestion = item.suggestedRedline.replace(/\|/g, "/").slice(0, 160);
    return `| ${index + 1} | ${location} | ${item.markLevel} | ${issue} | ${suggestion} |`;
  });

  return [...header, ...rows].join("\n");
}

function buildKeyRiskBullets(findings: Finding[]): string {
  const ordered = [
    ...findings.filter((f) => f.severity === "high"),
    ...findings.filter((f) => f.severity === "medium"),
    ...findings.filter((f) => f.severity === "low"),
  ].slice(0, 6);

  if (ordered.length === 0) {
    return "- 未发现需单独提示的关键法律风险；仍建议核对附件完整性与签署版本。";
  }

  return ordered
    .map((finding) => {
      const location = finding.chunkRefs[0]?.label || finding.category;
      return `- **【${severityToChineseLabel(finding.severity)}】${finding.title}**（${location}）：${finding.summary}`;
    })
    .join("\n");
}

export function buildReviewReport(params: {
  documentName?: string;
  paths: PathAssessment[];
  findings: Finding[];
  redlines: RedlineItem[];
  pendingFacts: string[];
  documentText: string;
  transactionContext?: string;
  overallSummary: string;
}): string {
  const {
    documentName = "合同草稿",
    paths,
    findings,
    redlines,
    pendingFacts,
    documentText,
    transactionContext,
    overallSummary,
  } = params;

  const leadPath = paths[0];
  const critical = findings.filter((f) => f.severity === "high");
  const important = findings.filter((f) => f.severity === "medium");
  const overallSeverity =
    critical.length > 0 ? "high" : important.length > 0 ? "medium" : "low";
  const keyTerms = extractKeyTerms(documentText);

  const preSignAlerts: string[] = [];
  if (/\$?\s*(__+|TBD|待定|\[.*?]|____)/i.test(documentText)) {
    preSignAlerts.push("存在空字段或占位符，签署前须补齐。");
  }
  if (/(附件|附表|schedule|exhibit)/i.test(documentText)) {
    preSignAlerts.push("正文引用附件/附表，须核对是否已全部提供。");
  }
  if (/\[CRITICAL\]|Do not sign as-is/i.test(documentText)) {
    preSignAlerts.push("上传文件含既有 CRITICAL 批注意见，应按签署阻断事项处理。");
  }
  pendingFacts.slice(0, 3).forEach((fact) => preSignAlerts.push(fact));

  const positionMatch = transactionContext?.match(
    /(买方|卖方|投资人|客户|供应商|披露方|接收方|buyer|seller|investor|customer|vendor)/i,
  );

  return [
    `# 合同审阅报告：${documentName}`,
    "",
    `**文件类型：** ${leadPath?.label || "合同审阅"}`,
    `**审阅立场：** ${positionMatch?.[0] || "待确认（见待补充事实）"}`,
    `**综合风险等级：** ${severityToRiskLabel(overallSeverity)}`,
    `**文件状态：** ${/executed|已签署|signed/i.test(documentText) ? "已签署（信息性审阅）" : "草稿 / 待签署"}`,
    "",
    "## 一、整体分析意见",
    "",
    overallSummary,
    transactionContext ? `\n**交易背景：** ${transactionContext}` : "",
    "",
    ...(preSignAlerts.length > 0
      ? ["**预签提示：**", ...preSignAlerts.map((alert) => `- ${alert}`), ""]
      : []),
    "",
    "## 二、重点法律风险",
    "",
    buildKeyRiskBullets(findings),
    "",
    "## 三、修改建议（条款定位）",
    "",
    "以下修改建议以独立报告形式列示，**不在 Word 正文内插入批注或修订标记**。请按序号在对应条款处落实修订。",
    "",
    buildModificationTable(redlines),
    "",
    ...(redlines.length > 0
      ? [
          "### 条款原文摘录（供对照）",
          "",
          ...redlines.slice(0, 8).flatMap((item, index) => [
            `**${index + 1}. ${item.title}**（${item.location}）`,
            item.originalQuote
              ? `> ${item.originalQuote.replace(/\n/g, " ").slice(0, 320)}`
              : "> （原文位置见合同正文）",
            "",
          ]),
        ]
      : []),
    "## 四、关键商业条款摘录",
    "",
    "| 条款 | 摘录 | 位置 |",
    "| --- | --- | --- |",
    ...(keyTerms.length > 0
      ? keyTerms.map((row) => `| ${row.term} | ${row.value.replace(/\|/g, "/")} | ${row.location} |`)
      : ["| — | 需从正文进一步提取 | — |"]),
    "",
    "## 五、待补充事实",
    "",
    ...(pendingFacts.length > 0
      ? pendingFacts.map((fact) => `- ${fact}`)
      : ["- 无额外待补充事实。"]),
    "",
    "---",
    "",
    "*本报告仅供内部审阅与谈判准备，不构成正式法律意见；重大条款应由执业律师复核后签署。*",
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

export function buildContractReviewDeliverables(params: {
  chunks: ClauseChunk[];
  paths: PathAssessment[];
  findings: Finding[];
  pendingFacts: string[];
  documentText: string;
  documentName?: string;
  transactionContext?: string;
  overallSummary: string;
}): ContractReviewDeliverables {
  const redlines = buildRedlineItems(params.findings);
  const reviewReport = buildReviewReport({
    documentName: params.documentName,
    paths: params.paths,
    findings: params.findings,
    redlines,
    pendingFacts: params.pendingFacts,
    documentText: params.documentText,
    transactionContext: params.transactionContext,
    overallSummary: params.overallSummary,
  });

  return {
    redlines,
    reviewReport,
  };
}
