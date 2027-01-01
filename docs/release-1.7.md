# Framework release checklist for 1.7

Use `release-1.7` for Community, Enterprise and the website. Each push to the
Community branch automatically builds and tests the six npm packages. A matching
`v1.7.*` tag can start the same workflow. Enterprise and website pushes do not
publish to npm.

The release includes Shared 1.4.0, Engine 0.1.0 and Core, Angular, React and Vue 1.7.0.
The private distribution pairs Enterprise and License 0.3.0 with that exact set.
The public workflow has no commercial dependencies or credentials.

## Verify the public packages

Use Node 22.12+ in the 22 series and pnpm 10.17.1.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium firefox webkit
pnpm release:verify
pnpm release:consumer npm angular18
```

The verification command inventories public exports, checks npm availability and
version constraints, typechecks, runs serial Jest suites, builds without the Nx
cache and packs the six packages. GitHub runs each suite separately. It
runs the consumer command for npm and pnpm with js, angular18 through angular21, react18, react19 and vue3.
The js target covers JavaScript, TypeScript, ESM and CommonJS. The wrappers
also run SSR and hydration. Each test installs from a temporary localhost registry
serving only the exact packed ZenGrid dependencies. No dependency overrides are used.

The artifacts in `dist/release` include the six archives, their integrity metadata
and the Community inventory. Use the same workflow artifact on the private host.

## Maintain coverage

Update `scripts/release/capabilities.mjs` with the public symbols, implementation
patterns, declarative bindings, regression spec and guide for each new capability.
The first matching pattern owns a module. Add feature-specific assertions in the
named tests. The browser runner checks cross-layer behavior and the site sweep
runs the editable examples. A shared API uses the same implementation in each
integration. A native binding must exist on the framework's public component.

On a private host with sibling Enterprise and website checkouts, run

```sh
node scripts/release/inventory.mjs --write
node scripts/release/guides.mjs --write
node scripts/release/inventory.mjs
node scripts/release/guides.mjs
```

Review the website JSON and MDX changes. The full evidence file is
`dist/release/compatibility.json`. Keep it private. Only the public summary,
version metadata and samples go into the site. Its published Core dependency
stays pinned until publication. Keep the preview separate from dated releases.

## Protect publication

Use [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) with
GitHub-hosted runners. Restrict the GitHub environment `commercial-certification`
to branch `release-1.7` and tags `v1.7.*` and configure required reviewers.
Only the protected job can request an OIDC identity. It runs Node 24 and npm
11.21.3 and needs no stored npm token.

For each existing package, add GitHub Actions in npm's trusted publisher settings.
With npm 11.21.3, package write access and 2FA, the equivalent command for Core is

```sh
npm trust github @zengrid/core --repo zengrid-dev/zengrid --file publish.yml \
  --env commercial-certification --allow-publish
```

Check existing settings with `npm trust list @zengrid/core` before adding a publisher.
Complete the first trusted publish within npm's two-day validation window.
If the configuration expires, re-create it before the next release.

1. Review the workflow commit and the `community` artifact from that run.
   On the private host, use a clean checkout of the same commit. For a branch
   build, create the local tag named by `publicationTag` in `scripts/release/versions.mjs`
   after checking the commit. Keep it
   local until publication. An existing tag must already identify that commit.
2. Follow the private certification runbook. Set the environment variable
   `ZENGRID_CERTIFIED_RELEASE` to the digest issued for this commit and these
   archives. Keep all commercial code and test evidence on the private host.
3. Approve the waiting deployment once the suites and all 16 consumers pass.
   GitHub checks the ref, certification and archive integrity,
   then uploads missing packages in dependency order. It creates a GitHub release
   at the tested commit. Check every new README link in production before npm publication.

### Vue supplement

The five original 1.7.0 packages shipped under `v1.7.0`. Leave that tag intact.
The Vue 1.7.0 addition uses `vue-v1.7.0` on a `release-1.7` branch run. It must
match all five npm archives before uploading Vue. A subsequent Core patch
returns to the unified Core tag and all six packages become eligible for publication.

### First publication of a package name

npm requires a package to exist before a maintainer can register a trusted
publisher. For a new name, the job waits up to 15 minutes at that package.
During that window use an interactive npm login with 2FA to publish the
corresponding `.tgz` from the approved artifact on the private host. For example,

```sh
npm publish dist/release/zengrid-engine-0.1.0.tgz --access public --ignore-scripts
```

The job checks the published integrity before advancing to dependents. Add the
trusted publisher for the new name before its next release. Future versions use
OIDC directly.

If an upload fails, fix the cause and re-run failed jobs on the same run to reuse
the tested archives. An upload is skipped when both the version and the archive integrity match npm. Different
bytes at the same version stop the whole upload and require a version bump.
Never use the obsolete root release script.
