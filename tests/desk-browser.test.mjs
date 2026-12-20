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
  get('name').value='Reviewer';
  get('approve').click();
  check(!get('downloads').hidden && get('notice').textContent.includes('Reviewer'),'approval');
  get('outbox').querySelector('[data-close]').click();
  get('undo').click();
  get('drafts').click();
  check(get('downloads').hidden && get('approve').disabled,'revocation');
  get('outbox').querySelector('[data-close]').click();
  get('open').click();
  get('input').value='Title: <b>Notes</b> desk@example.org\nAttendees: Jo Park\nJo Park: I will send the notes.';
  get('start').requestSubmit();
  check(!get('title').children.length && get('title').textContent.includes('[email redacted]'),'safe text');
  check(!get('entry').open && get('undo').disabled,'new meeting');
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
