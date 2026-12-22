import type {
  JobDetail,
  JobRequest,
  JobSummary,
  RecalculateRequest,
  EditEstimatedRequest,
  LoginRequest,
  SignupRequest,
  AuthResponse,
  PairedAgentInfo,
  MeInfo,
  AdminUser,
  AdminUserFilter,
  AdminUserAction,
  AdminSessionInfo,
} from "../types/engineering";
import type { DrawingKind } from "../utils/drawingSelection";
import * as mockApi from "../mocks/api";
import * as realApi from "./realApi";

export type ApiMode = "mock" | "real";

/**
 * Returns active API mode from VITE_API_MODE env variable ("mock" | "real").
 * Defaults to "mock" if not specified.
 */
export function getApiMode(): ApiMode {
  const mode = import.meta.env.VITE_API_MODE?.toLowerCase();
  return mode === "real" ? "real" : "mock";
}

export const API_MODE = getApiMode();
export const IS_REAL_API = API_MODE === "real";
// A function, not a constant: the real URL can be replaced at startup by
// public/runtime-config.json, after this module has already been evaluated.
export function getApiBaseUrl(): string {
  return IS_REAL_API ? realApi.REAL_API_BASE_URL : "mock://internal";
}

/**
 * Lists jobs from the active backend (real or mock).
 */
export async function listJobs(): Promise<JobSummary[]> {
  return getApiMode() === "real" ? realApi.listJobs() : mockApi.listJobs();
}

/**
 * Retrieves full detail for one job.
 */
export async function getJob(jobId: string): Promise<JobDetail | undefined> {
  return getApiMode() === "real" ? realApi.getJob(jobId) : mockApi.getJob(jobId);
}

/**
 * Submits a new engineering generation job.
 */
export async function submitJob(request: JobRequest): Promise<JobSummary> {
  return getApiMode() === "real"
    ? realApi.submitJob(request)
    : mockApi.submitJob(request);
}

/**
 * Tank jobs: change the Estimated values and / or the nozzle schedule of a finished job and calculate it again.
 */
export async function recalculateJob(jobId: string, request: RecalculateRequest): Promise<JobDetail> {
  return getApiMode() === "real" ? realApi.recalculateJob(jobId, request) : mockApi.recalculateJob(jobId, request);
}

/**
 * Heat Exchanger / Tube Sheet / Bonnet Flange: edit one Estimated value of a finished job; the server cascades it like the software.
 */
export async function editEstimated(jobId: string, request: EditEstimatedRequest): Promise<{ job: JobDetail; notice?: string | null }> {
  return getApiMode() === "real" ? realApi.editEstimated(jobId, request) : mockApi.editEstimated(jobId, request);
}

/**
 * Deletes a job - lets a user clear a stuck, failed, or otherwise unwanted
 * run from the dashboard themselves.
 */
export async function deleteJob(jobId: string): Promise<void> {
  return getApiMode() === "real" ? realApi.deleteJob(jobId) : mockApi.deleteJob(jobId);
}

/**
 * Retrieves valid Shell ID presets from active backend (real or mock).
 */
export async function listShellIds(): Promise<number[]> {
  return getApiMode() === "real"
    ? realApi.listShellIds()
    : mockApi.listShellIds();
}

/**
 * Triggers CAD drawing generation for an already-completed job. When
 * agentId is given (a paired Local Agent),
 * generation runs on that agent's own machine/GstarCAD — not on whatever
 * machine hosts the backend. Callers should poll getJob(jobId) afterward to
 * observe drawingStatus change.
 */
export async function generateDrawing(jobId: string, agentId?: string, drawings?: DrawingKind[]): Promise<void> {
  return getApiMode() === "real"
    ? realApi.generateDrawing(jobId, agentId, drawings)
    : mockApi.generateDrawing(jobId, agentId, drawings);
}

/**
 * Downloads one drawing of a job (GET /api/jobs/{id}/drawing?kind=fab|ga).
 */
export async function downloadDrawing(jobId: string, kind: DrawingKind = "fab"): Promise<void> {
  return getApiMode() === "real"
    ? realApi.downloadDrawing(jobId, kind)
    : mockApi.downloadDrawing(jobId, kind);
}

/**
 * Downloads the job's data as an Excel workbook (GET /api/jobs/{id}/export).
 */
export async function exportJobData(jobId: string): Promise<void> {
  return getApiMode() === "real" ? realApi.exportJobData(jobId) : mockApi.exportJobData(jobId);
}

/**
 * Looks up a Local Agent by pairing code, confirming it's real and online.
 */
export async function checkAgentByCode(
  pairingCode: string
): Promise<{ agentId: string; isOnline: boolean }> {
  return getApiMode() === "real"
    ? realApi.checkAgentByCode(pairingCode)
    : mockApi.checkAgentByCode(pairingCode);
}

/**
 * Authenticates an existing user account.
 */
export async function login(request: LoginRequest): Promise<AuthResponse> {
  return getApiMode() === "real"
    ? realApi.login(request)
    : mockApi.login(request);
}

/**
 * Creates a new user account and returns session tokens.
 */
export async function signup(request: SignupRequest): Promise<AuthResponse> {
  return getApiMode() === "real"
    ? realApi.signup(request)
    : mockApi.signup(request);
}

/**
 * Requests a password-reset link (always generic-response for the
 * requesting user regardless of whether the email exists).
 */
export async function forgotPassword(email: string): Promise<{ message: string }> {
  return getApiMode() === "real" ? realApi.forgotPassword(email) : mockApi.forgotPassword(email);
}

/**
 * Completes a password reset using the token from the emailed link.
 */
export async function resetPassword(token: string, newPassword: string): Promise<AuthResponse> {
  return getApiMode() === "real"
    ? realApi.resetPassword(token, newPassword)
    : mockApi.resetPassword(token, newPassword);
}

/**
 * Confirms an email address using the token from the emailed link.
 */
export async function verifyEmail(token: string): Promise<{ message: string }> {
  return getApiMode() === "real" ? realApi.verifyEmail(token) : mockApi.verifyEmail(token);
}

/**
 * Re-sends the email verification link.
 */
export async function resendVerification(email: string): Promise<{ message: string }> {
  return getApiMode() === "real"
    ? realApi.resendVerification(email)
    : mockApi.resendVerification(email);
}

/**
 * Issues a new API key for the account, invalidating the previous one.
 * Requires the current password, not the current key, so a leaked key
 * alone can't be used to lock the real owner out.
 */
export async function rotateApiKey(email: string, password: string): Promise<AuthResponse> {
  return getApiMode() === "real"
    ? realApi.rotateApiKey(email, password)
    : mockApi.rotateApiKey(email, password);
}

/**
 * Lists all paired Local Agents associated with the active account.
 */
export async function listAgents(): Promise<PairedAgentInfo[]> {
  return getApiMode() === "real"
    ? realApi.listAgents()
    : mockApi.listAgents();
}

/**
 * Pairs a new Local Agent to the user's account using the pairing code.
 */
export async function pairAgent(pairingCode: string): Promise<PairedAgentInfo> {
  return getApiMode() === "real"
    ? realApi.pairAgent(pairingCode)
    : mockApi.pairAgent(pairingCode);
}

/** Who is signed in, and whether they may open admin mode. */
export async function getMe(): Promise<MeInfo> {
  return getApiMode() === "real" ? realApi.getMe() : mockApi.getMe();
}

/** Opens admin mode: needs the password again, ends after 30 idle minutes. */
export async function openAdminSession(password: string): Promise<AdminSessionInfo> {
  return getApiMode() === "real" ? realApi.openAdminSession(password) : mockApi.openAdminSession(password);
}

export async function closeAdminSession(adminToken: string): Promise<void> {
  return getApiMode() === "real" ? realApi.closeAdminSession(adminToken) : mockApi.closeAdminSession(adminToken);
}

export async function adminListUsers(adminToken: string, status: AdminUserFilter): Promise<AdminUser[]> {
  return getApiMode() === "real"
    ? realApi.adminListUsers(adminToken, status)
    : mockApi.adminListUsers(adminToken, status);
}

export async function adminSetUserApproval(
  adminToken: string,
  userId: string,
  action: AdminUserAction
): Promise<AdminUser> {
  return getApiMode() === "real"
    ? realApi.adminSetUserApproval(adminToken, userId, action)
    : mockApi.adminSetUserApproval(adminToken, userId, action);
}

export async function adminDeleteUser(adminToken: string, userId: string, email: string): Promise<void> {
  return getApiMode() === "real"
    ? realApi.adminDeleteUser(adminToken, userId, email)
    : mockApi.adminDeleteUser(adminToken, userId, email);
}

export { AdminSessionExpiredError } from "./errors";
export { drawingDownloadUrl, buildGenerateDrawingBody } from "./realApi";
export type { DrawingKind };
export type { LoginRequest, SignupRequest, AuthResponse, PairedAgentInfo };
export type { MeInfo, AdminUser, AdminUserFilter, AdminUserAction, AdminSessionInfo };


