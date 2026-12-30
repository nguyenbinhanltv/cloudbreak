import type { CompressedPixelFormat, CompressedTextureMipmap } from 'three';
import glue from 'three/examples/jsm/libs/basis/basis_transcoder.js?raw';
import binary from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import type { BlockTable } from './formats';
import code from './worker.js?raw';

export interface Unpacked {
  format: CompressedPixelFormat;
  layers: number;
  /** The largest first. The layers of a level follow each other. */
  levels: CompressedTextureMipmap[];
}

interface Job {
  id: number;
  file: ArrayBuffer;
  done(result: Unpacked): void;
  fail(error: Error): void;
}

/** A worker that has not answered for so many seconds, in which the page itself was free, is given up. */
const PATIENCE = 20;
/** Seconds after the last file until the workers are sent home. */
const REST = 4;

/**
 * Unpacks KTX2 files in up to three workers. They start with the first file and end when nothing has been asked for a while;
 * only the compiled transcoder (half a megabyte) stays. If it does not run in this browser, `broken` is set and every file fails.
 */
export class Transcoder {
  broken = false;

  private readonly most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  private module: Promise<WebAssembly.Module> | null = null;
  private script = '';
  private readonly waiting: Job[] = [];
  /** Workers and what each of them is doing. */
  private readonly workers = new Map<Worker, { job: Job | null; quiet: number }>();
  private clock: ReturnType<typeof setInterval> | null = null;
  private idle = 0;
  private count = 0;

  constructor(
    private readonly table: BlockTable,
    private readonly fetchFile: (url: string) => Promise<ArrayBuffer>,
  ) {}

  /** How many workers are alive. */
  get crew(): number {
    return this.workers.size;
  }

  async unpack(file: ArrayBuffer): Promise<Unpacked> {
    if (this.broken) throw new Error('the transcoder does not run here');
    // Complete, because the bundler has already put the base path of the game in front of it.
    this.module ??= this.fetchFile(new URL(binary, location.href).href).then((bytes) => WebAssembly.compile(bytes));
    let module: WebAssembly.Module;
    try {
      module = await this.module;
    } catch (error) {
      // Perhaps only the connection failed: the next file tries again.
      this.module = null;
      throw error;
    }
    return new Promise<Unpacked>((done, fail) => {
      this.waiting.push({ id: ++this.count, file, done, fail });
      this.next(module);
    });
  }

  private next(module: WebAssembly.Module): void {
    this.idle = 0;
    this.clock ??= setInterval(() => this.tick(), 1000);
    while (this.waiting.length) {
      let worker = [...this.workers].find(([, state]) => !state.job)?.[0];
      if (!worker && this.workers.size < this.most) {
        try {
          worker = this.hire(module);
        } catch (error) {
          // The page may forbid workers.
          return this.giveUp(String(error));
        }
      }
      if (!worker) return;
      const job = this.waiting.shift()!;
      this.workers.set(worker, { job, quiet: 0 });
      worker.postMessage({ id: job.id, file: job.file }, [job.file]);
    }
  }

  private hire(module: WebAssembly.Module): Worker {
    this.script ||= URL.createObjectURL(new Blob([glue, '\n', code], { type: 'text/javascript' }));
    const worker = new Worker(this.script);
    this.workers.set(worker, { job: null, quiet: 0 });
    worker.onerror = (event) => {
      event.preventDefault();
      this.giveUp(event.message || 'the worker did not start');
    };
    worker.onmessage = ({ data }: MessageEvent<{ id?: number; error?: string } & Unpacked>) => {
      const job = this.workers.get(worker)?.job;
      if (data.id === undefined) return this.giveUp(data.error ?? 'the transcoder did not start');
      if (!job || job.id !== data.id) return;
      this.workers.set(worker, { job: null, quiet: 0 });
      if (data.error) job.fail(new Error(data.error));
      else job.done({ format: data.format, layers: data.layers, levels: data.levels });
      this.next(module);
    };
    worker.postMessage({ module, table: this.table });
    return worker;
  }

  private tick(): void {
    let busy = false;
    for (const state of this.workers.values()) {
      if (!state.job) continue;
      busy = true;
      if (++state.quiet >= PATIENCE) return this.giveUp('the worker does not answer');
    }
    this.idle = busy ? 0 : this.idle + 1;
    if (this.idle >= REST) this.dismiss();
  }

  private giveUp(reason: string): void {
    this.broken = true;
    const open = [...this.waiting.splice(0), ...[...this.workers.values()].flatMap((s) => (s.job ? [s.job] : []))];
    this.dismiss();
    for (const job of open) job.fail(new Error(reason));
  }

  private dismiss(): void {
    for (const worker of this.workers.keys()) worker.terminate();
    this.workers.clear();
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
    this.idle = 0;
    if (this.script) URL.revokeObjectURL(this.script);
    this.script = '';
  }

  dispose(): void {
    const open = this.waiting.splice(0);
    for (const { job } of this.workers.values()) if (job) open.push(job);
    this.dismiss();
    this.module = null;
    for (const job of open) job.fail(new Error('stopped'));
  }
}
