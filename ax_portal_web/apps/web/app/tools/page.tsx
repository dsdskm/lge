"use client";

import { useState } from "react";
import type { LabTool, ToolSourceType } from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useTools } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-24 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";
const maxUploadBytes = 100 * 1024 * 1024;

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ToolsPage() {
  const { tools, loading, error, refresh } = useTools();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [sourceType, setSourceType] = useState<ToolSourceType>("url");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<LabTool | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("private");

  const resetForm = () => {
    setName("");
    setDescription("");
    setCategory("");
    setVisibility("private");
    setSourceType("url");
    setUrl("");
    setFile(null);
    setEditing(null);
    setFileInputKey((current) => current + 1);
    setActionError("");
  };

  const startEditing = (tool: LabTool) => {
    setEditing(tool);
    setName(tool.name);
    setDescription(tool.description);
    setCategory(tool.category ?? "");
    setSourceType(tool.sourceType);
    setUrl(tool.url ?? "");
    setVisibility(tool.visibility ?? "private");
    setFile(null);
    setFileInputKey((current) => current + 1);
    setActionError("");
  };

  const saveTool = async () => {
    setActionError("");
    if (sourceType === "url" && !url.trim()) {
      setActionError("Tool URL을 입력하세요.");
      return;
    }
    if (
      sourceType === "file" &&
      !file &&
      (!editing || editing.sourceType !== "file")
    ) {
      setActionError("등록할 파일을 선택하세요.");
      return;
    }
    if (file && file.size > maxUploadBytes) {
      setActionError("파일 크기는 100MB 이하여야 합니다.");
      return;
    }

    const body = new FormData();
    body.set("name", name);
    body.set("description", description);
    body.set("category", category);
    body.set("sourceType", sourceType);
    body.set("visibility", visibility);
    if (sourceType === "url") body.set("url", url);
    if (file) body.set("file", file);

    setSaving(true);
    try {
      await apiRequest<LabTool>(
        editing ? `/api/tools/${editing.id}` : "/api/tools",
        {
          method: editing ? "PATCH" : "POST",
          body,
        },
      );
      resetForm();
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "Tool을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteTool = async (tool: LabTool) => {
    if (!window.confirm(`"${tool.name}" Tool을 삭제할까요?`)) return;
    setActionError("");
    try {
      await apiRequest(`/api/tools/${tool.id}`, { method: "DELETE" });
      if (editing?.id === tool.id) resetForm();
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "Tool을 삭제하지 못했습니다.",
      );
    }
  };

  return (
    <>
      {(error || actionError) && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError || error}
        </div>
      )}
      <PageHeading
        title="Tools"
        description="연구소에서 사용하는 도구와 다운로드 자료를 관리합니다."
        action={<Button onClick={() => void refresh()}>새로고침</Button>}
      />
      <div className="grid gap-5">
        <Card className="p-5">
          <h2 className="mb-4 font-bold">{editing ? "Tool 수정" : "Tool 등록"}</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Field label="이름">
              <input
                className={inputClass}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field label="분류 (선택)">
              <input
                className={inputClass}
                maxLength={60}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                placeholder="예: 설계, 분석, 장비"
              />
            </Field>
            <Field label="제공 방식">
              <select
                className={inputClass}
                value={sourceType}
                onChange={(event) => {
                  setSourceType(event.target.value as ToolSourceType);
                  setFile(null);
                  setFileInputKey((current) => current + 1);
                }}
              >
                <option value="url">URL 링크</option>
                <option value="file">파일 다운로드</option>
              </select>
            </Field>
            <Field label="공개 범위">
              <select
                className={inputClass}
                value={visibility}
                onChange={(event) =>
                  setVisibility(event.target.value as "public" | "private")
                }
              >
                <option value="private">비공개 (나만)</option>
                <option value="public">공개 (모든 사용자)</option>
              </select>
            </Field>
            {sourceType === "url" ? (
              <Field label="URL">
                <input
                  className={inputClass}
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://..."
                />
              </Field>
            ) : (
              <Field label={editing?.sourceType === "file" ? "파일 교체 (선택)" : "파일"}>
                <input
                  key={fileInputKey}
                  className="w-full text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-[#f0eefc] file:px-3 file:py-2 file:font-semibold file:text-primary"
                  type="file"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <span className="text-[11px] text-muted">
                  모든 파일 형식, 최대 100MB
                  {editing?.sourceType === "file" && editing.fileName
                    ? ` · 현재 파일: ${editing.fileName}`
                    : ""}
                </span>
              </Field>
            )}
          </div>
          <label className="mt-3 grid gap-1 text-sm">
            <span className="font-semibold">설명 (선택)</span>
            <textarea
              className={textareaClass}
              maxLength={1000}
              value={description}
              placeholder="도구의 용도나 사용 방법을 입력하세요."
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <div className="mt-3 flex gap-2">
            <Button
              tone="primary"
              disabled={saving || !name.trim()}
              onClick={() => void saveTool()}
            >
              {saving ? "저장 중..." : editing ? "수정 저장" : "Tool 등록"}
            </Button>
            {editing && <Button onClick={resetForm}>취소</Button>}
          </div>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <Card className="col-span-full py-12 text-center text-sm text-muted">
              Tool 목록을 불러오는 중...
            </Card>
          ) : tools.length === 0 ? (
            <Card className="col-span-full flex flex-col items-center px-6 py-14 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-[#f0eefc] text-xs font-bold tracking-wide text-primary">
                TOOL
              </div>
              <h2 className="mt-4 text-sm font-bold text-ink">등록된 Tool이 없습니다</h2>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted">
                URL 링크를 등록하거나 파일을 업로드하면 이곳에서 확인하고 사용할 수 있습니다.
              </p>
            </Card>
          ) : (
            tools.map((tool) => (
              <Card key={tool.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
                    {tool.category || (tool.sourceType === "url" ? "URL" : "FILE")}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {tool.visibility === "public" ? "공개" : "비공개"} ·{" "}
                    {tool.sourceType === "url" ? "링크" : "다운로드"}
                  </span>
                </div>
                <h2 className="mt-4 break-words text-sm font-bold">{tool.name}</h2>
                <p className="mt-1 min-h-10 whitespace-pre-wrap break-words text-xs leading-5 text-muted">
                  {tool.description || "설명이 없습니다."}
                </p>
                <p className="mt-2 text-[10px] text-slate-500">
                  작성자 {tool.createdById ?? "시스템"}
                </p>
                {tool.sourceType === "url" && tool.url ? (
                  <a
                    className="mt-3 block truncate text-xs text-primary underline"
                    href={tool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {tool.url}
                  </a>
                ) : (
                  <p className="mt-3 truncate text-xs text-slate-500">
                    {tool.fileName}
                    {tool.fileSize !== null ? ` · ${formatFileSize(tool.fileSize)}` : ""}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {tool.sourceType === "url" ? (
                    <a
                      className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      href={tool.url ?? "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      링크 열기
                    </a>
                  ) : (
                    <a
                      className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      href={`/api/tools/${tool.id}/download`}
                      download={tool.fileName ?? undefined}
                    >
                      파일 다운로드
                    </a>
                  )}
                  <Button onClick={() => startEditing(tool)}>수정</Button>
                  <Button tone="danger" onClick={() => void deleteTool(tool)}>삭제</Button>
                </div>
              </Card>
            ))
          )}
        </div>
      </div>
    </>
  );
}
