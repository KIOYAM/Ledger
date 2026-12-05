/**
 * Demo dashboard: seeds a sample project in the OS temp folder and serves the
 * real UI against it, so you can try PulseGraph without touching a real repo.
 *
 *   npm run demo            # http://127.0.0.1:4321
 *   npm run demo -- --port 4400
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  EdgeSchema,
  PulseGraphStorage,
  TaskNodeSchema,
  type Edge,
  type GraphState,
  type TaskCategory,
  type TaskNode,
  type TaskStatus,
} from '@pulsegraph/core';
import { startServer } from '@pulsegraph/server';

const projectRoot = join(tmpdir(), 'pulsegraph-demo', 'acme-storefront');
const templatePath = resolve('packages/ui/dist/index.html');
const portArg = process.argv.indexOf('--port');
const port = portArg !== -1 ? Number(process.argv[portArg + 1]) : 4321;

const now = Date.now();
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(now - hours * HOUR).toISOString();

function makeNode(input: {
  title: string;
  reason: string;
  categories: TaskCategory[];
  status: TaskStatus;
  origin: TaskNode['origin'];
  agentTool: string;
  workDone?: string;
  files?: string[];
  impact?: string[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  proof?: TaskNode['proof'];
  milestones?: Array<{ title: string; done?: boolean }>;
}): TaskNode {
  return TaskNodeSchema.parse({
    id: crypto.randomUUID(),
    title: input.title,
    reason: input.reason,
    categories: input.categories,
    status: input.status,
    origin: input.origin,
    agentTool: input.agentTool,
    workDone: input.workDone ?? '',
    filesTouched: input.files ?? [],
    impactAreas: input.impact ?? [],
    milestones: (input.milestones ?? []).map((milestone) => ({
      id: crypto.randomUUID(),
      title: milestone.title,
      done: milestone.done ?? false,
      ...(milestone.done && input.completedAt ? { doneAt: input.completedAt } : {}),
    })),
    timestamps: {
      createdAt: input.createdAt,
      ...(input.startedAt ? { startedAt: input.startedAt } : {}),
      ...(input.completedAt ? { completedAt: input.completedAt } : {}),
      ...(input.completedAt ? { pushedAt: input.completedAt } : {}),
    },
    ...(input.proof ? { proof: input.proof } : {}),
  });
}

function edge(source: TaskNode, target: TaskNode, relation: Edge['relation']): Edge {
  return EdgeSchema.parse({
    id: crypto.randomUUID(),
    sourceNodeId: source.id,
    targetNodeId: target.id,
    relation,
  });
}

const gitProof = (hash: string, message: string): TaskNode['proof'] => ({
  verified: true,
  proofType: 'git_commit',
  summary: message,
  commandOrHash: hash,
  rawEvidence: `commit ${hash}\nAuthor: Maya Chen <maya@acme.dev>\n${message}\n3 files changed, 148 insertions(+), 12 deletions(-)`,
});

async function main(): Promise<void> {
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await writeFile(
    join(projectRoot, 'README.md'),
    '# Acme Storefront\n\nHeadless commerce front-end with a cart, catalogue and Stripe checkout.\n'
  );

  const storage = new PulseGraphStorage({ projectRoot });
  storage.setWarningSink((message) => process.stderr.write(`[pulsegraph] ${message}\n`));
  await storage.initialize();
  await storage.attachProject({
    name: 'acme-storefront',
    scopeSummary:
      'Headless commerce storefront: catalogue, cart, discounts and Stripe checkout. TypeScript + React + Express.',
    techStack: ['TypeScript', 'React', 'Express', 'Stripe', 'Vitest'],
  });

  // ---------------------------------------------------------- baseline history
  const shell = makeNode({
    title: 'Bootstrap storefront shell',
    reason: 'Historical commit a1f9c02 — initial Vite + Express scaffold',
    categories: ['enhancement'],
    status: 'completed',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    workDone: 'Scaffolded the app shell, routing and CI.',
    files: ['package.json', 'vite.config.ts', 'src/main.tsx'],
    impact: ['app shell'],
    createdAt: ago(76),
    startedAt: ago(76),
    completedAt: ago(74),
    proof: gitProof('a1f9c02', 'feat: bootstrap storefront shell'),
  });
  const catalogue = makeNode({
    title: 'Add product catalogue API',
    reason: 'Historical commit 7d3e118 — catalogue endpoints and product cards',
    categories: ['enhancement'],
    status: 'completed',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    workDone: 'Added /api/products, pagination and product grid.',
    files: ['src/api/products.ts', 'src/components/ProductGrid.tsx'],
    impact: ['catalogue', 'api'],
    createdAt: ago(52),
    startedAt: ago(52),
    completedAt: ago(48),
    proof: gitProof('7d3e118', 'feat: add product catalogue API'),
  });
  const rounding = makeNode({
    title: 'Fix cart total rounding',
    reason: 'Historical commit 2bb90aa — totals drifted by a cent on split carts',
    categories: ['bugfix'],
    status: 'completed',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    workDone: 'Summed in minor units before formatting.',
    files: ['src/cart/totals.ts', 'src/cart/totals.test.ts'],
    impact: ['cart', 'checkout'],
    createdAt: ago(30),
    startedAt: ago(30),
    completedAt: ago(29),
    proof: gitProof('2bb90aa', 'fix: round cart totals in minor units'),
  });
  const docs = makeNode({
    title: 'Document checkout flow',
    reason: 'Historical commit 91ce4d5 — README section for Stripe setup',
    categories: ['docs'],
    status: 'completed',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    workDone: 'Documented keys, webhooks and local testing.',
    files: ['README.md', 'docs/checkout.md'],
    impact: ['docs'],
    createdAt: ago(23),
    startedAt: ago(23),
    completedAt: ago(22),
    proof: gitProof('91ce4d5', 'docs: document checkout flow'),
  });

  const discounts = makeNode({
    title: 'Add discount code support',
    reason: 'TODO in src/cart/pricing.ts: discount codes are not modelled yet',
    categories: ['enhancement'],
    status: 'pending',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    impact: ['cart', 'pricing'],
    createdAt: ago(22),
  });
  const cookies = makeNode({
    title: 'Harden session cookie flags',
    reason: 'FIXME in src/server/session.ts: cookies are missing SameSite=None',
    categories: ['bugfix'],
    status: 'pending',
    origin: 'bootstrapped_history',
    agentTool: 'git-history',
    impact: ['auth', 'server'],
    createdAt: ago(22),
  });

  // ------------------------------------------------------------- live activity
  const webhooks = makeNode({
    title: 'Implement Stripe webhook retries',
    reason: 'Failed payment events were dropped; checkout stayed pending',
    categories: ['bugfix', 'enhancement'],
    status: 'completed',
    origin: 'live_agent',
    agentTool: 'claude-code',
    workDone:
      'Added idempotent webhook handling with exponential backoff and a dead-letter queue.',
    files: ['src/payments/webhook.ts', 'src/payments/retry.ts', 'test/webhook.test.ts'],
    impact: ['payments', 'checkout'],
    milestones: [
      { title: 'Idempotent event handling', done: true },
      { title: 'Exponential backoff retries', done: true },
      { title: 'Dead-letter queue for exhausted events', done: true },
    ],
    createdAt: ago(9),
    startedAt: ago(9),
    completedAt: ago(7),
    proof: {
      verified: true,
      proofType: 'test_output',
      summary: 'Webhook suite green (12 tests)',
      commandOrHash: 'npx vitest run test/webhook.test.ts',
      rawEvidence: [
        '> vitest run test/webhook.test.ts',
        '',
        ' ✓ test/webhook.test.ts (12 tests) 184ms',
        '   ✓ retries on 500 with exponential backoff',
        '   ✓ deduplicates replayed events',
        '',
        ' Test Files  1 passed (1)',
        '      Tests  12 passed (12)',
        '   Duration  1.42s',
      ].join('\n'),
    },
  });
  const inventory = makeNode({
    title: 'Add inventory reservation',
    reason: 'Overselling happened during the flash sale; stock must be held at add-to-cart',
    categories: ['enhancement'],
    status: 'in_progress',
    origin: 'live_agent',
    agentTool: 'opencode',
    impact: ['inventory', 'cart'],
    milestones: [
      { title: 'Reservation table + migration', done: true },
      { title: 'Reserve stock on add-to-cart', done: true },
      { title: 'Release reservations on cart expiry' },
      { title: 'Concurrency test with two simultaneous buyers' },
    ],
    createdAt: ago(2),
    startedAt: ago(2),
  });
  const images = makeNode({
    title: 'Optimise product image pipeline',
    reason: 'Catalogue pages ship 4 MB of unoptimised images',
    categories: ['refactor'],
    status: 'awaiting_proof',
    origin: 'ai_suggestion',
    agentTool: 'antigravity',
    impact: ['catalogue', 'performance'],
    milestones: [
      { title: 'Variant-aware image URLs', done: true },
      { title: 'Serve WebP with a PNG fallback', done: true },
      { title: 'Cache headers + purge on publish' },
    ],
    createdAt: ago(20),
    startedAt: ago(5),
  });
  const a11y = makeNode({
    title: 'Audit checkout keyboard flow',
    reason: 'Suggested when Stripe retries shipped: the modal traps focus',
    categories: ['bugfix'],
    status: 'pending',
    origin: 'ai_suggestion',
    agentTool: 'claude-code',
    impact: ['checkout', 'accessibility'],
    createdAt: ago(7),
  });
  const dunning = makeNode({
    title: 'Add dunning emails for failed renewals',
    reason: 'Suggested when Stripe retries shipped: retries exhaust silently',
    categories: ['enhancement'],
    status: 'pending',
    origin: 'ai_suggestion',
    agentTool: 'claude-code',
    impact: ['payments', 'email'],
    milestones: [
      { title: 'Renewal-failure email templates' },
      { title: 'Schedule three retries with backoff' },
      { title: 'Subscribe to invoice.payment_failed' },
    ],
    createdAt: ago(7),
  });

  const completedNodes = [shell, catalogue, rounding, docs, webhooks];
  const openNodes = [discounts, cookies, inventory, images, a11y, dunning];
  const edges: Edge[] = [
    edge(shell, catalogue, 'leads_to'),
    edge(catalogue, rounding, 'leads_to'),
    edge(rounding, docs, 'leads_to'),
    edge(docs, discounts, 'suggested_next'),
    edge(docs, cookies, 'suggested_next'),
    edge(catalogue, webhooks, 'depends_on'),
    edge(webhooks, a11y, 'suggested_next'),
    edge(webhooks, dunning, 'suggested_next'),
    edge(rounding, inventory, 'impacts'),
    edge(catalogue, images, 'impacts'),
  ];

  await storage.seedBaselineGraph({
    scopeSummary:
      'Headless commerce storefront: catalogue, cart, discounts and Stripe checkout. TypeScript + React + Express.',
    techStack: ['TypeScript', 'React', 'Express', 'Stripe', 'Vitest'],
    historicalNodes: completedNodes,
    initialPendingNodes: openNodes,
    edges,
    // Rebuild on every run so the demo is always a clean, deterministic snapshot.
    force: true,
  });

  await serve();
}

async function serve(): Promise<void> {
  process.env.PULSEGRAPH_REGISTRY_DIR = join(tmpdir(), 'pulsegraph-demo', 'registry');
  const server = await startServer({
    projectRoot,
    port,
    host: '127.0.0.1',
    open: false,
    templatePath,
  });

  const graph: GraphState = await server.state();
  process.stdout.write(
    [
      '',
      '  PulseGraph demo dashboard',
      '  -------------------------',
      `  URL     : ${server.url}`,
      `  Project : ${projectRoot}`,
      `  Graph   : ${graph.nodes.length} nodes / ${graph.edges.length} edges`,
      `  PID     : ${process.pid}`,
      '',
    ].join('\n')
  );

  const shutdown = () => {
    void server.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void main().catch((error: unknown) => {
  process.stderr.write(`demo failed: ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
