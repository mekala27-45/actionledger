import { parseTranscript, sentencesOf } from "../src/transcript.ts";
import { buildLedger } from "../src/ledger.ts";
import { parseIsoDate } from "../src/dates.ts";
import { buildDrafts, approveDraft } from "../src/summary.ts";
import { redact } from "../src/privacy.ts";

// A single commitment may produce several pairwise disagreements.
export function groupActions(ledger) {
  const neighbors = new Map(ledger.actions.map(a => [a.id, new Set()]));
  for (const {actionIds} of ledger.conflicts) {
    for (const a of actionIds) for (const b of actionIds) neighbors.get(a).add(b);
  }
  const seen = new Set();
  const result = [];
  for (const action of ledger.actions) {
    if (seen.has(action.id)) continue;
    const queue = [action.id];
    const ids = new Set(queue);
    while (queue.length) {
      for (const id of neighbors.get(queue.pop())) {
        if (!ids.has(id)) { ids.add(id); queue.push(id); }
      }
    }
    ids.forEach(id => seen.add(id));
    result.push({key:action.id, items:ledger.actions.filter(a => ids.has(a.id))});
  }
  return result;
}

function scrub(value) {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,scrub(v)]));
  }
  return value;
}

export class Review {
  #state = {choices:{}, edits:{}};
  #history = [];
  #approver = '';
  constructor(input) {
    if (!input.trim()) throw Error('Paste a transcript before opening a meeting.');
    if (input.length > 32000 || input.split(/\r\n?|\n/).length > 300) {
      throw Error('Use at most 32,000 characters and 300 lines.');
    }
    const meeting = parseTranscript(input.replace(/\r\n?/g,'\n'));
    if (meeting.date && !parseIsoDate(meeting.date)) throw Error('Check the meeting date.');
    if (!meeting.lines.length) throw Error('Add at least one line of conversation.');
    if (meeting.lines.some(l => l.text.length > 1500) ||
        meeting.lines.flatMap(l => sentencesOf(l.text)).length > 400 ||
        meeting.attendees.length > 100) {
      throw Error('Use up to 1,500 characters per turn, 400 sentences and 100 attendees.');
    }
    this.meeting = meeting;
    this.ledger = buildLedger(meeting);
    this.groups = groupActions(this.ledger);
  }
  get canUndo() { return this.#history.length > 0; }
  get approved() { return Boolean(this.#approver); }
  revoke() { this.#approver = ''; }
  #commit(next) {
    this.#history.push(this.#state);
    if (this.#history.length > 100) this.#history.shift();
    this.#state = next;
    this.#approver = '';
  }
  undo() {
    if (!this.canUndo) return;
    this.#state = this.#history.pop();
    this.#approver = '';
  }
  choose(key, keep) {
    const group = this.groups.find(g => g.key === key);
    if (!group || group.items.length < 2 ||
        (keep !== 'all' && !group.items.some(a => a.id === keep))) {
      throw Error('Choose one of the cited alternatives.');
    }
    if (this.#state.choices[key] === keep) return;
    this.#commit({...this.#state, choices:{...this.#state.choices, [key]:keep}});
  }
  edit(id, owner, date) {
    if (!this.view().actions.some(a => a.id === id)) throw Error('Select a retained action.');
    if (!owner || !this.ledger.attendees.includes(owner)) throw Error('Choose an attendee.');
    if (date && !parseIsoDate(date)) throw Error('Enter a valid calendar date.');
    this.#commit({...this.#state, edits:{...this.#state.edits, [id]:{owner, date:date || null}}});
  }
  view() {
    const {choices, edits} = this.#state;
    const groups = this.groups.map(group => {
      const choice = group.items.length === 1 ? group.key : choices[group.key];
      const items = group.items.map(item => {
        const edit = edits[item.id];
        return {
          ...item,
          owner: edit ? {status:'resolved',owner:edit.owner,candidates:[],spokenName:item.owner.spokenName} : item.owner,
          due: edit ? (edit.date ? {date:edit.date,phrase:'reviewed',kind:'explicit'} : null) : item.due,
          edited: Boolean(edit),
          kept: choice === 'all' || choice === item.id
        };
      });
      const active = items.filter(a => a.kept);
      const issue = !choice ? 'Conflict' : active.find(a => !a.owner.owner) ? 'Owner needed' : '';
      return {key:group.key, items, active, choice, issue};
    });
    const actions = groups.flatMap(g => g.active);
    const pending = groups.filter(g => g.issue);
    const ready = pending.length === 0 && actions.length > 0;
    const drafts = buildDrafts({...this.ledger,actions}).map(d =>
      this.#approver && ready ? approveDraft(d,this.#approver) : d);
    return {groups, actions, pending, ready, drafts:scrub(drafts)};
  }
  approve(name) {
    if (!this.view().ready) throw Error('Resolve the open items first.');
    if (!name.trim() || name.length > 80 || /[\r\n]/.test(name)) throw Error('Enter the reviewer name.');
    this.#approver = name.trim();
    return this.pack();
  }
  pack() {
    const {ready,groups,drafts} = this.view();
    if (!ready || !this.#approver) throw Error('Approval required.');
    const lines = items => items.map(c => c.lineNumber);
    return scrub({
      version:1, meeting:this.ledger.title, date:this.ledger.date,
      approvedBy:this.#approver, drafts,
      decisions:this.ledger.decisions.map(d => ({text:d.text,lines:lines(d.citations)})),
      review:groups.map(g => ({
        retained:g.active.map(a => a.id),
        sources:g.items.map((a,i) => {
          const original = this.groups.find(t => t.key === g.key).items[i];
          return {id:a.id, task:a.text, lines:lines(a.citations),
            recorded:{owner:original.owner.owner, date:original.due?.date ?? null},
            reviewed:a.kept ? {owner:a.owner.owner, date:a.due?.date ?? null} : null};
        })
      }))
    });
  }
}

// Include only retained actions from Review.view(). Missing dates and
// unresolved owners are separate from genuine same-day assignments.
export function deadlineGroups(actions) {
  const buckets = new Map();
  for (const a of actions) {
    const owner = a.owner.owner;
    if (!owner || !a.due?.date) continue;
    const key = JSON.stringify([owner,a.due.date]);
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(a);
  }
  const shared = new Set([...buckets.values()].filter(items=>items.length>1).flat());
  return {
    all: actions,
    same: actions.filter(a=>shared.has(a)),
    undated: actions.filter(a=>!a.due?.date),
    unassigned: actions.filter(a=>!a.owner.owner),
  };
}
