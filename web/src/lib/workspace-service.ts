import { randomUUID } from "node:crypto";

import { buildInitialAnalysisReply } from "@/lib/analysis";
import type {
  AnalysisDraft,
  AnalysisRun,
  DocumentFileType,
  DocumentSourceType,
  MessageRole,
  StoredDocument,
  Workspace,
  WorkspaceDetail,
  WorkspaceStatus,
} from "@/lib/types";
import { getWorkspaceDetail, readState, writeState } from "@/lib/store";

function nowIso() {
  return new Date().toISOString();
}

function laterIso(baseIso: string, offsetMs = 1) {
  return new Date(Date.parse(baseIso) + offsetMs).toISOString();
}

function clip(text: string, maxLength = 140) {
  const normalized = text.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength).trim()}...`;
}

function deriveWorkspaceTitle(name: string, text: string) {
  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);

  if (firstLine && firstLine.length <= 36) {
    return firstLine;
  }

  return name.replace(/\.[^.]+$/, "") || "未命名并购项目";
}

function resolveWorkspaceStatus(analysis: AnalysisDraft): WorkspaceStatus {
  if (analysis.pendingFacts.length >= 3) {
    return "needs-facts";
  }

  if (analysis.findings.length > 0) {
    return "ready";
  }

  return "draft";
}

function buildInitialAssistantReply(analysis: AnalysisDraft) {
  return buildInitialAnalysisReply(analysis);
}

export async function createWorkspaceDocument(params: {
  text: string;
  name: string;
  fileType: DocumentFileType;
  sourceType: DocumentSourceType;
  workspaceId?: string;
}): Promise<WorkspaceDetail> {
  const state = await readState();
  const timestamp = nowIso();
  const workspace =
    state.workspaces.find((item) => item.id === params.workspaceId) ||
    ({
      id: randomUUID(),
      title: deriveWorkspaceTitle(params.name, params.text),
      status: "draft",
      createdAt: timestamp,
      updatedAt: timestamp,
      summary: "已保存材料，待开始审阅。",
    } satisfies Workspace);

  if (!state.workspaces.some((item) => item.id === workspace.id)) {
    state.workspaces.unshift(workspace);
  }

  const document = {
    id: randomUUID(),
    workspaceId: workspace.id,
    name: params.name,
    sourceType: params.sourceType,
    fileType: params.fileType,
    extractedText: params.text,
    summary: clip(params.text),
    chunkCount: params.text ? params.text.split(/\n\s*\n/).filter(Boolean).length : 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  } satisfies StoredDocument;

  state.documents.unshift(document);

  const workspaceIndex = state.workspaces.findIndex((item) => item.id === workspace.id);
  state.workspaces[workspaceIndex] = {
    ...state.workspaces[workspaceIndex],
    title: state.workspaces[workspaceIndex].title || deriveWorkspaceTitle(params.name, params.text),
    lastDocumentId: document.id,
    updatedAt: timestamp,
    summary: "已保存材料，待开始审阅。",
  };

  await writeState(state);

  return (await getWorkspaceDetail(workspace.id))!;
}

export async function createEmptyWorkspace(title = "新建合同审阅"): Promise<WorkspaceDetail> {
  const state = await readState();
  const timestamp = nowIso();
  const workspace = {
    id: randomUUID(),
    title,
    status: "draft",
    createdAt: timestamp,
    updatedAt: timestamp,
    summary: "等待上传或粘贴合同材料。",
  } satisfies Workspace;

  state.workspaces.unshift(workspace);
  await writeState(state);

  return (await getWorkspaceDetail(workspace.id))!;
}

export async function saveWorkspaceAnalysis(params: {
  workspaceId: string;
  documentId: string;
  analysis: AnalysisDraft;
  requestNote?: string;
}): Promise<WorkspaceDetail> {
  const state = await readState();
  const workspaceIndex = state.workspaces.findIndex((item) => item.id === params.workspaceId);

  if (workspaceIndex < 0) {
    throw new Error("工作区不存在");
  }

  const document = state.documents.find((item) => item.id === params.documentId);

  if (!document) {
    throw new Error("文档不存在");
  }

  const userMessageAt = nowIso();
  const assistantMessageAt = laterIso(userMessageAt);
  const analysisRun = {
    id: randomUUID(),
    workspaceId: params.workspaceId,
    documentId: params.documentId,
    createdAt: userMessageAt,
    ...params.analysis,
  } satisfies AnalysisRun;

  state.analyses.unshift(analysisRun);

  const initialUserMessage =
    params.requestNote?.trim() || `请审阅《${document.name}》并出具法律风险意见。`;

  if (initialUserMessage) {
    state.messages.unshift({
      id: randomUUID(),
      workspaceId: params.workspaceId,
      role: "user",
      content: initialUserMessage,
      createdAt: userMessageAt,
      documentId: params.documentId,
      analysisRunId: analysisRun.id,
    });
  }

  state.messages.unshift({
    id: randomUUID(),
    workspaceId: params.workspaceId,
    role: "assistant",
    content: buildInitialAssistantReply(params.analysis),
    createdAt: assistantMessageAt,
    documentId: params.documentId,
    analysisRunId: analysisRun.id,
  });

  state.workspaces[workspaceIndex] = {
    ...state.workspaces[workspaceIndex],
    status: resolveWorkspaceStatus(params.analysis),
    lastDocumentId: params.documentId,
    lastAnalysisRunId: analysisRun.id,
    summary: params.analysis.summary,
    updatedAt: assistantMessageAt,
  };

  await writeState(state);

  return (await getWorkspaceDetail(params.workspaceId))!;
}

export async function appendWorkspaceMessage(params: {
  workspaceId: string;
  question: string;
  answer: string;
  documentId?: string;
  analysisRunId?: string;
}): Promise<WorkspaceDetail> {
  const state = await readState();
  const workspaceIndex = state.workspaces.findIndex((item) => item.id === params.workspaceId);

  if (workspaceIndex < 0) {
    throw new Error("工作区不存在");
  }

  const userMessageAt = nowIso();
  const assistantMessageAt = laterIso(userMessageAt);
  const createMessage = (role: MessageRole, content: string, createdAt: string) => ({
    id: randomUUID(),
    workspaceId: params.workspaceId,
    role,
    content,
    createdAt,
    documentId: params.documentId,
    analysisRunId: params.analysisRunId,
  });

  state.messages.unshift(createMessage("assistant", params.answer, assistantMessageAt));
  state.messages.unshift(createMessage("user", params.question, userMessageAt));

  state.workspaces[workspaceIndex] = {
    ...state.workspaces[workspaceIndex],
    updatedAt: assistantMessageAt,
  };

  await writeState(state);

  return (await getWorkspaceDetail(params.workspaceId))!;
}
