const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const script = name => path.join(__dirname, '../scripts', name);

function sandbox(t) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ding skills '));
    t.after(() => fs.rmSync(home, {recursive: true, force: true}));
    return home;
}

test('headless skill registration preserves user entries', t => {
    const home = sandbox(t);
    const launcher = home + '/adw-ding';
    fs.writeFileSync(launcher, fs.readFileSync(script('adw-ding.in'), 'utf8')
        .replace('@DING_DATA@', home).replace('@APP_SCRIPT@', home + '/gjs'), {mode: 0o755});
    fs.copyFileSync(script('omarchy-skills.sh'), home + '/omarchy-skills.sh');
    for (const name of ['ldconfig', 'gjs', 'omarchy-agent-skills-link'])
        fs.writeFileSync(home + '/' + name, '#!/bin/sh\necho called >> "$HOME/called"\nexit 1\n', {mode: 0o755});

    function run(action, expected = 0) {
        const result = spawnSync(launcher, ['skill', action], {
            encoding: 'utf8', env: {HOME: home, PATH: home + ':/usr/bin'},
        });
        assert.equal(result.status, expected, result.stderr);
        assert.ok(!fs.existsSync(home + '/called'));
        return result.stdout;
    }

    if (process.getuid() === 0) {
        for (const action of ['install', 'status', 'uninstall'])
            run(action, 1);
        return;
    }

    run('unknown', 2);
    const skills = home + '/skills/';
    const widgets = skills + 'adw-ding-developer/adw-ding-webwidgets';
    for (const dir of [skills + 'adw-ding', skills + 'adw-ding-developer', widgets]) {
        fs.mkdirSync(dir, {recursive: true});
        fs.writeFileSync(dir + '/SKILL.md', '');
    }
    run('install', 1);
    assert.ok(!fs.existsSync(home + '/.codex'));
    const dirs = ['.agents', '.claude', '.codex', '.pi/agent', '.gemini/config',
        '.hermes', '.hermes/profiles/test profile'].map(dir => home + '/' + dir + '/skills');
    for (const dir of dirs)
        fs.mkdirSync(dir, {recursive: true});
    fs.mkdirSync(home + '/.hermes/profiles/empty');
    assert.equal(run('status').match(/^missing /gm).length, 21);
    run('install');
    assert.equal(run('install').match(/^installed /gm).length, 21);
    for (const dir of dirs)
        assert.equal(fs.readlinkSync(dir + '/adw-ding-webwidgets'), widgets);
    fs.renameSync(widgets, widgets + '.old');
    assert.equal(run('status').match(/^broken /gm).length, 7);
    run('uninstall');
    for (const dir of dirs)
        assert.deepEqual(fs.readdirSync(dir), []);
    run('install', 1);
    assert.deepEqual(fs.readdirSync(dirs[0]), []);
    fs.renameSync(widgets + '.old', widgets);

    const file = dirs[0] + '/adw-ding';
    const folder = dirs[0] + '/adw-ding-developer';
    const link = dirs[0] + '/adw-ding-webwidgets';
    fs.writeFileSync(file, 'mine');
    fs.mkdirSync(folder);
    fs.symlinkSync('unrelated', link);
    run('install', 1);
    assert.equal(run('status').match(/^conflict /gm).length, 3);
    run('uninstall');
    assert.equal(fs.readFileSync(file, 'utf8'), 'mine');
    assert.deepEqual(fs.readdirSync(folder), []);
    assert.equal(fs.readlinkSync(link), 'unrelated');
    assert.deepEqual(fs.readdirSync(home + '/.hermes/profiles/empty'), []);
});

test('Arch hook announces only initial Omarchy app installs', t => {
    const home = sandbox(t);
    const hook = fs.readFileSync(script('adw-ding.install'), 'utf8').replaceAll('/usr/', home + '/');
    function invoke(event) {
        const result = spawnSync('bash', ['-c', `
            systemctl() { echo "$1" >> "$HOME/actions"; }
            ${hook}
            ${event}
        `], {encoding: 'utf8', env: {HOME: home}});
        assert.equal(result.status, 0, result.stderr);
        return result.stdout;
    }
    fs.mkdirSync(home + '/bin');
    fs.mkdirSync(home + '/share/adw-ding', {recursive: true});
    const linker = home + '/bin/omarchy-agent-skills-link';
    fs.writeFileSync(linker, '', {mode: 0o755});
    assert.equal(invoke('post_install'), '');
    fs.writeFileSync(home + '/share/adw-ding/omarchy-skills.sh', '');
    assert.equal(invoke('post_install'), "Optional Omarchy agent integration available.\nRun 'adw-ding skill install' as your regular user.\n");
    assert.equal(invoke('post_upgrade'), '');
    assert.equal(invoke('post_remove'), '');
    fs.unlinkSync(linker);
    assert.equal(invoke('post_install'), '');
    assert.equal(fs.readFileSync(home + '/actions', 'utf8'), 'is-active\nrestart\n'.repeat(5));
});
