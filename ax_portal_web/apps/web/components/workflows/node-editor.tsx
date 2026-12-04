"use client";

import { applyWorkflowTransform } from "@workflow/shared";
import type {
  AgentAvailability,
  Skill,
  WorkflowNode,
  WorkflowTransformOperation,
  WorkflowTransformRule,
} from "@workflow/shared";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";

export function NodeEditor({
  node,
  agents,
  skills,
  models = [],
  previewSource = {},
  previousNodeIds = [],
  onChange,
  onDelete,
}: {
  node: WorkflowNode;
  agents: AgentAvailability[];
  skills: Skill[];
  models?: Array<{ id: string; label: string; provider: string }>;
  previewSource?: Record<string, unknown>;
  previousNodeIds?: string[];
  onChange: (node: WorkflowNode) => void;
  onDelete: () => void;
}) {
  const supportsInputMappings = node.kind === "agent"
    || (node.kind === "skill" && skills.find((skill) => skill.id === node.skill)?.kind === "rest")
    || node.kind === "transform";
  let preview: { value?: Record<string, unknown>; error?: string } = {};
  if (node.kind === "transform" && node.mode === "mapping") {
    try {
      preview = { value: applyWorkflowTransform(node.rules ?? [], previewSource) };
    } catch (error) {
      preview = { error: error instanceof Error ? error.message : String(error) };
    }
  }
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
            {!agents.some((agent) => agent.id === node.agent) && (
              <option value={node.agent} disabled>사용할 수 없는 Agent — 연결을 변경하세요</option>
            )}
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name}</option>
            ))}
          </select>
        )}
        {node.kind === "skill" && (
          <select
            className={inputClass}
            value={node.skill}
            onChange={(event) => onChange({
              ...node,
              skill: event.target.value,
              inputMappings: skills.find((skill) => skill.id === event.target.value)?.kind === "rest"
                ? node.inputMappings : [],
            })}
          >
            {!skills.some((skill) => skill.id === node.skill) && (
              <option value={node.skill} disabled>사용할 수 없는 Skill — 연결을 변경하세요</option>
            )}
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>{skill.name}</option>
            ))}
          </select>
        )}
        {node.kind === "transform" && <strong className="text-sm">변환</strong>}
      </div>
      {node.kind === "transform" && (
        <div className="mt-3 grid gap-3">
          <label className="grid gap-1 text-xs font-semibold">
            방식
            <select className={inputClass} value={node.mode} onChange={(event) => onChange({
              ...node, mode: event.target.value as "mapping" | "llm",
            })}>
              <option value="mapping">규칙 매핑</option>
              <option value="llm">LLM 변환</option>
            </select>
          </label>
          {node.mode === "mapping" && (
            <>
              {(node.rules ?? []).map((rule, index) => (
                <div key={index} className="grid gap-1 rounded-lg border border-line p-2">
                  <input className={inputClass} placeholder="steps.agentId.output"
                    value={rule.source} onChange={(event) => onChange({
                      ...node,
                      rules: node.rules?.map((item, ruleIndex) =>
                        ruleIndex === index ? { ...item, source: event.target.value } : item),
                    })} />
                  <select className={inputClass} value={rule.operation ?? "copy"} onChange={(event) => onChange({
                    ...node,
                    rules: node.rules?.map((item, ruleIndex) =>
                      ruleIndex === index ? {
                        ...item, operation: event.target.value as WorkflowTransformOperation,
                      } : item),
                  })}>
                    <option value="copy">그대로</option>
                    <option value="string">문자열</option>
                    <option value="number">숫자</option>
                    <option value="boolean">불리언</option>
                    <option value="json">JSON 파싱</option>
                    <option value="template">템플릿</option>
                    <option value="uppercase">대문자</option>
                    <option value="lowercase">소문자</option>
                    <option value="split">문자열 분리</option>
                    <option value="join">배열 결합</option>
                  </select>
                  {(rule.operation === "template" || rule.operation === "split" || rule.operation === "join") && (
                    <input className={inputClass} placeholder={rule.operation === "template" ? "값: {{input.name}}" : "구분자"}
                      value={rule.argument ?? ""} onChange={(event) => onChange({
                        ...node,
                        rules: node.rules?.map((item, ruleIndex) =>
                          ruleIndex === index ? { ...item, argument: event.target.value } : item),
                      })} />
                  )}
                  <input className={inputClass} placeholder="대상 경로 예: requirements.name"
                    value={rule.target} onChange={(event) => onChange({
                      ...node,
                      rules: node.rules?.map((item, ruleIndex) =>
                        ruleIndex === index ? { ...item, target: event.target.value } : item),
                    })} />
                  <label className="flex items-center gap-1 text-[11px]">
                    <input type="checkbox" checked={rule.required ?? false} onChange={(event) => onChange({
                      ...node,
                      rules: node.rules?.map((item, ruleIndex) =>
                        ruleIndex === index ? { ...item, required: event.target.checked } : item),
                    })} />
                    필수값
                  </label>
                  <button type="button" className="text-left text-xs text-red-600" onClick={() => onChange({
                    ...node, rules: node.rules?.filter((_, ruleIndex) => ruleIndex !== index),
                  })}>규칙 삭제</button>
                </div>
              ))}
              <button type="button" className="text-left text-xs font-semibold text-primary" onClick={() => onChange({
                ...node,
                rules: [...(node.rules ?? []), {
                  source: "", target: "", operation: "copy", required: true,
                } satisfies WorkflowTransformRule],
              })}>+ 변환 규칙</button>
              <div className={`max-h-52 overflow-auto rounded-lg p-2 font-mono text-[11px] ${
                preview.error ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-700"
              }`}>
                <div className="mb-1 font-sans font-semibold">실시간 결과</div>
                <pre className="whitespace-pre-wrap">{preview.error ?? JSON.stringify(preview.value ?? {}, null, 2)}</pre>
              </div>
            </>
          )}
          {node.mode === "llm" && (
            <>
              <label className="grid gap-1 text-xs font-semibold">
                모델
                <select className={inputClass} value={node.model ?? ""} onChange={(event) => onChange({
                  ...node, model: event.target.value,
                })}>
                  <option value="">선택</option>
                  {models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                변환 지침
                <textarea className="min-h-24 rounded-lg border border-line p-2 text-xs" maxLength={8000}
                  value={node.instructions ?? ""}
                  placeholder="다음 단계 입력 JSON 형식과 필수 필드를 설명하세요."
                  onChange={(event) => onChange({ ...node, instructions: event.target.value })} />
              </label>
              <p className="text-[11px] text-muted">LLM 변환은 실행 시 적용되며 결과가 JSON 객체인지 검증합니다.</p>
            </>
          )}
        </div>
      )}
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
      {supportsInputMappings && <div className="mt-3 grid gap-2">
        <div className="text-xs font-semibold text-slate-600">입력 매핑 (선택)</div>
        <p className="max-w-sm text-[11px] leading-5 text-muted">
          원본: input.message 또는 steps.노드ID.content
          {node.kind === "skill" && " · 대상: path.이름, query.이름, body.필드"}
        </p>
        {(node.inputMappings ?? []).map((mapping, index) => (
          <div key={index} className="grid gap-1">
            <input
              aria-label={`입력 매핑 ${index + 1} 대상`}
              className={inputClass}
              placeholder={node.kind === "skill" ? "body.message" : "message"}
              value={mapping.target}
              onChange={(event) => onChange({
                ...node,
                inputMappings: node.inputMappings?.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, target: event.target.value } : item),
              })}
            />
            <input
              aria-label={`입력 매핑 ${index + 1} 원본`}
              className={inputClass}
              list={`mapping-sources-${node.id}`}
              placeholder="input.message"
              value={mapping.source}
              onChange={(event) => onChange({
                ...node,
                inputMappings: node.inputMappings?.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, source: event.target.value } : item),
              })}
            />
            <button type="button" className="text-left text-xs text-red-600" onClick={() => onChange({
              ...node, inputMappings: node.inputMappings?.filter((_, itemIndex) => itemIndex !== index),
            })}>매핑 삭제</button>
          </div>
        ))}
        <datalist id={`mapping-sources-${node.id}`}>
          <option value="input.message" />
          {previousNodeIds.map((id) => <option key={id} value={`steps.${id}.content`} />)}
        </datalist>
        <button type="button" className="text-left text-xs font-semibold text-primary" onClick={() => onChange({
          ...node, inputMappings: [...(node.inputMappings ?? []), { target: "", source: "" }],
        })}>+ 입력 매핑</button>
      </div>}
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
