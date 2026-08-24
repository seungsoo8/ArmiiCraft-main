#!/usr/bin/env node
// 임시 진단 스크립트 — 실행 후 삭제 예정
import fs from 'fs';
import { globSync } from 'fs';

function classify(p) {
    const buf = fs.readFileSync(p);
    const hasBom = buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
    const body = hasBom ? buf.subarray(3) : buf;
    const head = body.subarray(0, 200).toString('utf8');
    const trim = head.replace(/^\s+/, '');
    const leadWs = head.length - trim.length;
    const startsWithComment = trim.startsWith('<!--');
    const m = trim.match(/^<!DOCTYPE[^>]*>/i);
    const doctype = m ? m[0] : null;
    let cls;
    if (hasBom) cls = 'D-BOM';
    else if (leadWs > 0) cls = 'D-LEADWS';
    else if (startsWithComment) cls = 'D-COMMENT';
    else if (!doctype) cls = 'B-MISSING';
    else if (/HTML\s*4|XHTML|PUBLIC|SYSTEM|DTD/i.test(doctype)) cls = 'C-OLD';
    else cls = 'A-OK';
    return { cls, doctype, leadWs, hasBom };
}

const files = process.argv.slice(2);
const groups = {};
for (const f of files) {
    try {
        const r = classify(f);
        (groups[r.cls] = groups[r.cls] || []).push({ f, ...r });
    } catch (e) {
        console.error('ERR', f, e.message);
    }
}
for (const [k, arr] of Object.entries(groups).sort()) {
    console.log(`=== ${k} (${arr.length}) ===`);
    for (const x of arr) {
        const rel = x.f.replace(/.*armii[\\/]/, '');
        console.log('  ' + rel + (x.doctype ? ' :: ' + x.doctype : ''));
    }
}
