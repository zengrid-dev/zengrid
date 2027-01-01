import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { platforms, sample } from './samples.mjs';
import { root, versions, read, wrappers } from './versions.mjs';

const details = {
  javascript:
    'Add `<div id="orders"></div>` before the module script. Call `orders.update(rows)` to replace the data and `orders.destroy()` when removing the view.',
  typescript:
    'Add `<div id="orders"></div>` before the module script. The typed commit handler receives source coordinates. Pass new rows to `orders.update` and call `orders.destroy()` on teardown.',
  angular:
    'Import Orders into a standalone parent and add `<app-orders />`. Set a fresh rows signal value for each update. Read `gridInstance` after render. Angular releases extensions through DestroyRef.',
  vue:
    'Save the example as orders.ts. Import Orders into a Vue single-file component and render `<Orders />`. Replace rows with a fresh array. Vue releases the grid when the component unmounts.',
  react:
    'Render `<Orders />` in your root. Use data for parent replacements or defaultData for an initial value only. Keep components stable. Strict Mode can mount a second instance. Effect cleanup releases each grid.',
};
const fence = (type, text) => ['```' + type, text, '```'].join('\n');
export function guide(platform, paid, release) {
  const [name, support, lang] = platforms[platform];
  const wrapper = wrappers.includes(platform);
  const { version, coreVersion: core, sharedVersion: shared } = release;
  const packages = [`@zengrid/core@${core}`];
  if (wrapper) packages.push(`@zengrid/${platform}@${core}`);
  if (paid)
    packages.push(
      `@zengrid/shared@${shared}`,
      `./zengrid-license-${version}.tgz`,
      `./zengrid-enterprise-${version}.tgz`
    );
  const install = packages.join(' ');
  const edition = paid ? 'Enterprise' : 'Community';
  return [
    `Use ${name} with ${edition} ${paid ? version : core}. This example targets ${support}. Start in an app with a module bundler and choose one package manager.`,
    paid
      ? 'Verify the private archives and their signed checksums, then put both archives beside package.json. Keep them in private storage.'
      : '',
    fence('sh', 'npm install --save-exact ' + install + '\n# or\npnpm add --save-exact ' + install),
    platform === 'angular'
      ? 'Add these imports to the global src/styles.css file.\n\n' +
        fence(
          'css',
          "@import '@zengrid/core/styles.css';" + (paid ? "\n@import '@zengrid/enterprise/styles.css';" : '')
        )
      : '',
    '## Render and edit orders',
    details[platform] + ' Double-click a note and press Enter to commit. Escape cancels the edit.',
    paid
      ? 'Replace YOUR_LICENSE_KEY with the delivered key. Activate once at startup before constructing any licensed features. Each mounted grid needs its own stable highlight manager.'
      : '',
    fence(lang, sample(platform, paid)),
    '## Lifecycle and troubleshooting',
    (wrapper
      ? 'The wrapper mounts on the client. Render the same initial rows and markup on the server and client.'
      : 'In an SSR app, mount only after hydration and keep document access inside the client entry point.') +
      ' A blank grid usually means the stylesheet is missing or the host has zero height. Keep one matching Core installation. Check the error event and the console for failed data requests.',
    paid
      ? 'When migrating, keep the existing columns and data bindings. Install the two archives together, load Enterprise CSS after Core and add the provider and extension shown above. Catch activation errors before mounting. Check the key, feature entitlement and update cutoff. Renew or use a covered build.'
      : 'To migrate, keep the grid and add the matching private packages, global Enterprise stylesheet and activation call. Register the manager after the initial data and release it before grid destruction. Community requires no license.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function installationNotice(published, target) {
  const link = '[All installations](/guides/framework-installation/).';
  if (published === target) return link;
  return '**Release preview** · The versioned commands below target the candidate packages. ' +
    'Use them after publication or with a registry serving the tested archives. ' + link;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = read('../zengrid-enterprise/packages/enterprise/package.json').version;
  const release = { version, coreVersion: versions.core, sharedVersion: versions.shared };
  const published = read('../zengrid-website/package.json').dependencies['@zengrid/core'];
  const dir = resolve(root, '../zengrid-website/src/content/docs/guides');
  for (const [platform, [name]] of Object.entries(platforms))
    for (const paid of [false, true]) {
      const edition = paid ? 'Enterprise' : 'Community';
      const slug = platform + '-' + edition.toLowerCase();
      const page = [
        '---',
        'title: ' + name + ' installation for ZenGrid ' + edition,
        'description: Install ZenGrid ' +
          edition +
          ' in a ' +
          name +
          ' app, render custom cells and handle edits.',
        '---',
        '',
        "import DemoPlayground from '../../../components/docs/DemoPlayground.astro';",
        "import { installationExamples } from '../../../frameworks/installation-examples';",
        '',
        installationNotice(published, versions.core),
        '',
        guide(platform, paid, release),
        '',
        '[Switch to ' +
          (paid ? 'Community' : 'Enterprise') +
          '](/guides/' +
          platform +
          '-' +
          (paid ? 'community' : 'enterprise') +
          '/).',
        '',
        '## Try the grid',
        '',
        'Edit the sample data or change the row height below. The playground supplies the mount element' +
          (paid ? ' and its own evaluation license. Keep your key out of the editor.' : '.'),
        '',
        `<DemoPlayground variants={installationExamples('${platform}', ${paid})}${paid ? ' enterprise' : ''} />`,
        '',
      ].join('\n');
      const file = resolve(dir, slug + '.mdx');
      if (process.argv.includes('--write')) writeFileSync(file, page);
      else if (readFileSync(file, 'utf8') !== page) throw Error('Stale installation guide ' + slug);
    }
}
