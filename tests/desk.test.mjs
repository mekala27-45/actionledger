import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Review} from '../desk/review.mjs';

const sample = readFileSync(new URL('../desk/review.txt',import.meta.url),'utf8');
function resolve(r) {
  r.choose('a1','a1');
  r.edit('a4','Marcus Lee','2026-12-16');
  r.edit('a6','Alex Chen','2026-12-18');
  return r;
}
test('the published file builds from the current TypeScript and review sources',()=>{
  execFileSync(process.execPath,['desk/build.mjs','--check'],{cwd:new URL('..',import.meta.url)});
});
test('requires conflict resolution, assignments and a named approval',()=>{
  const r = new Review(sample);
  assert.equal(r.ledger.duplicatesFolded,1);
  assert.equal(r.ledger.decisions.length,2);
  assert.deepEqual(r.view().pending.map(g=>g.key),['a1','a4','a6']);
  assert.throws(()=>r.approve('Sam'),/open items/);
  assert.throws(()=>r.choose('a1','a4'),/alternatives/);
  r.choose('a1','a5');
  assert.throws(()=>r.approve('Sam'),/open items/);
  assert.throws(()=>r.edit('a1','Priya Nair',''),/retained/);
  resolve(r);
  assert.throws(()=>r.approve('  '),/name/);
  const pack = r.approve('  Sam  ');
  assert.equal(pack.approvedBy,'Sam');
  assert.equal(pack.drafts.length,4);
  assert.ok(pack.drafts.every(d=>d.status==='approved' && d.approvedBy==='Sam'));
  assert.deepEqual(pack.review[0].sources.map(t=>t.lines),[[6,14],[12]]);
  assert.equal(pack.review[0].sources[1].reviewed,null);
  assert.equal(pack.drafts.flatMap(d=>d.actionIds).length,5);
  assert.ok(!pack.drafts.flatMap(d=>d.actionIds).includes('a5'));
});
test('three-way conflict keeps all alternatives in the audit and only the chosen action in drafts',()=>{
  const r = new Review(sample+'[00:17] Elena Brooks: Elena will send the migration report by Thursday.');
  assert.equal(r.view().groups[0].items.length,3);
  resolve(r);
  r.choose('a1','a8');
  const pack = r.approve('Taylor');
  assert.equal(pack.review[0].sources.length,3);
  assert.deepEqual(pack.review[0].retained,['a8']);
  assert.deepEqual(pack.drafts.find(d=>d.recipient==='Elena Brooks').actionIds,['a8','a3']);
  r.choose('a1','all');
  assert.throws(()=>r.pack(),/Approval/);
  assert.equal(r.view().actions.length,7);
  assert.deepEqual(r.approve('Taylor').review[0].retained,['a1','a5','a8']);
});
test('edits, undo and a fresh meeting cannot inherit approval',()=>{
  const r = resolve(new Review(sample));
  r.approve('Jean');
  r.edit('a6','Alex Rivera','2026-12-31');
  assert.ok(!r.approved);
  assert.throws(()=>r.pack(),/Approval/);
  const next = r.approve('Jean');
  assert.match(next.drafts.find(d=>d.recipient==='Alex Rivera').body,/2026-12-31/);
  r.undo();
  assert.throws(()=>r.pack(),/Approval/);
  assert.ok(r.view().drafts.every(d=>d.status==='draft_pending_approval' && d.approvedBy===null));
  assert.equal(r.view().actions.find(a=>a.id==='a6').owner.owner,'Alex Chen');
  assert.equal(r.ledger.actions.find(a=>a.id==='a6').owner.status,'ambiguous');
  assert.throws(()=>new Review(sample).pack(),/Approval/);
});
test('reordered passages shift citations and preserve the spoken task',()=>{
  const lines = sample.split('\n');
  [lines[5],lines[6]] = [lines[6],lines[5]];
  const r = new Review(lines.join('\n'));
  const report = r.view().groups.find(g=>g.issue==='Conflict');
  assert.deepEqual(report.items[0].citations.map(c=>c.lineNumber),[7,14]);
  assert.equal(report.items[0].text,'Send the migration report');
});
test('invalid edits and oversized transcripts do not advance review',()=>{
  const r = new Review(sample);
  assert.throws(()=>r.edit('a4','Una Listed',''),/attendee/);
  assert.throws(()=>r.edit('a4','Alex Chen','2026-02-29'),/date/);
  assert.ok(!r.canUndo);
  assert.throws(()=>new Review('x'.repeat(32001)),/32,000/);
  assert.throws(()=>new Review('Hello\n'.repeat(301)),/300/);
  assert.throws(()=>new Review(sample.replace('2026-12-15','2026-02-29')),/meeting date/);
  assert.throws(()=>new Review('Hello team').approve('Sam'),/open items/);
});
test('redacts recognizable contact details from subjects, text, audit and reviewer',()=>{
  const text = sample.replace('Weekly platform sync','desk@example.org 212-555-0123 https://example.org/private');
  const r = resolve(new Review(text));
  const serialized = JSON.stringify(r.approve('reviewer@example.org'));
  assert.doesNotMatch(serialized,/example\.org|212-555|private/);
  assert.match(serialized,/email redacted/);
  assert.match(serialized,/phone redacted/);
  assert.match(serialized,/link redacted/);
  assert.ok(!serialized.includes('We could revisit pricing'));
});
