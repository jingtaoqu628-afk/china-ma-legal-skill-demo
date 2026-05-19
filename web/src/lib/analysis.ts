import { buildContractReviewDeliverables } from "@/lib/contract-review-engine";
import {
  extractPartyIncorporationClauses,
  hasActualHongKongEntity,
  isChinaInvestmentAgreement,
  isVcTermSheetDocument,
} from "@/lib/document-profile";
import { isExplicitReviewRequest } from "@/lib/response-mode";
import { loadSkillBundle } from "@/lib/skill-loader";
import type {
  AnalysisDraft,
  AnalysisInput,
  ClauseChunk,
  DealPathId,
  Finding,
  InteractionMode,
  PathAssessment,
  Severity,
} from "@/lib/types";

const pathDefinitions: Array<{
  id: DealPathId;
  label: string;
  keywords: string[];
  reason: string;
}> = [
  {
    id: "contract-review",
    label: "合同审阅 / 红旗条款快扫",
    keywords: [
      "协议",
      "合同",
      "agreement",
      "contract",
      "party",
      "parties",
      "term",
      "termination",
      "liability",
      "indemn",
      "confidential",
      "governing law",
      "dispute",
      "违约",
      "赔偿",
      "责任限制",
      "保密",
      "终止",
      "续期",
      "管辖",
      "争议解决",
    ],
    reason: "文本具备合同结构或关键条款信号，先按合同预签审阅和红旗条款快扫处理。",
  },
  {
    id: "vc-term-sheet",
    label: "VC Term Sheet / 投融资条款审阅",
    keywords: [
      "term sheet",
      "series seed",
      "preferred share",
      "preferred shares",
      "pre-money",
      "post-money",
      "valuation",
      "esop",
      "fully diluted",
      "cap table",
      "liquidation preference",
      "anti-dilution",
      "founder vesting",
      "优先股",
      "员工期权",
      "期权池",
      "清算优先权",
      "反稀释",
    ],
    reason: "文本出现 Term Sheet、优先股、清算优先权、ESOP 或 fully diluted 等 VC 投融资条款（不含仅含「投资/估值」的中国法交易文件）。",
  },
  {
    id: "control-change",
    label: "上市公司收购 / 控制权变更",
    keywords: [
      "控制权",
      "协议转让",
      "表决权",
      "一致行动",
      "实际控制人",
      "受让",
      "要约",
      "权益变动",
    ],
    reason: "文本出现控制权、表决权委托、权益变动或协议收购相关表述。",
  },
  {
    id: "major-restructuring",
    label: "重大资产重组 / 发行股份购买资产",
    keywords: [
      "并购",
      "审批程序",
      "审批",
      "申报",
      "披露",
      "重大资产重组",
      "发行股份购买资产",
      "资产置换",
      "募集配套资金",
      "审核",
      "注册",
      "重组报告书",
    ],
    reason: "文本涉及重大资产重组、发行股份购买资产或配套融资安排。",
  },
  {
    id: "restructuring-listing-risk",
    label: "重组上市 / 借壳升级核验",
    keywords: ["借壳", "重组上市", "吸收合并", "注入资产", "分步交易"],
    reason: "文本命中借壳、吸收合并或先控制后注入资产等高敏词。",
  },
  {
    id: "anti-monopoly",
    label: "经营者集中",
    keywords: ["经营者集中", "反垄断", "营业额", "市场监管总局", "申报标准"],
    reason: "文本出现经营者集中、反垄断申报或营业额核验信息。",
  },
  {
    id: "foreign-investment",
    label: "涉外并购 / 安全审查",
    keywords: ["境外", "外资", "红筹", "vIE", "VIE", "负面清单", "安全审查"],
    reason: "文本出现境外投资者、VIE/红筹结构或负面清单相关线索。",
  },
  {
    id: "data-compliance",
    label: "数据合规叠加专题",
    keywords: ["数据", "个人信息", "用户", "日志", "网络安全", "跨境", "重要数据"],
    reason: "文本涉及个人信息、重要数据、系统迁移或网络业务。",
  },
  {
    id: "labor-tax",
    label: "劳动 / 税务叠加专题",
    keywords: ["员工", "工龄", "劳动", "社保", "补偿", "税务", "特殊性税务处理"],
    reason: "文本出现员工安置、工龄承继、税务重组或补偿安排。",
  },
];

const sourceTagCurrent = "[官方现行法源｜核验于 2026-05-18]";
const sourceTagExchange = "[交易所现行规则｜核验于 2026-05-18]";
const sourceTagFact = "[需结合事实判断]";

function normalizeText(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function makeId(prefix: string, index: number) {
  return `${prefix}-${index + 1}`;
}

function clip(text: string, maxLength = 180) {
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength).trim()}...`;
}

function splitIntoParagraphs(text: string) {
  return normalizeText(text)
    .split(/\n\s*\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function inferChunkLabel(paragraph: string, index: number) {
  const firstLine = paragraph.split("\n")[0]?.trim() || "";
  const compact = firstLine.replace(/\s+/g, " ").slice(0, 80);
  const patterns = [
    /^(第[一二三四五六七八九十百零〇0-9]+条[^\n]{0,30})/,
    /^(第[一二三四五六七八九十百零〇0-9]+章[^\n]{0,30})/,
    /^(Section\s+\d+(?:\.\d+)*[^\n]{0,40})/i,
    /^(Article\s+\d+(?:\.\d+)*[^\n]{0,40})/i,
    /^(Clause\s+\d+(?:\.\d+)*[^\n]{0,40})/i,
    /^(\d+(?:\.\d+){0,4}\s+[^\n]{0,40})/,
    /^(\d+(?:\.\d+){0,4})$/,
  ];

  for (const pattern of patterns) {
    const match = compact.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return `段落 ${index + 1}`;
}

export function chunkDocument(text: string): ClauseChunk[] {
  const paragraphs = splitIntoParagraphs(text);

  return paragraphs.map((paragraph, index) => ({
    id: `chunk-${index + 1}`,
    label: inferChunkLabel(paragraph, index),
    text: paragraph,
  }));
}

function keywordHits(text: string, keywords: string[]) {
  return keywords.reduce((count, keyword) => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = text.match(new RegExp(escaped, "gi"));
    return count + (matches?.length || 0);
  }, 0);
}

function assessPaths(
  text: string,
  context?: string,
  options?: { fallbackToContractReview?: boolean },
): PathAssessment[] {
  const haystack = `${text}\n${context || ""}`.toLowerCase();
  const profileBoost = isChinaInvestmentAgreement(text);
  const fallbackToContractReview = options?.fallbackToContractReview ?? true;

  const assessed = pathDefinitions
    .map((definition) => {
      const score = keywordHits(haystack, definition.keywords.map((item) => item.toLowerCase()));

      if (score <= 0) {
        return null;
      }

      let confidence = Math.min(0.52 + score * 0.08, 0.96);

      if (profileBoost && definition.id === "vc-term-sheet") {
        confidence *= 0.35;
      }

      if (profileBoost && definition.id === "control-change") {
        confidence = Math.min(confidence + 0.12, 0.96);
      }

      if (confidence < 0.4) {
        return null;
      }

      return {
        id: definition.id,
        label: definition.label,
        confidence,
        reason: definition.reason,
      };
    })
    .filter((item): item is PathAssessment => Boolean(item))
    .sort((left, right) => right.confidence - left.confidence);

  if (assessed.length > 0) {
  const regulatoryPaths = assessed.filter(
    (path) => path.id !== "contract-review" && path.id !== "vc-term-sheet",
  );
  const termSheetPath = assessed.find((path) => path.id === "vc-term-sheet");
  const contractPath = assessed.find((path) => path.id === "contract-review");

  if (regulatoryPaths.length > 0) {
      return [
        ...regulatoryPaths,
        ...(termSheetPath ? [termSheetPath] : []),
        ...(contractPath ? [contractPath] : []),
      ];
    }

    return [
      ...(termSheetPath ? [termSheetPath] : []),
      ...assessed.filter((path) => path.id !== "vc-term-sheet"),
    ];
  }

  if (!fallbackToContractReview) {
    return [];
  }

  return [
    {
      id: "contract-review",
      label: "合同审阅 / 红旗条款快扫",
      confidence: 0.42,
      reason: "文本未命中明确监管词，先按通用合同审阅路径核验完整性、责任分配和谈判重点。",
    },
  ];
}

function countMatcherHits(text: string, matcher: string) {
  const escaped = matcher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(escaped, "gi"))?.length || 0;
}

function collectChunkRefs(chunks: ClauseChunk[], matchers: string[]) {
  return chunks
    .map((chunk) => ({
      chunk,
      score: matchers.reduce((sum, matcher) => sum + countMatcherHits(chunk.text, matcher), 0),
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 2)
    .map(({ chunk }) => ({
      chunkId: chunk.id,
      label: chunk.label,
      excerpt: clip(chunk.text, 120),
    }));
}

function buildFinding(params: {
  id: string;
  title: string;
  category: string;
  severity: Severity;
  summary: string;
  impact: string;
  recommendation: string;
  legalBasis: string[];
  sourceTags: string[];
  chunkRefs: Finding["chunkRefs"];
}): Finding {
  return params;
}

function buildFindings(
  chunks: ClauseChunk[],
  paths: PathAssessment[],
  bundle = loadSkillBundle(),
): Finding[] {
  const findings: Finding[] = [];
  const pathIds = new Set(paths.map((path) => path.id));
  const text = chunks.map((chunk) => chunk.text).join("\n");
  const hasRegulatoryPath = paths.some(
    (path) => path.id !== "contract-review" && path.id !== "vc-term-sheet",
  );

  if (pathIds.has("vc-term-sheet") && isVcTermSheetDocument(text)) {
    findings.push(...buildVcTermSheetFindings(chunks, text));
  }

  if (isChinaInvestmentAgreement(text)) {
    findings.unshift(...buildChinaInvestmentFindings(chunks, text));
  }

  const jurisdictionFindings = buildEntityJurisdictionFindings(chunks, text);
  if (jurisdictionFindings.length > 0) {
    findings.unshift(...jurisdictionFindings);
  }

  if (pathIds.has("contract-review") && !hasRegulatoryPath && !pathIds.has("vc-term-sheet")) {
    findings.push(...buildContractReviewFindings(chunks, text));
  }

  if (pathIds.has("control-change")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "控制权变更与信息披露节奏需要同步核验",
        category: "控制权 / 信息披露",
        severity: "high",
        summary:
          "文本已出现收购、受让、表决权或一致行动等信号，但尚不足以直接判断是权益变动披露、强制要约还是可豁免要约。",
        impact:
          "若披露路径和董事会/股东大会节奏没有提前锁定，容易在公告口径、触发时点和交易文件承诺上出现错位。",
        recommendation:
          "补核受让比例、30%门槛、一致行动安排及表决权委托链条，并把协议生效条件与披露节点写成并联清单。",
        legalBasis: [
          "《证券法》",
          "《上市公司收购管理办法》",
          "《证券期货法律适用意见第19号》",
        ],
        sourceTags: [sourceTagCurrent, sourceTagExchange, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["控制权", "表决权", "一致行动", "收购", "受让"]),
      }),
    );
  }

  if (pathIds.has("major-restructuring")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "重大资产重组阈值与审核路径尚需指标复核",
        category: "重大资产重组",
        severity: "high",
        summary:
          "文件已经涉及重大资产重组、发行股份购买资产或募集配套资金这类安排，但资产指标、对价结构以及是否进入审核或注册程序的事实还不完整。",
        impact:
          "如果误判是否构成重组，后续中介文件、交易所审核口径和锁定期安排都可能整体错位。",
        recommendation:
          "尽快形成资产指标对照表，单列是否发行股份、是否募集配套资金、是否涉及重组上市升级核验。",
        legalBasis: [
          "《上市公司重大资产重组管理办法》",
          "《上市公司监管指引第9号》",
          "《公开发行证券的公司信息披露内容与格式准则第26号》",
        ],
        sourceTags: [sourceTagCurrent, sourceTagExchange],
        chunkRefs: collectChunkRefs(chunks, ["重大资产重组", "发行股份购买资产", "募集配套资金", "资产置换"]),
      }),
    );
  }

  if (hasRegulatoryPath && /(审批|程序|申报|披露)/.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "审批、申报和披露路径要先按交易类型拆开",
        category: "审批 / 申报 / 披露",
        severity: "medium",
        summary:
          "并购项目里的“审批程序”不能合并成一个清单，需要先区分是控制权收购、重大资产重组、发行股份购买资产，还是叠加经营者集中、外资、安全审查和数据合规。",
        impact:
          "如果交易类型没先锁定，董事会、股东大会、交易所审核、证监会注册以及专项申报节点会被混在一起，时间表会失真。",
        recommendation:
          "先补交易类型、上市板块、是否控制权变更、是否达到重大资产重组标准，再按公司内部决策、证券监管程序和专项审批三层拆表。",
        legalBasis: [
          "《上市公司收购管理办法》",
          "《上市公司重大资产重组管理办法》",
          "《反垄断法》及配套申报规则",
        ],
        sourceTags: [sourceTagCurrent, sourceTagExchange, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["审批", "程序", "申报", "披露", "并购"]),
      }),
    );
  }

  if (pathIds.has("anti-monopoly")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "经营者集中申报责任与交割条件应前置落表",
        category: "反垄断",
        severity: "medium",
        summary:
          "文件已经碰到经营者集中或反垄断申报问题，但目前还看不到营业额门槛、相关市场判断以及简易案件适用空间的完整记录。",
        impact:
          "若未在交易文件中预置申报责任分配和长停期安排，会直接影响交割时间表与分手费设计。",
        recommendation:
          "补营业额口径、控制权取得方式和申报主体分工，同时将“获得无条件或可接受条件批准”写入交割条件。",
        legalBasis: [
          "《反垄断法》",
          "《国务院关于经营者集中申报标准的规定》",
          "《经营者集中审查规定》",
        ],
        sourceTags: [sourceTagCurrent, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["经营者集中", "反垄断", "营业额", "申报"]),
      }),
    );
  }

  if (pathIds.has("foreign-investment")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "涉外结构需补负面清单与安全审查双重筛查",
        category: "外资 / 安全审查",
        severity: "medium",
        summary:
          "文件已经出现境外投资者、红筹或负面清单线索，但行业准入和国家安全审查是否会被触发，还没有被真正展开分析。",
        impact:
          "如果行业属于强监管或敏感领域，外资准入限制与安全审查会改变交易路径和生效条件。",
        recommendation:
          "补投资者国别、最终受益人、行业牌照与敏感业务范围，分别核验准入限制和安全审查触发点。",
        legalBasis: [
          "《外商投资法》",
          "《外商投资准入特别管理措施（负面清单）》",
          "《外商投资安全审查办法》",
        ],
        sourceTags: [sourceTagCurrent, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["境外", "外资", "红筹", "VIE", "安全审查"]),
      }),
    );
  }

  if (pathIds.has("data-compliance")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "数据迁移与交割后系统整合缺少授权链说明",
        category: "数据合规",
        severity: "medium",
        summary:
          "材料命中数据、个人信息、用户或日志等敏感词，但通常并购文件不会自然覆盖授权基础、脱敏边界和跨境传输安排。",
        impact:
          "交割后若直接整合系统或迁移数据库，容易在合法性基础、最小必要范围和权限留痕上留出缺口。",
        recommendation:
          "单列数据清单、访问矩阵、迁移方案和个人信息告知路径，并核验是否涉及重要数据或数据出境评估。",
        legalBasis: [
          "《数据安全法》",
          "《个人信息保护法》",
          "《网络数据安全管理条例》",
        ],
        sourceTags: [sourceTagCurrent, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["数据", "个人信息", "用户", "日志", "跨境"]),
      }),
    );
  }

  if (pathIds.has("labor-tax")) {
    findings.push(
      buildFinding({
        id: makeId("finding", findings.length),
        title: "员工安置与税务处理口径目前不足以下结论",
        category: "劳动 / 税务",
        severity: "low",
        summary:
          "文件里已经出现员工、工龄、补偿或税务结构安排，但承继路径、补偿测算和特殊性税务处理条件这些关键事实还不完整。",
        impact:
          "这类问题往往在签约前被低估，但在交割落地和整合阶段最容易形成实操阻力。",
        recommendation:
          "补员工转签方案、工龄承继安排、股权激励处置和税务结构测算表，并将需专项复核的点标记为待核验。",
        legalBasis: [
          "《劳动合同法》",
          "财税〔2009〕59号",
          "财税〔2014〕109号",
        ],
        sourceTags: [sourceTagCurrent, sourceTagFact],
        chunkRefs: collectChunkRefs(chunks, ["员工", "工龄", "劳动", "税务", "激励"]),
      }),
    );
  }

  if (findings.length === 0) {
    findings.push(
      buildFinding({
        id: "finding-1",
        title: "关键事实不足，当前只能形成路径级草稿判断",
        category: "待补事实",
        severity: "medium",
        summary:
          "现在可以确认是并购语境，但交易类型、上市板块、是否导致控制权变更以及是否达到重大资产重组标准，这些事实还不够完整。",
        impact:
          "若关键事实缺失，任何确定性结论都可能误导交易团队对审批、披露和交割节奏的预期。",
        recommendation:
          "先按 deal intake 补齐交易画像，再进入分路径分析和红旗事项梳理。",
        legalBasis: bundle.overview.requiredIntake.slice(0, 4),
        sourceTags: [sourceTagFact],
        chunkRefs: chunks.slice(0, 1).map((chunk) => ({
          chunkId: chunk.id,
          label: chunk.label,
          excerpt: clip(chunk.text, 120),
        })),
      }),
    );
  }

  return findings.slice(0, 8);
}

function buildEntityJurisdictionFindings(chunks: ClauseChunk[], text: string): Finding[] {
  const findings: Finding[] = [];
  const tags = ["[通常交易做法]", sourceTagFact];
  const parties = extractPartyIncorporationClauses(text);

  if (hasActualHongKongEntity(text)) {
    const hkMismatch =
      /limited liability company established under the laws of the Hong Kong/i.test(text) &&
      !/private company limited by shares/i.test(text);

    if (hkMismatch) {
      findings.push(
        buildFinding({
          id: makeId("jurisdiction", findings.length),
          title: "香港主体法律表述与设立形式不一致",
          category: "主体 / 法域",
          severity: "high",
          summary:
            "仅当交易涉及香港设立主体时：若使用 limited liability company under Hong Kong laws 等表述，需与香港法下实际主体类型（常见为 private company limited by shares）核对。",
          impact: "主体描述错误会影响投资文件、章程和交割文件一致性。",
          recommendation:
            "按该香港主体的注册证书核对英文主体描述；不要将香港法表述套用于中国大陆或其他法域主体。",
          legalBasis: ["contract-review skill: jurisdiction matters", "需结合注册文件核验"],
          sourceTags: tags,
          chunkRefs: collectChunkRefs(chunks, [
            "Hong Kong",
            "limited liability company",
            "private company limited by shares",
          ]),
        }),
      );
    }
  }

  if (parties.length >= 2) {
    const laws = new Set(parties.map((party) => party.governingLaw));
    if (laws.size >= 2) {
      findings.push(
        buildFinding({
          id: makeId("jurisdiction", findings.length),
          title: "各方分属不同法域设立，需分别核对主体表述",
          category: "主体 / 法域",
          severity: "medium",
          summary:
            "合同出现多个法域的设立依据（如中国法主体与境外主体并存）。应逐方核对主体类型、权利义务适用法律，不得统一套用某一法域模板。",
          impact:
            "若将 A 方的主体描述模板套用于 B 方，会导致定义、陈述保证和争议解决条款错位。",
          recommendation:
            "为每一方单独列：设立法域、主体类型、注册号码/身份证明、授权签署依据；跨法域条款单独标注适用法律。",
          legalBasis: ["contract-review skill: Jurisdiction Notes", "需结合事实判断"],
          sourceTags: tags,
          chunkRefs: parties.slice(0, 2).map((party, index) => ({
            chunkId: chunks[Math.min(index, chunks.length - 1)]?.id || "chunk-1",
            label: `主体 ${index + 1}`,
            excerpt: clip(party.snippet, 120),
          })),
        }),
      );
    }
  }

  return findings;
}

function buildChinaInvestmentFindings(chunks: ClauseChunk[], text: string): Finding[] {
  const findings: Finding[] = [];
  const tags = ["[官方现行法源｜核验于 2026-05-18]", sourceTagFact];

  if (
    /标的公司[^。\n]{0,40}有限合伙/.test(text) &&
    /(标的公司|南京宏泰)[^。\n]{0,60}股份有限公司/.test(text)
  ) {
    findings.push(
      buildFinding({
        id: makeId("china-inv", findings.length),
        title: "标的公司主体类型前后不一致",
        category: "主体 / 定义",
        severity: "high",
        summary:
          "鉴于条款将标的公司表述为股份有限公司，但协议签署方定义中又将标的公司对应主体写为有限合伙企业，主体类型冲突。",
        impact: "主体类型错误会导致投资标的、交割义务和审批路径认定错误。",
        recommendation:
          "按工商登记信息统一标的公司名称、组织形式及各方角色（投资方、转让方、创始股东）；有限合伙企业与股份有限公司不可混用。",
        legalBasis: ["《公司法》", "《合伙企业法》", "需结合工商登记核验"],
        sourceTags: tags,
        chunkRefs: collectChunkRefs(chunks, ["标的公司", "有限合伙", "股份有限公司"]),
      }),
    );
  }

  if (/适用法律[^。\n]{0,80}(中华人民共和国|中国)[^。\n]{0,40}(不包括|不含)[^。\n]{0,20}(香港|澳门|台湾)/.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("china-inv", findings.length),
        title: "适用法律为中国法（不含港澳台）— 与主体法域安排一致",
        category: "适用法律",
        severity: "low",
        summary:
          "协议约定适用中国法并排除港澳台法律，这与各方「依据中国法律设立」的表述方向一致；此处提及「香港」属于范围排除，不应理解为需要将全体主体改为香港法。",
        impact: "无额外风险；但若存在境外主体，应单独约定该方权利义务适用法律。",
        recommendation:
          "如交易含境外主体或境外资产，在适用法律条款中为该方/该义务单列准据法，而非统一改为香港法。",
        legalBasis: ["contract-review skill: jurisdiction matters", "需结合事实判断"],
        sourceTags: ["[需结合事实判断]"],
        chunkRefs: collectChunkRefs(chunks, ["适用法律", "不包括", "香港"]),
      }),
    );
  }

  return findings;
}

function buildVcTermSheetFindings(chunks: ClauseChunk[], text: string): Finding[] {
  const findings: Finding[] = [];
  const lower = text.toLowerCase();
  const tags = ["[通常交易做法]", sourceTagFact];

  if (!isVcTermSheetDocument(text)) {
    return findings;
  }

  if (/\[CRITICAL\]|Do not sign as-is|不要签|not complete|not defined/i.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("vc", findings.length),
        title: "Word 批注已标记关键问题，不能按普通草稿处理",
        category: "批注 / 修订",
        severity: "high",
        summary:
          "上传文件包含 Word 批注或修订层，且批注中出现 CRITICAL、not complete、not defined 或 Do not sign as-is 等审阅意见。",
        impact:
          "这些批注通常对应签署前必须解决的法律和商业问题；如果只抽正文，会漏掉审阅人已经给出的核心法律意见。",
        recommendation:
          "逐条处理 Word 批注，将 CRITICAL 项列为签署阻断事项，并把 not complete / not defined 项转化为待补条款清单。",
        legalBasis: ["contract-review skill: pre-review checklist", "Word 批注/修订层"],
        sourceTags: tags,
        chunkRefs: collectChunkRefs(chunks, ["[CRITICAL]", "Do not sign as-is", "not complete", "not defined"]),
      }),
    );
  }

  if (/pre-money|post-money|valuation|US\$\[\s*]|fully diluted|cap table|ESOP|15%/i.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("vc", findings.length),
        title: "估值、ESOP 和 fully diluted cap table 是签署前核心阻断项",
        category: "估值 / Cap Table",
        severity: "high",
        summary:
          "文本涉及 pre-money valuation、10% 投资比例、15% ESOP 和 fully diluted capitalization，但估值金额、ESOP 是否包含在 pre-money、交割前后 cap table 需要完全闭合。",
        impact:
          "估值、期权池和 fully diluted 口径不清，会直接改变创始人、投资人和期权池的稀释结果。",
        recommendation:
          "补充交割前后 cap table，列明已发行股份、预留 ESOP、承诺但未发行证券、可转债/SAFE/股东借款/side letter，并明确 ESOP 是否计入 pre-money。",
        legalBasis: ["VC term sheet market practice", "contract-review skill: M&A / financing economic terms"],
        sourceTags: tags,
        chunkRefs: collectChunkRefs(chunks, ["pre-money", "fully diluted", "ESOP", "cap table", "15%", "US$["]),
      }),
    );
  }

  if (
    /term sheet|series seed|preferred share/i.test(lower) &&
    !/liquidation preference|清算优先/i.test(lower)
  ) {
    findings.push(
      buildFinding({
        id: makeId("vc", findings.length),
        title: "缺少清算优先权条款，经济保护结构不完整",
        category: "优先股权利",
        severity: "high",
        summary:
          "Series Seed Preferred Shares 的 Term Sheet 通常应明确 liquidation preference；当前文本未见清算优先权，经济保护结构不完整。",
        impact:
          "清算优先权影响退出、出售公司、清算或视同清算事件时投资人和普通股股东的分配顺序。",
        recommendation:
          "补入 1x non-participating liquidation preference 或明确双方选择的经济结构，并同步定义 deemed liquidation event。",
        legalBasis: ["VC term sheet market practice", "需结合投资人商业立场判断"],
        sourceTags: tags,
        chunkRefs: chunks.slice(0, 1).map((chunk) => ({
          chunkId: chunk.id,
          label: chunk.label,
          excerpt: clip(chunk.text, 120),
        })),
      }),
    );
  }

  if (/sole discretion|satisfactory to Gobi|prior written consent of Gobi|Gobi in its sole discretion/i.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("vc", findings.length),
        title: "投资人单方满意权和同意权较强，需要限定为合理标准",
        category: "投资人保护",
        severity: "medium",
        summary:
          "文本多处使用 satisfactory to Gobi、sole discretion、prior written consent 等表述，投资人控制权较强。",
        impact:
          "过强的单方满意权可能使交割条件、ESOP 授予、创始人安排和经营事项缺乏客观边界。",
        recommendation:
          "将关键满意权改为 acting reasonably / not unreasonably withheld，并区分交割前重大事项和日常经营事项。",
        legalBasis: ["contract-review skill: sole discretion red flag", "VC financing negotiation practice"],
        sourceTags: tags,
        chunkRefs: collectChunkRefs(chunks, ["sole discretion", "satisfactory to Gobi", "prior written consent of Gobi"]),
      }),
    );
  }

  if (/Founders|Founder|vesting|non-compete|non-solicitation|invention assignment|employment agreements/i.test(text)) {
    findings.push(
      buildFinding({
        id: makeId("vc", findings.length),
        title: "创始人雇佣、IP 归属和限制性承诺需与交割条件联动",
        category: "创始人 / IP",
        severity: "medium",
        summary:
          "Term Sheet 将创始人雇佣协议、保密、发明转让、竞业限制、不招揽和 founder vesting 作为交割条件或投资人保护事项。",
        impact:
          "若 IP 归属或创始人约束文件未同步完成，投资人可能无法确认核心资产和团队稳定性。",
        recommendation:
          "补充 founder employment、IP assignment、vesting schedule、non-compete / non-solicit 的适用范围、期限和可执行性审查。",
        legalBasis: ["VC due diligence practice", "需结合各方设立法域判断雇佣/IP 规则"],
        sourceTags: tags,
        chunkRefs: collectChunkRefs(chunks, ["Founders", "vesting", "non-compete", "invention assignment", "employment agreements"]),
      }),
    );
  }

  return findings;
}

function hasPattern(text: string, pattern: RegExp) {
  return pattern.test(text);
}

function buildContractReviewFindings(chunks: ClauseChunk[], text: string): Finding[] {
  const findings: Finding[] = [];
  const lower = text.toLowerCase();
  const contractSourceTags = ["[通常交易做法]", sourceTagFact];

  if (hasPattern(text, /\$?\s*(__+|TBD|待定|\[.*?]|【.*?】|____|xxxx|XX)/i)) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "合同存在空字段或占位符，签署前需要清理",
        category: "完整性检查",
        severity: "high",
        summary:
          "文本中出现 TBD、空下划线、括号占位或待定字段，这类问题会直接影响价款、期限、主体或附件效力。",
        impact:
          "如果空字段进入签署版本，后续容易产生解释争议，也会削弱内部审批和履约追责基础。",
        recommendation:
          "签署前逐项补齐金额、日期、主体、附件编号和签署信息；无法确认的字段应改为明确的条件或待补机制。",
        legalBasis: ["合同完整性预签检查", "contract-review skill: blank fields checklist"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["TBD", "待定", "____", "[", "【", "XX", "xxxx"]),
      }),
    );
  }

  if (
    hasPattern(text, /(附件|附表|schedule|exhibit|appendix)/i) &&
    !hasPattern(text, /(附件一|附件1|exhibit\s+a|schedule\s+1|appendix\s+1)/i)
  ) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "合同引用附件或附表，但附件完整性需要核验",
        category: "缺失附件",
        severity: "medium",
        summary:
          "正文已经引用附件、附表或 exhibit，但现在还不能确认这些附件是否已经随正文完整提供。",
        impact:
          "SLA、价格表、交割清单、披露函或技术规范缺失时，审阅结论会遗漏关键义务和责任边界。",
        recommendation:
          "把正文提到的附件逐一列出来核对；缺失的附件建议先补齐，再继续做实质审阅。",
        legalBasis: ["合同完整性预签检查", "contract-review skill: missing exhibits checklist"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["附件", "附表", "Schedule", "Exhibit", "Appendix"]),
      }),
    );
  }

  if (
    hasPattern(lower, /(liability|责任限制|赔偿责任|损害赔偿|cap on liability|责任上限)/) ||
    hasPattern(text, /(三个月|3\s*个月|three\s*\(?3\)?\s*months|六个月|6\s*个月)/i)
  ) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "责任限制条款需要核对上限和例外",
        category: "责任限制",
        severity: "high",
        summary:
          "合同涉及责任限制或赔偿责任安排，需要确认责任上限是否过低，以及保密、数据、知识产权、欺诈等例外是否被不当排除。",
        impact:
          "过低的责任上限会导致重大违约时救济不足；无限赔偿或过宽例外则可能造成不可控风险暴露。",
        recommendation:
          "按交易金额和风险敞口核验责任上限；一般商业合同可参考 6-12 个月费用或交易金额比例，并单列例外事项。",
        legalBasis: ["contract-review skill: liability cap benchmark", "需结合适用法律与交易地位判断"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["责任", "赔偿", "liability", "indemn", "cap"]),
      }),
    );
  }

  if (
    hasPattern(lower, /(sole discretion|unilateral|without notice|随时|单方|自行决定|无需通知|立即暂停|immediate suspension)/)
  ) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "存在单方决定或无通知操作权，需改成客观触发机制",
        category: "单方权利",
        severity: "medium",
        summary:
          "文件里已经出现单方、随时、自行决定、无需通知这类表述，容易让一方拿到过宽的变更、暂停、终止或解释权。",
        impact:
          "单方权利过宽会使履约稳定性下降，也会削弱违约救济和业务连续性预期。",
        recommendation:
          "将单方权利改为有客观触发条件、提前通知、合理补救期和争议保留的机制。",
        legalBasis: ["contract-review skill: unilateral rights red flags", "通常交易做法"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["单方", "随时", "自行决定", "无需通知", "sole discretion", "unilateral"]),
      }),
    );
  }

  if (
    hasPattern(lower, /(auto-renew|automatic renewal|renewal|termination|terminate|续期|自动续期|终止|解除|提前通知)/)
  ) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "期限、自动续期和终止权需要做成谈判优先项",
        category: "期限 / 终止",
        severity: "medium",
        summary:
          "合同涉及期限、续期或终止安排，需要核对是否存在过短通知期、单方终止、无便利终止或缺少违约补救期。",
        impact:
          "自动续期和终止窗口设计不当，会造成被动续约、退出成本升高或服务突然中断。",
        recommendation:
          "明确初始期限、续期期限、通知窗口、违约补救期和双方对等终止权；自动续期通知期建议单列审批提醒。",
        legalBasis: ["contract-review skill: term and termination checklist", "通常交易做法"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["续期", "自动续期", "终止", "解除", "renewal", "termination"]),
      }),
    );
  }

  if (
    hasPattern(lower, /(governing law|jurisdiction|venue|arbitration|仲裁|管辖|适用法律|争议解决|bvi|cayman)/)
  ) {
    findings.push(
      buildFinding({
        id: makeId("contract", findings.length),
        title: "争议解决和适用法律条款需要核对执行成本",
        category: "争议解决",
        severity: lower.includes("bvi") || lower.includes("cayman") ? "medium" : "low",
        summary:
          "合同审阅应核对适用法律、管辖、仲裁机构和语言地点，尤其关注离岸或高成本争议解决安排。",
        impact:
          "争议解决条款会影响维权成本、保全难度和判决/裁决执行路径。",
        recommendation:
          "确认争议解决地与交易主体、资产所在地和履约地相匹配；如为离岸管辖，应提示管理层执行成本。",
        legalBasis: ["contract-review skill: jurisdiction notes", "需结合事实判断"],
        sourceTags: contractSourceTags,
        chunkRefs: collectChunkRefs(chunks, ["管辖", "仲裁", "适用法律", "争议解决", "governing law", "jurisdiction"]),
      }),
    );
  }

  return findings;
}

function detectPendingFacts(text: string, paths: PathAssessment[]) {
  const pending: string[] = [];
  const lower = text.toLowerCase();
  const hasRegulatoryPath = paths.some(
    (path) => path.id !== "contract-review" && path.id !== "vc-term-sheet",
  );
  const hasContractPath = paths.some((path) => path.id === "contract-review");
  const hasVcTermSheetPath = paths.some((path) => path.id === "vc-term-sheet");

  if (hasContractPath || hasVcTermSheetPath || /(合同|协议|agreement|contract)/i.test(text)) {
    if (!/(甲方|乙方|buyer|seller|customer|vendor|licensor|licensee|买方|卖方|客户|供应商)/i.test(text)) {
      pending.push("请明确委托方审阅立场（买方/卖方/投资人/客户/供应商/披露方/接收方等）。");
    }

    if (!/(签署|生效|executed|draft|草稿|effective date|agreement date)/i.test(text)) {
      pending.push("请确认合同当前状态（草稿、待签署或已生效）。");
    }

    if (/(附件|附表|schedule|exhibit|appendix)/i.test(text)) {
      pending.push("请确认正文引用的附件、披露函、价格表或技术规范是否已全部提供。");
    }
  }

  if (hasVcTermSheetPath || /term sheet|series seed|preferred share|pre-money|ESOP/i.test(text)) {
    if (!/cap table|fully diluted capitalization table/i.test(text)) {
      pending.push("需要补交割前后 fully diluted cap table，确认 ESOP、可转债/SAFE、承诺未发行证券和投资后比例。");
    }

    if (!/liquidation preference|清算优先/i.test(text)) {
      pending.push("需要确认优先股是否应加入清算优先权、视同清算事件和转换权条款。");
    }
  }

  if (!hasRegulatoryPath) {
    return pending.slice(0, 5);
  }

  if (!/(主板|科创板|创业板|北交所)/.test(text)) {
    pending.push("尚未明确上市板块，暂不能对应适用具体交易所自律规则。");
  }

  if (!/(控制权|实际控制人|表决权|一致行动)/.test(text)) {
    pending.push("需要明确是否导致控制权变更，以及是否存在一致行动或表决权安排。");
  }

  if (!/(重大资产重组|发行股份购买资产|资产置换|募集配套资金)/.test(text)) {
    pending.push("需要补充是否达到重大资产重组标准、是否拟发行股份购买资产或募集配套资金。");
  }

  if (!/(境外|外资|红筹|vie|VIE)/.test(lower)) {
    pending.push("需要确认是否存在境外投资者、红筹/VIE、跨境支付或境外资产要素。");
  }

  if (!/(经营者集中|反垄断|营业额)/.test(text)) {
    pending.push("需要补营业额和控制权取得方式，判断是否触发经营者集中申报。");
  }

  if (!/(数据|个人信息|用户|日志|系统)/.test(text)) {
    pending.push("需要确认标的是否处理大量个人信息、重要数据或涉及系统整合。");
  }

  return pending.slice(0, 5);
}

function toChineseIndex(index: number) {
  return ["一", "二", "三", "四", "五", "六"][index] || `${index + 1}`;
}

function summarizeLeadIssues(findings: Finding[], limit = 2) {
  return findings
    .slice(0, limit)
    .map((finding) => finding.title)
    .join("、");
}

function buildOverallJudgment(paths: PathAssessment[], findings: Finding[], pendingFacts: string[]) {
  const leadPath = paths[0];
  const leadIssues = summarizeLeadIssues(findings);

  if (!leadPath) {
    return "现有材料尚不足以形成确定性法律结论。建议先补齐交易结构与关键事实后，再开展路径判断。";
  }

  if (leadPath.id === "contract-review") {
    return `经审阅，本文件宜按合同预签审查框架处理。当前优先事项为：${leadIssues || "责任限制、终止与续期、争议解决"}。上述事项未调整前，不建议按现稿签署或对外出具终稿。`;
  }

  if (leadPath.id === "vc-term-sheet") {
    return `经审阅，本文件属于投融资条款清单/Term Sheet 语境。当前主要风险在于估值口径、优先权结构与交割条件尚未形成闭环；建议在签署前完成经济性条款与交割先决条件的对齐。`;
  }

  if (pendingFacts.length > 0) {
    return `经审阅，本事项宜按“${leadPath.label}”路径分析。监管路径与关键事实尚未完全锁定；在${leadIssues || "审批、披露及交割安排"}未澄清前，不宜按既定时间表推进签署或对外披露。`;
  }

  return `经审阅，本事项可按“${leadPath.label}”路径继续推进，但须优先处理：${leadIssues || "核心监管路径与交易条件"}，以确保后续披露、申报及交割安排具备可执行性。`;
}

function buildNextActions(paths: PathAssessment[], pendingFacts: string[], findings: Finding[]) {
  const actions = [
    paths[0]?.id === "contract-review"
      ? "先确认审阅立场和合同状态，再判断哪些条款属于对方模板中的不利条款。"
      : "先补交易画像：交易类型、上市板块、买卖双方角色、控制权变更与重组触发判断。",
    paths[0]?.id === "contract-review"
      ? "按完整性、关键商业条款、责任限制、终止续期、争议解决五栏整理谈判清单。"
      : "把协议要点与关键事实按控制权、重组、审批、数据、劳动税务五栏拆表。",
  ];

  if (paths.some((path) => path.id === "anti-monopoly")) {
    actions.push("尽快拉营业额与控制权取得方式清单，决定是否预沟通经营者集中申报。");
  }

  if (paths.some((path) => path.id === "data-compliance")) {
    actions.push("补数据清单、权限矩阵和交割后系统整合方案，避免数据迁移安排悬空。");
  }

  if (findings.some((finding) => finding.severity === "high")) {
    actions.push("对高风险事项单列董事会/管理层摘要，避免把草稿判断直接写成确定结论。");
  }

  if (pendingFacts.length > 0) {
    actions.push("先完成待补事实访谈，再决定是否升级到重组上市、要约豁免或安全审查专项路径。");
  }

  return actions.slice(0, 5);
}

function buildSourceNotes(paths: PathAssessment[]) {
  const notes = [
    "默认输出是“分析草稿/律师复核底稿”，不能替代正式法律意见。",
    "主路径先看收购管理办法与重组办法，再按专题叠加反垄断、外资、数据、劳动和税务规则。",
  ];

  if (paths.some((path) => path.id === "major-restructuring")) {
    notes.push("重组判断依赖资产指标和是否发行股份，不宜仅凭协议标题下结论。");
  }

  if (paths.some((path) => path.id === "restructuring-listing-risk")) {
    notes.push("一旦出现借壳/吸收合并/分步交易线索，默认按高风险升级路径处理。");
  }

  if (paths.some((path) => path.id === "data-compliance")) {
    notes.push("数据问题通常不止是协议条款问题，还要补系统整合、权限分配和个人信息处理基础。");
  }

  return notes.slice(0, 4);
}

function buildNotes(bundle = loadSkillBundle()) {
  return [
    `skill：${bundle.overview.name}`,
    `核验日：${bundle.overview.verificationDate}`,
    `必守边界：${bundle.overview.nonNegotiables[0] || "输出仅供分析草稿使用。"}`,
  ];
}

function buildReplySection(title: string, body: string) {
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    return title;
  }

  return `${title}\n\n${trimmedBody}`;
}

function joinReplySections(...sections: string[]) {
  return sections
    .map((section) => section.trim())
    .filter(Boolean)
    .join("\n\n");
}

function buildNaturalFindingSection(finding: Finding, index: number) {
  const location = finding.chunkRefs[0]?.label || finding.category;
  const lines = [
    `${toChineseIndex(index)}、${finding.title}（${location}）`,
    "",
    `问题：${finding.summary}`,
    `风险：${finding.impact}`,
    `建议：${finding.recommendation}`,
  ];

  if (finding.suggestedRedline) {
    lines.push(`条款修订方向：${finding.suggestedRedline}`);
  }

  return lines.join("\n");
}

export function buildInitialAnalysisReply(analysis: AnalysisDraft) {
  const overall = buildOverallJudgment(analysis.paths, analysis.findings, analysis.pendingFacts);
  const sections: string[] = [buildReplySection("【整体分析意见】", overall)];

  if (analysis.findings.length > 0) {
    sections.push(
      buildReplySection(
        "【重点法律风险】",
        analysis.findings
          .slice(0, 3)
          .map((finding, index) => buildNaturalFindingSection(finding, index))
          .join("\n\n"),
      ),
      buildReplySection(
        "【修改建议】",
        `建议优先处理：${summarizeLeadIssues(analysis.findings, 3) || "核心条款"}。应先调整权利义务、触发条件、责任边界及交割/终止机制，再开展措辞优化。完整条款定位与建议文本见审阅报告。`,
      ),
    );
  }

  if (analysis.pendingFacts.length > 0) {
    sections.push(
      buildReplySection(
        "【待补充事实】",
        analysis.pendingFacts
          .slice(0, 3)
          .map((fact, index) => `${toChineseIndex(index)}、${fact}`)
          .join("\n"),
      ),
    );
  }

  return joinReplySections(...sections);
}

export function runFallbackAnalysis(input: AnalysisInput): AnalysisDraft {
  const bundle = loadSkillBundle();
  const chunks = chunkDocument(input.documentText);
  const paths = assessPaths(input.documentText, input.transactionContext);
  let findings = buildFindings(chunks, paths, bundle);
  const pendingFacts = detectPendingFacts(
    `${input.documentText}\n${input.transactionContext || ""}\n${input.userQuestion || ""}`,
    paths,
  );

  const isContractPath = paths.some(
    (path) => path.id === "contract-review" || path.id === "vc-term-sheet",
  );

  let deliverables;

  const overallSummary = buildOverallJudgment(paths, findings, pendingFacts);

  if (isContractPath) {
    deliverables = buildContractReviewDeliverables({
      chunks,
      paths,
      findings,
      pendingFacts,
      documentText: input.documentText,
      documentName: input.documentName,
      transactionContext: input.transactionContext,
      overallSummary,
    });

    const redlineById = new Map(deliverables.redlines.map((item) => [item.id, item]));
    findings = findings.map((finding) => {
      const redline = redlineById.get(finding.id);
      if (!redline) return finding;
      return {
        ...finding,
        suggestedRedline: redline.suggestedRedline,
        negotiability: redline.negotiability,
      };
    });
  }

  return {
    summary: overallSummary,
    paths,
    findings,
    pendingFacts,
    nextActions: buildNextActions(paths, pendingFacts, findings),
    chunkCount: chunks.length,
    notes: buildNotes(bundle),
    sourceNotes: buildSourceNotes(paths),
    deliverables,
  };
}

export function buildChatReply(params: {
  question: string;
  analysis: AnalysisDraft;
}) {
  const { question, analysis } = params;
  const queryTokens = (question.toLowerCase().match(/[a-z0-9.]+|[\u4e00-\u9fa5]{2,}/g) || []).filter(
    (token) => token.length >= 2,
  );
  const contractPath = analysis.paths.some(
    (path) => path.id === "contract-review" || path.id === "vc-term-sheet",
  );

  if (contractPath && analysis.deliverables?.redlines.length) {
    const scored = analysis.deliverables.redlines
      .map((item) => {
        const haystack = `${item.title} ${item.location} ${item.originalQuote} ${item.issue}`.toLowerCase();
        const score = queryTokens.reduce(
          (sum, token) => sum + (haystack.includes(token) ? token.length : 0),
          0,
        );
        return { item, score };
      })
      .sort((left, right) => right.score - left.score);

    const selected = (scored[0]?.score || 0) > 0
      ? scored.filter((entry) => entry.score > 0).slice(0, 3).map((entry) => entry.item)
      : analysis.deliverables.redlines.slice(0, 3);

    const clauseSections = selected.map((item, index) => {
      const quote = item.originalQuote
        ? `原文摘录：“${item.originalQuote.replace(/\n/g, " ").slice(0, 120)}”。`
        : "原文位置请结合合同正文核对。";
      return [
        `${toChineseIndex(index)}、${item.title}（${item.location}）`,
        "",
        quote,
        `问题：${item.issue}`,
        `修改建议：${item.suggestedRedline}`,
      ].join("\n");
    });

    const sections = [
      buildReplySection("【结论】", "就您本次追问，下列条款建议作为优先谈判与修订事项。"),
      buildReplySection("【条款分析】", clauseSections.join("\n\n")),
    ];

    if (analysis.pendingFacts[0]) {
      sections.push(buildReplySection("【待补充事实】", analysis.pendingFacts[0]));
    }

    return joinReplySections(...sections);
  }

  const related = analysis.findings.filter((finding) => {
    const haystack = `${finding.category} ${finding.title} ${finding.summary}`.toLowerCase();
    return queryTokens.some((token) => haystack.includes(token));
  });

  const selected = related.length > 0 ? related : analysis.findings.slice(0, 2);

  const sections = [
    buildReplySection("【结论】", "结合现有材料，回复如下。"),
    selected.map((finding, index) => buildNaturalFindingSection(finding, index)).join("\n\n"),
  ];

  if (analysis.pendingFacts[0]) {
    sections.push(buildReplySection("【待补充事实】", analysis.pendingFacts[0]));
  }

  return joinReplySections(...sections);
}

function buildListedCompanyMnaApprovalAnswer() {
  return [
    "上市公司并购需要哪些审批程序，不能一概而论，首先还是要看交易结构。实务里至少要先区分：普通现金资产收购或出售、重大资产重组、发行股份购买资产、关联交易、控制权收购，以及是否叠加国资、外资、经营者集中和行业监管等专项程序。",
    "",
    "先说最常见的一层。如果只是普通现金资产收购或出售，通常先看公司章程、董事会权限、股东大会审议标准以及交易所的信息披露规则。达到相应标准的，要履行董事会、股东大会和公告程序；如果不构成重大资产重组，一般不会进入重组审核或注册程序。",
    "",
    "如果交易达到重大资产重组标准，分析方法就完全不同了。这个时候要看《上市公司重大资产重组管理办法》下的资产总额、营业收入、资产净额等指标，也要结合交易性质判断是否落入监管重点。走到这一路径，通常就要同步准备董事会、股东大会、中介机构文件，以及交易所审核和后续注册相关程序。",
    "",
    "只要对价里包含发行股份，就不能只按一般并购去看了，因为这会叠加证券发行监管。实务上通常要同时考虑董事会、股东大会、交易所审核、证监会注册或现行对应程序，还要把发行对象、定价基准日、锁定期、募集配套资金这些问题一起纳入。",
    "",
    "另外一个容易被低估的是关联交易。如果交易对方、标的或者配套安排构成关联关系，还要额外履行关联交易审议和披露程序，包括关联董事回避、关联股东回避表决，以及审计委员会、独立董事等程序。关联交易和重大资产重组是可能叠加的，不能二选一。",
    "",
    "如果并购会导致控制权变更，或者触发 30% 持股、一致行动、表决权委托这些安排，还要并行进入收购管理规则框架，重点看权益变动披露、要约收购、豁免申请、收购报告书和财务顾问核查等要求。",
    "",
    "再往外一层，还要看有没有专项监管。比如涉及国资、外资准入、经营者集中、数据合规，或者金融、医药、军工、能源这些强监管行业，就要继续判断是否需要国资批准或备案、负面清单核验、安全审查、经营者集中申报、行业许可变更等程序。",
    "",
    "所以这类问题，最稳妥的做法不是先背程序清单，而是先把交易结构画清楚，再反推审批路径。至少要把交易类型、对价方式、是否关联交易、是否导致控制权变更、是否发行股份，以及是否触发经营者集中、国资、外资和行业监管这些点列出来，然后再排时间表和交割条件。",
  ].join("\n");
}

function buildDraftingReply(question: string) {
  return [
    "本请求属于起草/改写事项，宜按专项起草流程处理，不宜直接套用审查意见模板。",
    "",
    "如为公告、函件或董事会/股东大会文件，请提供：发布主体、披露场景及拟适用的内部模板（如有）。",
    "",
    "如为合同条款、备忘录、邮件或会议纪要，请说明：委托方立场、保护倾向（偏保护/偏平衡）及须保留的事实表述。",
    "",
    "如对既有文本改写，请一并提供原文、修改目标及不可调整底线，以便出具可直接使用的版本。",
    "",
    `您本次主题为：“${question.trim()}”。请补充用途、对象及行文口径后，即可开始起草。`,
  ].join("\n");
}

function buildGenericLegalQaAnswer(question: string, paths: PathAssessment[]) {
  const leadPath = paths[0];

  return [
    "这个问题通常不能脱离交易结构直接给一个统一答案，先看交易类型，再看监管对象，最后再看有没有叠加专项审批，会更稳。",
    "",
    "第一层是公司内部决策程序。这里主要看公司章程、董事会权限、股东会或股东大会的审议标准，以及是否存在关联董事、关联股东回避的问题。",
    "",
    "第二层是证券监管和信息披露程序。如果主体是上市公司，就要继续判断是否触发临时公告、停复牌安排、权益变动披露、重大资产重组程序，或者发行股份相关的审核注册路径。",
    "",
    "第三层是专项审批或申报程序。经营者集中、外资准入、安全审查、国资监管、数据合规和行业许可这些问题，往往才是真正决定交割条件和时间表的部分。",
    "",
    leadPath
      ? `从你这次提问的关键词看，问题更接近“${leadPath.label}”这条主线，所以更适合先把这一路径的适用门槛、审议主体和披露节点拆开看。`
      : "在没有具体文件和交易结构之前，比较稳妥的做法是先把交易类型、对价方式、交易对方身份和监管对象列成一页交易画像，再继续往下细化。",
    "",
    "如果你愿意，我下一步可以按你的具体交易类型，继续帮你拆成一个更接近实操的分析框架。",
  ].join("\n");
}

function buildReviewRequestWithoutDocumentReply() {
  return [
    "可受理合同审阅请求，但当前消息未包含可审查的文件或条文摘录，暂无法开展实质审查。",
    "",
    "请上传协议全文，或粘贴拟审查条款。收到材料后，将按以下结构回复：整体分析意见、重点法律风险及修改建议；完整条款定位见审阅报告，不在 Word 正文内批注。",
  ].join("\n");
}

export function buildStandaloneReply(params: {
  question: string;
  mode: Exclude<InteractionMode, "document-review">;
}) {
  const normalized = params.question.trim().toLowerCase();

  if (params.mode === "drafting") {
    return buildDraftingReply(params.question);
  }

  if (isExplicitReviewRequest(normalized)) {
    return buildReviewRequestWithoutDocumentReply();
  }

  if (
    /(上市公司|上市平台)/.test(params.question) &&
    /(并购|收购|出售|重大资产重组|发行股份购买资产)/.test(params.question) &&
    /(审批|程序|流程|申报|披露)/.test(params.question)
  ) {
    return buildListedCompanyMnaApprovalAnswer();
  }

  const paths = assessPaths(params.question, undefined).filter((path) => path.id !== "contract-review");

  if (
    normalized.includes("重大资产重组") ||
    normalized.includes("发行股份购买资产") ||
    normalized.includes("控制权") ||
    normalized.includes("经营者集中")
  ) {
    return buildGenericLegalQaAnswer(params.question, paths);
  }

  return buildGenericLegalQaAnswer(params.question, paths);
}
