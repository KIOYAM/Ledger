/**
 * UI-side mirror of the core graph schema.
 * Kept local so the dashboard bundle (and the offline report) has no runtime
 * dependency on the Node packages.
 */

export type TaskCategory = 'bugfix' | 'enhancement' | 'refactor' | 'docs' | 'chore';
export type TaskStatus = 'pending' | 'in_progress' | 'awaiting_proof' | 'completed';
export type TaskOrigin = 'live_agent' | 'bootstrapped_history' | 'ai_suggestion';
export type ProofType = 'test_output' | 'build_log' | 'git_commit' | 'diff_summary' | 'manual_check';
export type EdgeRelation = 'leads_to' | 'fixes' | 'depends_on' | 'impacts' | 'suggested_next';

export interface Proof {
  verified: boolean;
  proofType: ProofType;
  summary: string;
  commandOrHash?: string;
  rawEvidence: string;
}

export interface Timestamps {
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  pushedAt?: string;
}

export interface TaskNode {
  id: string;
  title: string;
  reason: string;
  categories: TaskCategory[];
  status: TaskStatus;
  origin: TaskOrigin;
  agentTool: string;
  workDone: string;
  filesTouched: string[];
  impactAreas: string[];
  timestamps: Timestamps;
  proof?: Proof;
  parentNodeId?: string;
}

export interface GraphEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  relation: EdgeRelation;
}

export interface ProjectMetadata {
  name: string;
  rootPath: string;
  scopeSummary: string;
  techStack: string[];
  attachedAt: string;
  bootstrapped: boolean;
}

export interface GraphCounts {
  total: number;
  pending: number;
  inProgress: number;
  awaitingProof: number;
  completed: number;
}

export interface GraphPayload {
  mode: 'live' | 'static';
  project: ProjectMetadata;
  nodes: TaskNode[];
  edges: GraphEdge[];
  counts: GraphCounts;
  version?: number;
  updatedAt?: string;
  generatedAt?: string;
  appVersion?: string;
}

export interface ConnectorConfig {
  path: string;
  label: string;
  scope: 'project' | 'global';
  exists: boolean;
  hasPulseGraphEntry: boolean;
}

export interface DetectedTool {
  id: 'claude-code' | 'opencode' | 'antigravity' | 'freebuff';
  name: string;
  tagline: string;
  status: 'connected' | 'detected' | 'not_found';
  configs: ConnectorConfig[];
  recommendedConfigPath: string;
  skillPath: string;
  skillExists: boolean;
  rulesPath: string;
  rulesInjected: boolean;
  docsUrl: string;
}

export interface PlannedFileChange {
  path: string;
  kind: 'mcp-config' | 'skill' | 'rules';
  action: 'create' | 'update' | 'unchanged';
  before: string | null;
  after: string;
  note: string;
}

export interface ConnectorPlan {
  toolId: DetectedTool['id'];
  toolName: string;
  projectPath: string;
  configPath: string;
  configLabel: string;
  changes: PlannedFileChange[];
  warnings: string[];
  safe: boolean;
  launcherDisplay: string;
}

export interface ConnectorApplyResult {
  toolId: DetectedTool['id'];
  applied: Array<{ path: string; kind: string; action: string }>;
  skipped: Array<{ path: string; reason: string }>;
  backups: string[];
  auditPath: string;
}

export interface BootstrapResult {
  success: boolean;
  nodesCreated: number;
  edgesCreated: number;
  historicalNodes: number;
  pendingNodes: number;
  digest: {
    projectName: string;
    commitsScanned: number;
    fileCount: number;
    techStack: string[];
    todoComments: number;
    warnings: string[];
  };
}

declare global {
  interface Window {
    __PULSEGRAPH_DATA__?: {
      project: ProjectMetadata;
      nodes: TaskNode[];
      edges: GraphEdge[];
      generatedAt?: string;
      dataVersion?: number;
      appVersion?: string;
      mode?: 'static' | 'live';
    };
  }
}
