import { presentationJobView, presentationAgentView } from './data/presentation';
import { claimHandoff } from "./utils/handoff";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { JobSummary, ModuleKind } from "./types/engineering";
import { listJobs, deleteJob, listAgents, getMe, type PairedAgentInfo } from "./api";
import { AppShell } from "./components/layout/AppShell";
import { JobList } from "./components/jobs/JobList";
import { JobDetailView } from "./components/jobs/JobDetailView";
import { ModulesHome } from "./components/modules/ModulesHome";
import { ModuleWorkspace } from "./components/modules/ModuleWorkspace";
import { classifyError, provenance, type QueryEvidence } from "./data/view";
import { AuthStage } from "./components/auth/AuthStage";
import { AuthScreen } from "./components/auth/AuthScreen";
import { StudioHost } from "./studio/StudioHost";
import { LANDING_PATH, shouldShowLanding } from "./utils/landing";
import {
  getAuthSession,
  clearAuthSession,
  subscribeAuth,
  type AuthSession,
} from "./utils/authSession";
import { authReason, recordAuthReason } from "./utils/authReason";
import { readUrlToken } from "./utils/urlToken";

type Page = "modules" | "jobs";

const JOBS_QUERY_KEY = ["jobs"] as const;
// Stable defaults: a fresh `[]` per render would read as new data downstream (the ambient controller).
const EMPTY_JOBS: JobSummary[] = [];
const EMPTY_AGENTS: PairedAgentInfo[] = [];

export function App({ initialToken = readUrlToken() }: { initialToken?: ReturnType<typeof readUrlToken> } = {}) {
  const [handoff, setHandoff] = useState<string | null>(null);
  const claimedHandoff = useRef(false);
  useLayoutEffect(() => { if (!claimedHandoff.current) { claimedHandoff.current=true; setHandoff(claimHandoff()); } }, []);
  const [tokenFlow, setTokenFlow] = useState(initialToken);
  const queryClient = useQueryClient();
  const [arrival, setArrival] = useState(false);
  useEffect(() => {
    if (!arrival) return;
    const skip = () => setArrival(false);
    const target = document.querySelector<HTMLElement>(".main-content h1, .main-content");
    target?.setAttribute("tabindex", "-1");
    target?.focus();
    const timer = window.setTimeout(skip, 1100);
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);
    return () => {clearTimeout(timer);window.removeEventListener("keydown",skip);window.removeEventListener("pointerdown",skip);};
  },[arrival]);
  const [session, setSession] = useState<AuthSession | null>(() => {
    const stored = getAuthSession();
    if (!stored && authReason() && !tokenFlow && new URLSearchParams(location.search).get("signin") !== "reset") window.history.replaceState({}, "", `${window.location.pathname}?signin`);
    return stored;
  });
  const showLanding = !tokenFlow && shouldShowLanding(Boolean(session));
  useEffect(() => {
    if (showLanding) window.location.replace(LANDING_PATH);
  }, [showLanding]);
  const [page, setPage] = useState<Page>("modules");
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [workspaceModule, setWorkspaceModule] = useState<ModuleKind | null>(null);

  useEffect(() => {
    return subscribeAuth((newSession) => {
      if (!newSession && authReason() && !tokenFlow && new URLSearchParams(location.search).get("signin") !== "reset") window.history.replaceState({}, "", `${window.location.pathname}?signin`);
      setSession(newSession);
      if (!newSession) {
        queryClient.removeQueries({ queryKey: JOBS_QUERY_KEY });
      }
    });
  }, [queryClient, tokenFlow]);

  const jobsNetworkConfirmed = useRef(false);
  const jobsQuery = useQuery({
    queryKey: JOBS_QUERY_KEY,
    queryFn: async () => {
      let started = Number.POSITIVE_INFINITY;
      try { started = performance.now(); } catch { /* Observation is optional. */ }
      jobsNetworkConfirmed.current = false;
      const rows = await listJobs();
      // A resolved query can be the adapter's session fallback. Confirm only
      // an actual successful jobs response observed during this request.
      try {
        jobsNetworkConfirmed.current = Number.isFinite(started) && performance.getEntriesByType('resource').some(entry => {
          const resource = entry as PerformanceResourceTiming;
          return resource.startTime >= started && /\/jobs\/?(?:\?|$)/i.test(resource.name)
            && resource.responseStatus >= 200 && resource.responseStatus < 300;
        });
      } catch { jobsNetworkConfirmed.current = false; }
      return rows;
    },
    enabled: Boolean(session) && !tokenFlow,
    meta: { errorMessage: "Failed to load jobs" },
    // Poll fast only while something is in flight, so status changes (and the
    // ambient background's job events) arrive promptly; never while hidden.
    refetchInterval: (q) =>
      q.state.data?.some((j) => j.status === "queued" || j.status === "running") ? 5000 : 60000,
    refetchIntervalInBackground: false,
  });

  const {
    data: jobs = EMPTY_JOBS,
    isRefetching: isRefreshing,
    isError: jobsErrored,
    refetch,
  } = jobsQuery;

  // Shared with the pipeline status rail and the sidebar's agent summary —
  // same ["agents"] query key DrawingView uses, so this is a cache hit, not
  // an extra request, once a module workspace has loaded it too.
  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: listAgents,
    enabled: Boolean(session) && !tokenFlow,
    refetchInterval: 15000,
  });
  const { data: agents = EMPTY_AGENTS } = agentsQuery;
  const evidence = queryEvidence(jobsQuery, import.meta.env.VITE_API_MODE?.toLowerCase() === "real" && jobsNetworkConfirmed.current);
  const jobsProvenance = provenance(evidence);
  const workstationProvenance = provenance(queryEvidence(agentsQuery, import.meta.env.VITE_API_MODE?.toLowerCase() === "real"));
  const jobViews = Object.fromEntries(jobs.map(job => [job.id, presentationJobView(job)]));



  // Who am I: shows the Requests button to administrators, with how many sign-ups are waiting.
  // A failure (an older API without /api/me) simply means "not an admin".
  const { data: me } = useQuery({
    queryKey: ["me", session?.userId],
    queryFn: getMe,
    enabled: Boolean(session) && !tokenFlow,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
    retry: false,
  });

  const handleJobSubmitted = (newJob: JobSummary) => {
    // Prepend new job to cached state so header metrics / All Jobs stay in
    // sync with anything submitted from a module workspace page.
    queryClient.setQueryData<JobSummary[]>(JOBS_QUERY_KEY, (prev) => [
      newJob,
      ...(prev ?? []),
    ]);
  };

  const handleDeleteJob = async (jobId: string) => {
    await deleteJob(jobId);
    queryClient.setQueryData<JobSummary[]>(JOBS_QUERY_KEY, (prev) =>
      (prev ?? []).filter((j) => j.id !== jobId)
    );
    if (selectedJobId === jobId) {
      setSelectedJobId(null);
      setPage("jobs");
    }
  };

  const handleSelectJob = (jobId: string) => {
    setWorkspaceModule(null);
    setSelectedJobId(jobId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGoToModules = () => {
    setWorkspaceModule(null);
    setSelectedJobId(null);
    setPage("modules");
  };

  const handleGoToAllJobs = () => {
    setWorkspaceModule(null);
    setSelectedJobId(null);
    setPage("jobs");
  };

  const handleSelectModule = (module: ModuleKind) => {
    setSelectedJobId(null);
    setWorkspaceModule(module);
  };

  const handleLogout = () => {
    recordAuthReason("signed-out");
    clearAuthSession();
  };

  // A password-reset/email-verification link must be actionable even if
  // this browser already has a session (e.g. right after signup, which
  // auto-logs in - the verification email sent during that same signup
  // still needs to work when clicked).
  if (showLanding) return null; // redirecting to the welcome page
  if (!session || tokenFlow || new URLSearchParams(location.search).get("signin") === "reset") {
    return <AuthStage frame={handoff} active success={false}><AuthScreen initialToken={tokenFlow} onLoginSuccess={(next) => {const url = new URL(location.href);url.searchParams.set("signin", "1");window.history.replaceState({}, "", url.pathname + url.search + url.hash);setTokenFlow(null);setPage("modules");setWorkspaceModule(null);setSelectedJobId(null);setSession(next);setArrival(true);}} /></AuthStage>;
  }

  let content: React.ReactNode;
  // Job detail of a running job: the ambient twin lights that module's region.
  let detailModule: ModuleKind | null = null;
  if (workspaceModule) {
    content = (
      <ModuleWorkspace
        module={workspaceModule}
        jobs={jobs}
        onBackToModules={handleGoToModules}
        onGoToAllJobs={handleGoToAllJobs}
        onJobSubmitted={handleJobSubmitted}
        onRefreshList={() => refetch()}
        onDeleteJob={handleDeleteJob}
      />
    );
  } else if (selectedJobId) {
    const detail = jobs.find((j) => j.id === selectedJobId);
    if (detail?.status === "running") detailModule = detail.module;
    content = (
      <JobDetailView
        jobId={selectedJobId}
        onBack={handleGoToAllJobs}
        onRefreshList={() => refetch()}
        onDeleteJob={handleDeleteJob}
      />
    );
  } else if (page === "modules") {
    content = <ModulesHome onSelectModule={handleSelectModule} jobs={jobs}
      onSelectJob={handleSelectJob} onRetry={() => void refetch()} evidence={evidence}
      provenance={jobsProvenance} sessionLabel={session.email} jobViews={jobViews}
      workstations={agentsQuery.data === undefined ? undefined : agents.map(a => ({ id: a.agentId, name: a.name || a.agentId, version: a.version, ...presentationAgentView(a) }))}
      workstationProvenance={workstationProvenance} />;
  } else {
    content = (
      <JobList
        jobs={jobs}
        queryEvidence={evidence}
        onRetry={() => void refetch()}
        agents={agents}
        selectedJobId={selectedJobId}
        onSelectJob={handleSelectJob}
        onGoToModules={handleGoToModules}
        onDeleteJob={handleDeleteJob}
      />
    );
  }

  return (
    <AuthStage frame={handoff} active={arrival} success={arrival}>
    <AppShell
      page={page}
      pageTitle={selectedJobId ? "Job detail" : undefined}
      workspaceModule={workspaceModule}
      detailModule={detailModule}
      jobsDashboard={ !workspaceModule && !selectedJobId && page === "jobs"}
      jobs={jobs}
      agents={agents}
      provenance={jobsProvenance}
      agentsReported={agentsQuery.data !== undefined}
      apiOk={!jobsErrored}
      onGoHome={handleGoToModules}
      onNavigate={(p) => (p === "modules" ? handleGoToModules() : handleGoToAllJobs())}
      onSelectModule={handleSelectModule}
      onSelectJob={handleSelectJob}
      onRefresh={() => refetch()}
      isRefreshing={isRefreshing}
      session={session}
      onLogout={handleLogout}
      onSessionUpdate={setSession}
      isAdmin={me?.isAdmin ?? false}
      pendingRequests={me?.pendingCount ?? 0}
    >
      {content}
    </AppShell>
    <StudioHost />
    </AuthStage>
  );
}

export default App;

/** Query timestamps are cache observations, never job start times. Jobs success may mask session fallback. */
export function queryEvidence(q: { data?: unknown; isPending?: boolean; isSuccess?: boolean; isError?: boolean; isFetching?: boolean; dataUpdatedAt?: number; errorUpdatedAt?: number; error?: unknown; failureReason?: unknown; fetchStatus?: 'fetching'|'paused'|'idle' }, canConfirmNetwork: boolean): QueryEvidence {
  const error = q.error || q.failureReason;
  const failed = !!q.isError || !!error && (q.isFetching || (q.errorUpdatedAt ?? 0) >= (q.dataUpdatedAt ?? 0));
  return { hasData: q.data !== undefined, isPending: q.isPending, isError: failed, error,
    dataUpdatedAt: q.dataUpdatedAt, fetchStatus: q.fetchStatus,
    offline: !!error && classifyError(error).kind === 'network',
    confirmedNetwork: canConfirmNetwork && !!q.isSuccess && !failed && !!q.dataUpdatedAt };
}
export { presentationJobView } from './data/presentation';
