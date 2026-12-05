import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildReportData,
  buildStandaloneReport,
  serializeForInlineScript,
  writeReport,
} from '../src/report.js';
import { PulseGraphStorage } from '../src/storage.js';

const TEMPLATE = `<!doctype html><html><head><title>app</title></head><body><div id="root"></div><script>console.log("bundle")</script></body></html>`;

let projectRoot: string;
let templatePath: string;

beforeEach(async () => {
  projectRoot = await mkdtemp(join(tmpdir(), 'pulsegraph-report-'));
  templatePath = join(projectRoot, 'template.html');
  await writeFile(templatePath, TEMPLATE, 'utf8');
});

afterEach(async () => {
  await rm(projectRoot, { recursive: true, force: true });
});

describe('standalone report compiler', () => {
  it('injects window.__PULSEGRAPH_DATA__ before </head>', async () => {
    const storage = new PulseGraphStorage({ projectRoot: join(projectRoot, 'project') });
    await storage.initialize();
    await storage.attachProject({ name: 'report-demo' });
    const graph = await storage.getGraph();

    const html = buildStandaloneReport(TEMPLATE, buildReportData(graph));
    expect(html).toContain('window.__PULSEGRAPH_DATA__');
    expect(html.indexOf('__PULSEGRAPH_DATA__')).toBeLessThan(html.indexOf('</head>'));
    expect(html).toContain('console.log("bundle")');
  });

  it('escapes script-breaking characters in data', () => {
    const payload = serializeForInlineScript({ title: '</script><script>alert(1)</script>' });
    expect(payload).not.toContain('</script>');
    expect(payload).toContain('\\u003c');
  });

  it('writes the report next to the event log', async () => {
    const storage = new PulseGraphStorage({ projectRoot });
    await storage.initialize();
    await storage.attachProject({ name: 'written' });
    await storage.startTask({
      title: 'Ship report',
      reason: 'Users need an offline snapshot',
      categories: ['enhancement'],
      agentTool: 'freebuff',
    });

    const output = await writeReport({
      projectRoot,
      graph: await storage.getGraph(),
      templatePath,
    });

    const html = await readFile(output, 'utf8');
    expect(output.endsWith(join('.pulsegraph', 'report.html'))).toBe(true);
    expect(html).toContain('window.__PULSEGRAPH_DATA__');
    expect(html).toContain('Ship report');
  });
});
