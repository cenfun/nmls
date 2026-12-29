
const fs = require('fs');
const Util = require('./util.js');

const progressInfo = {
    loaded: 0,
    total: 0
};

const showProgress = (moduleName) => {
    Util.showProgress(progressInfo.loaded, moduleName);
};


// =====================================================================================================

const parseModule = async (nmInfo, mPath, PJ, isNested) => {
    const moduleInfo = {
        size: 0,
        files: 0,
        deps: 0,
        nested: 0,
        dSize: 0,
        isNested: Boolean(isNested)
    };
    Util.setModuleInfo(moduleInfo, PJ);

    const relPath = Util.relativePath(mPath, nmInfo.nmPath);
    moduleInfo.path = relPath;
    nmInfo.map[relPath] = moduleInfo;

    // nested node_modules
    const nmPath = Util.getNmPath(mPath);

    showProgress(moduleInfo.name);

    await dirInfoHandler(moduleInfo, mPath, {
        skipModules: Boolean(nmPath)
    });

    if (nmPath) {
        await forEachNm(nmInfo, nmPath, true);
    }

};

const parseLink = (nmInfo, mPath, realRoot, linkedPackages) => {
    // real path, resolve the symlink fully so relative targets work
    // (pnpm / npm link use relative symlinks, readlinkSync would return a
    // relative path that can NOT be resolved against the current working dir)
    let realPath;
    try {
        realPath = fs.realpathSync(mPath);
    } catch (e) {
        Util.log(`[nmls] ERROR: read real path: ${mPath}`);
        return;
    }
    const relPath = Util.relativePath(mPath, nmInfo.nmPath);
    const target = Util.relativePath(realPath, realRoot);
    // pnpm links share the store entry and resolve dependencies from there.
    if (target.startsWith('.pnpm/') && nmInfo.map[target]) {
        nmInfo.map[relPath] = nmInfo.map[target];
        return;
    }

    // A workspace package can be linked from both the root and store entries.
    const existing = linkedPackages.get(realPath);
    if (existing) {
        if (existing.path.startsWith('.pnpm/') && !relPath.startsWith('.pnpm/')) {
            existing.path = relPath;
        }
        nmInfo.map[relPath] = existing;
        return;
    }

    const PJ = Util.getPackageJson(mPath);
    if (!PJ) {
        return;
    }
    const linkInfo = {
        size: 0,
        files: 0,
        deps: 0,
        nested: 0,
        dSize: 0,
        isLink: true,
        realPath,
        path: relPath
    };
    Util.setModuleInfo(linkInfo, PJ);
    linkedPackages.set(realPath, linkInfo);
    nmInfo.map[relPath] = linkInfo;
};

// =====================================================================================================

const dirInfoHandler = async (info, dir, options = {}) => {
    const list = readDir(dir);

    for (const item of list) {
        const itemName = item.name;
        const itemPath = `${dir}/${itemName}`;

        if (item.isFile()) {
            await fileInfoHandler(info, itemPath);
            continue;
        }

        if (item.isDirectory()) {

            if (itemName === 'node_modules') {
                if (options.skipModules) {
                    continue;
                }
                // Each pnpm store entry has a package and links to its dependencies.
                if (options.pnpm) {
                    await forEachNm(info, itemPath);
                    continue;
                }
            }

            await dirInfoHandler(info, itemPath, {
                pnpm: options.pnpm
            });
        }
    }

};

const fileInfoHandler = async (info, p) => {
    info.files += 1;
    const stats = await Util.stat(p);
    if (stats) {
        info.size += stats.size;
    }
};

const readDir = (dir) => {
    try {
        return fs.readdirSync(dir, {
            withFileTypes: true
        });
    } catch (e) {
        Util.log(`[nmls] ERROR: read dir: ${dir}`);
        return [];
    }
};

// =====================================================================================================

const forEachNsNm = async (nmInfo, nsPath, isNested) => {
    const list = readDir(nsPath);

    for (const item of list) {
        const itemName = item.name;
        const itemPath = `${nsPath}/${itemName}`;

        if (item.isSymbolicLink()) {
            nmInfo.links.push(itemPath);
            continue;
        }
        if (item.isFile()) {
            await fileInfoHandler(nmInfo, itemPath);
            continue;
        }
        if (item.isDirectory()) {

            const PJ = Util.getPackageJson(itemPath);
            if (PJ) {
                await parseModule(nmInfo, itemPath, PJ, isNested);
                continue;
            }

            // other folder
            await dirInfoHandler(nmInfo, itemPath);

        }
    }
};

// forEach item in node_modules
const forEachNm = async (nmInfo, nmPath, isNested) => {

    const list = readDir(nmPath);

    progressInfo.total += list.length;
    Util.setProgressTotal(progressInfo.total);

    for (const item of list) {

        const itemName = item.name;
        const itemPath = `${nmPath}/${itemName}`;
        progressInfo.loaded += 1;

        // .package-lock.json
        if (item.isFile()) {
            await fileInfoHandler(nmInfo, itemPath);
            continue;
        }
        if (item.isDirectory()) {

            if (itemName.startsWith('@')) {
                await forEachNsNm(nmInfo, itemPath, isNested);
                continue;
            }

            const PJ = Util.getPackageJson(itemPath);
            if (PJ) {
                await parseModule(nmInfo, itemPath, PJ, isNested);
                continue;
            }

            // other folder like .bin .cache
            await dirInfoHandler(nmInfo, itemPath, {
                pnpm: itemName === '.pnpm'
            });
            continue;
        }

        if (item.isSymbolicLink()) {
            nmInfo.links.push(itemPath);
        }

    }

};


const getNmInfo = async (nmPath) => {

    // reset progress state for repeated calls
    progressInfo.loaded = 0;
    progressInfo.total = 0;

    const nmInfo = {
        // module path => info
        map: {},
        links: [],

        // for rel path
        nmPath,

        modules: 0,
        size: 0,
        files: 0
    };

    await forEachNm(nmInfo, nmPath);

    // Targets can appear later in the directory listing than their links.
    if (nmInfo.links.length) {
        const realRoot = fs.realpathSync(nmPath);
        const linkedPackages = new Map();
        nmInfo.links.forEach((link) => parseLink(nmInfo, link, realRoot, linkedPackages));
    }
    delete nmInfo.links;

    return nmInfo;
};

module.exports = getNmInfo;
