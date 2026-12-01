import { CatalogSaveJob } from '../models/catalog-job.model.js';

const DIRECTOR_PATHS = ['research.details.directors', 'description.uz.director', 'description.ru.director'];
/** One-time recovery for jobs blocked exclusively by the former director requirement. */
export async function recoverDirectorJobs(now: Date, model = CatalogSaveJob) {
  const result = await model.updateMany({
    status: { $in: ['failed', 'needs-enrichment', 'retry'] },
    directorRecoveryVersion: { $ne: 1 },
    'issues.0': { $exists: true },
    issues: { $not: { $elemMatch: { path: { $nin: DIRECTOR_PATHS } } } },
  }, { $set: {
    status: 'pending', attempts: 0, nextAttemptAt: now,
    leaseToken: '', leaseUntil: new Date(0), directorRecoveryVersion: 1,
  } }).maxTimeMS(5000);
  if (result.modifiedCount) console.info('[AI_CATALOG]', { event: 'director-only-recovered', count: result.modifiedCount });
  return result;
}
