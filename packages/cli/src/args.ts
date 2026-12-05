export interface ParsedArgs {
  command: string | null;
  positional: string[];
  flags: Map<string, string | boolean>;
}

const ALIASES: Record<string, string> = {
  p: 'project',
  h: 'help',
  v: 'version',
};

/**
 * Minimal, dependency-free flag parser:
 *   --project <path>  |  --project=<path>  |  --json  |  -p <path>
 */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const flags = new Map<string, string | boolean>();
  const positional: string[] = [];
  let command: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--') {
      positional.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const body = arg.slice(2);
      const equals = body.indexOf('=');
      if (equals !== -1) {
        flags.set(body.slice(0, equals), body.slice(equals + 1));
        continue;
      }
      const key = ALIASES[body] ?? body;
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags.set(key, next);
        index += 1;
      } else {
        flags.set(key, true);
      }
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1) {
      const key = ALIASES[arg.slice(1)] ?? arg.slice(1);
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags.set(key, next);
        index += 1;
      } else {
        flags.set(key, true);
      }
      continue;
    }
    if (command === null) {
      command = arg;
    } else {
      positional.push(arg);
    }
  }

  return { command, positional, flags };
}

export function stringFlag(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags.get(name);
  return typeof value === 'string' ? value : undefined;
}

export function booleanFlag(args: ParsedArgs, name: string): boolean {
  return args.flags.get(name) === true;
}

export function numberFlag(args: ParsedArgs, name: string): number | undefined {
  const value = args.flags.get(name);
  if (typeof value !== 'string') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
