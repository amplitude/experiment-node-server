### PR Commit Title Conventions

PR titles should follow [conventional commit standards](https://www.conventionalcommits.org/en/v1.0.0/). This helps automate the [release](#release-amplitude-internal) process.

#### Commit Types ([related to release conditions](#release-amplitude-internal))

- **Special Case**: Any commit with `BREAKING CHANGES` in the body: Creates major release
- `feat(<optional scope>)`: New features (minimum minor release)
- `fix(<optional scope>)`: Bug fixes (minimum patch release)
- `perf(<optional scope>)`: Performance improvement
- `docs(<optional scope>)`: Documentation updates
- `test(<optional scope>)`: Test updates
- `refactor(<optional scope>)`: Code change that neither fixes a bug nor adds a feature
- `style(<optional scope>)`: Code style changes (e.g. formatting, commas, semi-colons)
- `build(<optional scope>)`: Changes that affect the build system or external dependencies (e.g. Yarn, Npm)
- `ci(<optional scope>)`: Changes to our CI configuration files and scripts
- `chore(<optional scope>)`: Other changes that don't modify src or test files
- `revert(<optional scope>)`: Revert commit

### Release [Amplitude Internal]

The manual [Release workflow](.github/workflows/release.yml) defaults to a dry run.
Both jobs use the latest release tag and Conventional Commits to calculate one
version for the SDK and private demo. A `BREAKING CHANGE` or `BREAKING CHANGES`
footer selects a major bump, a `feat` selects a minor bump, and other changes
select a patch. The version step stops if there are no new commits or the
workspace versions disagree with the tag.

Both jobs update the demo dependency and changelogs, build the SDK and docs,
run the tests, and check the packed SDK. Dry runs leave those changes on the
runner. Only the protected release job can push the version commit and tag,
publish the checked SDK archive with provenance, and then create the GitHub
release. The demo remains private. Tooling and documentation commits appear
under Other Changes. The version-only note is reserved for unaffected workspaces.

#### Recovering an interrupted release

After correcting the cause, re-run the failed job **in the original workflow
run**. GitHub checks out the original commit. If the atomic push succeeded,
the job checks the tag's parent, release run ID, source and manifests, then
reuses that tag and its changelog without pushing again. It checks the exact
version on npm and skips upload only if the rebuilt archive matches. A mismatch
or registry error stops recovery for investigation. A new dispatch uses a
different run ID and cannot resume that release.

Run `node --test scripts/prepare-release.test.cjs` to check versioning with
disposable Git histories. The `yarn prepare-release` command writes the new
version and changelogs into the current checkout.
