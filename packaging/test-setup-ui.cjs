/* Offline installer UI fixture. No browser, application, native bridge, or OS calls. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ui = path.join(__dirname, '../crates/nullora-setup/ui');
const html = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
const source = fs.readFileSync(path.join(ui, 'setup.js'), 'utf8').replace(/^import .*;\r?\n/gm, '');

function deferred() {
    let resolve, reject;
    const promise = new Promise((ok, error) => {resolve = ok; reject = error;});
    return {promise, resolve, reject};
}

function harness({info = {}, waitForInfo, nativeOpen, nativeClose, nativeSetup} = {}) {
    class Element {
        constructor() {this.dataset = {}; this.listeners = new Map(); this.textContent = ''; this.disabled = false; this.hidden = false; this.checked = false;}
        addEventListener(name, fn) {this.listeners.set(name, fn);}
        emit(name) {return this.listeners.get(name)?.();}
        setAttribute() {}
        focus() {}
        getAnimations() {return [];}
        animate() {}
        querySelectorAll() {return [];}
        get selectedOptions() {return this.options.filter((option) => option.value === this.value);}
    }
    const ids = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id]) => [id, new Element()]));
    const el = (id) => {
        assert.ok(ids.has(id), 'Missing fixture element: ' + id);
        return ids.get(id);
    };
    function select(id, choices, value) {
        const node = el(id);
        node.options = choices.map(value => ({value, textContent: value}));
        node.value = value;
    }
    select('language', ['en','ru'], 'en');
    select('setup-theme', ['system','dark','light'], 'system');
    select('setup-motion', ['adaptive','max','balanced','minimal','static'], 'adaptive');
    const config = {
        mode: 'install', version: '2.0.0-beta.1', russian: false,
        path: 'C:/Fixture/Nullora', installed: false,
        desktop_link: true, startup: false, package_valid: true, webview2: true,
        ...info,
    };
    const calls = [];
    const core = {
        Channel: class {constructor(fn) {this.notify = fn;}},
        async invoke(command, args) {
            calls.push(command);
            if (command === 'setup_info') return waitForInfo ? waitForInfo.promise : config;
            if (command === 'run_setup') {
                assert.equal(args.options.accepted, config.mode === 'install');
                args.onStarted.notify();
                return nativeSetup ? nativeSetup() : {startup_saved: true};
            }
            if (command === 'open_installed') return nativeOpen ? nativeOpen() : undefined;
            if (command === 'close_setup') return nativeClose ? nativeClose() : undefined;
            throw new Error('Unexpected mocked command ' + command);
        },
    };
    const document = {getElementById: el, querySelector: () => new Element(), documentElement: new Element()};
    const ctx = vm.createContext({
        document, window: {__TAURI__: {core}},
        matchMedia: () => ({matches: false, addEventListener() {}}),
        fx: {init() {}, on() {}, tier: () => 0, active: () => false, setMode() {}},
        trackButtonLight() {}, mountParticles: () => ({setActive() {}}),
        updateStepTrack() {}, refreshPalette() {}, documentMarkup() {},
        Stage: class {set() {} pulse() {}},
    });
    const ready = vm.runInContext('(async () => {\n' + source + '\n})()', ctx);
    return {el, cfg: config, calls, ready};
}

async function reachDone(h) {
    await h.ready;
    await h.el('action').emit('click'); // Welcome -> License or Options
    if (h.cfg.mode === 'install') {
        assert.equal(h.el('action').disabled, true, 'license consent gates next step');
        h.el('accepted').checked = true;
        h.el('accepted').emit('change');
        assert.equal(h.el('action').disabled, false);
        await h.el('action').emit('click'); // License -> Options
    }
    await h.el('action').emit('click'); // Options -> Review
    await h.el('action').emit('click'); // Review -> Done
}

test('installer does not discard a manual language choice while setup_info is loading', async () => {
    const waitForInfo = deferred();
    const h = harness({waitForInfo});
    h.el('language').value = 'ru';
    h.el('language').emit('change');
    waitForInfo.resolve(h.cfg);
    await h.ready;
    assert.equal(h.el('language').value, 'ru');
    assert.equal(h.el('heading').textContent, 'Установка Nullora');
});

test('rapid Done clicks launch at most one app instance and disable controls', async () => {
    const pending = deferred();
    const h = harness({nativeOpen: () => pending.promise});
    await reachDone(h);
    const first = h.el('action').emit('click');
    const second = h.el('action').emit('click');
    const count = h.calls.filter(c => c === 'open_installed').length;
    const disabled = h.el('action').disabled;
    pending.resolve();
    await Promise.all([first, second]);
    assert.equal(count, 1);
    assert.equal(disabled, true);
    assert.equal(h.calls.filter(c => c === 'close_setup').length, 1);
});

test('if app starts but closing fails, only Close stays available, not a second launch', async () => {
    let closes = 0;
    const h = harness({nativeClose: () => {if (++closes === 1) throw Error('mock close failure');}});
    await reachDone(h);
    await h.el('action').emit('click');
    assert.equal(h.el('action').hidden, true);
    assert.equal(h.el('cancel').disabled, false);
    assert.equal(h.el('error').textContent, 'Could not close the setup window. Please try again.');
    await h.el('cancel').emit('click');
    assert.equal(h.calls.filter(c => c === 'open_installed').length, 1);
    assert.equal(closes, 2);
});

test('failed open can be retried; setup success is retained', async () => {
    let opened = 0;
    const h = harness({nativeOpen: () => {if (++opened === 1) throw Error('mock open failure');}});
    await reachDone(h);
    await h.el('action').emit('click');
    assert.equal(h.el('action').hidden, false);
    assert.equal(h.el('action').disabled, false);
    assert.match(h.el('error').textContent, /Could not open/);
    await h.el('action').emit('click');
    assert.equal(opened, 2);
    assert.equal(h.calls.filter(c => c === 'run_setup').length, 1);
});

test('uninstall completion offers no Open action', async () => {
    const h = harness({info: {mode: 'uninstall', installed: true, webview2: false}});
    await reachDone(h);
    assert.equal(h.el('action').hidden, true);
    assert.equal(h.el('cancel').textContent, 'Close');
    assert.equal(h.calls.filter(c => c === 'run_setup').length, 1);
});
test('license checkbox and Back cannot navigate during a pending Close', async () => {
    const pending = deferred();
    const h = harness({nativeClose: () => pending.promise});
    await h.ready;
    await h.el('action').emit('click'); // License
    const closing = h.el('cancel').emit('click');
    h.el('accepted').checked = true;
    h.el('accepted').emit('change');
    const blockedAction = h.el('action').disabled;
    const blockedBack = h.el('back').disabled;
    h.el('back').emit('click'); // an already queued event
    const second = h.el('cancel').emit('click');
    pending.reject(Error('mock close failure'));
    await Promise.all([closing, second]);
    assert.equal(blockedAction, true);
    assert.equal(blockedBack, true);
    assert.equal(h.calls.filter(c => c === 'close_setup').length, 1);
    assert.equal(h.el('heading').textContent, 'License and network warning');
    assert.equal(h.el('cancel').disabled, false);
    assert.equal(h.el('action').disabled, false);
});
