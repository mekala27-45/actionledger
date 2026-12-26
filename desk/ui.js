const { Review } = modules.review;
const { redact } = modules.privacy;
const $ = id => document.getElementById(id);
const label = (count, noun) => count+' '+noun+(count===1?'':'s');
const pad = value => String(value).padStart(2,'0');
function el(tag, text='', cls='') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = redact(text);
  return node;
}
const button = (text, action, cls='') => {
  const b = el('button',text,cls);
  b.type = 'button';
  b.onclick = action;
  return b;
};
const longDate = iso => iso ? new Date(iso+'T00:00:00Z').toLocaleDateString('en-US',
  {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}) : 'No date';
const lines = a => a.citations.map(c => 'L'+c.lineNumber).join(', ');
const short = () => matchMedia('(max-width:850px)').matches;
let review, index, decisions;
// Keep buffer keys local to one transcript. Choices and undo can retire action
// IDs, so finish or discard buffered fields before changing membership.
const buffers = new Map();
function refreshBuffers() {
  $('drafts').textContent = buffers.size ? 'Review edits ('+buffers.size+')' :
    review.approved ? 'Approved drafts ↗' : 'Review drafts ↗';
}
function visitBuffer() {
  if (!buffers.size) return false;
  const [id,entry] = buffers.entries().next().value;
  go(entry.index);
  $('message').textContent = 'Save or discard this edit to continue.';
  $('edit-'+id).focus();
  return true;
}
function openMeeting(text) {
  const next = new Review(text);
  buffers.clear();
  review = next;
  index = Math.max(0,review.view().groups.findIndex(g => g.issue));
  decisions = false;
  const {meeting:m,ledger:l} = review;
  $('kind').textContent = samples.some(t=>text.trim()===t.trim())?'Sample meeting':'Meeting record';
  $('date').textContent = longDate(m.date);
  $('title').textContent = redact(m.title || 'Untitled meeting');
  $('participants').textContent = redact(m.attendees.join('  /  ') || 'Add an Attendees header to verify names.');
  $('mentions').textContent = label(m.lines.length,'turn')+' · '+l.duplicatesFolded+' repeated';
  $('decisions').textContent = 'Decisions ('+l.decisions.length+')';
  $('name').value = '';
  $('input').value = '';
  $('letters').replaceChildren();
  $('dueList').replaceChildren();
  $('schedule').open = false;
  $('downloads').hidden = true;
  $('notice').textContent = '';
  paint();
}
function go(to, fromLine=false) {
  const size = review.groups.length;
  if (!size) return;
  index = (to+size)%size;
  decisions = false;
  paint();
  if (short() || fromLine) $('review').focus({preventScroll:true});
  if (short()) $('review').scrollIntoView({block:'start'});
  else document.querySelector('.selected')?.scrollIntoView({block:'nearest'});
}
function transcript(groups) {
  const panel = $('transcript');
  panel.replaceChildren();
  $('full').setAttribute('aria-pressed',!decisions);
  $('decisions').setAttribute('aria-pressed',decisions);
  if (decisions) {
    for (const d of review.ledger.decisions) {
      const b = button('',()=>{
        decisions = false;
        paint();
        $('line'+d.citations[0].lineNumber)?.focus();
      },'turn decided');
      b.append(el('span',lines(d),'loc'),el('span',d.text,'body'),el('span','↗','marker'));
      panel.append(b);
    }
    if (!panel.childElementCount) panel.append(el('p','No explicit decisions found.','note'));
    return;
  }
  const refs = new Map();
  groups.forEach((g,i) => g.items.forEach(a => a.citations.forEach(c => {
    if (!refs.has(c.lineNumber)) refs.set(c.lineNumber,[]);
    refs.get(c.lineNumber).push({i,excluded:g.choice && !a.kept});
  })));
  for (const line of review.meeting.lines) {
    const matches = refs.get(line.lineNumber) || [];
    const active = matches.some(m=>m.i===index);
    const decided = review.ledger.decisions.some(d=>d.citations.some(c=>c.lineNumber===line.lineNumber));
    const change = () => {
      const position = matches.findIndex(m=>m.i===index);
      go(matches[(position+1)%matches.length].i,true);
    };
    const row = matches.length ? button('',change) : el('div');
    row.id = 'line'+line.lineNumber;
    if (!matches.length) row.tabIndex = -1;
    row.className = 'turn'+(decided?' decided':'')+(active?' selected':'')+
      (matches.length && matches.every(m=>m.excluded)?' excluded':'');
    const time = el('span',line.timestamp || '','loc');
    time.append(el('span','L'+line.lineNumber));
    const body = el('span','','body');
    body.append(el('strong',line.speaker || 'Speaker'),el('span',line.text));
    row.append(time,body,el('span',matches.length ? [...new Set(matches.map(m=>pad(m.i+1)))].join('/') : decided?'◆':'','marker'));
    panel.append(row);
  }
}
function editor(a, parent) {
  const form = el('form','','edit');
  const title = el('div',lines(a)+(a.edited?'  ·  Edited':'  ·  '+(a.due?.phrase || 'No deadline recorded')),'rowstamp');
  const select = el('select');
  select.id = 'owner-'+a.id;
  select.required = true;
  select.add(new Option('Choose attendee',''));
  review.ledger.attendees.forEach((name,i)=>select.add(new Option(redact(name),String(i))));
  const found = review.ledger.attendees.indexOf(a.owner.owner);
  select.value = found<0?'':String(found);
  const owner = el('label','Owner');
  owner.htmlFor = select.id;
  form.append(title);
  if (a.owner.status==='ambiguous') form.append(el('p','Check the first name against '+a.owner.candidates.join(' and ')+'.','note'));
  if (a.owner.status==='unknown') form.append(el('p',a.owner.spokenName+' is missing from the attendee list.','note'));
  if (!review.ledger.attendees.length) form.append(el('p','Open the transcript again with an Attendees header.','note'));
  form.append(owner,select);
  const pair = el('div','','pair');
  const due = el('label','Due date');
  const date = el('input');
  date.type = 'date';
  date.id = 'date-'+a.id;
  date.value = a.due?.date || '';
  due.append(date);
  const save = el('button','Save changes');
  save.id = 'edit-'+a.id;
  pair.append(due,save);
  form.append(pair);
  const discard = button('Discard edit',()=>{
    buffers.delete(a.id);
    paint('Unsaved changes discarded.');
    $('owner-'+a.id).focus();
  });
  discard.id = 'discard-'+a.id;
  const pending = el('div','','buffered');
  pending.append(el('span','Unsaved changes'),discard);
  form.append(pending);
  pending.hidden = !buffers.has(a.id);
  const savedOwner = select.value, savedDate = date.value;
  const buffered = buffers.get(a.id);
  if (buffered) {
    select.value = buffered.owner;
    date.value = buffered.date;
  }
  function track() {
    if (select.value === savedOwner && date.value === savedDate && !date.validity.badInput) {
      buffers.delete(a.id);
    } else {
      buffers.set(a.id,{index,owner:select.value,date:date.value});
      if (review.approved) {
        review.revoke();
        $('name').value = '';
        $('message').textContent = 'Approval cleared. Review the drafts again after editing.';
        $('downloads').hidden = true;
      }
    }
    pending.hidden = !buffers.has(a.id);
    refreshBuffers();
  }
  form.oninput = form.onchange = track;
  form.onsubmit = event=>{
    event.preventDefault();
    try {
      review.edit(a.id,review.ledger.attendees[Number(select.value)],date.value);
      buffers.delete(a.id);
      paint(buffers.size ? 'Saved. More edits are waiting.' : 'Saved. Drafts updated.');
      $('pending').focus({preventScroll:true});
    } catch(error) { $('message').textContent = error.message; }
  };
  parent.append(form);
}
function paint(message='') {
  const {groups,pending,ready,actions} = review.view();
  const current = groups[index];
  $('message').textContent = message;
  $('order').textContent = pending.length+' open';
  $('undo').disabled = !review.canUndo;
  $('prev').disabled = $('next').disabled = groups.length < 2;
  $('pending').textContent = ready ? 'Review drafts ↗' : 'Next open ('+pending.length+') →';
  $('pending').disabled = $('drafts').disabled = !groups.length;
  refreshBuffers();
  $('index').replaceChildren();
  groups.forEach((g,i)=>{
    const b = button(pad(i+1),()=>go(i),g.issue?'open':'');
    b.title = redact(g.items[0].text);
    b.setAttribute('aria-label','Action '+(i+1)+', '+b.title+', '+(g.issue || 'assigned'));
    b.setAttribute('aria-pressed',i===index);
    $('index').append(b);
  });
  transcript(groups);
  const item = $('item');
  item.replaceChildren();
  if (!current) {
    item.append(el('h2','No explicit actions'),el('p','Try a sentence like “I will send the notes by Friday.”'));
    return;
  }
  const {key,choice,issue,items,active} = current;
  item.append(el('div',issue || (active.some(a=>!a.due)?'Assigned · No deadline':'Assigned'),issue?'badge':'badge ok'),
    el('h2',items[0].text));
  if (items.length>1) {
    item.append(el('p','These passages disagree. Choose the commitment to keep or retain them as separate tasks.'));
    const pick = value=>{
      if (visitBuffer()) return;
      review.choose(key,value);
      paint('Choice saved. All sources remain in the review.');
      $('pending').focus({preventScroll:true});
    };
    for (const a of items) {
      const b = button('',()=>pick(a.id),'choice');
      b.id = 'pick-'+a.id;
      b.setAttribute('aria-pressed',choice===a.id);
      const copy = el('span');
      copy.append(el('span',lines(a),'rowstamp'),el('b',a.owner.owner || 'Owner needed'),el('span',longDate(a.due?.date)));
      if (a.text!==items[0].text) copy.append(el('span',a.text,'rowstamp'));
      b.append(copy,el('span',choice===a.id?'Kept ✓':'Keep'));
      item.append(b);
    }
    const both = button(choice==='all'?'Keeping all ✓':'Keep as separate tasks',()=>pick('all'));
    both.id = 'separate';
    item.append(both);
  }
  for (const a of active) editor(a,item);
  $('hint').textContent = label(actions.length,'retained task')+' · '+actions.filter(a=>!a.due).length+' without a date'+
    '. J and K move between actions.';
}
// Keep the cross-recipient view on the same retained actions as the drafts.
function showSchedule(actions,groups) {
  const rows = actions.slice().sort((a,b)=>
    (a.due?.date ?? 'z').localeCompare(b.due?.date ?? 'z'));
  const undated = rows.filter(a=>!a.due).length;
  $('schedule').hidden = !rows.length;
  $('scheduleTitle').textContent = 'Check deadlines · '+label(rows.length,'task')+
    (undated ? ' · '+undated+' undated' : '');
  const sets = modules.review.deadlineGroups(rows);
  const names = {all:'All tasks',same:'Same owner & day',undated:'Date missing',unassigned:'Owner missing'};
  const filters = $('deadlineFilters');
  filters.replaceChildren();
  for (const [key,name] of Object.entries(names)) {
    const chip = button(name+' · '+sets[key].length,()=>filter(key));
    chip.dataset.filter = key;
    chip.disabled = !sets[key].length;
    chip.setAttribute('aria-controls','dueList');
    filters.append(chip);
  }
  function filter(key) {
    for (const chip of filters.children) {
      chip.setAttribute('aria-pressed',String(chip.dataset.filter===key));
    }
    $('deadlineHint').textContent = label(sets[key].length,'task')+' shown. '+
      (key==='same'?'These tasks share an owner and a due date. Check whether the timing works.':
        'Filtering leaves drafts and approvals unchanged.');
    $('dueList').replaceChildren(...sets[key].map(deadline));
  }
  function deadline(a) {
    const row = button('',()=>{
      $('outbox').close();
      go(groups.findIndex(g=>g.active.includes(a)),true);
    },'deadline');
    const copy = el('span');
    copy.append(el('strong',a.text),el('small',(a.owner.owner || 'Owner needed')+' · '+lines(a)));
    row.append(el('span',longDate(a.due?.date),'rowstamp'),copy);
    return row;
  }
  filter('all');
}
function showDrafts() {
  if (visitBuffer()) return;
  const {ready,pending,drafts,actions,groups} = review.view();
  showSchedule(actions,groups);
  $('notice').textContent = review.approved?'Approved by '+drafts[0].approvedBy+'. Ready to save.':
    ready?'Read each draft before approving. Check owners, source references and dates.':
    'Resolve '+label(pending.length,'open item')+' before approval. Disputed tasks are omitted until you choose.';
  $('letters').replaceChildren();
  drafts.forEach((d,i)=>{
    const letter = el('details');
    letter.open = i===0;
    letter.append(el('summary',(d.recipient || 'Unassigned')+'  ·  '+label(d.actionIds.length,'task')),
      el('pre',d.subject+'\n\n'+d.body));
    $('letters').append(letter);
  });
  $('sign').hidden = review.approved;
  $('approve').disabled = $('name').disabled = !ready;
  $('downloads').hidden = !review.approved;
  if (!$('outbox').open) $('outbox').showModal();
  $('outbox').scrollTop = 0;
}
function download(asText) {
  const pack = review.pack();
  const content = asText ? 'Approved by '+pack.approvedBy+'\n\n'+pack.drafts.map(d =>
    'To: '+d.recipient+'\nSubject: '+d.subject+'\n\n'+d.body).join('\n\n***\n\n') : JSON.stringify(pack,null,2);
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([content],{type:asText?'text/plain':'application/json'}));
  a.download = asText?'follow-ups.txt':'meeting-review.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$('save').onclick = ()=>download(false);
$('saveText').onclick = ()=>download(true);
$('drafts').onclick = showDrafts;
$('sign').onsubmit = event=>{
  event.preventDefault();
  try { review.approve($('name').value); paint(); showDrafts(); }
  catch(error) { $('notice').textContent = error.message; }
};
$('undo').onclick = ()=>{ if (visitBuffer()) return; review.undo(); paint('Change undone. Review the drafts again.'); };
$('prev').onclick = ()=>go(index-1);
$('next').onclick = ()=>go(index+1);
$('pending').onclick = ()=>{
  const {pending,groups} = review.view();
  if (!pending.length) return showDrafts();
  go(groups.indexOf(pending.find(g=>groups.indexOf(g)>index) || pending[0]));
};
$('toText').onclick = event=>{
  event.preventDefault();
  decisions = false;
  paint();
  const row = document.querySelector('.selected') || $('transcript');
  row.scrollIntoView({block:'center'});
  row.focus({preventScroll:true});
};
$('full').onclick = ()=>{ decisions = false; paint(); };
$('decisions').onclick = ()=>{ decisions = true; paint(); };
$('open').onclick = ()=>{ $('problem').textContent=''; $('entry').showModal(); $('input').focus(); };
$('sample').onclick = ()=>{
  $('input').value = samples[Number($('scenario').value)];
  $('problem').textContent = '';
};
$('start').onsubmit = event=>{
  event.preventDefault();
  try { openMeeting($('input').value); $('entry').close(); window.scrollTo(0,0); }
  catch(error) { $('problem').textContent=error.message; }
};
for (const x of document.querySelectorAll('[data-close]')) x.onclick = ()=>x.closest('dialog').close();
document.addEventListener('keydown',event=>{
  if (event.target.matches('input,textarea,select') || document.querySelector('dialog[open]') ||
      event.metaKey || event.ctrlKey || event.altKey) return;
  if (['j','k'].includes(event.key)) go(index+(event.key==='j'?1:-1));
});
openMeeting(samples[0]);
