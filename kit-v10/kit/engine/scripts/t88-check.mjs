// Kit-level check of the Task 88 layer (mirrored from the product): typo fixing (including
// dropped keystrokes), small talk, split, did-you-mean, tidy, the question-never-a-write and
// pure-follow-up guards, cancel / go-ahead, multi-command messages, detail refinement, and the
// conversation wiring (greeting note, multi-intent answer+print, unknown suggestions).
import { createLocalInterpreter } from '../src/interpreter.js';
import { sloppyFix, smallTalk, splitCommandFollowUp, didYouMean, tidy, looksLikeQuestion, isPureFollowUp } from '../src/understand.js';
import { createApp } from '../src/app.js';
import { USERS } from '../src/fixtures.js';

let pass = 0, fail = 0;
const check = (name, cond, detail) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + String(detail).slice(0, 100) : '')); cond ? pass++ : fail++; };
const dbConv = (turn) => turn?.conversation_id ?? null; // thread the conversation across turns, like the Canvas

// sloppyFix
check('sloppyFix repairs command typos (short words included, like the product)', sloppyFix('shw pnding fees of clas 8') === 'show pending fees of class 8', sloppyFix('shw pnding fees of clas 8'));
check('sloppyFix repairs dropped keystrokes ("cash bok", "dy book")', sloppyFix('cash bok') === 'cash book' && sloppyFix('dy book') === 'day book', sloppyFix('cash bok') + ' / ' + sloppyFix('dy book'));
check('sloppyFix never touches capitalised names', sloppyFix('collect 300 from Meera Sethi') === 'collect 300 from Meera Sethi');
check('sloppyFix skips ambiguous/unknown words', sloppyFix('flurble the wozzock') === 'flurble the wozzock');

// tidy / question / pure follow-up (the Task 88 guards)
check('tidy strips politeness and money symbols', tidy('could you please show ₹2,500 fees of class 8') === 'show 2,500 fees of class 8', tidy('could you please show ₹2,500 fees of class 8'));
check('a question is never a write (looksLikeQuestion)', looksLikeQuestion('kitna fee collect hua') === true && looksLikeQuestion('how much did we spend') === true && looksLikeQuestion('collect 500 from meera') === false);
check('only a PURE phrase is a screen follow-up', isPureFollowUp('print this') === true && isPureFollowUp('print the list of class 8 defaulters') === false);

// smallTalk
check('smallTalk greets', smallTalk('helo')?.kind === 'hello');
check('smallTalk thanks', smallTalk('thanks')?.kind === 'thanks');
check('smallTalk who-are-you', smallTalk('who are you')?.kind === 'who');
check('smallTalk ignores commands', smallTalk('show pending fees for class 8') === null);

// split
const sp = splitCommandFollowUp('day book for october, then print it');
check('split head/tail', sp?.head === 'day book for october' && sp?.tail === 'print it', JSON.stringify(sp));
check('split refuses real commands in the tail', splitCommandFollowUp('show pending fees then print report cards for KG 1') === null);
check('split refuses plain commands', splitCommandFollowUp('day book for october') === null);

// interpreter with typos (rules path)
const interp = createLocalInterpreter();
const r = interp.interpret('shw pnding fees of clas 8', { today: '2026-11-24' });
check('the rules understand the typo’d sentence', r.kind === 'call' && r.fn === 'get_pending_fees' && r.args.class_ref === 'Class 8', JSON.stringify(r.fn) + ' ' + JSON.stringify(r.args));
const r2 = interp.interpret('day book for october', { today: '2026-11-24' });
check('canonical still matches', r2.kind === 'call' && r2.fn === 'run_report', r2.fn);

// didYouMean against a tools list
const near = didYouMean('i am looking for the thing about students and their reports', ['get_pending_fees', 'run_report', 'get_absentees', 'verify_report_card', 'find_documents'], n => ({ name: n, description: n === 'run_report' ? 'Run a governed report' : n.replace(/_/g, ' '), input_schema: {} }));
check('didYouMean suggests the closest commands', near.length >= 1 && near.every(s => s.text), JSON.stringify(near.map(s => s.fn)));

// conversation wiring: greeting, multi-intent, unknown — through the real app
const app = createApp();
const admin = USERS.admin;
const conv = app.conversations;
const g = await conv.say(admin, { text: 'helo' });
check('greeting → note card with suggestions', g.cards[0]?.type === 'note' && g.cards[0]?.suggestions?.length >= 2 && g.interpretation?.kind === 'small_talk', g.cards[0]?.text?.slice(0, 60));
const t = await conv.say(admin, { text: 'thanks!' });
check('thanks → note', t.cards[0]?.type === 'note' && t.interpretation?.kind === 'small_talk');
const mi = await conv.say(admin, { text: 'day book for october, then print it' });
check('multi-intent → answer + print document', mi.cards.some(c => c.type === 'answer') && mi.cards.some(c => c.type === 'document' && c.action === 'print'), mi.cards.map(c => c.type).join(','));
const unk = await conv.say(admin, { text: 'flurble the wozzock' });
check('unknown → note with suggestions (never a dead end)', unk.cards[0]?.type === 'note' && Array.isArray(unk.cards[0]?.suggestions), unk.cards[0]?.text?.slice(0, 50));

// Task 88 (mirror): "print this" with nothing on screen explains; work-naming print is a command
// (conversations persist state — pass conversation_id between turns, exactly like the Canvas)
const fresh = createApp();
const p0 = await fresh.conversations.say(admin, { text: 'print this' });
check("'print this' with nothing on screen explains (no guessed document)", p0.cards[0]?.type === 'note' && /nothing on screen/i.test(p0.cards[0]?.text ?? ''), p0.cards[0]?.text?.slice(0, 60));
const db = await fresh.conversations.say(admin, { text: 'day book for october', conversation_id: dbConv(p0) });
const p1 = await fresh.conversations.say(admin, { text: 'print the list of class 8 defaulters', conversation_id: dbConv(p0) });
check("'print the list of class 8 defaulters' is a COMMAND, never a screen follow-up", p1.cards.some(c => c.type === 'answer' || c.type === 'plan') && !p1.cards.some(c => c.type === 'document' && c.action === 'print'), p1.cards.map(c => c.type).join(','));
const p1b = await fresh.conversations.say(admin, { text: 'print this', conversation_id: dbConv(p0) });
check("'print this' after an answer prints THAT document", p1b.cards.some(c => c.type === 'document' && c.action === 'print'), p1b.cards.map(c => c.type).join(','));

// Task 88 (mirror): cancel closes the open question; "go ahead" never fills an answer
const app2 = createApp();
const c2 = app2.conversations;
const e0 = await c2.say(admin, { text: 'paid 2500 to the pump owner' });
const e0c = dbConv(e0);
const hasClarify = e0.cards.some(c => c.type === 'clarify');
check('a partial write asks its question (clarify)', hasClarify, e0.cards.map(c => c.type).join(','));
const go = await c2.say(admin, { text: 'go ahead', conversation_id: e0c });
check("'go ahead' while a question is open re-asks it — never approves, never fills the field", go.interpretation?.kind === 'go_ahead' && go.cards.some(c => c.type === 'clarify') && !go.cards.some(c => c.type === 'plan'), go.cards.map(c => c.type).join(','));
const cx = await c2.say(admin, { text: 'cancel', conversation_id: e0c });
check("'cancel' closes the open question (nothing was started)", cx.interpretation?.kind === 'cancel' && /cancelled/i.test(cx.cards[0]?.text ?? ''), cx.cards[0]?.text?.slice(0, 60));
const after = await c2.say(admin, { text: 'day book for october', conversation_id: e0c });
check('after cancel, the next message is a fresh command', after.cards.some(c => c.type === 'answer') && after.interpretation?.kind === 'call', after.cards.map(c => c.type).join(','));

// Task 88 (mirror): several commands in one message run one after another
const app3 = createApp();
const m0 = await app3.conversations.say(admin, { text: 'who is absent today and what are the pending fees of class 8' });
check('two commands in one message → both answered (multi)', m0.interpretation?.kind === 'multi' && m0.cards.filter(c => c.type === 'answer').length >= 2, m0.cards.map(c => c.type).join(','));

// Task 88 (mirror): "and for class 9?" refines the last call deterministically
const ref = await app3.conversations.say(admin, { text: 'and for class 9?', conversation_id: dbConv(m0) });
check("'and for class 9?' → the same command for Class 9 (no model)", ref.interpretation?.refined?.kind === 'class' && ref.cards.some(c => c.type === 'answer'), JSON.stringify(ref.interpretation?.refined ?? null) + ' ' + ref.cards.map(c => c.type).join(','));

console.log(`\nkit-t88: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
