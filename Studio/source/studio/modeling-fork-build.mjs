import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {curveFixture} from './test_modeling_curve_fixture.mjs';
import {documentSession,svgXml} from './model.mjs';

const model=curveFixture();
model.source.sha256=createHash('sha256').update(svgXml(model.source.svg)).digest('hex');
documentSession(model);
fs.writeFileSync(process.argv[2]??new URL('./modeling-fork.svgrig.json',import.meta.url),JSON.stringify(model));
