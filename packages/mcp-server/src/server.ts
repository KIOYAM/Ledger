import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { callTool, getToolDefinitions, type ToolContext } from './tools.js';

export const MCP_SERVER_NAME = 'pulsegraph';
export const MCP_SERVER_VERSION = '1.0.0';

/**
 * Builds the stdio MCP server. Nothing is ever written to stdout except the
 * protocol itself — diagnostics go to stderr.
 */
export function createPulseGraphServer(context: ToolContext): Server {
  const server = new Server(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: getToolDefinitions().map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const result = await callTool(name, args ?? {}, context);
    return {
      ...(result.isError ? { isError: true } : {}),
      content: result.content,
    };
  });

  return server;
}

export async function runStdioMcp(context: ToolContext): Promise<void> {
  const server = createPulseGraphServer(context);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `[pulsegraph] MCP server ready for ${context.projectRoot} (tools: ${getToolDefinitions()
      .map((tool) => tool.name)
      .join(', ')})\n`
  );
}

export type { ToolContext } from './tools.js';
