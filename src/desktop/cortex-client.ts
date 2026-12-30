// Typed Astral Cortex Desktop IPC client over Tauri stdio child-process bridge.
// Follows the IPC commands of the Cortex contract 1.2.0: newline-delimited JSON-RPC 2.0 over stdio. What 1.2.1 adds
// (subscribe_synapses, synapse_fired) is not used: see docs/DESKTOP.md.
// Zero open localhost TCP ports; owner-only proposal_approve / proposal_reject.

import { invokeDesktop } from './runtime';

export const CORTEX_IPC_VERSION = '1.2.0' as const;

export type AuthorRole = 'self' | 'ai' | 'other';
export type ShelfFilter = 'kept' | 'saved' | 'all';
export type EdgeRelation = 'authored' | 'provenance' | 'inferred';
export type ProposalAction = 'append_engram' | 'link_synapse' | 'update_folio' | 'redact_engram';
export type ProposalStatus = 'pending' | 'approved' | 'rejected';

export type CortexIpcCommand =
  | 'focus_node'
  | 'highlight_path'
  | 'filter_author'
  | 'filter_time_range'
  | 'toggle_reading_off'
  | 'stage_proposal'
  | 'refresh_graph'
  | 'spine_snapshot'
  | 'proposal_approve'
  | 'proposal_reject';

export interface FocusNodePayload {
  engram_id: string;
  animate?: boolean;
}

export interface HighlightPathPayload {
  engram_ids: string[];
  relation?: EdgeRelation;
}

export interface FilterAuthorPayload {
  author_roles: AuthorRole[];
}

export interface FilterTimeRangePayload {
  from?: string | null;
  to?: string | null;
}

export interface RefreshGraphPayload {
  shelf?: ShelfFilter;
  reason?: string;
}

export interface ToggleReadingOffPayload {
  reading_off?: boolean;
  writing_off?: boolean;
}

export interface SpineSnapshotPayload {
  shelf?: ShelfFilter;
  limit?: number;
}

export interface ProposalApprovePayload {
  proposal_id: string;
  note?: string;
}

export interface ProposalRejectPayload {
  proposal_id: string;
  reason?: string;
}

export interface GraphNode {
  engram_id: string;
  title: string;
  author_role: AuthorRole;
  created_at: string;
  project_slug?: string | null;
  spine_order: number;
  branch_depth: number;
}

export interface GraphEdge {
  source_id: string;
  target_id: string;
  relation: EdgeRelation;
  weight: number;
}

export interface SpineSnapshotResponse {
  schema_version: '1.2.0';
  shelf: ShelfFilter;
  generated_at: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  total_nodes: number;
  truncated: boolean;
}

export interface Proposal {
  proposal_id: string;
  client_id: string;
  action: ProposalAction;
  status: ProposalStatus;
  created_at: string;
  decision_note?: string | null;
  decided_at?: string | null;
  payload: Record<string, unknown>;
}

export interface ProposalDecisionResult {
  proposal: Proposal;
  applied?: Record<string, unknown>;
}

export interface KillSwitchState {
  reading_off: boolean;
  writing_off: boolean;
}

export interface CortexStatus {
  available: boolean;
  running: boolean;
  /** The program's file name, without its folder. */
  cliName: string | null;
  reason?: string | null;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string;
  method: CortexIpcCommand;
  params: Record<string, unknown>;
}

export interface JsonRpcResponse<T = unknown> {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

export interface CortexTransport {
  status(): Promise<CortexStatus>;
  /** Opens Windows' own file dialog. The page cannot name a program. */
  chooseCli(): Promise<CortexStatus>;
  send<T = unknown>(request: JsonRpcRequest): Promise<JsonRpcResponse<T>>;
}

const ENGRAM_ID_RE = /^eng_[0-9A-HJKMNP-TV-Z]{26}$/;
const PROPOSAL_ID_RE = /^prop_[0-9A-HJKMNP-TV-Z]{26}$/;
const AUTHOR_ROLES = new Set<AuthorRole>(['self', 'ai', 'other']);
const SHELVES = new Set<ShelfFilter>(['kept', 'saved', 'all']);
const RELATIONS = new Set<EdgeRelation>(['authored', 'provenance', 'inferred']);

export function isValidEngramId(value: string): boolean {
  return ENGRAM_ID_RE.test(value);
}

export function isValidProposalId(value: string): boolean {
  return PROPOSAL_ID_RE.test(value);
}

export function assertSpineSnapshotResponse(value: unknown): SpineSnapshotResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid SpineSnapshotResponse: expected object');
  }
  const obj = value as Record<string, unknown>;
  if (obj.schema_version !== CORTEX_IPC_VERSION) {
    throw new Error(`Unsupported SpineSnapshotResponse schema_version: ${String(obj.schema_version)}`);
  }
  if (typeof obj.shelf !== 'string' || !SHELVES.has(obj.shelf as ShelfFilter)) {
    throw new Error('Invalid SpineSnapshotResponse: invalid shelf');
  }
  if (typeof obj.generated_at !== 'string' || obj.generated_at.length === 0) {
    throw new Error('Invalid SpineSnapshotResponse: missing generated_at');
  }
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.edges)) {
    throw new Error('Invalid SpineSnapshotResponse: nodes and edges must be arrays');
  }
  if (typeof obj.total_nodes !== 'number' || !Number.isInteger(obj.total_nodes) || obj.total_nodes < 0) {
    throw new Error('Invalid SpineSnapshotResponse: invalid total_nodes');
  }
  if (typeof obj.truncated !== 'boolean') {
    throw new Error('Invalid SpineSnapshotResponse: truncated must be boolean');
  }
  return obj as unknown as SpineSnapshotResponse;
}

const defaultTransport: CortexTransport = {
  status: () => invokeDesktop<CortexStatus>('cortex_status'),
  chooseCli: () => invokeDesktop<CortexStatus>('cortex_choose_cli'),
  send: <T>({ id, method, params }: JsonRpcRequest) =>
    // What changes Cortex goes the way on which the person is asked in Windows' own box; Rust refuses it on the other.
    invokeDesktop<JsonRpcResponse<T>>(DECIDED.has(method) ? 'cortex_decide' : 'cortex_request', { id, method, params }),
};

const DECIDED = new Set<CortexIpcCommand>(['proposal_approve', 'proposal_reject', 'toggle_reading_off']);

let seq = 0;
const nextRequestId = () => `mem_${Date.now().toString(36)}_${(++seq).toString(36)}`;

export function createCortexClient(transport: CortexTransport = defaultTransport) {
  async function call<T>(method: CortexIpcCommand, params: Record<string, unknown> = {}): Promise<T> {
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: nextRequestId(),
      method,
      params,
    };
    const resp = await transport.send<T>(req);
    if (resp.error) {
      throw new Error(`Cortex IPC error (${resp.error.code}): ${resp.error.message}`);
    }
    // Fail closed: a refusal such as READING_OFF may come as the result itself.
    const refused = (resp.result as { error?: unknown } | undefined)?.error;
    if (typeof refused === 'string') throw new Error(`Cortex refused: ${refused}`);
    return resp.result as T;
  }

  return {
    status: () => transport.status(),
    chooseCli: () => transport.chooseCli(),

    /** Owner-only Desktop IPC approval of a staged Cortex Proposal. */
    proposalApprove(payload: ProposalApprovePayload): Promise<ProposalDecisionResult> {
      if (!isValidProposalId(payload.proposal_id)) {
        return Promise.reject(new Error('Invalid proposal_id format'));
      }
      if (payload.note !== undefined && payload.note.length > 512) {
        return Promise.reject(new Error('Proposal note exceeds 512 characters'));
      }
      return call<ProposalDecisionResult>('proposal_approve', {
        proposal_id: payload.proposal_id,
        ...(payload.note !== undefined ? { note: payload.note } : {}),
      });
    },

    /** Owner-only Desktop IPC rejection of a staged Cortex Proposal. */
    proposalReject(payload: ProposalRejectPayload): Promise<ProposalDecisionResult> {
      if (!isValidProposalId(payload.proposal_id)) {
        return Promise.reject(new Error('Invalid proposal_id format'));
      }
      if (payload.reason !== undefined && payload.reason.length > 512) {
        return Promise.reject(new Error('Proposal reason exceeds 512 characters'));
      }
      return call<ProposalDecisionResult>('proposal_reject', {
        proposal_id: payload.proposal_id,
        ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
      });
    },

    focusNode(payload: FocusNodePayload) {
      if (!isValidEngramId(payload.engram_id)) {
        return Promise.reject(new Error('Invalid engram_id format'));
      }
      return call('focus_node', {
        engram_id: payload.engram_id,
        ...(payload.animate !== undefined ? { animate: payload.animate } : {}),
      });
    },

    highlightPath(payload: HighlightPathPayload) {
      if (!payload.engram_ids.length || !payload.engram_ids.every(isValidEngramId)) {
        return Promise.reject(new Error('highlight_path requires valid engram_ids'));
      }
      if (payload.relation !== undefined && !RELATIONS.has(payload.relation)) {
        return Promise.reject(new Error('Invalid highlight_path relation'));
      }
      return call('highlight_path', {
        engram_ids: payload.engram_ids,
        ...(payload.relation !== undefined ? { relation: payload.relation } : {}),
      });
    },

    filterAuthor(payload: FilterAuthorPayload) {
      const unique = [...new Set(payload.author_roles)];
      if (!unique.length || !unique.every((role) => AUTHOR_ROLES.has(role))) {
        return Promise.reject(new Error('filter_author requires at least one valid author role'));
      }
      return call('filter_author', { author_roles: unique });
    },

    filterTimeRange(payload: FilterTimeRangePayload) {
      return call('filter_time_range', {
        ...(payload.from !== undefined ? { from: payload.from } : {}),
        ...(payload.to !== undefined ? { to: payload.to } : {}),
      });
    },

    refreshGraph(payload: RefreshGraphPayload = {}) {
      if (payload.shelf !== undefined && !SHELVES.has(payload.shelf)) {
        return Promise.reject(new Error('Invalid refresh_graph shelf'));
      }
      if (payload.reason !== undefined && payload.reason.length > 256) {
        return Promise.reject(new Error('refresh_graph reason exceeds 256 characters'));
      }
      return call('refresh_graph', {
        ...(payload.shelf !== undefined ? { shelf: payload.shelf } : {}),
        ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
      });
    },

    toggleReadingOff(payload: ToggleReadingOffPayload): Promise<KillSwitchState> {
      return call<KillSwitchState>('toggle_reading_off', {
        ...(payload.reading_off !== undefined ? { reading_off: payload.reading_off } : {}),
        ...(payload.writing_off !== undefined ? { writing_off: payload.writing_off } : {}),
      });
    },

    /** Fail-closed helper to toggle Cortex reading_off kill switch. */
    setReadingOff(readingOff: boolean): Promise<KillSwitchState> {
      return call<KillSwitchState>('toggle_reading_off', { reading_off: readingOff });
    },

    /** Fail-closed helper to toggle Cortex writing_off kill switch. */
    setWritingOff(writingOff: boolean): Promise<KillSwitchState> {
      return call<KillSwitchState>('toggle_reading_off', { writing_off: writingOff });
    },

    async spineSnapshot(payload: SpineSnapshotPayload = {}): Promise<SpineSnapshotResponse> {
      if (payload.shelf !== undefined && !SHELVES.has(payload.shelf)) {
        throw new Error('Invalid spine_snapshot shelf');
      }
      if (payload.limit !== undefined && (!Number.isInteger(payload.limit) || payload.limit < 1 || payload.limit > 500)) {
        throw new Error('spine_snapshot limit must be an integer between 1 and 500');
      }
      const raw = await call<unknown>('spine_snapshot', {
        shelf: payload.shelf ?? 'kept',
        ...(payload.limit !== undefined ? { limit: payload.limit } : {}),
      });
      return assertSpineSnapshotResponse(raw);
    },
  };
}
