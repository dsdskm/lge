"use client";

import { useState } from "react";
import type { Skill } from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useSkills } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";

export default function SkillsPage() {
  const { skills, loading, error, refresh } = useSkills();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"mapping" | "rest">("mapping");

  const createSkill = async () => {
    await apiRequest("/api/skills", {
      method: "POST",
      body: JSON.stringify({ name, description: "", kind, mapping: [], httpMethod: "POST" }),
    });
    setName("");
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
      <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-5">
        <div className="grid grid-cols-2 gap-4">
          {loading ? (
            <Card className="col-span-2 py-12 text-center text-sm text-muted">불러오는 중...</Card>
          ) : skills.map((skill) => (
            <Card key={skill.id} className="p-5">
              <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
                {skill.kind === "mapping" ? "MAPPING" : "REST"}
              </span>
              <h2 className="mt-4 text-sm font-bold">{skill.name}</h2>
              <p className="mt-1 text-xs text-muted">{skill.description || "설명이 없습니다."}</p>
              <Button tone="danger" className="mt-4" onClick={() => void deleteSkill(skill)}>삭제</Button>
            </Card>
          ))}
        </div>
        <Card className="h-fit p-5">
          <h2 className="mb-4 font-bold">Skill 등록</h2>
          <div className="grid gap-3">
            <Field label="이름"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} /></Field>
            <Field label="종류">
              <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as "mapping" | "rest")}>
                <option value="mapping">입출력 매핑</option>
                <option value="rest">REST 실행</option>
              </select>
            </Field>
            <Button tone="primary" disabled={!name.trim()} onClick={() => void createSkill()}>Skill 등록</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
