// Pure helpers for scripts/translate.mjs, kept free of I/O so tests can drive them with a fake translator.

export const PROTECTED_TERMS = ['TizenTube', 'TizenBrew', 'SponsorBlock', 'DeArrow', 'YouTube', 'GitHub', 'Cobalt', 'ttrestore'];

// Ways to hide a placeholder from the translator, tried in order for a string whose first attempt lost something.
export const MASKS = [(i) => `{${i}}`, (i) => `[${i}]`, (i) => `__${i}__`];

export function flatten(tree, prefix = '', out = {}) {
    for (const key of Object.keys(tree)) {
        if (key.indexOf('__') === 0) continue;
        const value = tree[key];
        const path = prefix ? `${prefix}.${key}` : key;
        if (typeof value === 'string') out[path] = value;
        else if (value && typeof value === 'object') flatten(value, path, out);
    }
    return out;
}

export function unflatten(flat) {
    const root = {};
    for (const path of Object.keys(flat).sort()) {
        const parts = path.split('.');
        let node = root;
        for (let i = 0; i < parts.length - 1; i++) {
            if (typeof node[parts[i]] !== 'object') node[parts[i]] = {};
            node = node[parts[i]];
        }
        node[parts[parts.length - 1]] = flat[path];
    }
    return root;
}

const PLACEHOLDER = /\{\{\s*\w+\s*\}\}/g;

export function placeholderSet(text) {
    return (String(text).match(PLACEHOLDER) || [])
        .map((p) => p.replace(/\s+/g, ''))
        .sort()
        .join('|');
}

// Strings with nothing to translate (only placeholders, numbers or symbols) are copied as they are.
export function needsTranslation(text) {
    return /[A-Za-z]{2,}/.test(String(text).replace(PLACEHOLDER, ''));
}

// Replaces placeholders and protected product names with numbered tokens; returns the masked text and how to restore it.
export function mask(text, maskFn) {
    const originals = [];
    const take = (match) => {
        originals.push(match);
        return maskFn(originals.length - 1);
    };
    let masked = String(text).replace(PLACEHOLDER, take);
    for (const term of PROTECTED_TERMS) {
        masked = masked.split(term).reduce((acc, part, index) => (index === 0 ? part : acc + take(term) + part), '');
    }
    return { masked, originals };
}

export function unmask(text, originals, maskFn) {
    let result = String(text);
    for (let i = 0; i < originals.length; i++) {
        const token = maskFn(i);
        if (result.indexOf(token) === -1) return null; // a token was lost or altered
        result = result.split(token).join(originals[i].replace(/\{\{\s*(\w+)\s*\}\}/, '{{$1}}'));
    }
    return result;
}

// A translation is accepted only if it kept every placeholder, is not empty, and does not still contain a mask token.
export function acceptable(english, translated) {
    if (typeof translated !== 'string' || !translated.trim()) return false;
    if (placeholderSet(english) !== placeholderSet(translated)) return false;
    if (/\{\d+\}|\[\d+\]|__\d+__/.test(translated) && !/\{\d+\}|\[\d+\]|__\d+__/.test(english)) return false;
    return true;
}

// Which keys need translating: new or changed English text (compared by the hash saved with the last run of this language),
// or keys the language file does not have yet.
export function plan(current, previousHashes, existing, force, hashFn) {
    const todo = [];
    for (const key of Object.keys(current)) {
        const changed = previousHashes[key] !== hashFn(current[key]);
        if (force || changed || !Object.prototype.hasOwnProperty.call(existing, key)) todo.push(key);
    }
    return todo;
}

// Translates `keys` with `backend(code, texts) -> Promise<texts>`, retrying with other masks for strings that came back damaged.
export async function translateKeys(code, keys, english, backend) {
    const result = {};
    const failed = [];
    let pending = [];
    for (const key of keys) {
        if (!needsTranslation(english[key])) result[key] = english[key];
        else pending.push(key);
    }
    for (let attempt = 0; attempt < MASKS.length && pending.length; attempt++) {
        const maskFn = MASKS[attempt];
        const prepared = pending.map((key) => mask(english[key], maskFn));
        const output = await backend(
            code,
            prepared.map((p) => p.masked)
        );
        const retry = [];
        pending.forEach((key, index) => {
            const restored = unmask(output[index], prepared[index].originals, maskFn);
            if (restored !== null && acceptable(english[key], restored)) result[key] = restored;
            else retry.push(key);
        });
        pending = retry;
    }
    failed.push(...pending);
    return { result, failed };
}

export function applyOverrides(flat, overrides, english) {
    const merged = Object.assign({}, flat);
    for (const key of Object.keys(overrides)) {
        if (Object.prototype.hasOwnProperty.call(english, key) && acceptable(english[key], overrides[key])) merged[key] = overrides[key];
    }
    return merged;
}
