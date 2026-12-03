import assert from 'node:assert/strict'
import test from 'node:test'
import { waitForUpload } from '../.github/actions/wait-pages-results/wait.mjs'

const uploadId = '15685005572'
const pages = { id: Number(uploadId), name: 'github-pages' }
const unrelated = { id: 13, name: 'record-source-refresh' }

test('accepts the exact upload immediately even with unrelated evidence', async () => {
  const attempt = await waitForUpload(uploadId, async () => ({ artifacts: [unrelated, pages] }), assert.fail)
  assert.equal(attempt, 1)
})

test('waits for Results even though the REST inventory has already passed', async () => {
  const results = [[], [unrelated], [pages]]
  const sleeps = []
  assert.equal(await waitForUpload(uploadId, async () => ({ artifacts: results.shift() }), ms => sleeps.push(ms)), 3)
  assert.deepEqual(sleeps, [3000, 3000])
})

test('fails on a different, missing or unsafe ID without another lookup', async () => {
  for (const id of [68, undefined, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(waitForUpload(uploadId, async () => ({ artifacts: [{ ...pages, id }] }), assert.fail), /differs/)
  }
})

test('does not discard duplicate names', async () => {
  await assert.rejects(waitForUpload(uploadId, async () => ({ artifacts: [pages, pages] }), assert.fail), /Multiple/)
})

test('stops after twelve empty listings', async () => {
  let calls = 0
  let sleeps = 0
  await assert.rejects(waitForUpload(uploadId, async () => {
    calls++
    return { artifacts: [] }
  }, () => { sleeps++ }), /did not become visible/)
  assert.equal(calls, 12)
  assert.equal(sleeps, 11)
})

test('invalid upload output stops before invoking the service', async () => {
  for (const id of [undefined, '', '0', '1e1', ' 42', '01']) {
    await assert.rejects(waitForUpload(id, assert.fail, assert.fail), /valid artifact ID/)
  }
})

test('propagates service errors and malformed responses without treating them as missing', async () => {
  await assert.rejects(waitForUpload(uploadId, async () => { throw new Error('permission denied') }, assert.fail), /permission denied/)
  await assert.rejects(waitForUpload(uploadId, async () => ({}), assert.fail), TypeError)
})
