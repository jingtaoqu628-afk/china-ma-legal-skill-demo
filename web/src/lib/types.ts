export type DealPathId =
  | "contract-review"
  | "vc-term-sheet"
  | "control-change"
  | "major-restructuring"
  | "restructuring-listing-risk"
  | "anti-monopoly"
  | "foreign-investment"
  | "data-compliance"
  | "labor-tax";

export type Severity = "high" | "medium" | "low";
export type WorkspaceStatus = "draft" | "ready" | "needs-facts";
export type MessageRole = "user" | "assistant" | "system";
export type DocumentSourceType = "upload" | "paste";
export type DocumentFileType = "pdf" | "docx" | "txt" | "text" | "markdown" | "unknown";
export type InteractionMode = "legal-qa" | "document-review" | "drafting";

export interface SkillOverview {
  name: string;
  description: string;
  verificationDate: string;
  sourcePath: string;
  referencePaths: string[];
  nonNegotiables: string[];
  triggerPatterns: string[];
  requiredIntake: string[];
}

export interface ReferenceDocument {
  key: string;
  title: string;
  path: string;
  content: string;
}

export interface SkillBundle {
  overview: SkillOverview;
  skillContent: string;
  references: ReferenceDocument[];
}

export interface AnalysisInput {
  documentText: string;
  userQuestion?: string;
  transactionContext?: string;
  documentName?: string;
}

export interface ClauseChunk {
  id: string;
  label: string;
  text: string;
}

export interface PathAssessment {
  id: DealPathId;
  label: string;
  confidence: number;
  reason: string;
}

export interface Finding {
  id: string;
  title: string;
  category: string;
  severity: Severity;
  summary: string;
  impact: string;
  recommendation: string;
  legalBasis: string[];
  sourceTags: string[];
  chunkRefs: Array<{
    chunkId: string;
    label: string;
    excerpt: string;
  }>;
  suggestedRedline?: string;
  negotiability?: "high" | "medium" | "low" | "none";
}

export type RedlineMarkLevel = "CRITICAL" | "IMPORTANT" | "NOTE";

export interface RedlineItem {
  id: string;
  markLevel: RedlineMarkLevel;
  title: string;
  location: string;
  originalQuote: string;
  issue: string;
  suggestedRedline: string;
  negotiability: "high" | "medium" | "low" | "none";
  impact: string;
  chunkId?: string;
}

export interface ContractReviewDeliverables {
  redlines: RedlineItem[];
  /** @deprecated 不再生成 Word/正文批注标记稿，仅保留字段以兼容历史数据 */
  markedDocument?: string;
  reviewReport: string;
}

export interface AnalysisDraft {
  summary: string;
  paths: PathAssessment[];
  findings: Finding[];
  pendingFacts: string[];
  nextActions: string[];
  chunkCount: number;
  notes: string[];
  sourceNotes: string[];
  deliverables?: ContractReviewDeliverables;
}

export interface Workspace {
  id: string;
  title: string;
  status: WorkspaceStatus;
  createdAt: string;
  updatedAt: string;
  lastDocumentId?: string;
  lastAnalysisRunId?: string;
  summary?: string;
}

export interface StoredDocument {
  id: string;
  workspaceId: string;
  name: string;
  sourceType: DocumentSourceType;
  fileType: DocumentFileType;
  extractedText: string;
  summary: string;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisRun extends AnalysisDraft {
  id: string;
  workspaceId: string;
  documentId: string;
  createdAt: string;
}

export interface Message {
  id: string;
  workspaceId: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  documentId?: string;
  analysisRunId?: string;
}

export interface WorkspaceDetail {
  workspace: Workspace;
  documents: StoredDocument[];
  analyses: AnalysisRun[];
  messages: Message[];
}

export interface AppState {
  workspaces: Workspace[];
  documents: StoredDocument[];
  analyses: AnalysisRun[];
  messages: Message[];
}
