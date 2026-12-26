import test from 'node:test';
import assert from 'node:assert/strict';
import {deadlineGroups} from './review.mjs';

const task = (owner, date) => ({owner:{owner}, due:date?{date}:null});
test('show every task sharing an owner and day once in review order',()=>{
  const rows = [task('Alex','2026-09-01'), task('Lee','2026-09-01'),
    task('Alex','2026-09-01'), task('Alex','2026-09-02'), task('Alex','2026-09-01')];
  const result = deadlineGroups(rows);
  assert.deepEqual(result.same,[rows[0],rows[2],rows[4]]);
  assert.equal(result.all.length,5);
  assert.equal(result.unassigned.length,0);
  assert.equal(result.undated.length,0);
  assert.equal(result.same[0],rows[0]);
});

test('missing fields do not produce false deadline collisions',()=>{
  const rows=[task(null,null), task(null,'2026-01-01'),task(null,'2026-01-01'),
    task('Lee',null),task('Lee',null)];
  const result=deadlineGroups(rows);
  assert.equal(result.same.length,0);
  assert.deepEqual(result.unassigned,rows.slice(0,3));
  assert.deepEqual(result.undated,[rows[0],rows[3],rows[4]]);
  assert.deepEqual(deadlineGroups([]).all,[]);
});
