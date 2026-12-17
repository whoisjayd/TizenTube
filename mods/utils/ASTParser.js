// AST Parser for TizenTube, used for finding code patterns
// You may call me insane for this.

import { parse } from 'acorn';

const OPTIONS = { ecmaVersion: 'latest', ranges: true, allowReturnOutsideFunction: true };

// Method source (`foo(a){...}`) is not a valid program on its own, so retry wrapped in parentheses.
function parseSource(code) {
    const attempts = [
        [code, 0, 'script'],
        ['(' + code + ')', 1, 'script'],
        [code, 0, 'module'],
        ['(' + code + ')', 1, 'module'],
    ];
    let first;
    for (const [src, offset, sourceType] of attempts) {
        try {
            return { ast: parse(src, { ...OPTIONS, sourceType }), wrapOffset: offset };
        } catch (e) {
            first = first || e;
        }
    }
    throw first;
}

function visit(node, fn) {
    if (!node || typeof node.type !== 'string') return;
    fn(node);
    for (const key in node) {
        const child = node[key];
        if (Array.isArray(child)) child.forEach(c => visit(c, fn));
        else if (child && typeof child === 'object') visit(child, fn);
    }
}

// Extract assignment RHS sources and inner returned functions (IIFEs)
export function extractAssignedFunctions(code) {
    const original = code;
    const { ast, wrapOffset } = parseSource(code);

    const out = [];

    visit(ast, function (node) {
        if (node.type !== 'AssignmentExpression') return;
        const rhs = node.right;
        if (!rhs || !rhs.range) return;
        const rhsSrc = original.slice(rhs.range[0] - wrapOffset, rhs.range[1] - wrapOffset);
        let inner = null;

        if (rhs.type === 'CallExpression' && rhs.callee && rhs.callee.type === 'FunctionExpression' && rhs.callee.body) {
            let stm = rhs.callee.body.body || [];
            for (let i = 0; i < stm.length; i++) {
                let s = stm[i];
                if (s.type === 'ReturnStatement' && s.argument && s.argument.range) {
                    inner = original.slice(s.argument.range[0] - wrapOffset, s.argument.range[1] - wrapOffset);
                    break;
                }
            }
        } else if (rhs.type === 'FunctionExpression' || rhs.type === 'ArrowFunctionExpression') {
            inner = rhsSrc;
        }

        out.push({
            left: node.left && node.left.range ? original.slice(node.left.range[0] - wrapOffset, node.left.range[1] - wrapOffset) : null,
            rhs: rhsSrc,
            returned: inner
        });
    });

    return out;
}