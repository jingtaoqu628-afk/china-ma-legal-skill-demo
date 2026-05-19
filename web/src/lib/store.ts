import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import type {
  AnalysisRun,
  AppState,
  Message,
  StoredDocument,
  Workspace,
  WorkspaceDetail,
} from "@/lib/types";

function getDataDir() {
  if (process.env.MA_LEGAL_DATA_DIR) {
    return process.env.MA_LEGAL_DATA_DIR;
  }

  // Vercel serverless: project dir is read-only; /tmp is writable per instance.
  if (process.env.VERCEL) {
    return resolve("/tmp", "china-ma-legal");
  }

  return resolve(process.cwd(), ".data");
}

const dataDir = getDataDir();
const statePath = resolve(dataDir, "state.json");

const emptyState: AppState = {
  workspaces: [],
  documents: [],
  analyses: [],
  messages: [],
};

function ensureStateFile() {
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }

  if (!existsSync(statePath)) {
    writeFileSync(statePath, JSON.stringify(emptyState, null, 2));
  }
}

function sortByUpdated<T extends { updatedAt?: string; createdAt?: string }>(items: T[]) {
  return [...items].sort((left, right) => {
    const leftValue = left.updatedAt || left.createdAt || "";
    const rightValue = right.updatedAt || right.createdAt || "";
    return rightValue.localeCompare(leftValue);
  });
}

const messageRoleOrder: Record<Message["role"], number> = {
  user: 0,
  assistant: 1,
  system: 2,
};

/** 对话区按时间正序展示；同时间戳时固定 user 在 assistant 之前。 */
export function sortMessagesChronologically(messages: Message[]) {
  return [...messages].sort((left, right) => {
    const byTime = left.createdAt.localeCompare(right.createdAt);
    if (byTime !== 0) return byTime;
    const byRole = messageRoleOrder[left.role] - messageRoleOrder[right.role];
    if (byRole !== 0) return byRole;
    return left.id.localeCompare(right.id);
  });
}

export function readState(): AppState {
  ensureStateFile();
  const raw = readFileSync(statePath, "utf8");

  try {
    return JSON.parse(raw) as AppState;
  } catch {
    writeFileSync(statePath, JSON.stringify(emptyState, null, 2));
    return emptyState;
  }
}

export function writeState(state: AppState) {
  ensureStateFile();
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

export function listWorkspaces() {
  return sortByUpdated(readState().workspaces);
}

export function createWorkspace(workspace: Workspace) {
  const state = readState();
  state.workspaces.unshift(workspace);
  writeState(state);
  return workspace;
}

export function updateWorkspace(workspaceId: string, updater: (workspace: Workspace) => Workspace) {
  const state = readState();
  const index = state.workspaces.findIndex((workspace) => workspace.id === workspaceId);

  if (index < 0) {
    throw new Error("工作区不存在");
  }

  state.workspaces[index] = updater(state.workspaces[index]);
  writeState(state);
  return state.workspaces[index];
}

export function createDocument(document: StoredDocument) {
  const state = readState();
  state.documents.unshift(document);
  writeState(state);
  return document;
}

export function getDocument(documentId: string) {
  return readState().documents.find((document) => document.id === documentId);
}

export function createAnalysisRun(run: AnalysisRun) {
  const state = readState();
  state.analyses.unshift(run);
  writeState(state);
  return run;
}

export function createMessage(message: Message) {
  const state = readState();
  state.messages.unshift(message);
  writeState(state);
  return message;
}

export function getWorkspace(workspaceId: string) {
  return readState().workspaces.find((workspace) => workspace.id === workspaceId);
}

export function deleteWorkspace(workspaceId: string) {
  const state = readState();
  const exists = state.workspaces.some((workspace) => workspace.id === workspaceId);

  if (!exists) {
    throw new Error("工作区不存在");
  }

  state.workspaces = state.workspaces.filter((workspace) => workspace.id !== workspaceId);
  state.documents = state.documents.filter((document) => document.workspaceId !== workspaceId);
  state.analyses = state.analyses.filter((analysis) => analysis.workspaceId !== workspaceId);
  state.messages = state.messages.filter((message) => message.workspaceId !== workspaceId);
  writeState(state);

  return listWorkspaces();
}

export function getLatestAnalysisForWorkspace(workspaceId: string) {
  return readState().analyses.find((analysis) => analysis.workspaceId === workspaceId);
}

export function getWorkspaceDetail(workspaceId: string): WorkspaceDetail | null {
  const state = readState();
  const workspace = state.workspaces.find((item) => item.id === workspaceId);

  if (!workspace) {
    return null;
  }

  return {
    workspace,
    documents: sortByUpdated(
      state.documents.filter((document) => document.workspaceId === workspaceId),
    ),
    analyses: sortByUpdated(
      state.analyses.filter((analysis) => analysis.workspaceId === workspaceId),
    ),
    messages: sortMessagesChronologically(
      state.messages.filter((message) => message.workspaceId === workspaceId),
    ),
  };
}
