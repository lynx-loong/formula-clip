import test from 'node:test';
import assert from 'node:assert/strict';
import { protectKey, unprotectKey } from '../lib/windows.mjs';

test('Windows credential encryption round-trips from a PowerShell 7 parent environment', { skip: process.platform !== 'win32' }, async () => {
  const placeholder = 'credential-roundtrip-中文-test';
  const protectedValue = await protectKey(placeholder);
  assert.ok(!protectedValue.includes(placeholder));
  assert.equal(await unprotectKey(protectedValue), placeholder);
});
