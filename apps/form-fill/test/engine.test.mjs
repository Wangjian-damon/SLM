import test from 'node:test';
import assert from 'node:assert/strict';
import {runVerification} from './helpers/runtime-verification.mjs';
for (const result of runVerification()) test(result.name,()=>assert.equal(result.ok,true,result.detail));
