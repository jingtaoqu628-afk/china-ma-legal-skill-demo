"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  LoaderCircle,
  Menu,
  Paperclip,
  Plus,
  Scale,
  Send,
  Trash2,
  X,
} from "lucide-react";

import { looksLikeDocumentText, selectInteractionMode } from "@/lib/response-mode";
import type {
  AnalysisRun,
  Finding,
  Severity,
  SkillOverview,
  Workspace,
  WorkspaceDetail,
} from "@/lib/types";

type ReviewEvent = {
  id: string;
  label: string;
  detail: string;
  state: "active" | "done" | "error";
};

type LocalMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const SUGGESTIONS = [
  "上市公司并购需要哪些审批程序？",
  "普通资产收购和重大资产重组怎么区分？",
  "签约前最值得优先看的合同条款有哪些？",
];

function findCurrentAnalysis(detail: WorkspaceDetail | null): AnalysisRun | null {
  return detail?.analyses[0] || null;
}

function buildConversationTitle(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return "新对话";
  return normalized.length <= 24 ? normalized : `${normalized.slice(0, 24).trim()}…`;
}

export function LegalWorkbench() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const dragCounterRef = useRef(0);
  const [, startSwitchWorkspace] = useTransition();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [detail, setDetail] = useState<WorkspaceDetail | null>(null);
  const [skillOverview, setSkillOverview] = useState<SkillOverview | null>(null);
  const [localMessages, setLocalMessages] = useState<LocalMessage[]>([]);
  const [composerValue, setComposerValue] = useState("");
  const [documentName, setDocumentName] = useState("合同草稿");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [reviewEvents, setReviewEvents] = useState<ReviewEvent[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const currentAnalysis = findCurrentAnalysis(detail);
  const deliverables = currentAnalysis?.deliverables;
  const riskFindings = currentAnalysis?.findings || [];
  const serverMessages = detail?.messages || [];

  const hasThread =
    localMessages.length > 0 ||
    serverMessages.length > 0 ||
    Boolean(currentAnalysis) ||
    isReviewing ||
    reviewEvents.length > 0;

  const isWelcome = !hasThread;

  const messageCount = localMessages.length + (detail?.messages.length || 0);
  const analysisRunId = currentAnalysis?.id ?? "";
  const reviewEventCount = reviewEvents.length;
  // 依赖项必须始终是固定数量的原始值，不能放对象或条件性展开的数组
  const scrollToken = `${messageCount}|${analysisRunId}|${reviewEventCount}|${isReviewing}`;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [scrollToken]);

  useEffect(() => {
    if (composerRef.current) {
      composerRef.current.style.height = "auto";
      composerRef.current.style.height = `${Math.min(composerRef.current.scrollHeight, 160)}px`;
    }
  }, [composerValue]);

  function resetSession(nextDetail: WorkspaceDetail | null = null) {
    setDetail(nextDetail);
    setLocalMessages([]);
    setComposerValue("");
    setPendingFile(null);
    setError(null);
    setReviewEvents([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function loadWorkspace(workspaceId: string) {
    const response = await fetch(`/api/workspaces/${workspaceId}`);
    const payload = (await response.json()) as {
      detail?: WorkspaceDetail;
      error?: string;
    };
    if (!response.ok || !payload.detail) {
      throw new Error(payload.error || "加载失败");
    }
    setDetail(payload.detail);
    setLocalMessages([]);
    setHistoryOpen(false);
  }

  async function refreshWorkspaceList(selectedWorkspaceId?: string) {
    const response = await fetch("/api/workspaces");
    const payload = (await response.json()) as {
      workspaces?: Workspace[];
      error?: string;
    };
    if (!response.ok || !payload.workspaces) {
      throw new Error(payload.error || "列表加载失败");
    }
    setWorkspaces(payload.workspaces);
    if (selectedWorkspaceId) {
      await loadWorkspace(selectedWorkspaceId);
    }
  }

  async function ensureWorkspace(title = "新对话") {
    if (detail?.workspace.id) return detail;

    const response = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const payload = (await response.json()) as {
      detail?: WorkspaceDetail;
      error?: string;
    };
    if (!response.ok || !payload.detail) {
      throw new Error(payload.error || "创建对话失败");
    }
    setDetail(payload.detail);
    await refreshWorkspaceList(payload.detail.workspace.id);
    return payload.detail;
  }

  async function handleNewChat() {
    if (isReviewing) return;
    resetSession(null);
    setHistoryOpen(false);
  }

  async function handleDeleteWorkspace(workspaceId: string, event?: React.MouseEvent) {
    event?.stopPropagation();
    if (isReviewing) return;

    const response = await fetch(`/api/workspaces/${workspaceId}`, { method: "DELETE" });
    const payload = (await response.json()) as {
      workspaces?: Workspace[];
      error?: string;
    };
    if (!response.ok || !payload.workspaces) {
      throw new Error(payload.error || "删除失败");
    }
    setWorkspaces(payload.workspaces);
    if (detail?.workspace.id === workspaceId) {
      resetSession(null);
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const [skillResponse, workspaceResponse] = await Promise.all([
          fetch("/api/skill"),
          fetch("/api/workspaces"),
        ]);
        const skillPayload = (await skillResponse.json()) as { overview?: SkillOverview };
        const workspacePayload = (await workspaceResponse.json()) as {
          workspaces?: Workspace[];
        };
        setSkillOverview(skillPayload.overview || null);
        setWorkspaces(workspacePayload.workspaces || []);
      } catch (bootstrapError) {
        setError(
          bootstrapError instanceof Error ? bootstrapError.message : "初始化失败",
        );
      }
    })();
  }, []);

  function pushLocalMessage(role: LocalMessage["role"], content: string) {
    setLocalMessages((prev) => [
      ...prev,
      { id: `local-${Date.now()}-${prev.length}`, role, content },
    ]);
  }

  function setEventState(id: string, state: ReviewEvent["state"], eventDetail?: string) {
    setReviewEvents((events) =>
      events.map((event) =>
        event.id === id
          ? { ...event, state, detail: eventDetail || event.detail }
          : event,
      ),
    );
  }

  function pickFile(file: File | null) {
    setPendingFile(file);
    if (file) {
      setDocumentName(file.name.replace(/\.[^.]+$/, "") || "合同材料");
    }
  }

  function onDragEnter(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes("Files")) return;
    dragCounterRef.current += 1;
    setIsDraggingFile(true);
  }

  function onDragOver(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes("Files")) return;
    event.dataTransfer.dropEffect = "copy";
    setIsDraggingFile(true);
  }

  function onDragLeave(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFile(false);
    }
  }

  function onDropFile(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = event.dataTransfer.files?.[0] || null;
    if (file) {
      pickFile(file);
    }
  }

  async function handleStartReview(fileOverride?: File | null, pastedText?: string) {
    if (isReviewing) return;

    const fileToReview = fileOverride ?? pendingFile;
    const textToReview = pastedText?.trim() || composerValue.trim();
    const pastedDocument = !fileToReview && looksLikeDocumentText(textToReview);
    const noteToReview = fileToReview ? textToReview : "";

    if (!fileToReview && !textToReview) {
      setError("请先输入内容或上传合同文件。");
      return;
    }

    setIsReviewing(true);
    setError(null);
    setPendingFile(null);
    setComposerValue("");

    if (fileToReview) {
      pushLocalMessage("user", `请审阅《${fileToReview.name}》并出具法律风险意见。`);
      if (noteToReview) {
        pushLocalMessage("user", noteToReview);
      }
    } else {
      pushLocalMessage(
        "user",
        pastedDocument
          ? `请审阅本人粘贴的合同材料并出具法律风险意见。`
          : textToReview.slice(0, 200) + (textToReview.length > 200 ? "…" : ""),
      );
    }

    setReviewEvents([
      { id: "parse", label: "提取合同文本", detail: "正在读取正文与条款", state: "active" },
      { id: "review", label: "识别法律风险", detail: "扫描红旗条款", state: "active" },
      { id: "draft", label: "生成审阅结果", detail: "汇总报告与修订建议", state: "active" },
    ]);

    try {
      const activeDetail = await ensureWorkspace(
        fileToReview?.name || documentName || "合同审阅",
      );
      let savedDetail: WorkspaceDetail = activeDetail;

      if (fileToReview) {
        const formData = new FormData();
        formData.append("file", fileToReview);
        formData.append("workspaceId", activeDetail.workspace.id);

        const documentResponse = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });
        const documentPayload = (await documentResponse.json()) as {
          detail?: WorkspaceDetail;
          error?: string;
        };
        if (!documentResponse.ok || !documentPayload.detail) {
          throw new Error(documentPayload.error || "文件上传失败");
        }
        savedDetail = documentPayload.detail;
      } else {
        const documentResponse = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: textToReview,
            name: documentName,
            workspaceId: activeDetail.workspace.id,
          }),
        });
        const documentPayload = (await documentResponse.json()) as {
          detail?: WorkspaceDetail;
          error?: string;
        };
        if (!documentResponse.ok || !documentPayload.detail) {
          throw new Error(documentPayload.error || "文本保存失败");
        }
        savedDetail = documentPayload.detail;
      }

      setEventState("parse", "done", "文本提取完成");
      const savedDocument = savedDetail.documents[0];
      if (!savedDocument) throw new Error("未找到文档记录");

      const analysisResponse = await fetch("/api/analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: savedDetail.workspace.id,
          documentId: savedDocument.id,
          transactionContext: noteToReview || undefined,
          requestNote:
            noteToReview ||
            (fileToReview
              ? `请审阅《${savedDocument.name}》并出具法律风险意见。`
              : "请审阅本人粘贴的合同材料并出具法律风险意见。"),
          userQuestion:
            noteToReview ||
            "请按律师审查意见体例回复：整体分析意见、重点法律风险、修改建议；完整条款定位写入审阅报告，不在 Word 正文批注。",
        }),
      });
      const analysisPayload = (await analysisResponse.json()) as {
        detail?: WorkspaceDetail;
        error?: string;
      };
      if (!analysisResponse.ok || !analysisPayload.detail) {
        throw new Error(analysisPayload.error || "分析失败");
      }

      setDetail(analysisPayload.detail);
      setLocalMessages([]);
      setEventState("review", "done");
      setEventState("draft", "done", "审阅完成");
      setReviewEvents([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await refreshWorkspaceList(analysisPayload.detail.workspace.id);
    } catch (reviewError) {
      const message = reviewError instanceof Error ? reviewError.message : "审阅失败";
      setError(message);
      setReviewEvents((events) =>
        events.map((event) =>
          event.state === "active" ? { ...event, state: "error", detail: message } : event,
        ),
      );
    } finally {
      setIsReviewing(false);
    }
  }

  async function handleGeneralConversation(question: string) {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) return;

    pushLocalMessage("user", trimmedQuestion);
    setComposerValue("");
    setPendingFile(null);
    setIsChatting(true);
    setError(null);

    try {
      const activeDetail = await ensureWorkspace(buildConversationTitle(trimmedQuestion));
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeDetail.workspace.id,
          question: trimmedQuestion,
        }),
      });
      const payload = (await response.json()) as {
        detail?: WorkspaceDetail;
        error?: string;
      };
      if (!response.ok || !payload.detail) {
        throw new Error(payload.error || "回复失败");
      }
      setDetail(payload.detail);
      setLocalMessages([]);
      await refreshWorkspaceList(payload.detail.workspace.id);
    } catch (chatError) {
      const message = chatError instanceof Error ? chatError.message : "回复失败";
      setError(message);
    } finally {
      setIsChatting(false);
    }
  }

  async function handleFollowUp(question: string) {
    if (!question.trim()) return;

    pushLocalMessage("user", question.trim());
    setComposerValue("");
    setPendingFile(null);
    setIsChatting(true);
    setError(null);

    try {
      const activeDetail = await ensureWorkspace(buildConversationTitle(question));
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: activeDetail.workspace.id,
          question: question.trim(),
        }),
      });
      const payload = (await response.json()) as {
        detail?: WorkspaceDetail;
        error?: string;
      };
      if (!response.ok || !payload.detail) {
        throw new Error(payload.error || "回复失败");
      }
      setDetail(payload.detail);
      setLocalMessages([]);
      await refreshWorkspaceList(payload.detail.workspace.id);
    } catch (chatError) {
      const message = chatError instanceof Error ? chatError.message : "回复失败";
      setError(message);
    } finally {
      setIsChatting(false);
    }
  }

  async function handleComposerSubmit() {
    const text = composerValue.trim();
    if (!text && !pendingFile) return;
    setError(null);

    if (pendingFile) {
      await handleStartReview(pendingFile, text);
      return;
    }

    if (looksLikeDocumentText(text)) {
      await handleStartReview(null, text);
      return;
    }

    const mode = selectInteractionMode({
      question: text,
      hasUploadedFile: false,
      hasAnalysisContext: Boolean(currentAnalysis),
    });

    if (currentAnalysis && text) {
      await handleFollowUp(text);
      return;
    }

    if (mode !== "document-review") {
      await handleGeneralConversation(text);
      return;
    }

    await handleGeneralConversation(text);
  }

  function handleComposerKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleComposerSubmit();
    }
  }

  const isBusy = isReviewing || isChatting;

  return (
    <main
      className="relative flex h-[100dvh] flex-col bg-[#f7f7f8] text-[#0d0d0d]"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDropFile}
    >
      {/* 顶栏：有对话后才明显 */}
      <header
        className={`z-20 flex h-12 shrink-0 items-center justify-between px-3 transition ${
          isWelcome ? "absolute inset-x-0 top-0 bg-transparent" : "border-b border-black/5 bg-[#f7f7f8]/90 backdrop-blur"
        }`}
      >
        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#666] hover:bg-black/5"
          onClick={() => setHistoryOpen(true)}
          aria-label="历史对话"
        >
          <Menu className="h-5 w-5" />
        </button>

        {!isWelcome ? (
          <p className="max-w-[50%] truncate text-sm font-medium text-[#333]">
            {detail?.workspace.title || "合同审阅"}
          </p>
        ) : (
          <span />
        )}

        <button
          type="button"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#666] hover:bg-black/5"
          onClick={() => void handleNewChat()}
          disabled={isBusy}
          aria-label="新对话"
        >
          <Plus className="h-5 w-5" />
        </button>
      </header>

      {/* 主区域 */}
      <div className={`flex min-h-0 flex-1 flex-col ${isWelcome ? "pt-12" : ""}`}>
        {isWelcome ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 pb-36">
            <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0d0d0d] text-white">
              <Scale className="h-7 w-7" />
            </div>
            <h1 className="text-center text-2xl font-semibold tracking-tight text-[#0d0d0d] sm:text-3xl">
              并购与合同法律审阅
            </h1>
            <p className="mt-2 text-center text-sm text-[#666]">
              上传合同获取审阅报告，或就并购合规事项提出咨询
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="rounded-full border border-black/8 bg-white px-4 py-2 text-sm text-[#333] shadow-sm transition hover:bg-[#fafafa]"
                  onClick={() => void handleGeneralConversation(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
              {localMessages.map((message) => (
                <ChatBubble key={message.id} role={message.role} content={message.content} />
              ))}

              {serverMessages.map((message) => (
                <ChatBubble
                  key={message.id}
                  role={message.role === "user" ? "user" : "assistant"}
                  content={message.content}
                />
              ))}

              {isReviewing && reviewEvents.length > 0 ? (
                <div className="flex gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-black/5">
                    <p className="text-sm font-medium text-[#333]">正在审阅</p>
                    <ul className="mt-2 space-y-2">
                      {reviewEvents.map((event) => (
                        <li key={event.id} className="flex items-start gap-2 text-sm text-[#666]">
                          {event.state === "done" ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          ) : event.state === "error" ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                          ) : (
                            <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#666]" />
                          )}
                          <span>
                            <span className="text-[#333]">{event.label}</span>
                            {event.detail ? ` — ${event.detail}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}

              {currentAnalysis && riskFindings.length > 0 ? (
                <ReviewRiskSummary
                  summary={currentAnalysis.summary}
                  findings={riskFindings}
                />
              ) : null}

              {deliverables && detail?.workspace.id ? (
                <ReviewExports workspaceId={detail.workspace.id} />
              ) : null}

              <div ref={chatEndRef} />
            </div>
          </div>
        )}
      </div>

      {/* 输入框 */}
      <div
        className={`shrink-0 px-4 ${isWelcome ? "absolute inset-x-0 bottom-6" : "border-t border-black/5 bg-[#f7f7f8] pb-4 pt-3"}`}
      >
        <div className="mx-auto w-full max-w-3xl">
          {error ? (
            <p className="mb-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          ) : null}

          {pendingFile ? (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-black/5">
              <span className="truncate text-[#333]">{pendingFile.name}</span>
              <button
                type="button"
                className="text-[#666] hover:text-[#0d0d0d]"
                onClick={() => setPendingFile(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          <div className="flex items-end gap-2 rounded-3xl bg-white px-3 py-2 shadow-[0_2px_12px_rgba(0,0,0,0.08)] ring-1 ring-black/8">
            <input
              ref={fileInputRef}
              className="hidden"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={(event) => pickFile(event.target.files?.[0] || null)}
            />
            <button
              type="button"
              className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#666] hover:bg-black/5"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              aria-label="上传文件"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <textarea
              ref={composerRef}
              rows={1}
              value={composerValue}
              disabled={isBusy}
              onChange={(event) => setComposerValue(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder={
                currentAnalysis
                  ? "就审阅结论继续追问…"
                  : "输入法律问题，或上传/粘贴合同材料"
              }
              className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 text-[#0d0d0d] outline-none placeholder:text-[#999]"
            />

            <button
              type="button"
              disabled={isBusy || (!composerValue.trim() && !pendingFile)}
              onClick={() => void handleComposerSubmit()}
              className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] text-white transition hover:bg-[#333] disabled:cursor-not-allowed disabled:bg-[#ccc]"
              aria-label="发送"
            >
              {isBusy ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>

          <p className="mt-2 text-center text-xs text-[#999]">
            支持上传、拖拽文件和纯文字提问 · 输出为分析草稿，不构成正式法律意见
            {skillOverview ? ` · ${skillOverview.name}` : ""}
          </p>
        </div>
      </div>

      {isDraggingFile ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0d0d0d]/8 p-6">
          <div className="w-full max-w-xl rounded-3xl border-2 border-dashed border-[#0d0d0d]/25 bg-white/95 px-6 py-10 text-center shadow-2xl backdrop-blur">
            <p className="text-lg font-semibold text-[#0d0d0d]">拖拽文件到这里</p>
            <p className="mt-2 text-sm text-[#666]">支持 PDF、DOCX、TXT、Markdown。放下后你还可以补一句审阅指令再发送。</p>
          </div>
        </div>
      ) : null}

      {/* 历史侧栏 */}
      {historyOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/30"
          aria-label="关闭"
          onClick={() => setHistoryOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(300px,85vw)] flex-col bg-white shadow-xl transition-transform duration-200 ${
          historyOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-black/5 px-4">
          <span className="text-sm font-semibold">历史对话</span>
          <button
            type="button"
            className="text-[#666] hover:text-[#0d0d0d]"
            onClick={() => setHistoryOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-black/5 p-3">
          <button
            type="button"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-black/8 py-2.5 text-sm font-medium hover:bg-[#fafafa]"
            onClick={() => void handleNewChat()}
          >
            <Plus className="h-4 w-4" />
            新对话
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {workspaces.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[#999]">暂无历史记录</p>
          ) : (
            workspaces.map((workspace) => (
              <div
                key={workspace.id}
                className={`group mb-1 flex w-full items-start gap-1 rounded-lg transition hover:bg-[#f5f5f5] ${
                  detail?.workspace.id === workspace.id ? "bg-[#f0f0f0]" : ""
                }`}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left text-sm"
                  onClick={() =>
                    startSwitchWorkspace(() => {
                      void loadWorkspace(workspace.id).catch((err) =>
                        setError(err instanceof Error ? err.message : "加载失败"),
                      );
                    })
                  }
                >
                  <span className="line-clamp-2 font-medium text-[#333]">{workspace.title}</span>
                </button>
                <button
                  type="button"
                  className="my-1.5 shrink-0 rounded p-1.5 text-[#999] opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                  aria-label={`删除 ${workspace.title}`}
                  onClick={() => void handleDeleteWorkspace(workspace.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </main>
  );
}

function ChatBubble({
  role,
  content,
}: {
  role: "user" | "assistant";
  content: string;
}) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-[#0d0d0d] px-4 py-2.5 text-[15px] leading-7 text-white">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
        <Bot className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 whitespace-pre-wrap rounded-2xl bg-white px-4 py-3 text-[15px] leading-7 text-[#333] shadow-sm ring-1 ring-black/5">
        {content}
      </div>
    </div>
  );
}

function severityLabel(severity: Severity) {
  if (severity === "high") return "关键";
  if (severity === "medium") return "重要";
  return "一般";
}

function severityStyles(severity: Severity) {
  if (severity === "high") {
    return "border-red-200 bg-red-50 text-red-900";
  }
  if (severity === "medium") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }
  return "border-slate-200 bg-slate-50 text-slate-800";
}

function ReviewRiskSummary({
  summary,
  findings,
}: {
  summary: string;
  findings: Finding[];
}) {
  const ordered = [
    ...findings.filter((f) => f.severity === "high"),
    ...findings.filter((f) => f.severity === "medium"),
    ...findings.filter((f) => f.severity === "low"),
  ].slice(0, 6);

  return (
    <div className="rounded-2xl border border-black/8 bg-white p-4 shadow-sm ring-1 ring-black/5">
      <p className="text-sm font-semibold text-[#0d0d0d]">重点法律风险</p>
      <p className="mt-2 text-sm leading-6 text-[#444]">{summary}</p>
      <ul className="mt-4 space-y-3">
        {ordered.map((finding) => {
          const location = finding.chunkRefs[0]?.label || finding.category;
          return (
            <li
              key={finding.id}
              className={`rounded-xl border px-3 py-3 ${severityStyles(finding.severity)}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-medium">
                  {severityLabel(finding.severity)}
                </span>
                <span className="text-sm font-medium">{finding.title}</span>
                <span className="text-xs opacity-80">{location}</span>
              </div>
              <p className="mt-2 text-sm leading-6">{finding.summary}</p>
              <p className="mt-1 text-xs leading-5 opacity-90">
                修改建议：{finding.suggestedRedline || finding.recommendation}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReviewExports({ workspaceId }: { workspaceId: string }) {
  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
        <Bot className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 rounded-2xl bg-white px-4 py-3 text-sm text-[#555] shadow-sm ring-1 ring-black/5">
        <p>可下载审阅报告（含条款定位与修改建议）。本系统不在 Word 正文内批注。</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href={`/api/reports?workspaceId=${workspaceId}&type=report&format=docx`}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/8 px-3 py-1.5 text-xs text-[#555] hover:bg-[#fafafa]"
          >
            <Download className="h-3.5 w-3.5" />
            Word 审阅报告
          </a>
          <a
            href={`/api/reports?workspaceId=${workspaceId}&type=report`}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/8 px-3 py-1.5 text-xs text-[#555] hover:bg-[#fafafa]"
          >
            <Download className="h-3.5 w-3.5" />
            Markdown 审阅报告
          </a>
        </div>
      </div>
    </div>
  );
}
