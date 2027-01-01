# Framework release checklist for 1.7

Use `release-1.7` for Community, Enterprise and the website. Each push to the
Community branch automatically builds and tests the five npm packages. A matching
`v1.7.*` tag can start the same workflow. Enterprise and website pushes do not
publish to npm.

The candidate includes Shared 1.4.0, Engine 0.1.0 and Core, Angular and React 1.7.0.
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
cache and packs the five packages. GitHub runs each suite separately. It
runs the consumer command for npm and pnpm with js, angular18 through angular21, react18 and react19.
The js target covers JavaScript, TypeScript, ESM and CommonJS. The wrappers
also run SSR and hydration. Each test installs from a temporary localhost registry
serving only the exact packed ZenGrid dependencies. No dependency overrides are used.

The artifacts in `dist/release` include the five archives, their integrity metadata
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

Configure the GitHub environment `commercial-certification` with required
reviewers and allow only branch `release-1.7` and tags `v1.7.*`. Store an npm
credential with CI publish access to the `@zengrid` scope as an environment
secret. Enter the token only at the hidden prompt.

```sh
gh secret set NPM_TOKEN -R zengrid-dev/zengrid --env commercial-certification
```

1. Review the workflow commit and the `community` artifact from that run.
   On the private host, use a clean checkout of the same commit. For a branch
   build, create the local tag `v1.7.0` there after checking the commit. Keep it
   local until publication. An existing tag must already identify that commit.
2. Follow the private certification runbook. Set the environment variable
   `ZENGRID_CERTIFIED_RELEASE` to the digest issued for this commit and these
   archives. Keep all commercial code and test evidence on the private host.
3. Approve the waiting deployment once the suites and all 14 consumers pass.
   GitHub checks the ref, certification, archive integrity and npm authentication,
   then uploads Shared, Engine, Core, Angular and React in order. It creates the
   GitHub release at the tested commit using the Core version tag.

If an upload fails, fix the cause and re-run failed jobs on the same run to reuse
the tested archives. An upload is skipped when both the version and the archive integrity match npm. Different
bytes at the same version stop the whole upload and require a version bump.
Never use the obsolete root release script.
