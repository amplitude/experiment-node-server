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
create a GitHub release, and publish the checked SDK archive with provenance.
The demo remains private.

Run `node --test scripts/prepare-release.test.cjs` to check versioning with
disposable Git histories. The `yarn prepare-release` command writes the new
version and changelogs into the current checkout.
