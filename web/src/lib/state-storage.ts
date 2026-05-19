import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { head, put } from "@vercel/blob";

import type { AppState } from "@/lib/types";

const emptyState: AppState = {
  workspaces: [],
  documents: [],
  analyses: [],
  messages: [],
};

const blobPathname = "china-ma-legal/state.json";

function getDataDir() {
  if (process.env.MA_LEGAL_DATA_DIR) {
    return process.env.MA_LEGAL_DATA_DIR;
  }

  if (process.env.VERCEL) {
    return resolve("/tmp", "china-ma-legal");
  }

  return resolve(process.cwd(), ".data");
}

function getStateFilePath() {
  return resolve(getDataDir(), "state.json");
}

function readStateFromFile(): AppState {
  const statePath = getStateFilePath();
  const dataDir = getDataDir();

  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }

  if (!existsSync(statePath)) {
    writeFileSync(statePath, JSON.stringify(emptyState, null, 2));
    return emptyState;
  }

  try {
    return JSON.parse(readFileSync(statePath, "utf8")) as AppState;
  } catch {
    writeFileSync(statePath, JSON.stringify(emptyState, null, 2));
    return emptyState;
  }
}

function writeStateToFile(state: AppState) {
  const statePath = getStateFilePath();
  const dataDir = getDataDir();

  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }

  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

async function readStateFromBlob(): Promise<AppState | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return null;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const metadata = await head(blobPathname, {
        token: process.env.BLOB_READ_WRITE_TOKEN,
      });
      const response = await fetch(metadata.url);

      if (!response.ok) {
        return null;
      }

      return JSON.parse(await response.text()) as AppState;
    } catch {
      if (attempt === 2) {
        return null;
      }

      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  return null;
}

async function writeStateToBlob(state: AppState) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return;
  }

  await put(blobPathname, JSON.stringify(state), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    token: process.env.BLOB_READ_WRITE_TOKEN,
    contentType: "application/json",
  });
}

export async function loadAppState(): Promise<AppState> {
  const blobState = await readStateFromBlob();

  if (blobState) {
    writeStateToFile(blobState);
    return blobState;
  }

  return readStateFromFile();
}

export async function saveAppState(state: AppState) {
  writeStateToFile(state);
  await writeStateToBlob(state);
}
