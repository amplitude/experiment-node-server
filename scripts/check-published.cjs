const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');

// The upload may have succeeded even if the runner never saw the response.
async function alreadyPublished(response, archive) {
  if (response.status === 404) return false;
  if (!response.ok)
    throw new Error('npm lookup failed with ' + response.status);
  const { dist } = await response.json();
  const digest = createHash('sha512').update(archive).digest('base64');
  if (dist?.integrity !== 'sha512-' + digest) {
    throw new Error('Published archive differs from the rebuilt SDK');
  }
  return true;
}

if (require.main === module) {
  const { version } = require('../packages/node/package.json');
  const url =
    'https://registry.npmjs.org/@amplitude%2fexperiment-node-server/' + version;
  fetch(url, { signal: AbortSignal.timeout(15000) })
    .then((response) =>
      alreadyPublished(response, readFileSync(process.argv[2])),
    )
    .then((published) => console.log('published=' + published))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = alreadyPublished;
