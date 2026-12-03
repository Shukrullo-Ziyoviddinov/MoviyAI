import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
type Counts = { requests: number; responses: number; cacheHits: number; credits: number; unreported: number };
const storage = new AsyncLocalStorage<{ id: string; kind: string; stages: Record<string, Counts> }>();
const stages = new AsyncLocalStorage<string>();
export const serperStage = <T>(stage: string, work: () => T): T => stages.run(stage, work);
export function recordSerperUsage(event: 'request' | 'response' | 'cache-hit', endpoint: string, credits?: unknown) {
  const scope = storage.getStore(), stage = stages.getStore() ?? 'other';
  const count = scope && (scope.stages[stage] ??= { requests: 0, responses: 0, cacheHits: 0, credits: 0, unreported: 0 });
  const reported = typeof credits === 'number' && Number.isFinite(credits) && credits >= 0;
  if (count) {
    if (event === 'request') count.requests++;
    if (event === 'cache-hit') count.cacheHits++;
    if (event === 'response') { count.responses++; if (reported) count.credits += credits as number; else count.unreported++; }
  }
  console.info('[SERPER_USAGE]', { event, scopeId: scope?.id ?? null, kind: scope?.kind ?? 'unscoped', stage, endpoint,
    ...(event === 'response' ? { credits: reported ? credits : null } : {}) });
}
export async function withSerperUsage<T>(kind: string, work: () => Promise<T>, id: string = randomUUID()): Promise<T> {
  if (storage.getStore()) return work();
  const scope = { id, kind, stages: {} as Record<string, Counts> };
  return storage.run(scope, async () => {
    let outcome = 'failed';
    try { const value = await work(); outcome = 'finished'; return value; }
    finally {
      const total = Object.values(scope.stages).reduce((sum, row) => ({requests:sum.requests+row.requests,responses:sum.responses+row.responses,cacheHits:sum.cacheHits+row.cacheHits,credits:sum.credits+row.credits,unreported:sum.unreported+row.unreported}), {requests:0,responses:0,cacheHits:0,credits:0,unreported:0});
      console.info('[SERPER_USAGE]', { event: 'summary', scopeId: id, kind, outcome, ...total,
        exactCredits: total.unreported === 0 && total.requests === total.responses ? total.credits : null, stages: scope.stages });
    }
  });
}
