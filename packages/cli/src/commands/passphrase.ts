import { promises as fs } from 'node:fs';
import { createInterface } from 'node:readline';
import {
  MIN_PASSPHRASE_LENGTH,
  PulseGraphError,
  authConfigPath,
  errorMessage,
  readAuthConfig,
  removePassphrase,
  setPassphrase,
} from '@pulsegraph/core';

export interface PassphraseCommandOptions {
  action?: string;
  file?: string;
}

async function readSecret(options: PassphraseCommandOptions): Promise<string> {
  if (options.file) {
    const raw = await fs.readFile(options.file, 'utf8');
    return raw.replace(/\r?\n$/, '');
  }
  const fromEnv = process.env.PULSEGRAPH_PASSPHRASE;
  if (fromEnv) return fromEnv;

  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  }

  process.stderr.write(
    `New passphrase (min ${MIN_PASSPHRASE_LENGTH} characters, input is echoed): `
  );
  const readline = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await new Promise<string>((resolve) => readline.question('', resolve));
    return answer;
  } finally {
    readline.close();
  }
}

export async function runPassphraseCommand(options: PassphraseCommandOptions): Promise<void> {
  const action = options.action ?? 'status';

  if (action === 'set') {
    const secret = await readSecret(options);
    if (!secret) {
      throw new PulseGraphError(
        'INVALID_INPUT',
        'No passphrase provided. Use --file <path>, pipe it on stdin, or set PULSEGRAPH_PASSPHRASE.'
      );
    }
    let path: string;
    try {
      path = await setPassphrase(secret);
    } catch (error) {
      throw new PulseGraphError('INVALID_INPUT', errorMessage(error));
    }
    process.stdout.write(
      [
        '',
        '  Passphrase set. The dashboard now asks for it before serving any data.',
        `  Hash     : ${path}`,
        `  Algorithm: scrypt (N=16384, r=8, p=1), random 16-byte salt`,
        '',
        '  Start it with: pulsegraph ui',
        '  Or use a one-off passphrase without storing one: PULSEGRAPH_PASSPHRASE=... pulsegraph ui',
        '',
      ].join('\n')
    );
    return;
  }

  if (action === 'remove') {
    const removed = await removePassphrase();
    process.stdout.write(
      removed
        ? `Passphrase removed (${authConfigPath()}). The dashboard starts unlocked again.\n`
        : 'No passphrase was configured; nothing to remove.\n'
    );
    return;
  }

  if (action === 'status') {
    const record = await readAuthConfig();
    if (!record) {
      process.stdout.write(
        [
          '  Dashboard lock: off',
          `  Config        : ${authConfigPath()} (not present)`,
          '',
          '  Set one with: pulsegraph passphrase set',
          '',
        ].join('\n')
      );
      return;
    }
    process.stdout.write(
      [
        '  Dashboard lock: on',
        `  Config        : ${authConfigPath()}`,
        `  Created       : ${record.createdAt}`,
        `  Algorithm     : ${record.algorithm}`,
        '',
        '  Replace with: pulsegraph passphrase set',
        '  Disable with: pulsegraph passphrase remove',
        '',
      ].join('\n')
    );
    return;
  }

  throw new PulseGraphError(
    'INVALID_INPUT',
    `Unknown passphrase action "${action}". Use set, status or remove.`
  );
}
