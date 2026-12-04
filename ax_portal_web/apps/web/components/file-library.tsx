"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { DataResource, FileLibraryKind, ToolSourceType } from "@workflow/shared";
import { ResourceComments } from "./resource-comments";
import { Button, Card, Field } from "./ui";
import { PageHeading } from "./page-heading";
import { apiRequest } from "../lib/api";
import { useCreationHeaders, useFileLibrary } from "../lib/hooks";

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

export function FileLibrary({ kind }: { kind: FileLibraryKind }) {
  const router = useRouter();
  const creationHeaders = useCreationHeaders();
  const basePath = kind === "data" ? "/data" : "/tools";
  const endpoint = `/api${basePath}`;
  const label = kind === "data" ? "Data" : "Tool";
  const creating = usePathname() === `${basePath}/new`;
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [tag, setTag] = useState("");
  const [tagText, setTagText] = useState("");
  const { tools, loading, error, refresh } = useFileLibrary(kind, search, tag);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [sourceType, setSourceType] = useState<ToolSourceType>("url");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<DataResource | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("private");

  const resetForm = () => {
    setName("");
    setDescription("");
    setCategory("");
    setTagText("");
    setVisibility("private");
    setSourceType("url");
    setUrl("");
    setFile(null);
    setEditing(null);
    setFileInputKey((current) => current + 1);
    setActionError("");
  };

  const startEditing = (tool: DataResource) => {
    setEditing(tool);
    setName(tool.name);
    setDescription(tool.description);
    setCategory(tool.category ?? "");
    setTagText(tool.tags.join(", "));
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
      setActionError(`${label} URL을 입력하세요.`);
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
    if (kind === "data") body.set("tags", [...new Set(tagText.split(/[,\s#]+/).filter(Boolean).map((value) => value.toLowerCase()))].join(","));
    if (sourceType === "url") body.set("url", url);
    if (file) body.set("file", file);

    setSaving(true);
    try {
      await apiRequest<DataResource>(
        editing ? `${endpoint}/${editing.id}` : endpoint,
        {
          method: editing ? "PATCH" : "POST",
          ...(!editing ? { headers: creationHeaders(JSON.stringify({ name, description, category, sourceType, visibility, url, tagText }), file) } : {}),
          body,
        },
      );
      resetForm();
      await refresh();
      router.push(basePath);
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : `${label}를 저장하지 못했습니다.`,
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteTool = async (tool: DataResource) => {
    if (!window.confirm(`"${tool.name}" ${label}를 삭제할까요? 적립된 클로는 유지됩니다.`)) return;
    setActionError("");
    try {
      await apiRequest(`${endpoint}/${tool.id}`, { method: "DELETE" });
      if (editing?.id === tool.id) resetForm();
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : `${label}를 삭제하지 못했습니다.`,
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
        title={creating ? `${label} 만들기` : editing ? `${label} 수정` : kind === "data" ? "Data" : "Tools"}
        description={kind === "data" ? "CSV·JSON·Excel 등 데이터 파일과 링크를 등록하고 검색·태그·공개 범위로 관리합니다." : "연구소에서 사용하는 도구와 다운로드 자료를 관리합니다."}
        action={creating || editing
          ? <Button disabled={saving} onClick={() => { resetForm(); router.push(basePath); }}>목록으로</Button>
          : <Button tone="primary" onClick={() => router.push(`${basePath}/new`)}>+ {label} 만들기</Button>}
      />
      {creating || editing ? (
        <Card className="p-5">
          <h2 className="mb-4 font-bold">{editing ? `${label} 수정` : `${label} 등록`}</h2>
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
          {kind === "data" && <div className="mt-3"><Field label="태그">
            <input className={inputClass} value={tagText} maxLength={400} placeholder="ai, 로봇, 센서"
              onChange={(event) => setTagText(event.target.value)} />
            <span className="text-xs font-normal text-muted">쉼표로 구분 · 최대 10개, 각 30자 · 한글·영문·숫자·_·-</span>
          </Field></div>}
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
              {saving ? "저장 중..." : editing ? "수정 저장" : `${label} 등록`}
            </Button>
            <Button disabled={saving} onClick={() => { resetForm(); router.push(basePath); }}>취소</Button>
          </div>
        </Card>

      ) : (
        <>
        {kind === "data" && <form className="mb-4 flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (search === searchDraft.trim()) void refresh(); else setSearch(searchDraft.trim());
        }}>
          <input aria-label="데이터 검색" placeholder="이름·설명·태그 검색" maxLength={100}
            className={inputClass + " max-w-lg"} value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
          <Button type="submit">검색</Button>
          {tag && <Button type="button" onClick={() => setTag("")}>#{tag} 필터 해제</Button>}
        </form>}
        <Card>
          {loading ? (
            <div className="py-16 text-center text-sm text-muted">
              {label} 목록을 불러오는 중...
            </div>
          ) : tools.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-[#f0eefc] text-xs font-bold tracking-wide text-primary">
                {kind === "data" ? "DATA" : "TOOL"}
              </div>
              <h2 className="mt-4 text-sm font-bold text-ink">{kind === "data" ? "데이터가 없습니다" : "등록된 Tool이 없습니다"}</h2>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted">
                URL 링크를 등록하거나 파일을 업로드하면 이곳에서 확인하고 사용할 수 있습니다.
              </p>
            </div>
          ) : (
            tools.map((tool) => (
              <div key={tool.id} id={tool.id} className="scroll-mt-6 border-b border-line p-5 last:border-0">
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
                {kind === "data" && tool.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
                  {tool.tags.map((value) => <button key={value} type="button" onClick={() => setTag(value)}
                    className="rounded-full bg-[#f0eefc] px-2 py-1 text-xs text-primary">#{value}</button>)}
                </div>}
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
                      href={`${endpoint}/${tool.id}/download`}
                      download={tool.fileName ?? undefined}
                    >
                      파일 다운로드
                    </a>
                  )}
                  <Button onClick={() => startEditing(tool)}>수정</Button>
                  <Button tone="danger" onClick={() => void deleteTool(tool)}>삭제</Button>
                </div>
                <ResourceComments targetType={kind} targetId={tool.id} />
              </div>
            ))
          )}
        </Card>
        </>
      )}
    </>
  );
}
