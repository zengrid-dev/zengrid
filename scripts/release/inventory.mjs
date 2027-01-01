import ts from 'typescript';
import { eventBindings } from './events.mjs';
import { linkGuide } from './catalog.mjs';
import { updatePreview } from './preview.mjs';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { community, commercial } from './capabilities.mjs';
import { root, versions, read } from './versions.mjs';

const dir = resolve(root, 'dist/release');
const privateRoot = '../zengrid-enterprise/packages/';
const site = '../zengrid-website/src/content/docs/';
const paths = {
  shared: 'packages/shared/src/index.ts',
  engine: 'packages/engine/src/index.ts',
  core: 'packages/core/src/index.ts',
  react: 'packages/react/src/index.ts',
  vue: 'packages/vue/src/index.ts',
  angular: 'packages/angular/src/public-api.ts',
  license: privateRoot + 'license/src/runtime-index.ts',
  enterprise: privateRoot + 'enterprise/src/index.ts',
  'enterprise/grid': privateRoot + 'enterprise/src/entries/grid.ts',
};
const publicOnly = process.argv.includes('--community');
if (publicOnly)
  for (const [key, path] of Object.entries(paths)) {
    if (path.startsWith(privateRoot)) delete paths[key];
  }
const options = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  baseUrl: root,
  types: [],
  paths: Object.fromEntries(Object.entries(paths).map(([key, path]) => ['@zengrid/' + key, [path]])),
};
const program = ts.createProgram(
  Object.values(paths).map((p) => resolve(root, p)),
  options
);
const checker = program.getTypeChecker();
const api = {};
const symbols = {};
for (const [pkg, path] of Object.entries(paths)) {
  const source = program.getSourceFile(resolve(root, path));
  const members = checker.getExportsOfModule(checker.getSymbolAtLocation(source));
  symbols[pkg] = Object.fromEntries(
    members.map((member) => [
      member.name,
      member.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(member) : member,
    ])
  );
  api[pkg] = Object.fromEntries(
    Object.entries(symbols[pkg])
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, s]) => {
        const declaration = s.declarations?.[0];
        assert.ok(declaration, 'Unresolved export ' + pkg + '.' + name);
        return [
          name,
          {
            file: relative(root, declaration.getSourceFile().fileName),
            kind: ts.SyntaxKind[declaration.kind],
          },
        ];
      })
  );
}
function members(pkg, type, signals) {
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;
  return checker
    .getPropertiesOfType(checker.getDeclaredTypeOfSymbol(symbols[pkg][type]))
    .filter((s) => !s.declarations?.some((d) => ts.getCombinedModifierFlags(d) & hidden))
    .filter(
      (s) =>
        !signals ||
        s.declarations?.some(
          (d) =>
            d.initializer &&
            ts.isCallExpression(d.initializer) &&
            signals.includes(d.initializer.expression.getText())
        )
    )
    .map((s) => s.name)
    .sort();
}
const bindings = {
  angular: members('angular', 'ZenGridComponent', ['input', 'model']),
  react: members('react', 'ZenGridProps'),
  vue: members('vue', 'ZenGridProps'),
};
const events = members('core', 'GridEvents');
const callbacks = eventBindings(program, events, bindings.react);
const models = members('angular', 'ZenGridComponent', ['model']);
const catalog = [];
const files = (base) => readdirSync(resolve(root, base), { recursive: true }).sort();
if (!publicOnly) {
  for (const path of files(site).filter((p) => /^(features|rendering)\/.*\.mdx$/.test(p))) {
    const text = readFileSync(resolve(root, site, path), 'utf8');
    if (/<ComingSoon[\s/>]/.test(text)) continue;
    const tier = /^tier: (\w+)/m.exec(text)?.[1];
    assert.ok(['community', 'enterprise'].includes(tier), path);
    catalog.push({ path, tier, test: '../zengrid-website/tests/check-framework-pages.mjs' });
  }
}
const matrix = [];
const errors = [];
const targets = [['core', community]];
if (!publicOnly) targets.push(['enterprise', commercial]);
for (const [pkg, rules] of targets) {
  const base = paths[pkg].replace(/index.ts$/, '');
  const modules = files(base).filter(
    (file) => /\.(tsx?|css)$/.test(file) && !/(__tests__|\.(spec|test)\.)/.test(file)
  );
  const classified = new Map(rules.map((rule) => [rule, []]));
  for (const file of modules) {
    const rule = rules.find((r) => r.pattern.test(file));
    if (!rule) errors.push('Unclassified ' + pkg + '/' + file);
    else classified.get(rule).push(base + file);
  }
  for (const [rule, implementation] of classified) {
    const { name, inputs, spec, guide } = rule;
    const test = base + spec + '.spec.ts';
    const documentation = (guide.startsWith('/') ? guide.slice(1) : 'features/' + guide) + '.mdx';
    if (!implementation.length) errors.push('No implementation ' + name);
    if (!existsSync(resolve(root, test))) errors.push('Missing test ' + test);
    if (!publicOnly && !existsSync(resolve(root, site, documentation)))
      errors.push('Missing guide ' + documentation);
    for (const key of rule.api) if (!api[pkg][key]) errors.push('Missing API ' + pkg + '.' + key);
    const status = { javascript: 'shared', typescript: 'shared' };
    for (const [adapter, props] of Object.entries(bindings)) {
      const absent = inputs.filter((prop) => !props.includes(prop));
      status[adapter] = absent.length ? 'partial' : inputs.length ? 'native' : 'shared';
      if (absent.length) errors.push(adapter + ' ' + name + ' missing ' + absent);
    }
    matrix.push({
      pkg,
      name,
      api: rule.api,
      inputs,
      status,
      implementation,
      test,
      documentation: site + documentation,
      integration:
        pkg === 'core'
          ? 'scripts/release/browser.mjs'
          : '../zengrid-enterprise/scripts/private-release/' +
            (guide === '/guides/enterprise-engines' ? 'check-consumer.mjs' : 'check-wrappers.mjs'),
    });
  }
  console.log(pkg, modules.length, 'production modules,', rules.length, 'capabilities');
}
for (const item of catalog) {
  const row = linkGuide(item, matrix);
  Object.assign(item, { capability: row.name, status: row.status, api: row.api, spec: row.test });
  (row.demos ??= []).push(item.path);
}
console.log(
  'Exports',
  Object.fromEntries(Object.entries(api).map(([name, list]) => [name, Object.keys(list).length]))
);
console.log('Active feature guides', catalog.length);
assert.deepEqual(errors, []);
const release = { ...versions };
if (!publicOnly) {
  for (const name of ['enterprise', 'license']) {
    release[name] = read(privateRoot + name + '/package.json').version;
  }
  updatePreview(release, matrix, catalog, site);
}
mkdirSync(dir, { recursive: true });
writeFileSync(
  resolve(dir, publicOnly ? 'community.json' : 'compatibility.json'),
  JSON.stringify(
    {
      versions: release,
      api,
      bindings,
      callbacks,
      models,
      options: members('core', 'GridOptions'),
      events,
      matrix,
      catalog,
    },
    null,
    2
  ) + '\n'
);
