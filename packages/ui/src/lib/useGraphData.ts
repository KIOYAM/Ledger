import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GraphPayload } from '../types';

function computeCounts(nodes: GraphPayload['nodes']): GraphPayload['counts'] {
  return {
    total: nodes.length,
    pending: nodes.filter((node) => node.status === 'pending').length,
    inProgress: nodes.filter((node) => node.status === 'in_progress').length,
    awaitingProof: nodes.filter((node) => node.status === 'awaiting_proof').length,
    completed: nodes.filter((node) => node.status === 'completed').length,
  };
}

function normalize(payload: Partial<GraphPayload> & { project: GraphPayload['project'] }): GraphPayload {
  const nodes = payload.nodes ?? [];
  return {
    mode: payload.mode ?? 'live',
    project: payload.project,
    nodes,
    edges: payload.edges ?? [],
    counts: computeCounts(nodes),
    ...(payload.version !== undefined ? { version: payload.version } : {}),
    ...(payload.updatedAt !== undefined ? { updatedAt: payload.updatedAt } : {}),
    ...(payload.generatedAt !== undefined ? { generatedAt: payload.generatedAt } : {}),
    ...(payload.appVersion !== undefined ? { appVersion: payload.appVersion } : {}),
  };
}

function readInjected(): GraphPayload | null {
  const injected = window.__PULSEGRAPH_DATA__;
  if (!injected || !injected.project) return null;
  return normalize({ ...injected, mode: 'static' });
}

export interface GraphDataState {
  data: GraphPayload | null;
  connected: boolean;
  error: string | null;
  staticMode: boolean;
  reload: () => Promise<void>;
}

/**
 * One data source for both surfaces:
 *  - live dashboard: GET /api/state + SSE `/api/events` (no refresh needed)
 *  - offline report: `window.__PULSEGRAPH_DATA__` baked into the HTML
 */
export function useGraphData(): GraphDataState {
  const injected = useMemo(readInjected, []);
  const [data, setData] = useState<GraphPayload | null>(injected);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const staticMode = injected !== null;

  const reload = useCallback(async () => {
    if (staticMode) return;
    try {
      const response = await fetch('/api/state', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`State request failed (${response.status})`);
      const payload = (await response.json()) as GraphPayload;
      setData(normalize(payload));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [staticMode]);

  useEffect(() => {
    if (staticMode) return;

    void reload();
    const source = new EventSource('/api/events');

    source.addEventListener('open', () => setConnected(true));
    source.addEventListener('graph', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as GraphPayload;
        setData(normalize(payload));
        setConnected(true);
        setError(null);
      } catch {
        // ignore malformed frame; next frame will resync
      }
    });
    source.addEventListener('error', () => setConnected(false));

    return () => source.close();
  }, [reload, staticMode]);

  return { data, connected, error, staticMode, reload };
}
