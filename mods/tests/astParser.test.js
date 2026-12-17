import test from 'node:test';
import assert from 'node:assert/strict';
import { extractAssignedFunctions } from '../utils/ASTParser.js';

test('finds assignments in a function expression', () => {
    const out = extractAssignedFunctions('function(a){ this.x = a; var f; f = function(){ return 1 }; }');
    assert.deepEqual(out.map(o => o.left), ['this.x', 'f']);
    assert.equal(out[1].returned, 'function(){ return 1 }');
});

test('returns the function an IIFE returns', () => {
    const out = extractAssignedFunctions('function(){ a.b = (function(){ var q=1; return function(z){ return z+q } })() }');
    assert.equal(out[0].returned, 'function(z){ return z+q }');
});

test('parses modern syntax that older parsers reject', () => {
    const out = extractAssignedFunctions('function(a){ this.v = a?.b ?? 3; this.g = async () => { await 1 }; }');
    assert.equal(out.length, 2);
    assert.equal(out[1].returned, 'async () => { await 1 }');
});

test('throws on unparseable input', () => {
    assert.throws(() => extractAssignedFunctions('function(){{{'));
});
