import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export async function waitForUpload(expectedId, list, delay = sleep) {
  if (typeof expectedId !== 'string' || !/^[1-9]\d*$/.test(expectedId)) {
    throw new Error('The Pages upload did not provide a valid artifact ID.')
  }

  for (let attempt = 1; attempt <= 12; attempt++) {
    const { artifacts } = await list()
    const matches = artifacts.filter(artifact => artifact.name === 'github-pages')
    if (matches.length > 1) {
      throw new Error('Multiple github-pages artifacts are visible to deployment.')
    }
    if (matches.length === 1) {
      const id = matches[0].id
      if (!Number.isSafeInteger(id) || String(id) !== expectedId) {
        throw new Error('The visible Pages artifact ID differs from the current upload.')
      }
      return attempt
    }
    if (attempt < 12) await delay(3000)
  }
  throw new Error('The current Pages upload did not become visible to deployment.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { DefaultArtifactClient } = await import('@actions/artifact')
  const client = new DefaultArtifactClient()
  // No findBy token or latest filtering: match deploy-pages' job-scoped listing.
  const checks = await waitForUpload(process.env.EXPECTED_PAGES_ARTIFACT_ID, () => client.listArtifacts())
  console.log(`Current Pages upload visible in Actions Results after ${checks} check(s).`)
}
