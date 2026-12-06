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

// Knowledge Graph types (for Graphify-style engine)
export type GraphNodeType = 
  | 'task' 
  | 'file' 
  | 'commit' 
  | 'milestone' 
  | 'proof' 
  | 'symbol' 
  | 'module' 
  | 'web_page' 
  | 'web_dependency';

export type GraphEdgeType = 
  | 'leads_to' 
  | 'fixes' 
  | 'depends_on' 
  | 'impacts' 
  | 'suggested_next' 
  | 'imports' 
  | 'exports' 
  | 'calls' 
  | 'extends' 
  | 'references' 
  | 'contains';

export interface KnowledgeNode {
  id: string;
  type: GraphNodeType;
  label: string;
  detail: string;
  category?: TaskCategory;
  status?: TaskStatus;
  metadata: Record<string, unknown>;
  position?: { x: number; y: number };
  contentHash?: string;
}

export interface KnowledgeEdge {
  id: string;
  source: string;
  target: string;
  type: GraphEdgeType;
  relation?: EdgeRelation;
  label?: string;
  weight: number;
  metadata: Record<string, unknown>;
}

export interface KnowledgeGraph {
  nodes: Map<string, KnowledgeNode>;
  edges: Map<string, KnowledgeEdge>;
  metadata: {
    projectName: string;
    projectRoot: string;
    nodeCount: number;
    edgeCount: number;
    generatedAt: string;
    version: number;
  };
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
  width: number;
  height: number;
}

export interface GraphFilterState {
  nodeTypes: GraphNodeType[];
  statuses: TaskStatus[];
  categories: TaskCategory[];
  searchQuery: string;
  maxNodes: number;
  showEdges: boolean;
  edgeTypes: GraphEdgeType[];
}

export const DEFAULT_FILTER_STATE: GraphFilterState = {
  nodeTypes: [],
  statuses: [],
  categories: [],
  searchQuery: '',
  maxNodes: 10000,
  showEdges: true,
  edgeTypes: [],
};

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

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  doneAt?: string;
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
  /** Declared sub-work; absent on graphs written before milestones existed. */
  milestones?: Milestone[];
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

export interface WorkspaceNodeRef {
  id: string;
  title: string;
  status: TaskStatus;
  categories: TaskCategory[];
  percent: number;
  pendingMilestones: number;
  projectName: string;
  projectRoot: string;
}

export interface WorkspaceProject {
  name: string;
  rootPath: string;
  active: boolean;
  exists: boolean;
  bootstrapped: boolean;
  techStack: string[];
  scopeSummary: string;
  counts: {
    total: number;
    pending: number;
    inProgress: number;
    awaitingProof: number;
    completed: number;
    unprovenCompleted: number;
  };
  progress: {
    percent: number;
    milestonesDone: number;
    milestonesTotal: number;
    pendingTasks: number;
  };
  lastActivityAt: string | null;
  open: WorkspaceNodeRef[];
}

export interface WorkspacePayload {
  active: string;
  projects: WorkspaceProject[];
  totals: {
    projects: number;
    total: number;
    open: number;
    awaitingProof: number;
    completed: number;
    milestonesDone: number;
    milestonesTotal: number;
  };
}

export interface WorkspaceSearchResult {
  projectName: string;
  projectRoot: string;
  nodeId: string;
  title: string;
  status: TaskStatus;
  percent: number;
  matchedOn: string[];
}

export interface SkillRootInfo {
  path: string;
  scope: 'global' | 'project';
  tool: string;
  label: string;
  exists: boolean;
}

export interface DiscoveredSkill {
  name: string;
  description: string;
  path: string;
  scope: 'global' | 'project';
  tool: string;
  injected: boolean;
}

export interface SkillDiscovery {
  roots: SkillRootInfo[];
  skills: DiscoveredSkill[];
  injectedTools: Partial<Record<'global' | 'project', string[]>>;
}

export interface SkillInjectionResult {
  scope: 'global' | 'project';
  written: Array<{ path: string; action: 'create' | 'update' | 'unchanged'; tool: string }>;
  backups: string[];
  skipped: Array<{ tool: string; reason: string }>;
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
