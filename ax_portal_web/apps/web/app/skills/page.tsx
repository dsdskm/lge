"use client";

import { useState } from "react";
import type { AgentAttachment, Skill } from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useSkills } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-24 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

export default function SkillsPage() {
  const { skills, loading, error, refresh } = useSkills();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"mapping" | "rest" | "document">("document");
  const [description, setDescription] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:4310");
  const [executionPath, setExecutionPath] = useState("/health");
  const [httpMethod, setHttpMethod] = useState<"GET" | "POST" | "PUT" | "PATCH">("GET");
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [markdown, setMarkdown] = useState(
    "---\nname: my-skill\ndescription: 이 Skill이 수행하는 작업을 설명합니다.\n---\n\n# Instructions\n\n",
  );
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);

  const createSkill = async () => {
    const isRest = kind === "rest";
    await apiRequest("/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name,
        description,
        kind,
        mapping: [],
        visibility,
        ...(kind === "document" ? { markdown, attachments } : {}),
        ...(isRest ? { baseUrl, executionPath, httpMethod } : {}),
      }),
    });
    setName("");
    setDescription("");
    await refresh();
  };

  const deleteSkill = async (skill: Skill) => {
    if (!window.confirm(`"${skill.name}" Skill을 삭제할까요?`)) return;
    await apiRequest(`/api/skills/${skill.id}`, { method: "DELETE" });
    await refresh();
  };

  const updateVisibility = async (
    skill: Skill,
    nextVisibility: "public" | "private",
  ) => {
    await apiRequest(`/api/skills/${skill.id}`, {
      method: "PATCH",
      body: JSON.stringify({ visibility: nextVisibility }),
    });
    await refresh();
  };

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title="Skills"
        description="Agent 입출력 변환과 REST 부가 동작을 관리합니다."
        action={<Button onClick={() => void refresh()}>새로고침</Button>}
      />
      <div className="grid gap-5">
        <Card className="p-5">
          <h2 className="mb-4 font-bold">Skill 등록</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Field label="이름"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} /></Field>
            <Field label="종류">
              <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as "mapping" | "rest" | "document")}>
                <option value="document">Claude 문서 Skill</option>
                <option value="mapping">입출력 매핑</option>
                <option value="rest">REST 실행</option>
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
            {kind === "rest" && (
              <>
                <Field label="서비스 주소"><input className={inputClass} value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} /></Field>
                <Field label="실행 경로"><input className={inputClass} value={executionPath} onChange={(event) => setExecutionPath(event.target.value)} /></Field>
                <Field label="HTTP 메서드">
                  <select className={inputClass} value={httpMethod} onChange={(event) => setHttpMethod(event.target.value as typeof httpMethod)}>
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="PATCH">PATCH</option>
                  </select>
                </Field>
              </>
            )}
          </div>
          <label className="mt-3 grid gap-1 text-sm">
            <span className="font-semibold">설명 (선택)</span>
            <textarea
              className={textareaClass}
              maxLength={500}
              value={description}
              placeholder="이 Skill이 하는 일을 입력하세요."
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          {kind === "document" && (
            <div className="mt-3 grid gap-3">
              <label className="grid gap-1 text-sm">
                <span className="font-semibold">SKILL.md</span>
                <textarea
                  className="min-h-72 w-full resize-y rounded-lg border border-line bg-slate-950 px-4 py-3 font-mono text-xs leading-6 text-slate-100 outline-none focus:border-primary"
                  value={markdown}
                  onChange={(event) => setMarkdown(event.target.value)}
                />
              </label>
              <Field label="Skill 첨부 파일">
                <input
                  className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0eefc] file:px-3 file:py-2 file:font-semibold file:text-primary"
                  type="file"
                  multiple
                  onChange={async (event) => {
                    const files = Array.from(event.target.files ?? []).slice(0, 10);
                    const converted = await Promise.all(
                      files.map(async (file) => {
                        const bytes = new Uint8Array(await file.arrayBuffer());
                        let binary = "";
                        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
                        }
                        return {
                          name: file.name,
                          mimeType: file.type || "application/octet-stream",
                          size: file.size,
                          content: btoa(binary),
                        };
                      }),
                    );
                    setAttachments(converted);
                  }}
                />
                <span className="text-[11px] text-muted">
                  파일은 Claude Skill ZIP 안에 <code>attachments/</code> 형태가 아니라
                  Skill 폴더 루트에 함께 패키징됩니다.
                  {attachments.length > 0 && ` · ${attachments.length}개 선택됨`}
                </span>
              </Field>
            </div>
          )}
          <Button tone="primary" className="mt-3" disabled={!name.trim()} onClick={() => void createSkill()}>Skill 등록</Button>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <Card className="col-span-full py-12 text-center text-sm text-muted">불러오는 중...</Card>
          ) : skills.map((skill) => (
            <Card key={skill.id} className="p-5">
              <div className="flex items-start justify-between">
                <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
                  {skill.kind === "document"
                    ? "CLAUDE SKILL"
                    : skill.kind === "mapping"
                      ? "MAPPING"
                      : "REST"}
                </span>
                <span className={`text-xs ${skill.isActive ? "text-emerald-600" : "text-slate-400"}`}>
                  {skill.isActive ? "사용 중" : "비활성"}
                </span>
              </div>
              <h2 className="mt-4 text-sm font-bold">{skill.name}</h2>
              <p className="mt-1 text-[10px] text-slate-500">
                {skill.visibility === "public" ? "공개" : "비공개"} · 작성자{" "}
                {skill.createdById ?? "시스템"}
              </p>
              <p className="mt-1 min-h-10 text-xs leading-5 text-muted">{skill.description || "설명이 없습니다."}</p>
              {skill.kind === "rest" ? (
                <code className="mt-3 block truncate text-[10px] text-slate-500">
                  {skill.httpMethod} {skill.baseUrl}{skill.executionPath}
                </code>
              ) : skill.kind === "mapping" ? (
                <p className="mt-3 text-[10px] text-slate-500">매핑 {skill.mapping.length}개</p>
              ) : (
                <p className="mt-3 text-[10px] text-slate-500">Claude에서 직접 사용할 수 있는 문서 Skill</p>
              )}
              {skill.kind === "document" && (
                <p className="mt-2 text-[10px] text-slate-500">
                  SKILL.md · 첨부 {(skill.attachments ?? []).length}개
                </p>
              )}
              <select
                className={`mt-4 ${inputClass}`}
                value={skill.visibility ?? "public"}
                onChange={(event) =>
                  void updateVisibility(
                    skill,
                    event.target.value as "public" | "private",
                  )
                }
              >
                <option value="private">비공개 (나만)</option>
                <option value="public">공개 (모든 사용자)</option>
              </select>
              <a
                className="mt-3 inline-flex h-9 items-center justify-center rounded-lg border border-line px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                href={`/api/skills/${skill.id}/download`}
              >
                Skill ZIP 다운로드
              </a>
              <Button tone="danger" className="mt-4" onClick={() => void deleteSkill(skill)}>삭제</Button>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
