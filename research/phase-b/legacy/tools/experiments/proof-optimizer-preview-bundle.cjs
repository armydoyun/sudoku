// Local test-only module adapter for an offline Chromium page. Uses TypeScript's CommonJS transform.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []);
const modules = walk('js').filter(p => !p.endsWith('/bundle.js')).map(p => {
    let source = fs.readFileSync(path.join(root, p), 'utf8');
    if (p === 'js/hint-preview/main.js') {
        const old = 'const game = createPractice(t.id, view.sequence);\n  const scene = game && practiceScene(game);';
        if (!source.includes(old)) throw Error('preview fixture hook changed');
        source = source.replace(old, 'const { game, scene } = globalThis.previewFixture;');
        source = source.replace('if (location.hash.slice(1) !== id)', 'if (false)');
        source = source.replace('const fromHash = location.hash.slice(1);', 'const fromHash = globalThis.previewFixture.scene.step.technique;');
    }
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, removeComments: true } });
    return `${JSON.stringify(p)}: function(require,module,exports){\n${outputText}\n}`;
});
console.log(`globalThis.loadLocal = (() => {const modules = {${modules.join(',\n')}}; const cache = {}; const resolve = (base, ref) => {const p=base.split('/');p.pop();for(const s of ref.split('/')) {if(s==='..')p.pop();else if(s!=='.')p.push(s);}return p.join('/');};function load(id){if(cache[id])return cache[id].exports;if(!modules[id])throw Error('missing '+id);const m=cache[id]={exports:{}};modules[id](ref=>load(resolve(id,ref)),m,m.exports);return m.exports;}return load;})();`);
