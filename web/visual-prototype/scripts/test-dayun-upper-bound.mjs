import assert from 'node:assert/strict';
import { dayunUpperBoundText, dayunLine } from '../src/public/plainSummary.ts';
for (const [flag,expected] of [[true,'含上限'],[false,'不含上限'],[undefined,'上限是否包含未提供'],['false','上限是否包含未提供'],[null,'上限是否包含未提供']]) {
  assert.equal(dayunUpperBoundText(flag),expected);
  const line=dayunLine({status:'current',period_index:1,ganzhi:'甲子',interval_earliest:'A',interval_latest:'B',interval_max_inclusive:flag});
  assert.ok(line.includes(`A 至 B（${expected}）`));
}
assert.equal(dayunLine({status:'unknown'}),null);
console.log('11 exact interval flag and summary checks passed');
