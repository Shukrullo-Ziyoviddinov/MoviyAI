/** Bounded, short-lived public search evidence. Never stores failures or empty results. */
export class SerperResultCache {
  private entries = new Map<string, { expires: number; json: string; bytes: number }>();
  private bytes = 0;
  constructor(private ttlMs = 10 * 60_000, private maxBytes = 16_000_000, private clock = Date.now) {}
  private remove(key: string) {
    const entry = this.entries.get(key);
    if (entry) this.bytes -= entry.bytes;
    this.entries.delete(key);
  }
  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires <= this.clock()) { this.remove(key); return undefined; }
    this.entries.delete(key); this.entries.set(key, entry);
    return JSON.parse(entry.json) as T;
  }
  set(key: string, value: unknown) {
    const json = JSON.stringify(value), bytes = Buffer.byteLength(json);
    if (bytes > 500_000 || bytes > this.maxBytes) return;
    for (const [oldKey, entry] of this.entries) if (entry.expires <= this.clock()) this.remove(oldKey);
    this.remove(key);
    while (this.entries.size && (this.bytes + bytes > this.maxBytes || this.entries.size >= 300)) this.remove(this.entries.keys().next().value!);
    this.entries.set(key, { expires: this.clock() + this.ttlMs, json, bytes }); this.bytes += bytes;
  }
}
