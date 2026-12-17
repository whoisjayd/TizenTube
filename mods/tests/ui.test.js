import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const bundle = new vm.Script(readFileSync(
    process.env.TIZENTUBE_TEST_BUNDLE || new URL('../../dist/userScript.js', import.meta.url),
    'utf8'
));

function eventTarget() {
    const listeners = new Map();
    return {
        addEventListener(type, listener) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(listener);
        },
        dispatch(type, event) {
            for (const listener of listeners.get(type) || []) listener(event);
        },
    };
}

function element() {
    return {
        ...eventTarget(),
        style: {},
        children: [],
        classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
        appendChild(child) { this.children.push(child); },
        setAttribute() {},
    };
}

// A fully loaded page, same shape as the one in startup.test.js.
function page(config = {}, extras = {}) {
    const document = {
        ...eventTarget(),
        readyState: 'complete',
        documentElement: element(),
        head: element(),
        body: element(),
        createElement: element,
        // core-js's Promise polyfill (Chrome 47 target) schedules microtasks with a text node.
        createTextNode: () => ({}),
        querySelector: () => null,
        getElementById: () => null,
    };
    const context = vm.createContext({
        DOMException, // browsers have it; core-js's DOMException polyfill builds on the native one
        ...eventTarget(),
        document,
        navigator: { language: 'en-US', userAgent: 'Tizen' },
        location: { hostname: 'www.youtube.com', href: 'https://www.youtube.com/tv', hash: '' },
        localStorage: { 'ytaf-configuration': JSON.stringify(config) },
        console: { log() {}, info() {}, warn() {}, error() {} },
        setTimeout() {},
        setInterval() {},
        clearTimeout() {},
        clearInterval() {},
        fetch() {},
        CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
        MutationObserver: class { observe() {} },
        Element: class {},
        CSS: { registerProperty() {} },
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        ...extras,
    });
    vm.runInContext('window = self = globalThis;', context);
    bundle.runInContext(context);
    return context;
}

test('the global JSON.parse hook passes through JSON that is not a guide response', () => {
    const context = page();
    for (const text of ['null', '0', 'true', '"x"', '[]', '{}', '{"items":[]}', '{"items":[1,null]}']) {
        context.text = text;
        assert.doesNotThrow(() => vm.runInContext('JSON.parse(text)', context), `JSON.parse(${text})`);
    }
    context.text = '{"items":[]}';
    assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('JSON.parse(text)', context))), { items: [] });
});

test('guide responses with a non-section entry after the first section survive the hook', () => {
    const context = page({ sidebarContentsOrder: [] });
    context.text = JSON.stringify({
        items: [
            { guideSectionRenderer: { items: [
                { guideEntryRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'FEwhat_to_watch' } } } },
            ] } },
            { guideCollapsibleSectionRenderer: {} },
        ],
    });
    const guide = vm.runInContext('JSON.parse(text)', context);
    assert.equal(guide.items.length, 2);
    assert.equal(guide.items[0].guideSectionRenderer.items.length, 1);
});


test('sidebar Refresh entry: off by default, last when on, never duplicated by sorting or hiding', () => {
    const guideText = JSON.stringify({ items: [{ guideSectionRenderer: { items: [
        { guideEntryRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'FEwhat_to_watch' } }, formattedTitle: { simpleText: 'Home' } } },
        { guideEntryRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'FEsubscriptions' } }, formattedTitle: { simpleText: 'Subs' } } },
    ] } }] });
    const titles = (config) => {
        const context = page(config);
        context.text = guideText;
        const guide = vm.runInContext('JSON.parse(text)', context);
        return Array.from(guide.items[0].guideSectionRenderer.items, (i) => i.guideEntryRenderer.formattedTitle.simpleText);
    };
    assert.deepEqual(titles({}), ['Home', 'Subs']);
    assert.deepEqual(titles({ showSidebarRefresh: true }), ['Home', 'Subs', 'Refresh']);
    assert.deepEqual(titles({ showSidebarRefresh: true, sidebarContentsOrder: ['FEsubscriptions', 'FEwhat_to_watch'] }), ['Subs', 'Home', 'Refresh']);
    assert.deepEqual(titles({ showSidebarRefresh: true, disabledSidebarContents: ['FEsubscriptions'] }), ['Home', 'Refresh']);
    // Parsing the same response twice must not stack entries.
    const context = page({ showSidebarRefresh: true });
    context.text = guideText;
    vm.runInContext('JSON.parse(text)', context);
    const again = vm.runInContext('JSON.parse(text)', context);
    assert.equal(again.items[0].guideSectionRenderer.items.length, 3);
});

test('held sidebar commands (Shorts, Refresh) wait for OK and are dropped by any other key', () => {
    const ticks = [];
    const timers = [];
    const ran = [];
    const original = (cmd) => { ran.push(cmd); return true; };
    const context = page({}, {
        setInterval: (fn) => { ticks.push(fn); return 1; },
        clearInterval() {},
        setTimeout: (fn) => { timers.push(fn); return timers.length; },
        _yttv: { app: { instance: { resolveCommand: original } } },
    });
    context.document.querySelector = (selector) => (selector === 'video' ? { ...element(), classList: { add() {}, remove() {}, contains: () => false }, paused: false } : null);
    for (const tick of ticks) { try { tick(); } catch { /* timers unrelated to the patch may need more of the page */ } }
    timers.length = 0;
    const flush = () => timers.splice(0).forEach((fn) => fn());
    const patched = context._yttv.app.instance.resolveCommand;
    const shorts = { reelWatchEndpoint: { watchEndpointSource: 'REEL_WATCH_ENDPOINT_SOURCE_SHORTS_PIVOT_BAR' } };
    const refresh = { customAction: { action: 'REFRESH_HOME' } };

    for (const command of [shorts, refresh]) {
        ran.length = 0;
        context.dispatch('keydown', { keyCode: 39 }); // any other key ends the replay window of the previous OK
        patched(command);
        assert.equal(ran.length, 0, 'focus alone must not run it');
        context.dispatch('keydown', { keyCode: 40 });
        context.dispatch('keydown', { keyCode: 13 });
        flush();
        assert.equal(ran.length, 0, 'a key in between cancels it');

        patched(command);
        context.dispatch('keydown', { keyCode: 13 });
        flush();
        assert.equal(ran.length, 1, 'OK runs it once');
        assert.equal(ran[0], command);
    }
});
