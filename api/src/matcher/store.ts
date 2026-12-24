import fs from 'fs/promises';
import path from 'path';
import { MatchRecord, RunRequest, RunSummary } from './types';

export interface MatcherState {
  autoSince?: string; // documents added later are matched automatically
  activeRun?: RunRequest; // resumed after a restart
  lastRun?: RunSummary;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}

/** Matcher results as JSON files, kept in memory while running. */
export class MatchStore {
  private readonly records = new Map<number, MatchRecord>();
  private readonly recordsDir: string;
  private loading?: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  state: MatcherState = { usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 } };

  constructor(private readonly dir: string) {
    this.recordsDir = path.join(dir, 'documents');
  }

  load(): Promise<void> {
    this.loading ??= this.readAll().catch((error) => {
      this.loading = undefined;
      throw error;
    });
    return this.loading;
  }

  // An unreadable file stops loading: silently dropping it would lose decisions.
  private async readAll(): Promise<void> {
    await fs.mkdir(this.recordsDir, { recursive: true });
    for (const file of await fs.readdir(this.recordsDir)) {
      if (!/^\d+\.json$/.test(file)) continue;
      try {
        const record = JSON.parse(await fs.readFile(path.join(this.recordsDir, file), 'utf8')) as MatchRecord;
        this.records.set(record.documentId, record);
      } catch {
        throw new Error(`Matcher file documents/${file} is not readable`);
      }
    }
    try {
      this.state = JSON.parse(await fs.readFile(path.join(this.dir, 'state.json'), 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Matcher file state.json is not readable');
    }
  }

  all(): MatchRecord[] {
    return [...this.records.values()];
  }

  get(documentId: number): MatchRecord | undefined {
    return this.records.get(documentId);
  }

  findBySuggestion(id: string): MatchRecord | undefined {
    return this.all().find((record) => record.suggestionId === id);
  }

  /** Write first, then update memory, so both always agree. */
  async save(record: MatchRecord): Promise<void> {
    await this.write(path.join(this.recordsDir, `${record.documentId}.json`), record);
    this.records.set(record.documentId, record);
  }

  async saveState(changes: Partial<MatcherState>): Promise<void> {
    this.state = { ...this.state, ...changes };
    await this.write(path.join(this.dir, 'state.json'), this.state);
  }

  private write(file: string, data: unknown): Promise<void> {
    const json = JSON.stringify(data, null, 2);
    const run = this.writes.then(async () => {
      await fs.writeFile(`${file}.tmp`, json, { mode: 0o600 });
      await fs.rename(`${file}.tmp`, file);
    });
    this.writes = run.catch(() => undefined);
    return run;
  }
}
