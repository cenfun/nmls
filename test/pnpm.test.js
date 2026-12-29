const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const NMLS = require('../lib/index.js');
const getNmInfo = require('../lib/get-nm-info.js');
const Util = require('../lib/util.js');

const fixture = (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nmls-'));
    t.after(() => fs.rmSync(root, {
        recursive: true,
        force: true
    }));
    const nm = path.join(root, 'node_modules');
    const pkg = (dir, name, version, dependencies) => {
        const dest = path.join(nm, dir);
        fs.mkdirSync(dest, {
            recursive: true
        });
        fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify({
            name,
            version,
            dependencies
        }));
    };
    const link = (dir, target) => {
        const dest = path.join(nm, dir);
        const source = path.join(nm, target);
        fs.mkdirSync(path.dirname(dest), {
            recursive: true
        });
        if (process.platform === 'win32') {
            fs.symlinkSync(source, dest, 'junction');
        } else {
            fs.symlinkSync(path.relative(path.dirname(dest), source), dest, 'dir');
        }
    };
    const scan = async () => {
        const info = await getNmInfo(nm);
        Util.endProgress();
        const nmls = new NMLS();
        nmls.collectAllDepsInfo(info);
        return {
            info,
            nmls
        };
    };
    return {
        pkg,
        link,
        scan
    };
};

test('pnpm resolves a scoped link and its own version of a shared dependency', async (t) => {
    const {
        pkg, link, scan
    } = fixture(t);
    const app = '.pnpm/@org+app@1.0.0/node_modules';
    const old = '.pnpm/dep@1.0.0/node_modules/dep';
    const current = '.pnpm/dep@2.0.0/node_modules/dep';
    pkg(`${app}/@org/app`, '@org/app', '1.0.0', {
        dep: '1.0.0',
        alias: 'npm:dep@1.0.0'
    });
    pkg(old, 'dep', '1.0.0');
    pkg(current, 'dep', '2.0.0');
    link('@org/app', `${app}/@org/app`);
    link('dep', current);
    link(`${app}/dep`, old);
    link(`${app}/alias`, old);
    link('.pnpm/node_modules/dep', current);

    const { info, nmls } = await scan();
    const parent = info.map['@org/app'];
    assert.ok(parent);
    assert.equal(info.map.dep.version, '2.0.0');
    const child = nmls.getModuleInfo('dep', parent.path, info.map);
    assert.equal(child.version, '1.0.0');
    assert.equal(parent.deps, 1);
    assert.equal(parent.dSize, child.size);
    assert.equal(info.modules, 3);
    assert.equal(info.files, 3);
    assert.equal(info.size, parent.size + child.size + info.map.dep.size);
});

test('pnpm cycles exclude the package itself and named results stay independent', async (t) => {
    const {
        pkg, link, scan
    } = fixture(t);
    const a = '.pnpm/a@1/node_modules/a';
    const b = '.pnpm/b@1/node_modules/b';
    pkg(a, 'a', '1.0.0', {
        b: '1'
    });
    pkg(b, 'b', '1.0.0', {
        a: '1'
    });
    link('a', a);
    link('alias', a);
    link('b', b);
    link('.pnpm/a@1/node_modules/b', b);
    link('.pnpm/b@1/node_modules/a', a);

    const { info, nmls } = await scan();
    nmls.showInfo = () => {};
    const rows = nmls.showNamesInfo(['a', 'alias', 'b'], info);
    assert.equal(rows[0].subs.length, 1);
    assert.doesNotThrow(() => JSON.stringify(rows));
    assert.equal(info.map.a.deps, 1);
    assert.equal(info.map.a.dSize, info.map.b.size);
});

test('pnpm workspace links count once and contribute size to dependents', async (t) => {
    const {
        pkg, link, scan
    } = fixture(t);
    const app = '.pnpm/app@1/node_modules';
    pkg(`${app}/app`, 'app', '1.0.0', {
        workspace: '1'
    });
    pkg('../workspace', 'workspace', '1.0.0');
    link('app', `${app}/app`);
    link('workspace', '../workspace');
    link(`${app}/workspace`, '../workspace');

    const { info } = await scan();
    assert.equal(info.map.app.dSize, info.map.workspace.size);
    assert.equal(info.modules, 2);
    assert.equal(info.files, 2);
});

test('npm still prefers a nested dependency over the root package', async (t) => {
    const { pkg, scan } = fixture(t);
    pkg('app', 'app', '1.0.0', {
        dep: '1.0.0'
    });
    pkg('app/node_modules/dep', 'dep', '1.0.0');
    pkg('dep', 'dep', '2.0.0');

    const { info, nmls } = await scan();
    const child = nmls.getModuleInfo('dep', 'app', info.map);
    assert.equal(child.version, '1.0.0');
    assert.equal(info.map.app.dSize, child.size);
    assert.equal(info.modules, 3);
    assert.equal(info.nested.modules, 1);
    assert.equal(info.files, 3);
});

test('a link outside the pnpm store still counts the linked package files', async (t) => {
    const {
        pkg, link, scan
    } = fixture(t);
    pkg('../workspace', 'workspace', '1.0.0');
    link('workspace', '../workspace');

    const { info } = await scan();
    assert.equal(info.map.workspace.isLink, true);
    assert.equal(info.map.workspace.files, 1);
    assert.equal(info.modules, 1);
    assert.equal(info.files, 1);
});
