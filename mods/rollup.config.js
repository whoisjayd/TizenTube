import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import getBabelOutputPlugin, { babel } from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';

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
            '\uFFFF': '\u0000',
        })
    ]
};