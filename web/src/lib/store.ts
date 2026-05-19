import type {
  AnalysisRun,
  AppState,
  Message,
  StoredDocument,
  Workspace,
  WorkspaceDetail,
} from "@/lib/types";
import { loadAppState, saveAppState } from "@/lib/state-storage";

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

export async function readState(): Promise<AppState> {
  return loadAppState();
}

export async function writeState(state: AppState) {
  await saveAppState(state);
}

export async function listWorkspaces() {
  return sortByUpdated((await readState()).workspaces);
}

export async function createWorkspace(workspace: Workspace) {
  const state = await readState();
  state.workspaces.unshift(workspace);
  await writeState(state);
  return workspace;
}

export async function updateWorkspace(
  workspaceId: string,
  updater: (workspace: Workspace) => Workspace,
) {
  const state = await readState();
  const index = state.workspaces.findIndex((workspace) => workspace.id === workspaceId);

  if (index < 0) {
    throw new Error("工作区不存在");
  }

  state.workspaces[index] = updater(state.workspaces[index]);
  await writeState(state);
  return state.workspaces[index];
}

export async function createDocument(document: StoredDocument) {
  const state = await readState();
  state.documents.unshift(document);
  await writeState(state);
  return document;
}

export async function getDocument(documentId: string) {
  return (await readState()).documents.find((document) => document.id === documentId);
}

export async function createAnalysisRun(run: AnalysisRun) {
  const state = await readState();
  state.analyses.unshift(run);
  await writeState(state);
  return run;
}

export async function createMessage(message: Message) {
  const state = await readState();
  state.messages.unshift(message);
  await writeState(state);
  return message;
}

export async function getWorkspace(workspaceId: string) {
  return (await readState()).workspaces.find((workspace) => workspace.id === workspaceId);
}

export async function deleteWorkspace(workspaceId: string) {
  const state = await readState();
  const exists = state.workspaces.some((workspace) => workspace.id === workspaceId);

  if (!exists) {
    throw new Error("工作区不存在");
  }

  state.workspaces = state.workspaces.filter((workspace) => workspace.id !== workspaceId);
  state.documents = state.documents.filter((document) => document.workspaceId !== workspaceId);
  state.analyses = state.analyses.filter((analysis) => analysis.workspaceId !== workspaceId);
  state.messages = state.messages.filter((message) => message.workspaceId !== workspaceId);
  await writeState(state);

  return listWorkspaces();
}

export async function getLatestAnalysisForWorkspace(workspaceId: string) {
  return (await readState()).analyses.find((analysis) => analysis.workspaceId === workspaceId);
}

export async function getWorkspaceDetail(workspaceId: string): Promise<WorkspaceDetail | null> {
  const state = await readState();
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
