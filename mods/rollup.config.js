import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import getBabelOutputPlugin, { babel } from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

export default {
    input: "userScript.js",
    output: { file: "../dist/userScript.js", format: "iife" },
    plugins: [
        json(),
        string({
            include: "**/*.css",
        }),
        // Adds only the core-js polyfills our own code needs on a Chrome 47 TV (Object.values, padStart, ...).
        // Syntax is lowered separately by the output pass below, which also covers node_modules.
        babel({
            babelHelpers: 'bundled',
            exclude: /node_modules/,
            presets: [
                ['@babel/preset-env', {
                    targets: 'Chrome 47',
                    useBuiltIns: 'usage',
                    corejs: '3.46',
                    modules: false,
                    // Spec-edge fixes and newer APIs our code never touches; each one costs bytes on every TV.
                    exclude: [
                        /^web\.url/, // Chrome 47 has URL natively; only hostname and search are read
                        /^es\.(error\.cause|array\.(concat|slice|splice|map|filter|reduce|index-of|unshift|push)|regexp\.(constructor|exec|test|to-string)|string\.(match|replace|search|split)|iterator\..*|set\..*|json\.stringify|symbol\.description|array\.unscopables\.flat|regexp\.(dot-all|sticky)|reflect\.to-string-tag)$/,
                        /^esnext\./, /^web\.dom-exception\./, /^web\.url-search-params\.(delete|has|size)$/, /^web\.url\.to-json$/,
                    ],
                }],
            ],
        }),
        nodeResolve({
            browser: true,
            preferBuiltins: false,
        }),
        commonjs({
            include: /node_modules/,
            transformMixedEsModules: true,
        }),
        getBabelOutputPlugin({
            babelHelpers: 'bundled',
            presets: [
                ['@babel/preset-env', {
                    targets: 'Chrome 47',
                }],
            ],
        }),
        terser({
            ecma: '5',
            mangle: true,
            compress: { passes: 2 },
            format: { comments: false },
        }),
        replace({
            preventAssignment: true,
            '__TUBE_VERSION__': JSON.stringify(version),
            '\uFFFF': '\u0000',
        })
    ]
};