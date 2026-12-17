import strings from './en.js';

// English is the only language. Looks up a dotted key ("settings.options.misc.title") and fills in
// {{name}} placeholders. With a `count`, "<key>_one" or "<key>_other" is preferred when it exists.
// A missing key returns the key itself, so a typo shows up on screen and never throws.
function lookup(key) {
  let node = strings;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, part)) return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function t(key, vars) {
  let text;
  if (vars && typeof vars.count === 'number') text = lookup(key + (vars.count === 1 ? '_one' : '_other'));
  if (text === undefined) text = lookup(key);
  if (text === undefined) return key;
  if (!vars) return text;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
}
