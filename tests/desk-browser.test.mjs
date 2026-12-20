import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const source=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const escaped=source.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
function exercise() {
  const doc=document.querySelector('iframe').contentDocument;
  const get=id=>doc.getElementById(id);
  const check=(ok,reason)=>{ if(!ok) throw Error(reason); };
  const fits=()=>doc.documentElement.scrollWidth<=doc.documentElement.clientWidth+1;
  check(fits() && get('order').textContent==='3 open','initial review');
  check(doc.querySelectorAll('.selected').length===3,'duplicate citations');
  get('decisions').click();
  check(get('transcript').children.length===2,'decision count');
  get('transcript').firstChild.click();
  get('drafts').click();
  check(get('approve').disabled && get('downloads').hidden,'premature approval');
  get('outbox').querySelector('[data-close]').click();
  get('pick-a1').click();
  check(get('line12').classList.contains('excluded'),'retired source');
  get('pending').click();
  get('owner-a4').value='1';
  get('edit-a4').click();
  get('pending').click();
  get('owner-a6').value='3';
  get('edit-a6').click();
  check(get('order').textContent==='0 open','assigned');
  get('pending').click();
  check(!get('approve').disabled && get('letters').children.length===4,'draft count');
  check(get('dueList').children.length===5 && !get('dueList').textContent.includes('L12'),'only retained tasks');
  get('name').value='Reviewer';
  get('approve').click();
  check(!get('downloads').hidden && get('notice').textContent.includes('Reviewer'),'approval');
  get('outbox').querySelector('[data-close]').click();
  function change(id,value) {
    get(id).value=value;
    get(id).dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
  }
  change('owner-a6','4');
  check(get('downloads').hidden && get('drafts').textContent==='Review edits (1)','editing revokes approval');
  get('prev').click();
  change('date-a4','2026-12-31');
  get('drafts').click();
  check(!get('outbox').open && get('owner-a6').value==='4','return to unsaved owner');
  get('discard-a6').click();
  get('drafts').click();
  check(!get('outbox').open && get('date-a4').value==='2026-12-31','second unsaved deadline');
  get('edit-a4').click();
  get('drafts').click();
  check(get('letters').textContent.includes('2026-12-31') && get('letters').textContent.includes('Alex Chen'),'saved date and discarded owner');
  check(get('downloads').hidden && !get('approve').disabled,'renew approval');
  get('name').value='Reviewer';
  get('approve').click();
  get('outbox').querySelector('[data-close]').click();
  get('undo').click();
  get('undo').click();
  get('drafts').click();
  check(get('downloads').hidden && get('approve').disabled,'revocation');
  get('outbox').querySelector('[data-close]').click();
  get('open').click();
  get('input').value='Title: <b>Notes</b> desk@example.org\nAttendees: Jo Park\nJo Park: I will send the notes.';
  get('start').requestSubmit();
  check(!get('title').children.length && get('title').textContent.includes('[email redacted]'),'safe text');
  check(!get('entry').open && get('undo').disabled,'new meeting');
  function loadExample(i) {
    get('open').click();
    get('scenario').value=String(i);
    get('sample').click();
    get('start').requestSubmit();
  }
  change('date-a1','2027-01-01');
  loadExample(1);
  check(get('date-a1').value!=='2027-01-01' && !get('drafts').textContent.includes('edits'),'replace buffered meeting');
  check(get('order').textContent==='1 open' && get('item').textContent.includes('Alex Rivera'),'ambiguous example');
  loadExample(2);
  get('drafts').click();
  get('schedule').open=true;
  const rows=get('dueList').children;
  check(!get('approve').disabled && rows.length===3 && fits(),'clean meeting');
  check(rows[0].textContent.includes('Marcus Lee') && rows[2].textContent.includes('Priya Nair'),'date order');
  rows[1].click();
  check(!get('outbox').open && get('item').textContent.includes('release notes'),'jump to source');
  get('open').click();
  get('input').value='Pat: Good morning.';
  get('start').requestSubmit();
  check(get('drafts').disabled && get('item').textContent.includes('No explicit actions'),'empty review');
  check(!doc.defaultView.performance.getEntriesByType('resource').some(r=>r.name.startsWith('http')),'remote resource');
  check(fits(),'horizontal overflow');
}
for(const width of [360,1360]) {
  test('standalone browser at '+width+'px',{skip:process.env.GITHUB_ACTIONS!=='true'},()=>{
    const dir=mkdtempSync(join(tmpdir(),'meeting-review-'));
    try {
      const page=join(dir,'exercise.html');
      writeFileSync(page,'<!doctype html><meta charset="utf-8"><output id="result">waiting</output>'+
        '<iframe height="920" width="'+width+'" srcdoc="'+escaped+'"></iframe><script>'+
        exercise.toString()+';window.onload=()=>{try{exercise();document.querySelector("output").textContent="passed"}'+
        'catch(e){document.querySelector("output").textContent=e.message}}</script>');
      const dom=execFileSync('google-chrome',['--headless','--disable-background-networking',
        '--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(page).href],
        {encoding:'utf8',timeout:45000,maxBuffer:4_000_000});
      assert.equal(dom.match(/<output id="result">([^<]*)<\/output>/)?.[1],'passed',dom.slice(0,250));
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
}
