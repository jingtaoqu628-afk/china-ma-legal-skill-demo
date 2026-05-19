import { Buffer } from "node:buffer";
import JSZip from "jszip";
import mammoth from "mammoth";

import type { DocumentFileType } from "@/lib/types";

export interface ParsedDocumentInput {
  name: string;
  fileType: DocumentFileType;
  text: string;
}

type PdfJsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

type PdfTextItem = {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
};

let pdfJsPromise: Promise<PdfJsModule> | null = null;

function normalizeText(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function decodeXmlEntities(text: string) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function textFromWordXml(xml: string) {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\s*\/>/g, "\t")
      .replace(/<w:br\s*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const [pdfjs, pdfWorker] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
      ]);

      const globalScope = globalThis as typeof globalThis & {
        pdfjsWorker?: {
          WorkerMessageHandler?: unknown;
        };
      };

      if (!globalScope.pdfjsWorker?.WorkerMessageHandler) {
        globalScope.pdfjsWorker = {
          WorkerMessageHandler: pdfWorker.WorkerMessageHandler,
        };
      }

      return pdfjs;
    })();
  }

  return pdfJsPromise;
}

function textFromPdfItems(items: PdfTextItem[]) {
  const chunks: string[] = [];
  let lastY: number | null = null;

  for (const item of items) {
    const value = item.str?.trim();

    if (!value) {
      continue;
    }

    const y = typeof item.transform?.[5] === "number" ? item.transform[5] : null;

    if (
      chunks.length > 0 &&
      y !== null &&
      lastY !== null &&
      Math.abs(y - lastY) > 2
    ) {
      chunks.push("\n");
    } else if (chunks.length > 0 && !chunks.at(-1)?.endsWith("\n")) {
      chunks.push(" ");
    }

    chunks.push(value);
    lastY = y;

    if (item.hasEOL) {
      chunks.push("\n");
      lastY = null;
    }
  }

  return chunks
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfText(buffer: Buffer) {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
  });

  try {
    const pdfDocument = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
      const page = await pdfDocument.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const pageText = textFromPdfItems(textContent.items as PdfTextItem[]);

      if (pageText) {
        pages.push(pageText);
      }
    }

    return pages.join("\n\n");
  } finally {
    await loadingTask.destroy();
  }
}

async function extractDocxReviewLayer(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const documentXml = await zip.file("word/document.xml")?.async("text");
  const commentsXml = await zip.file("word/comments.xml")?.async("text");

  const signals: string[] = [];

  if (documentXml) {
    const insertions = documentXml.match(/<w:ins\b/g)?.length || 0;
    const deletions = documentXml.match(/<w:del\b/g)?.length || 0;
    const commentRefs = documentXml.match(/<w:commentReference\b/g)?.length || 0;

    if (insertions || deletions || commentRefs) {
      signals.push(
        [
          "## Word 批阅层",
          `- 插入修订：${insertions}`,
          `- 删除修订：${deletions}`,
          `- 批注引用：${commentRefs}`,
        ].join("\n"),
      );
    }
  }

  if (commentsXml) {
    const comments = [...commentsXml.matchAll(/<w:comment\b([^>]*)>([\s\S]*?)<\/w:comment>/g)]
      .map((match, index) => {
        const author = /w:author="([^"]*)"/.exec(match[1])?.[1] || "Reviewer";
        const commentText = textFromWordXml(match[2]);

        if (!commentText) {
          return "";
        }

        return `批注 ${index + 1}（${author}）：${commentText}`;
      })
      .filter(Boolean);

    if (comments.length > 0) {
      signals.push(["## Word 批注", ...comments].join("\n"));
    }
  }

  return signals.join("\n\n");
}

function inferFileType(filename: string): DocumentFileType {
  const lower = filename.toLowerCase();

  if (lower.endsWith(".pdf")) {
    return "pdf";
  }

  if (lower.endsWith(".docx")) {
    return "docx";
  }

  if (lower.endsWith(".txt")) {
    return "txt";
  }

  if (lower.endsWith(".md")) {
    return "markdown";
  }

  return "unknown";
}

export async function parseUploadedFile(file: File): Promise<ParsedDocumentInput> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const fileType = inferFileType(file.name);

  let text = "";

  if (fileType === "pdf") {
    text = await extractPdfText(buffer);
  } else if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    const reviewLayer = await extractDocxReviewLayer(buffer);
    text = [result.value, reviewLayer].filter(Boolean).join("\n\n");
  } else {
    text = buffer.toString("utf8");
  }

  return {
    name: file.name,
    fileType,
    text: normalizeText(text),
  };
}

export function parsePastedText(
  text: string,
  name?: string,
): ParsedDocumentInput {
  return {
    name: name?.trim() || "粘贴文本材料",
    fileType: "text",
    text: normalizeText(text),
  };
}
