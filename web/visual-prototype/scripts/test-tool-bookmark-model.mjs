import assert from 'node:assert/strict';
import { normalizeToolBookmarks } from '../src/public/toolBookmarkModel.ts';
const c=['scene:daily','scene:dream','domain:ziwei'];
assert.deepEqual(normalizeToolBookmarks(null,c),[]);
assert.deepEqual(normalizeToolBookmarks({x:'scene:daily'},c),[]);
assert.deepEqual(normalizeToolBookmarks(['domain:ziwei','scene:daily','scene:daily'],c),['scene:daily','domain:ziwei']);
assert.deepEqual(normalizeToolBookmarks(['https://example.invalid/','scene:daily?birth=secret','__proto__',{birth:'private'},'scene:daily','domain:ziwei'],c),['scene:daily','domain:ziwei']);
assert.deepEqual(normalizeToolBookmarks(['scene:dream','DOMAIN:ZIWEI',42],c),['scene:dream']);
console.log('5 isolated preference-model checks passed');
