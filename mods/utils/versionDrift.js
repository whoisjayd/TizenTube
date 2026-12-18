import { compareVersions } from './updateRelease.js';

// TizenBrew serves tube from jsDelivr, which can keep a branch file for up to 12 hours. When the repository already has a
// newer version than the build this TV is running, that is the cause; tell the person how to get it now.
export const REMOTE_PACKAGE_URL = 'https://raw.githubusercontent.com/whoisjayd/TizenTube/main/package.json';
export const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

// Returns the newer version string when the repository is ahead of this build, otherwise null.
export function newerVersion(running, remote) {
    if (typeof running !== 'string' || typeof remote !== 'string') return null;
    if (!/^\d+\.\d+\.\d+/.test(running) || !/^\d+\.\d+\.\d+/.test(remote)) return null;
    try {
        return compareVersions(remote, running) > 0 ? remote : null;
    } catch (err) {
        return null;
    }
}

export function isDue(lastCheck, now) {
    return !(typeof lastCheck === 'number' && lastCheck > 0 && now - lastCheck < CHECK_EVERY_MS && now >= lastCheck);
}
