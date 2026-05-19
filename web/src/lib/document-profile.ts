/**
 * Document profile detection — aligned with contract-review skill guardrails:
 * jurisdiction matters per party; do not blanket-apply one jurisdiction.
 */

export type DocumentProfile =
  | "china-investment-agreement"
  | "vc-term-sheet"
  | "generic-contract";

const exclusionHongKongPattern =
  /(不包括|不含|不包含|except|excluding|for the purposes of|为本协议之目的|就本协议而言)[^。\n]{0,30}(香港|澳门|台湾|Hong Kong)/i;

const strongVcPattern =
  /term sheet|series seed|preferred share|preferred shares|pre-money|post-money|fully diluted cap table|anti-dilution/i;

const chinaMaPattern =
  /(投资协议|股权转让|股份转让|统一社会信用代码|依据中国法律|标的公司|股份有限公司.*受让|大恒|重大资产重组)/i;

export function detectDocumentProfile(text: string): DocumentProfile {
  // 中国法并购/投资协议优先于 VC 关键词（避免「投资」「估值」「清算优先权」误触发 Term Sheet 模板）
  if (chinaMaPattern.test(text)) {
    return "china-investment-agreement";
  }

  if (strongVcPattern.test(text)) {
    return "vc-term-sheet";
  }

  return "generic-contract";
}

/** 「香港」仅出现在排除性定义/适用法律排除中，不是香港主体交易 */
export function isOnlyExclusionaryHongKongMention(text: string): boolean {
  const mentions = [...text.matchAll(/香港|Hong Kong/gi)];
  if (mentions.length === 0) return false;

  return mentions.every((match) => {
    const index = match.index ?? 0;
    const window = text.slice(Math.max(0, index - 60), Math.min(text.length, index + 60));
    return exclusionHongKongPattern.test(window) || /(澳门|台湾|Macau|Taiwan)/i.test(window);
  });
}

/** 文本是否涉及真实香港设立主体（非排除性提及） */
export function hasActualHongKongEntity(text: string): boolean {
  if (isOnlyExclusionaryHongKongMention(text)) {
    return false;
  }

  return /(incorporated in Hong Kong|在香港.*(设立|成立|注册)|依据香港法律.*(设立|成立|注册)|private company limited by shares.*Hong Kong|香港.*私人股份有限公司)/i.test(
    text,
  );
}

export function isVcTermSheetDocument(text: string): boolean {
  const profile = detectDocumentProfile(text);
  return profile === "vc-term-sheet";
}

export function isChinaInvestmentAgreement(text: string): boolean {
  return detectDocumentProfile(text) === "china-investment-agreement";
}

/** 提取各方「依据XX法律」表述，用于多法域一致性检查 */
export function extractPartyIncorporationClauses(text: string): Array<{
  snippet: string;
  governingLaw: string;
}> {
  const results: Array<{ snippet: string; governingLaw: string }> = [];
  const pattern =
    /[^。\n]{0,120}(依据|根据)(中国|中华人民共和国|香港|美国|开曼|英属维尔京|BVI|Cayman|Delaware|新加坡)[^。\n]{0,80}(设立|成立|注册|法律)/gi;

  for (const match of text.matchAll(pattern)) {
    results.push({
      snippet: match[0].trim().slice(0, 160),
      governingLaw: match[2],
    });
  }

  return results.slice(0, 12);
}
