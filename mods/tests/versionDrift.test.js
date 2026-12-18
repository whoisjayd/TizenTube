import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECK_EVERY_MS, isDue, newerVersion } from '../utils/versionDrift.js';

test('a newer repository version is reported, an equal or older one is not', () => {
    assert.equal(newerVersion('2.3.0', '2.3.1'), '2.3.1');
    assert.equal(newerVersion('2.3.0', '2.10.0'), '2.10.0');
    assert.equal(newerVersion('2.3.0', '2.3.0'), null);
    assert.equal(newerVersion('2.3.1', '2.3.0'), null);
    assert.equal(newerVersion('dev', '9.9.9'), null);
    assert.equal(newerVersion('2.3.0', undefined), null);
    assert.equal(newerVersion('2.3.0', 'garbage'), null);
});

test('the check runs at most once every 12 hours and survives a clock that went backwards', () => {
    const now = 1_000_000_000_000;
    assert.equal(isDue(0, now), true);
    assert.equal(isDue(undefined, now), true);
    assert.equal(isDue(now - 1000, now), false);
    assert.equal(isDue(now - CHECK_EVERY_MS - 1, now), true);
    assert.equal(isDue(now + 5000, now), true);
});

test('the built bundle carries the package version, so a stale dist cannot pass for a release', () => {
    const version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
    const bundle = readFileSync(new URL('../../dist/userScript.js', import.meta.url), 'utf8');
    assert.ok(bundle.includes(`"${version}"`), `dist/userScript.js does not contain "${version}"`);
});
