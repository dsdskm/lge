"use client";

import { useState } from "react";
import type { Skill } from "@workflow/shared";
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
  const [kind, setKind] = useState<"mapping" | "rest">("mapping");
  const [description, setDescription] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:4310");
  const [executionPath, setExecutionPath] = useState("/health");
  const [httpMethod, setHttpMethod] = useState<"GET" | "POST" | "PUT" | "PATCH">("GET");

  const createSkill = async () => {
    const isRest = kind === "rest";
    await apiRequest("/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name,
        description,
        kind,
        mapping: [],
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
              <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as "mapping" | "rest")}>
                <option value="mapping">입출력 매핑</option>
                <option value="rest">REST 실행</option>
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
          <Button tone="primary" className="mt-3" disabled={!name.trim()} onClick={() => void createSkill()}>Skill 등록</Button>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <Card className="col-span-full py-12 text-center text-sm text-muted">불러오는 중...</Card>
          ) : skills.map((skill) => (
            <Card key={skill.id} className="p-5">
              <div className="flex items-start justify-between">
                <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
                  {skill.kind === "mapping" ? "MAPPING" : "REST"}
                </span>
                <span className={`text-xs ${skill.isActive ? "text-emerald-600" : "text-slate-400"}`}>
                  {skill.isActive ? "사용 중" : "비활성"}
                </span>
              </div>
              <h2 className="mt-4 text-sm font-bold">{skill.name}</h2>
              <p className="mt-1 min-h-10 text-xs leading-5 text-muted">{skill.description || "설명이 없습니다."}</p>
              {skill.kind === "rest" ? (
                <code className="mt-3 block truncate text-[10px] text-slate-500">
                  {skill.httpMethod} {skill.baseUrl}{skill.executionPath}
                </code>
              ) : (
                <p className="mt-3 text-[10px] text-slate-500">매핑 {skill.mapping.length}개</p>
              )}
              <Button tone="danger" className="mt-4" onClick={() => void deleteSkill(skill)}>삭제</Button>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
