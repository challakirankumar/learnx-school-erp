// LearnX AI Command Centre · the screen. Framework-free: works inside React, Vue, Angular or a plain page.
//   import { mountCommandCentre } from './cc-ui.js';
//   mountCommandCentre(document.getElementById('cc'), { cc, agent, roles, onOpen });
//     cc     — the engine (cc-core.js)                      agent  — optional AI agent (cc-agent.js) for free-form, multi-step requests
//     roles  — optional demo role switcher                  onOpen — optional: your app opens its own page for reply.open (else the built-in workspace opens)
// Layout: conversation (with a pull-up prompts panel) · PREVIEW / DOCUMENT panel (a sheet on phones). Everything shown comes from reply objects.

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND = { answer: ['Answer', 'k-a'], question: ['One question', 'k-q'], plan: ['Needs your approval', 'k-p'], done: ['Done · saved & verified', 'k-d'], refuse: ['Not allowed', 'k-r'], suggest: ['Did you mean…', 'k-q'], error: ['Problem', 'k-r'], note: ['Note', 'k-a'] };
const FEATURED = ['summary', 'collection', 'defaulters', 'remind', 'pay', 'attendance', 'mark', 'exams', 'broadsheet', 'reportcards', 'closeterm', 'closeday', 'tasks', 'review', 'schemes', 'structure', 'formats', 'scores', 'fees', 'admission', 'profile', 'statement', 'result', 'leave', 'expenses', 'history', 'help'];
const featured = cmds => { const one = cmds.flatMap(c => c.words.map(w => ({ w, c }))); const seen = new Set(); return FEATURED.map(w => one.find(x => x.w === w)).filter(x => x && !seen.has(x.c.name) && seen.add(x.c.name)); };
const LABEL = k => String(k).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
const AREA_ICON = { Finance: '💳', People: '👥', Academics: '🎓', Examinations: '📝', Workflows: '⚡', 'Ask anything': '🔎', General: '✦', Overview: '📊', Attendance: '🗓️', Communication: '💬', Admissions: '🏫' };
// Examples are written for both demo schools; show only those that fit the school in use.
const fits = (ex, school) => school?.country === 'IN' ? !/\b(JSS|SSS|KG|Primary)\s*\d|Tobi|Adeyemi|Okafor|Abdullahi|₦/.test(ex) : !/\b\d{1,2}-[A-C]\b|Grade \d|grade \d+(th)?|Aarav|Navya|Rahul|₹/.test(ex);

export const CC_CSS = `
.lxcc{--acc:#2F57E4;--acc2:#1E3FB8;--accs:#EAF0FE;--g:#0E9F6E;--g2:#0A7A54;--gs:#E3F6EE;--ink:#0F1A36;--ink2:#46526B;--mut:#7A849A;--line:#E4E8F0;--bg:#F4F6FB;--card:#fff;--warn:#B76E00;--ws:#FFF4DE;--bad:#C62828;--bs:#FDECEC;--gold:#C99A2E;
  font:14px/1.5 Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg);display:grid;grid-template-rows:auto 1fr;height:100%;min-height:560px;border-radius:16px;overflow:hidden;border:1px solid var(--line);position:relative}
.lxcc *{box-sizing:border-box}.lxcc button{font:inherit;cursor:pointer}
.lxcc .top{display:flex;align-items:center;gap:12px;padding:13px 20px;background:radial-gradient(90% 260% at 0% 0%,#2A4396 0%,#13205A 46%,#0A1230 100%);color:#fff;flex-wrap:wrap;position:relative;overflow:hidden}
.lxcc .top::after{content:"";position:absolute;inset:auto 0 0 0;height:1px;background:linear-gradient(90deg,transparent,rgba(201,154,46,.65) 30%,rgba(255,255,255,.35) 60%,transparent)}
.lxcc .top::before{content:"";position:absolute;right:-60px;top:-80px;width:280px;height:220px;border-radius:50%;background:radial-gradient(closest-side,rgba(91,140,255,.28),transparent);pointer-events:none}
.lxcc .top .ttl{font-size:16.5px;font-weight:700;letter-spacing:-.015em;background:linear-gradient(90deg,#FFFFFF 0%,#DCE5FF 70%,#F3D99A 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.lxcc .top .who{font-size:12.5px;opacity:.82;position:relative}
.lxcc .top b{font-size:15px;letter-spacing:-.01em}.lxcc .top small{display:block;opacity:.78;font-size:12px}.lxcc .top .sp{flex:1}
.lxcc .top select{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:9px;padding:6px 8px;max-width:260px}.lxcc .top select option{color:#000}
.lxcc .top .pend{background:#FFB020;color:#3A2600;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:700}
.lxcc .body{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,34%);min-height:0;transition:grid-template-columns .2s ease}.lxcc .body.doc{grid-template-columns:minmax(0,1fr) minmax(0,44%)}
.lxcc .conv{display:grid;grid-template-rows:1fr auto;min-height:0;border-right:1px solid var(--line);position:relative;background:radial-gradient(70% 45% at 50% 0%,#F7F9FF,transparent),var(--bg)}
.lxcc .msgs{overflow:auto;padding:22px clamp(16px,3.5vw,40px);display:flex;flex-direction:column;gap:14px}
.lxcc .me{align-self:flex-end;max-width:80%;background:linear-gradient(135deg,#1A2B66,#2F57E4);color:#fff;padding:9px 14px;border-radius:16px 16px 4px 16px;box-shadow:0 4px 14px rgba(47,87,228,.18)}
.lxcc .me small{display:block;opacity:.7;font-size:11px;text-align:right}
.lxcc .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:15px 16px;box-shadow:0 1px 2px rgba(15,26,54,.04),0 8px 24px -12px rgba(15,26,54,.12);max-width:100%;position:relative}
.lxcc .card::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--acc)}
.lxcc .card[data-kind="plan"]::before{background:#E07A1F}.lxcc .card[data-kind="done"]::before{background:var(--g)}.lxcc .card[data-kind="refuse"]::before,.lxcc .card[data-kind="error"]::before{background:var(--bad)}.lxcc .card[data-kind="question"]::before,.lxcc .card[data-kind="suggest"]::before{background:var(--gold)}.lxcc .card.welcome::before{display:none}
.lxcc .kc{display:inline-flex;gap:6px;align-items:center;font-size:10.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;padding:3px 9px;border-radius:99px;margin-bottom:6px}
.lxcc .k-a{background:var(--accs);color:var(--acc)}.lxcc .k-q{background:var(--ws);color:var(--warn)}.lxcc .k-p{background:#FFF0E0;color:#B5541C}.lxcc .k-d{background:var(--gs);color:var(--g2)}.lxcc .k-r{background:var(--bs);color:var(--bad)}.lxcc .k-ai{background:linear-gradient(90deg,#EEF2FF,#E6FAF3);color:#3B4FC4}
.lxcc .und{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12px;color:var(--mut);margin:2px 0 8px}
.lxcc .und .c{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:1px 7px;color:var(--ink2)}.lxcc .und .c b{color:var(--ink)}.lxcc .und .fix{background:var(--ws);border-color:#F1D9A6}
.lxcc h3{margin:0 0 2px;font-size:15.5px;letter-spacing:-.005em}.lxcc .hl{font-size:26px;font-weight:800;letter-spacing:-.02em;margin:2px 0;background:linear-gradient(90deg,#0F1A36,#2F57E4);-webkit-background-clip:text;background-clip:text;color:transparent}
.lxcc .sum{margin:4px 0 8px;color:var(--ink2)}
.lxcc .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px;margin:10px 0}
.lxcc .tile{border:1px solid var(--line);border-radius:12px;padding:9px 11px;background:linear-gradient(180deg,#fff,#F7F9FD)}.lxcc .tile span{display:block;font-size:11.5px;color:var(--mut)}.lxcc .tile b{font-size:17px;letter-spacing:-.01em}.lxcc .tile i{display:block;font-style:normal;font-size:11.5px;color:var(--mut)}
.lxcc .tile.warn{background:var(--ws);border-color:#F1D9A6}.lxcc .tile.bad{background:var(--bs);border-color:#F3C1C1}.lxcc .tile.good{background:var(--gs);border-color:#BFE6C9}
.lxcc ul.ins{margin:8px 0;padding:9px 12px 9px 28px;background:#F7F9FF;border:1px solid #E1E8FB;border-radius:12px}.lxcc ul.ins li{margin:2px 0}
.lxcc .tw{overflow:auto;max-width:100%;max-height:420px;border:1px solid var(--line);border-radius:12px;margin:10px 0}
.lxcc table{border-collapse:collapse;width:100%;font-size:12.5px}.lxcc th{background:#F6F8FC;text-align:left;font-weight:700;color:var(--ink2);white-space:nowrap;position:sticky;top:0}.lxcc th,.lxcc td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}.lxcc tbody tr:hover td{background:#FAFBFF}
.lxcc .more{font-size:12px;color:var(--acc);background:none;border:0;padding:2px 0;font-weight:600}
.lxcc .chk{margin:8px 0;padding:8px 11px;border-radius:10px;font-size:13px}.lxcc .chk.e{background:var(--bs);color:#8A1C1C}.lxcc .chk.w{background:var(--ws);color:#7A4A00}.lxcc .chk.ok{background:var(--gs);color:var(--g2)}
.lxcc .fld{display:grid;grid-template-columns:minmax(110px,32%) 1fr;gap:4px 10px;font-size:13px;margin:8px 0;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:#FBFCFE}.lxcc .fld span{color:var(--mut)}
.lxcc .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.lxcc .btn{border:1px solid var(--line);background:#fff;border-radius:10px;padding:7px 13px;font-weight:600;color:var(--ink)}.lxcc .btn:hover{border-color:var(--acc);color:var(--acc2)}
.lxcc .btn.p{background:linear-gradient(135deg,#0E9F6E,#0A7A54);border-color:transparent;color:#fff;box-shadow:0 6px 16px -6px rgba(14,159,110,.6)}.lxcc .btn.p:hover{filter:brightness(1.05);color:#fff}.lxcc .btn.p[disabled]{opacity:.45;cursor:not-allowed;box-shadow:none}
.lxcc .btn.o{background:var(--accs);border-color:#C9D6FB;color:var(--acc2)}
.lxcc .opts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.lxcc .opt{border:1px solid #C9D6FB;color:var(--acc2);background:var(--accs);border-radius:99px;padding:5px 12px;font-weight:600;font-size:13px}.lxcc .opt:hover{background:#fff}
.lxcc .next{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:12px;font-size:12px;color:var(--mut)}.lxcc .next button{border:1px dashed #C9D0DD;background:#fff;border-radius:99px;padding:3px 10px;font-size:12.5px;color:var(--ink2)}.lxcc .next button:hover{border-color:var(--acc);color:var(--acc2)}
.lxcc .proof{font-size:12px;color:var(--mut);margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)}.lxcc .proof b{color:var(--ink2)}
.lxcc .trace{margin:8px 0;border:1px solid #E1E8FB;border-radius:12px;background:#FAFBFF;font-size:12.5px}.lxcc .trace summary{cursor:pointer;padding:7px 11px;color:#3B4FC4;font-weight:600}.lxcc .trace ol{margin:0;padding:0 12px 9px 30px;color:var(--ink2)}.lxcc .trace code{font-size:11.5px;background:#EEF2FF;border-radius:5px;padding:0 5px;color:#2B3A8F}
.lxcc .chart{display:flex;align-items:flex-end;gap:5px;height:110px;margin:12px 0 2px;padding:0 2px;border-bottom:1px solid var(--line)}.lxcc .chart div{flex:1;background:linear-gradient(180deg,#5B8CFF,#2F57E4);border-radius:5px 5px 0 0;min-height:2px;position:relative}.lxcc .chart div em{position:absolute;top:-17px;left:0;right:0;text-align:center;font-style:normal;font-size:10.5px;color:var(--ink2)}
.lxcc .chartl{display:flex;gap:5px;font-size:10.5px;color:var(--mut)}.lxcc .chartl span{flex:1;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.lxcc .comp{position:relative;padding:8px clamp(12px,3vw,32px) 14px;display:grid;gap:8px;background:linear-gradient(180deg,rgba(244,246,251,0),var(--bg) 30%)}
.lxcc .tools{display:flex;gap:8px;align-items:center;min-width:0}
.lxcc .pbtn{flex:none;display:inline-flex;align-items:center;gap:7px;border:1px solid #C9D3F2;background:linear-gradient(180deg,#fff,#EEF2FD);color:#1E2A78;border-radius:99px;padding:6px 13px 6px 10px;font-size:12.5px;font-weight:700;box-shadow:0 1px 2px rgba(15,26,54,.06)}
.lxcc .pbtn .sp4{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:linear-gradient(135deg,#2F57E4,#1A2B66);color:#fff;font-size:11px}
.lxcc .pbtn .car{font-size:10px;transition:transform .18s}.lxcc .pbtn.on{background:linear-gradient(135deg,#1E2A78,#2F57E4);color:#fff;border-color:transparent}.lxcc .pbtn.on .sp4{background:#fff;color:#1E2A78}.lxcc .pbtn.on .car{transform:rotate(180deg)}
.lxcc .quick{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;min-width:0;mask-image:linear-gradient(90deg,#000 88%,transparent)}.lxcc .quick::-webkit-scrollbar{display:none}.lxcc .quick button{flex:none;border:1px solid var(--line);background:#fff;border-radius:99px;padding:5px 12px;font-size:12.5px;color:var(--ink2)}.lxcc .quick button:hover{border-color:var(--acc);color:var(--acc2)}
.lxcc .row{display:flex;gap:6px;align-items:flex-end;background:#fff;border:1px solid #DCE2EF;border-radius:18px;padding:6px;box-shadow:0 10px 30px -14px rgba(15,26,54,.28),0 1px 2px rgba(15,26,54,.05);transition:border-color .15s,box-shadow .15s}.lxcc .row:focus-within{border-color:#9CB0EE;box-shadow:0 0 0 4px rgba(47,87,228,.10),0 10px 30px -14px rgba(15,26,54,.3)}
.lxcc textarea{flex:1;resize:none;border:0;border-radius:12px;padding:10px 10px;font:inherit;min-height:42px;max-height:140px;background:transparent;outline:none}
.lxcc .mic{width:42px;height:42px;border-radius:12px;border:1px solid var(--line);background:#F7F8FC;font-size:17px}.lxcc .mic:hover{background:#EEF2FD}.lxcc .mic.on{background:var(--bad);color:#fff;border-color:var(--bad);animation:lxp 1s infinite}
.lxcc .send{height:42px;border-radius:12px;border:0;background:linear-gradient(135deg,#2F57E4,#1A2B66);color:#fff;font-weight:700;padding:0 20px;box-shadow:0 8px 18px -8px rgba(47,87,228,.7)}.lxcc .send:hover{filter:brightness(1.08)}
.lxcc .pp{position:absolute;left:clamp(12px,3vw,32px);right:clamp(12px,3vw,32px);bottom:calc(100% - 2px);max-height:min(62vh,520px);overflow:auto;background:rgba(255,255,255,.97);backdrop-filter:blur(10px);border:1px solid #DCE2EF;border-radius:18px;box-shadow:0 -18px 50px -18px rgba(15,26,54,.35);padding:14px 16px 16px;z-index:20;animation:lxup .18s ease-out}
@keyframes lxup{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.lxcc .pph{display:flex;align-items:center;gap:10px;margin-bottom:10px}.lxcc .pph b{font-size:14px;letter-spacing:-.01em}.lxcc .pph span{color:var(--mut);font-size:12px;flex:1}.lxcc .pph button{border:1px solid var(--line);background:#fff;border-radius:8px;width:28px;height:28px;color:var(--ink2)}
.lxcc .pgrid{columns:3 240px;column-gap:10px}
.lxcc .pgrp{break-inside:avoid;margin-bottom:10px;border:1px solid var(--line);border-radius:14px;padding:10px 10px 8px;background:linear-gradient(180deg,#fff,#FAFBFE)}
.lxcc .pgrp h5{display:flex;align-items:center;gap:8px;margin:0 2px 8px;font-size:12.5px;font-weight:700;color:var(--ink)}.lxcc .pgrp h5 i{font-style:normal;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--accs);font-size:12.5px}
.lxcc .pgrp button{display:flex;align-items:flex-start;gap:6px;width:100%;text-align:left;border:1px solid transparent;background:#F5F7FC;border-radius:10px;padding:6px 9px;margin-top:5px;color:var(--ink2);font-size:12.5px;line-height:1.38;transition:background .12s,border-color .12s,color .12s}.lxcc .pgrp button::before{content:"›";color:#9AA6C4;font-weight:700}.lxcc .pgrp button:hover{background:var(--accs);border-color:#C9D6FB;color:var(--acc2)}
@keyframes lxp{50%{opacity:.6}}
.lxcc .pv{display:grid;grid-template-rows:auto 1fr;min-height:0;background:#fff}
.lxcc .pvh{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line);flex-wrap:wrap}.lxcc .pvh b{flex:1;min-width:120px}
.lxcc .pvh .tabs{display:flex;gap:4px;flex-wrap:wrap;width:100%}.lxcc .pvh .tabs button{border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:3px 9px;font-size:12px}.lxcc .pvh .tabs button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.lxcc iframe{width:100%;height:100%;border:0;background:#fff}
.lxcc .pv .empty{display:grid;place-content:center;text-align:center;color:var(--mut);padding:30px;gap:8px;background:radial-gradient(60% 50% at 50% 40%,#F2F5FF,#fff)}.lxcc .pv .empty b{color:var(--ink2);font-size:15px}.lxcc .pv .empty .ic{font-size:34px}
.lxcc .welcome{background:linear-gradient(160deg,#fff 40%,#F3F6FF)}.lxcc .welcome h2{margin:0 0 4px;font-size:21px;letter-spacing:-.02em}.lxcc .welcome p{margin:0 0 8px;color:var(--ink2)}
.lxcc .caps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;margin:10px 0 4px}.lxcc .caps div{border:1px solid var(--line);border-radius:12px;padding:9px 11px;background:#fff;font-size:12.5px;color:var(--ink2)}.lxcc .caps div b{display:block;color:var(--ink);font-size:13px}
.lxcc .wgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:10px}.lxcc .wgrid button{text-align:left;border:1px solid var(--line);background:#fff;border-radius:12px;padding:8px 10px;transition:transform .12s}.lxcc .wgrid button:hover{transform:translateY(-1px);border-color:#C9D6FB}.lxcc .wgrid button b{display:block;font-size:14px;color:var(--acc2)}.lxcc .wgrid button span{font-size:12px;color:var(--mut)}
.lxcc .typing{color:var(--mut);font-size:13px;display:flex;gap:8px;align-items:center}.lxcc .typing i{width:8px;height:8px;border-radius:50%;background:var(--acc);animation:lxp .9s infinite}
.lxcc .x{display:none}
.lxcc .ovl{position:absolute;inset:0;z-index:60;background:var(--bg);display:grid;grid-template-rows:auto 1fr}.lxcc .ovl .oh{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fff;border-bottom:1px solid var(--line)}.lxcc .ovl .oh b{flex:1}.lxcc .ovl .ob{min-height:0;overflow:auto}
/* ===== Luxe finish: deep navy, champagne gold, ivory surfaces ===== */
.lxcc{--nv:#0B1433;--nv2:#1B2B6E;--au:#C9A24B;--au2:#E9D6A2;--au3:#9C7A2E;--iv:#FBFAF6;--wl:#ECE8DE;border-color:#E3E0D6;box-shadow:0 24px 60px -30px rgba(11,20,51,.35)}
.lxcc .top{padding:15px 22px;background:radial-gradient(80% 300% at 0% 0%,#22357F 0%,#111D4E 45%,#070D26 100%)}
.lxcc .top::after{background:linear-gradient(90deg,transparent 0%,rgba(201,162,75,.0) 5%,rgba(233,214,162,.9) 40%,rgba(201,162,75,.6) 70%,transparent 100%)}
.lxcc .top::before{right:-40px;top:-120px;width:420px;height:260px;background:radial-gradient(closest-side,rgba(201,162,75,.20),transparent)}
.lxcc .top .ttl{font-size:17px;font-weight:600;letter-spacing:.005em;background:none;color:#fff;-webkit-background-clip:initial;background-clip:initial}
.lxcc .top .ttl em{font-style:normal;font-weight:700;background:linear-gradient(100deg,#F6E7BF 0%,#C9A24B 55%,#F1DDA6 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.lxcc .top .who{display:inline-flex;align-items:center;gap:8px;padding:5px 12px 5px 6px;border-radius:99px;background:rgba(255,255,255,.07);border:1px solid rgba(233,214,162,.28);opacity:1;font-size:12.5px;color:#E9ECF7}
.lxcc .top .who i{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:11px;font-weight:700;color:var(--nv);background:linear-gradient(135deg,#F6E7BF,#C9A24B)}
.lxcc .top .pend{background:linear-gradient(135deg,#F6E7BF,#C9A24B);color:var(--nv)}
.lxcc .conv{background:radial-gradient(60% 40% at 50% 0%,rgba(233,214,162,.18),transparent 70%),linear-gradient(180deg,#FCFBF8,#F6F5F1)}
.lxcc .msgs{gap:16px;padding-top:26px}
.lxcc .me{background:linear-gradient(135deg,#0B1433 0%,#1B2B6E 100%);border:1px solid rgba(201,162,75,.45);border-radius:18px 18px 4px 18px;padding:11px 16px;box-shadow:0 12px 28px -14px rgba(11,20,51,.55);letter-spacing:.005em}
.lxcc .me small{color:var(--au2);opacity:.9}
.lxcc .card{border-color:var(--wl);border-radius:18px;padding:17px 18px;box-shadow:0 1px 2px rgba(11,20,51,.04),0 18px 40px -26px rgba(11,20,51,.30)}
.lxcc .card::before{background:linear-gradient(180deg,#E9D6A2,#C9A24B)}
.lxcc h3{font-size:16px;letter-spacing:-.01em;color:var(--nv)}
.lxcc .hl{background:linear-gradient(90deg,#0B1433,#1B2B6E 60%,#9C7A2E);-webkit-background-clip:text;background-clip:text}
.lxcc .k-a{background:#F4EEDD;color:#8A6A22}
.lxcc .tile{border-color:var(--wl);background:linear-gradient(180deg,#fff,#FBFAF6)}
.lxcc .btn{border-color:#E2DED3;border-radius:11px}.lxcc .btn:hover{border-color:var(--au);color:var(--nv)}
.lxcc .btn.o{background:#F7F2E4;border-color:#E6D7AE;color:#6E5418}
.lxcc .typing i{background:var(--au)}
/* empty state */
.lxcc .zero{margin:auto;display:grid;justify-items:center;text-align:center;gap:10px;padding:30px 16px;max-width:520px;animation:lxfade .35s ease-out}
@keyframes lxfade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.lxcc .zero .orb{width:74px;height:74px;border-radius:50%;display:grid;place-items:center;font-size:28px;color:#F6E7BF;background:radial-gradient(circle at 30% 25%,#2A3F8F,#0B1433 70%);box-shadow:0 0 0 1px rgba(201,162,75,.55),0 0 0 7px rgba(201,162,75,.10),0 22px 44px -16px rgba(11,20,51,.6)}
.lxcc .zero h2{margin:6px 0 0;font:500 27px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:-.01em;color:var(--nv)}
.lxcc .zero p{margin:0;color:#6B7183;font-size:13.5px}
.lxcc .zero .gold{margin-top:6px;border:1px solid #D9C28A;background:linear-gradient(180deg,#FFFDF7,#F6EEDA);color:#6E5418;border-radius:99px;padding:8px 18px;font-weight:600;font-size:13px;box-shadow:0 8px 20px -12px rgba(156,122,46,.6)}.lxcc .zero .gold:hover{border-color:var(--au)}
/* composer */
.lxcc .comp{background:linear-gradient(180deg,rgba(246,245,241,0),#F6F5F1 35%)}
.lxcc .pbtn{border:1px solid rgba(201,162,75,.6);background:linear-gradient(135deg,#0B1433,#1B2B6E);color:#F3E6C4;box-shadow:0 8px 18px -10px rgba(11,20,51,.7);padding:6px 14px 6px 8px}
.lxcc .pbtn .sp4{background:linear-gradient(135deg,#F6E7BF,#C9A24B);color:var(--nv)}
.lxcc .pbtn.on{background:linear-gradient(135deg,#F6E7BF,#C9A24B);color:var(--nv);border-color:#C9A24B}.lxcc .pbtn.on .sp4{background:var(--nv);color:#F6E7BF}
.lxcc .quick button{border-color:#E4E0D5;background:rgba(255,255,255,.85);color:#4A5163}.lxcc .quick button:hover{border-color:var(--au);color:var(--nv);background:#FFFDF7}
.lxcc .row{border-color:#E2DED3;border-radius:20px;padding:7px;box-shadow:0 18px 40px -22px rgba(11,20,51,.38),0 1px 2px rgba(11,20,51,.05)}
.lxcc .row:focus-within{border-color:#D2B76F;box-shadow:0 0 0 4px rgba(201,162,75,.14),0 18px 40px -22px rgba(11,20,51,.4)}
.lxcc .mic{border-color:#E8E4DA;background:#FBFAF6;border-radius:14px}.lxcc .mic:hover{background:#F5EFDF}
.lxcc .send{border-radius:14px;background:linear-gradient(135deg,#0B1433,#1B2B6E);border:1px solid rgba(201,162,75,.55);color:#F6E7BF;letter-spacing:.02em;box-shadow:0 10px 22px -10px rgba(11,20,51,.7)}
/* prompts panel */
.lxcc .pp{background:rgba(255,254,251,.97);border-color:#E6E0D0;border-radius:22px;padding:0;box-shadow:0 -24px 60px -24px rgba(11,20,51,.45);overflow:hidden;display:grid;grid-template-rows:auto auto 1fr;max-height:min(70vh,600px)}
.lxcc .pph{margin:0;padding:18px 20px 12px;align-items:flex-start;background:radial-gradient(70% 160% at 100% 0%,rgba(233,214,162,.35),transparent 70%)}
.lxcc .pph .gr{flex:1}.lxcc .pph .gr h4{margin:0;font:500 22px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:var(--nv);letter-spacing:-.01em}
.lxcc .pph .gr p{margin:4px 0 0;color:#5E6577;font-size:13px;max-width:640px}.lxcc .pph .gr p b{color:var(--nv)}
.lxcc .pph button{border-color:#E6E0D0;border-radius:10px;width:30px;height:30px;background:#fff}
.lxcc .ptabs{display:flex;gap:4px;padding:0 20px;border-bottom:1px solid #EEE9DC}
.lxcc .ptabs button{border:0;background:none;padding:9px 12px 10px;font-size:13px;font-weight:600;color:#7A7F8E;border-bottom:2px solid transparent;margin-bottom:-1px}
.lxcc .ptabs button.on{color:var(--nv);border-bottom-color:var(--au)}.lxcc .ptabs button:hover{color:var(--nv)}
.lxcc .pbody{overflow:auto;padding:16px 20px 20px}
.lxcc .pcaps{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.lxcc .pcaps div{border:1px solid #ECE6D6;border-radius:16px;padding:13px 14px;background:linear-gradient(180deg,#fff,#FCFAF4);font-size:12.8px;color:#5E6577;line-height:1.45}
.lxcc .pcaps div b{display:flex;align-items:center;gap:8px;color:var(--nv);font-size:13.5px;margin-bottom:4px}.lxcc .pcaps div b i{font-style:normal;width:24px;height:24px;border-radius:8px;display:grid;place-items:center;font-size:12px;background:linear-gradient(135deg,#0B1433,#1B2B6E);color:#F6E7BF}
.lxcc .psay{margin-top:14px;display:flex;flex-wrap:wrap;gap:7px;align-items:center;font-size:12px;color:#8A8F9C}
.lxcc .psay button{border:1px solid #E4DCC6;background:#FFFDF7;border-radius:99px;padding:5px 12px;font-size:12.5px;color:#4A5163}.lxcc .psay button:hover{border-color:var(--au);color:var(--nv)}
.lxcc .pwords{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.lxcc .pwords button{text-align:left;border:1px solid #ECE6D6;background:#fff;border-radius:14px;padding:10px 12px;transition:transform .12s,border-color .12s,box-shadow .12s}
.lxcc .pwords button:hover{transform:translateY(-1px);border-color:#D9C28A;box-shadow:0 10px 22px -16px rgba(156,122,46,.7)}
.lxcc .pwords button b{display:block;font-size:13.5px;color:var(--nv);letter-spacing:.01em}.lxcc .pwords button b::before{content:"✦ ";color:var(--au)}.lxcc .pwords button span{display:block;font-size:12px;color:#7A7F8E;margin-top:2px;line-height:1.35}
.lxcc .pgrid{columns:3 230px}
.lxcc .pgrp{border-color:#ECE6D6;border-radius:16px;background:linear-gradient(180deg,#fff,#FCFAF4)}
.lxcc .pgrp h5 i{background:#F4EEDD}
.lxcc .pgrp button{background:#F8F6F0}.lxcc .pgrp button::before{color:var(--au)}.lxcc .pgrp button:hover{background:#F6EEDA;border-color:#E2CE96;color:var(--nv)}
.lxcc .pv{background:#FFFEFB}
.lxcc .pv .empty{background:radial-gradient(60% 50% at 50% 40%,rgba(233,214,162,.22),#FFFEFB)}.lxcc .pv .empty b{font:500 19px "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:var(--nv)}
@media (max-width:1180px){.lxcc .body,.lxcc .body.doc{grid-template-columns:minmax(0,1fr) minmax(0,40%)}}
@media (max-width:860px){.lxcc .body{grid-template-columns:1fr}.lxcc .pv{position:fixed;inset:8% 0 0 0;z-index:50;border-radius:16px 16px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.25);display:none}.lxcc .pv.open{display:grid}.lxcc .x{display:inline-block}.lxcc .conv{border-right:0}.lxcc .body,.lxcc .body.doc{grid-template-columns:1fr}}
`;

export function mountCommandCentre(root, { cc, agent = null, roles = null, title = 'LearnX AI Command Centre', voiceLang = 'en-NG', onOpen = null } = {}) {
  if (!document.getElementById('lxcc-css')) { const st = document.createElement('style'); st.id = 'lxcc-css'; st.textContent = CC_CSS; document.head.appendChild(st); }
  const S = { msgs: [], docs: [], docIdx: 0, busy: false, listening: false, open: false, ovl: null, prompts: true, ptab: 'start' };
  root.innerHTML = ''; const el = document.createElement('div'); el.className = 'lxcc'; root.appendChild(el);
  const time = () => new Date().toTimeString().slice(0, 5);
  const showDocs = (docs, title) => { if (!docs?.length) return; S.docs = docs; S.docIdx = 0; S.docTitle = title; S.open = true; };

  function tableHtml(t, id, all) {
    if (!t?.rows?.length) return '';
    const rows = all ? t.rows : t.rows.slice(0, 10);
    return `<div class="tw"><table><thead><tr>${t.columns.map(c => `<th>${esc(LABEL(c))}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${t.columns.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${t.rows.length > 10 && !all ? `<button class="more" data-a="all" data-i="${id}">Show all ${t.rows.length} rows</button>` : ''}`;
  }
  function card(r, i) {
    const [k, cls] = KIND[r.kind] ?? KIND.answer; const u = r.understood ?? {};
    const und = (u.chips?.length || u.corrections?.length || u.hinglish || u.followOn) ? `<div class="und">I understood:${(u.chips ?? []).map(([a, b]) => `<span class="c">${esc(a)} <b>${esc(b)}</b></span>`).join('')}${(u.corrections ?? []).map(([a, b]) => `<span class="c fix">read “${esc(a)}” as <b>${esc(b)}</b></span>`).join('')}${u.hinglish ? '<span class="c fix">understood your Hinglish</span>' : ''}${u.followOn ? '<span class="c fix">same question as before</span>' : ''}</div>` : '';
    const tiles = r.tiles?.length ? `<div class="tiles">${r.tiles.map(t => `<div class="tile ${t.tone ?? ''}"><span>${esc(t.label)}</span><b>${esc(t.value)}</b>${t.sub ? `<i>${esc(t.sub)}</i>` : ''}</div>`).join('')}</div>` : '';
    const chart = r.chart?.values?.length ? (() => { const mx = Math.max(...r.chart.values) || 1; return `<div class="chart" role="img" aria-label="chart">${r.chart.values.map((v, j) => `<div style="height:${Math.max(3, v * 100 / mx)}%" title="${esc(r.chart.labels[j])}: ${esc(v)}">${r.chart.values.length <= 12 ? `<em>${esc(typeof v === 'number' && v % 1 ? v.toFixed(1) : v)}</em>` : ''}</div>`).join('')}</div><div class="chartl">${r.chart.labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>`; })() : '';
    const ins = r.insights?.length ? `<ul class="ins">${r.insights.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const trace = r.trace?.length ? `<details class="trace"><summary>✦ How I did it · ${r.trace.length} step${r.trace.length > 1 ? 's' : ''}</summary><ol>${r.trace.map(s => `<li><code>${esc(s.tool)}</code> ${esc(s.summary ?? '')}</li>`).join('')}</ol></details>` : '';
    const fields = r.fields?.length ? `<div class="fld">${r.fields.map(([a, b]) => `<span>${esc(a)}</span><b>${esc(b)}</b>`).join('')}</div>` : '';
    const checks = r.kind === 'plan' ? `${(r.checks?.errors ?? []).map(x => `<div class="chk e">✖ ${esc(x)}</div>`).join('')}${(r.checks?.warnings ?? []).map(x => `<div class="chk w">⚠ ${esc(x)}</div>`).join('')}${!(r.checks?.errors?.length) ? `<div class="chk ok">✓ Checks passed. ${esc((r.effects ?? []).join(' · '))}</div>` : ''}` : '';
    const opts = r.options?.length ? `<div class="opts">${r.options.map(o => `<button class="opt" data-a="say" data-t="${esc(r.kind === 'suggest' ? o.value : o.label)}">${esc(o.label)}</button>`).join('')}</div>` : '';
    const docsBtn = (r.docs?.length || r.doc) ? `<button class="btn" data-a="docs" data-i="${i}">📄 ${r.kind === 'plan' ? 'Preview document' : `Open ${r.docs?.length > 1 ? `documents (${r.docs.length})` : 'document'}`}</button>` : '';
    const files = (r.files ?? []).map((f, j) => `<button class="btn" data-a="file" data-i="${i}" data-j="${j}">⬇ ${esc(f.label)}</button>`).join('');
    const openBtn = r.open ? `<button class="btn o" data-a="open" data-i="${i}">↗ ${r.open.view === 'sheet' ? 'Open score sheet' : 'Open Examinations workspace'}</button>` : '';
    const extra = `${openBtn}${docsBtn}${files}`;
    const acts = r.kind === 'plan' && r.status !== 'closed' ? `<div class="acts"><button class="btn p" data-a="approve" data-i="${i}" ${r.canApprove ? '' : 'disabled'}>✓ Approve &amp; run</button><button class="btn" data-a="cancel" data-i="${i}">Cancel</button>${extra}</div>`
      : r.kind === 'done' ? `<div class="acts">${extra}${r.docs?.length ? `<button class="btn" data-a="print" data-i="${i}">🖨 Print</button>` : ''}${r.canUndo && !r.undone ? `<button class="btn" data-a="undo" data-i="${i}">↶ Undo</button>` : ''}</div>` : extra ? `<div class="acts">${extra}</div>` : '';
    const proof = r.kind === 'done' ? `<div class="proof">Proof: <b>${esc(r.proof?.run_no)}</b> · asked by ${esc(r.proof?.by)} · approved by ${esc(r.proof?.approved_by)} · ${r.verified ? 'verified ✓' : 'check needed'} · sha-256 ${esc(r.proof?.hash)}</div>` : '';
    const next = r.next?.length ? `<div class="next">Next:${r.next.map(n => `<button data-a="say" data-t="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '';
    return `<div class="card" data-kind="${r.kind}"><span class="kc ${cls}">${k}${r.workflow ? ' · workflow' : ''}</span>${r.agent ? ' <span class="kc k-ai">✦ AI agent</span>' : ''}${und}<h3>${esc(r.title ?? '')}</h3>${r.headline ? `<div class="hl">${esc(r.headline)}</div>` : ''}${r.question ? `<div class="sum"><b>${esc(r.question)}</b></div>` : ''}${r.summary ? `<div class="sum">${esc(r.summary)}</div>` : ''}${trace}${fields}${tiles}${chart}${ins}${tableHtml(r.table, i, r._all)}${checks}${opts}${acts}${proof}${next}</div>`;
  }
  const greet = () => `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}${cc.user.role === 'visitor' ? '' : ', ' + esc(cc.user.name)}`;
  // Empty chat: a quiet emblem only — the welcome, capabilities and commands live in the Prompts panel.
  function zero() {
    return `<div class="zero"><div class="orb">✦</div><h2>How may I assist you today?</h2><p>Type or speak — one word is enough.</p><button class="gold" data-a="prompts">✦ Explore prompts</button></div>`;
  }
  // Example prompts, grouped by area — a pull-up panel above the message box (opens and collapses on demand).
  function promptsPanel() {
    const cmds = cc.commandsFor(); const R = cc.user.role;
    const caps = R === 'visitor' || R === 'parent'
      ? [['💬', 'Ask in your words', 'Fees, results, attendance, admission — in English or Hinglish.'], ['✓', 'Do it here', 'Tell the school about an absence, make an enquiry.']]
      : [['🔎', 'Ask anything', 'Any list, count or total from the school’s records — “students of grade 8 section B”.'], ['✓', 'Do the work', 'Fees, attendance, messages, marks — always a preview first, then proof.'], ['📝', 'Examinations', 'One grid for every part of the mark; review, results, broadsheet, cards.'], ['⚡', 'One-word workflows', '“closeterm”, “closeday” — many steps, one approval.']];
    const say = cmds.filter(c => c.example && fits(c.example, cc.school)).slice(0, 6).map(c => c.example.split('  ·  ')[0]);
    const by = {}; for (const c of cmds) if (c.example && fits(c.example, cc.school)) (by[c.area] ??= []).push(c);
    const order = ['Ask anything', 'Examinations', 'Finance', 'Academics', 'People', 'Workflows', 'General', 'Overview'];
    const areas = Object.keys(by).sort((x, y) => (order.indexOf(x) + 99) % 99 - (order.indexOf(y) + 99) % 99);
    const tabs = [['start', 'Start here'], ['words', 'One-word commands'], ['examples', 'Examples by area']];
    const body = S.ptab === 'words'
      ? `<div class="pwords">${featured(cmds).slice(0, 16).map(({ w, c }) => `<button data-a="say" data-t="${esc(w)}"><b>${esc(w)}</b><span>${esc(c.title)}</span></button>`).join('')}</div>`
      : S.ptab === 'examples'
        ? `<div class="pgrid">${areas.map(a => `<div class="pgrp"><h5><i>${AREA_ICON[a] ?? '•'}</i>${esc(a)}</h5>${by[a].slice(0, 6).map(c => { const t = c.example.split('  ·  ')[0]; return `<button data-a="say" data-t="${esc(t)}" title="${esc(c.title)}">${esc(t)}</button>`; }).join('')}</div>`).join('')}</div>`
        : `<div class="pcaps">${caps.map(([ic, a, b]) => `<div><b><i>${ic}</i>${esc(a)}</b>${esc(b)}</div>`).join('')}</div><div class="psay">Or say:${say.map(t => `<button data-a="say" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    return `<div class="pp" role="dialog" aria-label="Prompts"><div class="pph"><div class="gr"><h4>${greet()}</h4><p>Type or <b>speak</b> what you need — one word is enough. Nothing is saved until you approve the preview, and every action keeps its proof.</p></div><button data-a="prompts" aria-label="Close prompts">✕</button></div>
      <div class="ptabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${S.ptab === k ? 'on' : ''}" data-a="ptab" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="pbody">${body}</div></div>`;
  }
  function render() {
    const pend = cc.pending().length; const quick = featured(cc.commandsFor()); const st = agent?.status?.();
    const d = S.docs[S.docIdx]; const scroll = el.querySelector('.msgs')?.scrollTop;
    void st;
    el.innerHTML = `<div class="top"><span class="ttl">${esc(title).replace(/^LearnX /, 'LearnX <em>').replace(/$/, '</em>')}</span><span class="sp"></span>${pend ? `<span class="pend">${pend} waiting for approval</span>` : ''}
      ${roles ? `<select aria-label="Signed in as" data-a="role">${roles.map(r => `<option value="${esc(r.id)}" ${r.id === cc.user.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>` : `<span class="who"><i>${esc((cc.user.name || '?').charAt(0))}</i>${esc(cc.user.name)} · ${esc(cc.roleLabel())}</span>`}</div>
      <div class="body ${d ? 'doc' : ''}"><section class="conv"><div class="msgs" aria-live="polite">${S.msgs.length ? '' : zero()}${S.msgs.map((m, i) => m.me ? `<div class="me">${esc(m.me)}<small>${m.t}</small></div>` : card(m.r, i)).join('')}${S.busy ? `<div class="typing"><i></i>${esc(S.busyText ?? 'Working…')}</div>` : ''}</div>
        <div class="comp">${S.prompts ? promptsPanel() : ''}<div class="tools"><button class="pbtn ${S.prompts ? 'on' : ''}" data-a="prompts" aria-expanded="${S.prompts}"><span class="sp4">✦</span>Prompts<span class="car">▲</span></button><div class="quick">${quick.map(({ w }) => `<button data-a="say" data-t="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>
        <div class="row"><textarea rows="1" placeholder="Ask or instruct — one word is enough" aria-label="Command"></textarea><button class="mic ${S.listening ? 'on' : ''}" data-a="mic" title="Speak">🎤</button><button class="send" data-a="send">Send</button></div></div></section>
      <section class="pv ${S.open ? 'open' : ''}">${d ? `<div class="pvh"><b>${esc(d.title)}</b><button class="btn" data-a="pprint">🖨 Print / PDF</button><button class="btn" data-a="pnew">Open</button><button class="btn x" data-a="pclose">✕</button>${S.docs.length > 1 ? `<div class="tabs">${S.docs.map((x, j) => `<button class="${j === S.docIdx ? 'on' : ''}" data-a="pdoc" data-i="${j}">${esc(x.title)}</button>`).join('')}</div>` : ''}</div><iframe title="Preview" srcdoc="${esc(d.html)}"></iframe>`
        : `<div class="empty"><div class="ic">🗂️</div><b>Preview</b><span>Receipts, letters, broadsheets and report cards appear here before you approve them — and stay here to print.</span></div>`}</section></div>`;
    const m = el.querySelector('.msgs'); m.scrollTop = S.keepScroll ? scroll : m.scrollHeight; S.keepScroll = false;
    if (S.ovl) el.appendChild(S.ovl);
    // keep the pull-up inside the conversation area (never over the header)
    const pp = el.querySelector('.pp'), conv = el.querySelector('.conv'), comp = el.querySelector('.comp');
    if (pp && conv && comp) pp.style.maxHeight = Math.max(260, conv.clientHeight - comp.offsetHeight - 14) + 'px';
  }
  async function send(text) {
    text = String(text ?? '').trim(); if (!text) return;
    if (S.busy) { (S.queue ??= []).push(text); S.busyText = `${S.busyText ?? 'Working…'} · ${S.queue.length} more queued`; return render(); }
    S.prompts = false; S.msgs.push({ me: text, t: time() }); S.busy = true; S.busyText = 'Working…'; render();
    let r; try { r = agent ? await agent.ask(text, { onStep: s => { S.busyText = s + (S.queue?.length ? ` · ${S.queue.length} more queued` : ''); render(); } }) : await cc.ask(text); } catch (e) { r = { kind: 'error', summary: e.message }; }
    S.busy = false; S.msgs.push({ r }); for (const p of r.parts ?? []) S.msgs.push({ r: p });
    const pv = [r, ...(r.parts ?? [])].reverse().find(x => (x.kind === 'plan' && x.doc) || (x.docs?.length && x.kind === 'answer' && /broadsheet|result|statement|cards/.test(x.command ?? '')));
    if (pv?.kind === 'plan') showDocs([{ title: `Preview · ${pv.title}`, html: pv.doc }], pv.title); else if (pv) showDocs(pv.docs, pv.title);
    render(); el.querySelector('textarea')?.focus();
    if (S.queue?.length) return send(S.queue.shift());
  }
  async function download(make) {
    const f = await cc.file(make); const url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }));
    const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function openView(o) {
    if (onOpen) return onOpen(o);
    closeOvl();
    const { mountExams } = await import('./cc-exams-ui.js');
    const ov = document.createElement('div'); ov.className = 'ovl'; ov.innerHTML = `<div class="oh"><button class="btn" data-a="oclose">← Back to Command Centre</button><b>Examinations</b></div><div class="ob"></div>`;
    S.ovl = ov; el.appendChild(ov);
    await mountExams(ov.querySelector('.ob'), { store: cc.store, user: cc.user, today: cc.today, school: cc.school, open: o, ask: t => { closeOvl(); send(t); } });
  }
  const closeOvl = () => { S.ovl?.remove(); S.ovl = null; };
  el.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-a]');
    if (S.prompts && !ev.target.closest('.pp') && !(b && b.dataset.a === 'prompts')) { S.prompts = false; S.keepScroll = true; if (!b) return render(); }
    if (!b) return; const a = b.dataset.a; const i = Number(b.dataset.i); const r = S.msgs[i]?.r;
    if (a === 'oclose') return closeOvl();
    if (S.ovl && S.ovl.contains(b)) return;
    if (a === 'prompts') { S.prompts = !S.prompts; S.keepScroll = true; return render(); }
    if (a === 'ptab') { S.ptab = b.dataset.k; S.keepScroll = true; return render(); }
    if (a === 'say') { S.prompts = false; return send(b.dataset.t); }
    if (a === 'send') return send(el.querySelector('textarea').value);
    if (a === 'all') { r._all = true; S.keepScroll = true; return render(); }
    if (a === 'docs') { showDocs(r.docs ?? [{ title: `Preview · ${r.title}`, html: r.doc }], r.title); S.keepScroll = true; return render(); }
    if (a === 'file') { b.disabled = true; b.textContent = '⏳ Preparing…'; try { await download(r.files[Number(b.dataset.j)].make); } finally { S.keepScroll = true; render(); } return; }
    if (a === 'open') return openView(r.open);
    if (a === 'pdoc') { S.docIdx = i; S.keepScroll = true; return render(); }
    if (a === 'pclose') { S.open = false; S.keepScroll = true; return render(); }
    if (a === 'pprint' || a === 'print') { if (a === 'print') { showDocs(r.docs, r.title); render(); } const f = el.querySelector('.pv iframe'); setTimeout(() => f?.contentWindow?.print(), 150); return; }
    if (a === 'pnew') { const d = S.docs[S.docIdx]; const url = URL.createObjectURL(new Blob([d.html], { type: 'text/html' })); window.open(url, '_blank'); return; }
    if (a === 'approve') { if (r.status === 'closed') return; r.status = 'closed'; S.busy = true; S.busyText = 'Running and verifying…'; render(); const d = await cc.approve(r.planId); S.busy = false; S.msgs.push({ r: d }); if (d.docs?.length) showDocs(d.docs, d.title); return render(); }
    if (a === 'cancel') { r.status = 'closed'; const d = await cc.cancel(r.planId); S.msgs.push({ r: d }); return render(); }
    if (a === 'undo') { r.undone = true; const d = await cc.undo(r.run_no); S.msgs.push({ r: d }); return render(); }
    if (a === 'mic') return listen();
  });
  el.addEventListener('change', async ev => { if (ev.target.dataset.a === 'role') { await cc.switchUser(ev.target.value); agent?.reset?.(); S.msgs = []; S.docs = []; S.open = false; closeOvl(); render(); } });
  el.addEventListener('keydown', ev => { if (ev.target.tagName === 'TEXTAREA' && ev.target.closest('.comp') && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(ev.target.value); } });
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { S.msgs.push({ r: { kind: 'note', summary: 'Voice input is not available in this browser (try Chrome or Edge). You can type instead.' } }); return render(); }
    const rec = new SR(); rec.lang = voiceLang; rec.interimResults = false; rec.maxAlternatives = 1; S.listening = true; render();
    rec.onresult = e => { S.listening = false; send(e.results[0][0].transcript); }; rec.onerror = rec.onend = () => { if (S.listening) { S.listening = false; render(); } }; rec.start();
  }
  const onKey = ev => { if (!el.isConnected) return document.removeEventListener('keydown', onKey); if (ev.key === 'Escape' && S.prompts) { S.prompts = false; S.keepScroll = true; render(); } };
  document.addEventListener('keydown', onKey);
  render();
  return { send, render, state: S, open: openView };
}
