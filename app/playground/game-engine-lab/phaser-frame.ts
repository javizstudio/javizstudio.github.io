// The "real Phaser" view: the learner's code runs in a sandboxed iframe with the real Phaser library
// loaded from a CDN at run time (nothing is bundled into this site). Needs an internet connection.
// The iframe reports back with postMessage: { lab: "ready" | "error" | "cdn-failed", message }.

import { ASSETS } from "./assets";

export const PHASER_VERSION = "4.2.1";
export const PHASER_CDN = `https://cdn.jsdelivr.net/npm/phaser@${PHASER_VERSION}/dist/phaser.min.js`;

const safe = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

export function buildFrameHtml(js: string, overrides: Record<string, string> = {}): string {
    const assets: Record<string, string> = {};
    for (const [name, def] of Object.entries(ASSETS)) assets[name] = def.svg;
    for (const [name, svg] of Object.entries(overrides)) assets[name] = svg;
    return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#0f172a;overflow:hidden}body{display:flex;align-items:center;justify-content:center}canvas{max-width:100%;max-height:100%;width:auto!important;height:auto!important;touch-action:none}</style>
</head><body>
<script src="${PHASER_CDN}" onerror="parent.postMessage({lab:'cdn-failed',message:'Could not load Phaser from the CDN'},'*')"></script>
<script>
(function () {
    function say(type, msg) { try { parent.postMessage({ lab: type, message: String(msg || '') }, '*'); } catch (e) {} }
    if (typeof Phaser === 'undefined') { say('cdn-failed', 'Phaser did not load'); return; }
    var SVGS = ${safe(JSON.stringify(assets))};
    var urls = {};
    function urlFor(u) {
        var name = String(u).split(/[?#]/)[0].split('/').pop().replace(/\\.[a-z0-9]+$/i, '').toLowerCase();
        if (!SVGS[name]) return u;
        if (!urls[name]) urls[name] = URL.createObjectURL(new Blob([SVGS[name]], { type: 'image/svg+xml' }));
        return urls[name];
    }
    var addFile = Phaser.Loader.LoaderPlugin.prototype.addFile;
    Phaser.Loader.LoaderPlugin.prototype.addFile = function (file) {
        (Array.isArray(file) ? file : [file]).forEach(function (f) { if (f && typeof f.url === 'string') f.url = urlFor(f.url); });
        return addFile.call(this, file);
    };
    var Base = Phaser.Game;
    Phaser.Game = class LabGame extends Base {
        constructor(config) {
            super(Object.assign({ parent: document.body }, config, { audio: { noAudio: true } }));
            say('ready', '');
        }
    };
    window.addEventListener('error', function (e) { say('error', e.message); });
    window.addEventListener('unhandledrejection', function (e) { say('error', e.reason && e.reason.message || e.reason); });
    var ticks = 0;
    function __tick() { if (++ticks > 20000000) throw new Error('A loop ran too many times. Does it ever stop?'); }
    try {
        (function (Phaser, __tick) {"use strict";
${safe(js)}
        })(Phaser, __tick);
    } catch (e) { say('error', e && e.message); }
})();
</script>
</body></html>`;
}
