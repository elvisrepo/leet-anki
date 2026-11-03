import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_BROWSER_SELECTION_NATIVE)('saves browser selections as problem notes and ordinary recall cards through Electron', async () => {
  const {db,closeDb}=await import('../lib/db/client');
  const {topics,problems,progress,recallCards,attempts}=await import('../lib/db/schema');
  const {eq}=await import('drizzle-orm');
  const profile=await mkdtemp(path.join(os.tmpdir(),'leet-selection-native-'));
  let topicId: number | undefined;
  try {
    const [topic]=await db.insert(topics).values({slug:'selection-native',name:'Selection native',sortOrder:999}).returning();topicId=topic.id;
    const [problem]=await db.insert(problems).values({slug:'selection-sliding-window',title:'Longest substring',difficulty:'medium',topicId:topic.id,orderInTopic:1,leetcodeUrl:'https://leetcode.com/problems/longest-substring-without-repeating-characters/'}).returning();
    await db.insert(progress).values({problemId:problem.id,notes:'My saved notes',keyInsight:'Two pointers',commonMistake:'Resetting left'});
    const output=await new Promise<string>((resolve,reject)=>{
      const child=spawn(process.execPath,['scripts/run-desktop.mjs','--production','--smoke-test'],{env:{...process.env,APP_PASSCODE:'',LEETANKI_DESKTOP_URL:'http://localhost:3221',LEETANKI_DESKTOP_PROFILE:profile,LEETANKI_DESKTOP_SMOKE_ONLY:'browser-selection',LEETANKI_BROWSER_SELECTION_FIXTURE:JSON.stringify({problemId:problem.id,slug:problem.slug})},stdio:['ignore','pipe','pipe']});
      let output='';child.stdout.on('data',data=>{output+=data;});child.stderr.on('data',data=>{output+=data;});
      const timer=setTimeout(()=>child.kill('SIGTERM'),90000);
      child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);if(code===0)resolve(output);else reject(new Error(output));});
    });
    expect(output).toContain('DESKTOP_BROWSER_SELECTION_SMOKE_OK');
    const [saved]=await db.select().from(progress).where(eq(progress.problemId,problem.id));
    expect(saved.notes).toContain('My saved notes');expect(saved.notes).toContain('my unsaved draft');expect(saved.notesFormat).toBe('markdown');expect(saved.notes).toContain('```python');expect(saved.notes).toContain('| Algorithm | Cost |');expect(saved.notes).toContain('Each pointer advances only forward.');
    expect(saved).toMatchObject({keyInsight:'Two pointers',commonMistake:'Resetting left',totalAttempts:0});
    const cards=await db.select().from(recallCards);expect(cards).toHaveLength(1);expect(cards[0].question).toBe('Why is this sliding window O(n)?');expect(cards[0].answer).toContain('```python\nwhile duplicate:\n    left += 1\n```');expect(cards[0].answer).toContain('| Algorithm | Cost |');expect(cards[0].answer).toContain('$n \\times n$');expect(cards[0].answer).not.toContain('DUPLICATED VISUAL MATH');expect(cards[0].answer).toContain(`/problems/${problem.slug}`);expect(cards[0].sourceUrl).toContain('/api/desktop/health?selection=fixture');
    expect(await db.select().from(attempts).where(eq(attempts.problemId,problem.id))).toEqual([]);
  } finally { if(topicId)await db.delete(topics).where(eq(topics.id,topicId));await closeDb();await rm(profile,{recursive:true,force:true}); }
},110000);
