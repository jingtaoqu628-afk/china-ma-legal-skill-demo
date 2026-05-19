import type { InteractionMode } from "@/lib/types";

const reviewKeywords = [
  "审查",
  "审核",
  "核验",
  "风险",
  "检查",
  "review",
  "redline",
  "修改意见",
  "帮我看这份",
  "帮我看看这份",
  "看这份文件",
  "检查文件",
];

const reviewFollowUpKeywords = [
  "这份",
  "该协议",
  "这个条款",
  "第",
  "怎么改",
  "改成",
  "红线",
  "红旗",
  "付款",
  "交割",
  "违约",
  "终止",
  "续期",
  "责任限制",
  "争议解决",
  "附件",
];

const draftingKeywords = [
  "起草",
  "拟一份",
  "写一份",
  "写个",
  "改写",
  "重写",
  "润色",
  "memo",
  "备忘录",
  "会议纪要",
  "邮件",
  "公告",
  "条款",
];

function includesKeyword(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.includes(keyword.toLowerCase()));
}

export function isExplicitReviewRequest(text: string) {
  return includesKeyword(text.trim().toLowerCase(), reviewKeywords);
}

export function looksLikeDocumentText(text: string) {
  const normalized = text.trim();

  if (!normalized) {
    return false;
  }

  const lineCount = normalized.split("\n").filter((line) => line.trim().length > 0).length;
  const documentSignals = [
    /^(甲方|乙方|丙方|丁方)[:：]/m,
    /^(第一条|第二条|第三条|第四条|第五条)/m,
    /^(Article|Section|Clause)\s+\d+/im,
    /(鉴于|本协议|本合同|双方同意|特此约定|争议解决|违约责任)/,
    /(party a|party b|governing law|confidentiality|termination|liability)/i,
  ];

  if (normalized.length >= 1200) {
    return true;
  }

  if (lineCount >= 8 && documentSignals.some((pattern) => pattern.test(normalized))) {
    return true;
  }

  return documentSignals.some((pattern) => pattern.test(normalized)) && normalized.length >= 300;
}

export function selectInteractionMode(params: {
  question: string;
  hasUploadedFile: boolean;
  hasAnalysisContext?: boolean;
}): InteractionMode {
  const normalized = params.question.trim().toLowerCase();

  if (params.hasUploadedFile) {
    return "document-review";
  }

  if (includesKeyword(normalized, draftingKeywords)) {
    return "drafting";
  }

  if (
    params.hasAnalysisContext &&
    (includesKeyword(normalized, reviewFollowUpKeywords) ||
      (normalized.length <= 30 &&
        !/(上市公司|审批|程序|流程|经营者集中|重大资产重组|反垄断|外资|安全审查)/.test(
          normalized,
        )))
  ) {
    return "document-review";
  }

  if (includesKeyword(normalized, reviewKeywords)) {
    return "document-review";
  }

  return "legal-qa";
}
