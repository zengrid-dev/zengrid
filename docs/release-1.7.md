# Framework release checklist for 1.7

Use `release-1.7` for the Community, Enterprise and website branches. A branch push does not create a release tag.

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
cache and packs the five packages. The tag workflow runs the consumer command
for npm and pnpm with js, angular18 through angular21, react18 and react19.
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

Configure required reviewers for the GitHub environment `commercial-certification`
and scope the npm token to that environment. Protect version tags. The private
maintainer runs the Enterprise certification command with the exact reviewed tag
and downloaded workflow archives. The private distribution runbook covers the
operator handoff. A missing or mismatched `ZENGRID_CERTIFIED_RELEASE` environment
variable stops publication before the first package. The private digest is a
reviewed approval record, with trust supplied by GitHub environment permissions.

Only the tagged workflow publishes. It rechecks availability, validates archive
integrity and publishes Shared, Engine, Core, Angular and React in that order.
A partial registry upload needs manual reconciliation before another attempt.
Never use the obsolete root release script.
