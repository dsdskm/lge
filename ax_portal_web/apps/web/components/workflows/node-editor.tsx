"use client";

import type { AgentAvailability, Skill, WorkflowNode } from "@workflow/shared";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";

export function NodeEditor({
  node,
  agents,
  skills,
  onChange,
  onDelete,
}: {
  node: WorkflowNode;
  agents: AgentAvailability[];
  skills: Skill[];
  onChange: (node: WorkflowNode) => void;
  onDelete: () => void;
}) {
  return (
    <article className="min-w-[190px] rounded-xl border border-line bg-white p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
          node.kind === "agent" ? "bg-[#f0eefc] text-primary" : "bg-amber-50 text-amber-700"
        }`}>
          {node.kind}
        </span>
        {node.kind === "agent" && (
          <select
            className={inputClass}
            value={node.agent}
            onChange={(event) => onChange({ ...node, agent: event.target.value })}
          >
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name}</option>
            ))}
          </select>
        )}
        {node.kind === "skill" && (
          <select
            className={inputClass}
            value={node.skill}
            onChange={(event) => onChange({ ...node, skill: event.target.value })}
          >
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>{skill.name}</option>
            ))}
          </select>
        )}
      </div>
      {node.kind === "agent" && (
        <label className="mt-3 grid gap-1.5 text-xs font-semibold text-slate-600">
          <span>이 단계의 커스텀 지침</span>
          <textarea
            className="min-h-20 resize-y rounded-lg border border-line bg-white px-3 py-2 text-xs leading-5 outline-none focus:border-primary"
            maxLength={4000}
            value={node.customGuidance ?? ""}
            placeholder="공통 지침에 더해 적용할 지침을 입력하세요."
            onChange={(event) => onChange({ ...node, customGuidance: event.target.value })}
          />
        </label>
      )}
      <button
        type="button"
        className="mt-3 text-xs font-semibold text-red-600"
        onClick={onDelete}
      >
        노드 삭제
      </button>
    </article>
  );
}
