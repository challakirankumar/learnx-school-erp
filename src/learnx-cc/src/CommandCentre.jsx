// React wrappers for the LearnX AI Command Centre and the Examinations workspace (React 18/19, Next.js "use client").
//   <CommandCentre store={learnxStore} userId={currentUser.id} agentUrl="/api/cc/agent" onOpen={o => router.push('/academics/examinations')} />
//   <ExaminationsPage store={learnxStore} user={currentUser} />
'use client';
import { useEffect, useRef } from 'react';
import { createCommandCentre } from './cc-core.js';
import { mountCommandCentre } from './cc-ui.js';
import { createAgent, serverLLM } from './cc-agent.js';
import { mountExams } from './cc-exams-ui.js';

export default function CommandCentre({ store, userId, roles = null, voiceLang = 'en-IN', agentUrl = null, onOpen = null, style }) {
  const ref = useRef(null);
  useEffect(() => {
    let alive = true;
    const cc = createCommandCentre({ store, userId });
    cc.boot(userId).then(() => {
      if (!alive || !ref.current) return;
      const agent = createAgent({ cc, llm: agentUrl ? serverLLM(agentUrl, { model: 'GLM' }) : null });
      mountCommandCentre(ref.current, { cc, agent, roles, voiceLang, onOpen });
    });
    return () => { alive = false; if (ref.current) ref.current.innerHTML = ''; };
  }, [store, userId, agentUrl]);
  return <div ref={ref} style={{ height: '100%', minHeight: 600, ...style }} />;
}

export function ExaminationsPage({ store, user, open = {}, style }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) mountExams(ref.current, { store, user, open }); return () => { if (ref.current) ref.current.innerHTML = ''; }; }, [store, user?.id]);
  return <div ref={ref} style={{ minHeight: '100%', ...style }} />;
}
