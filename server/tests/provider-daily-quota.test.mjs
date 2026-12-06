import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDailyProviderQuota} from '../dist/ai/utils/provider-retry.js';

test('daily quota is distinguished from transient rate and provider errors',()=>{
 for(const message of ['Generate requests per day limit exceeded','GenerateRequestsPerDayPerProjectPerModel-FreeTier','Daily quota exhausted','RPD limit exceeded'])
  assert.equal(isDailyProviderQuota({status:429,message}),true);
 for(const error of [{status:429,message:'Tokens per minute exceeded'},{status:503,message:'High demand'},{status:429,message:'Unknown quota'},null,{}])
  assert.equal(isDailyProviderQuota(error),false);
});
