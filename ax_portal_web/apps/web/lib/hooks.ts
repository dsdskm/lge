"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentAvailability,
  DashboardData,
  DataResource,
  FileLibraryKind,
  PortalContent,
  Skill,
  Workflow,
  WorkflowRun,
  WorkspaceData,
} from "@workflow/shared";
import { apiRequest } from "./api";

export function useCreationHeaders() {
  const request = useRef<{ body: string; file?: File | null; id: string } | null>(null);
  return (body: string, file?: File | null) => {
    if (request.current?.body !== body || request.current?.file !== file) {
      request.current = { body, file, id: crypto.randomUUID() };
    }
    return { "Idempotency-Key": request.current.id };
  };
}

export function useWorkspace() {
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setWorkspace(await apiRequest<WorkspaceData>("/api/workspace"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Workspace를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { workspace, loading, error, refresh };
}

export function useDashboard() {
  const [dashboard, setDashboard] = useState<DashboardData>({
    workflows: [],
    recentRuns: [],
    counts: { workflows: 0, activeWorkflows: 0, recentRuns: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setDashboard(await apiRequest<DashboardData>("/api/dashboard"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "대시보드를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { dashboard, loading, error, refresh, setDashboard };
}

export function useAgents() {
  const [agents, setAgents] = useState<AgentAvailability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAgents(await apiRequest<AgentAvailability[]>("/api/agents"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Agent를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { agents, loading, error, refresh };
}

export function useSkills() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSkills(await apiRequest<Skill[]>("/api/skills"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Skill을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { skills, loading, error, refresh };
}

export function useTools() {
  return useFileLibrary("tool");
}

export function useFileLibrary(kind: FileLibraryKind, search = "", tag = "") {
  const [tools, setTools] = useState<DataResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setTools(await apiRequest<DataResource[]>(`/api/${kind === "data" ? "data" : "tools"}?search=${encodeURIComponent(search)}&tag=${encodeURIComponent(tag)}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `${kind === "data" ? "데이터" : "Tool"}를 불러오지 못했습니다.`);
    } finally {
      setLoading(false);
    }
  }, [kind, search, tag]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { tools, loading, error, refresh };
}

export function useContents() {
  const [contents, setContents] = useState<PortalContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setContents(await apiRequest<PortalContent[]>("/api/contents"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "콘텐츠를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { contents, loading, error, refresh };
}

export function useWorkflow(workflowId: string) {
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [workflows, workflowRuns] = await Promise.all([
        apiRequest<Workflow[]>("/api/workflows"),
        apiRequest<WorkflowRun[]>(`/api/workflows/${workflowId}/runs`),
      ]);
      setWorkflow(workflows.find((item) => item.id === workflowId) ?? null);
      setRuns(workflowRuns);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Workflow를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [workflowId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { workflow, runs, loading, error, refresh, setWorkflow };
}
