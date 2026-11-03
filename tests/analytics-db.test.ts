import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('keeps analytics list/track scopes consistent and includes restored independent progress',async()=>{
  const {db,closeDb}=await import('../lib/db/client');
  const {topics,problems,progress,attempts,problemLists,problemListMemberships}=await import('../lib/db/schema');
  const {getDueProblemCount,getTodayQueue,getAnalyticsRows,getAnalyticsProblemProgress,getAnalyticsSolvedRows,getDashboardSummary,getPatternMasteryRows,getTopicSummaries}=await import('../lib/queries');
  const {cumulativeSolvedHistory}=await import('../lib/analytics');
  const {eq,inArray}=await import('drizzle-orm');
  let topicId:number|undefined; const ownLists:number[]=[];
  try{
    const [topic]=await db.insert(topics).values({slug:'analytics-scope',name:'Analytics scope',sortOrder:999}).returning();topicId=topic.id;
    for(const slug of ['neetcode-150','blind-75']){const added=await db.insert(problemLists).values({slug,name:slug}).onConflictDoNothing().returning();ownLists.push(...added.map(r=>r.id));}
    const lists=await db.select().from(problemLists); const nc=lists.find(r=>r.slug==='neetcode-150')!.id,blind=lists.find(r=>r.slug==='blind-75')!.id;
    const records=await db.insert(problems).values(['independent','hints','restored','outside','design'].map((name,i)=>({slug:`analytics-${name}`,title:name,track:name==='design'?'design' as const:'dsa' as const,difficulty:'easy' as const,topicId:topic.id,orderInTopic:i+1,leetcodeUrl:`https://example.com/${name}`,patternTags:['analytics-tag']}))).returning();
    for(const [i,record] of records.entries())await db.insert(progress).values({problemId:record.id,status:i===1?'attempted':'solved',solvedAt:i===1?null:new Date('2026-10-15T23:30:00Z'),nextReviewDate:'2026-10-16'});
    await db.insert(problemListMemberships).values(records.slice(0,3).map((r,i)=>({listId:nc,problemId:r.id,position:i+1})).concat([{listId:blind,problemId:records[0].id,position:1}]));
    await db.insert(attempts).values(records.filter(r=>r.title!=='restored').map(r=>({problemId:r.id,outcome:r.title==='hints'?'hints' as const:'independent' as const,studyDate:'2026-10-16',attemptedAt:new Date('2026-10-16T12:00:00Z')})));
    const summary=await getDashboardSummary('2026-10-16','neetcode-150','dsa');
    expect(summary.dueToday).toBe(3); expect(await getDueProblemCount('2026-10-16')).toBe(5);
    const reviewQueue = await getTodayQueue('2026-10-16', 1, 0, 'neetcode-150');
    expect(reviewQueue.reviews).toHaveLength(1); expect(reviewQueue.dueCount).toBe(5);
    expect(summary.totalProblems).toBe(3);expect(summary.solved.total).toBe(2);expect(summary.byStatus).toMatchObject({attempted:1,solved:2,mastered:0});expect(summary.overdue).toBe(0);
    expect(await getAnalyticsRows('neetcode-150','dsa')).toHaveLength(2);
    const details=await getAnalyticsProblemProgress('neetcode-150','dsa'); expect(details).toHaveLength(3); expect(details.filter(row=>row.independentlySolved)).toHaveLength(2); expect(details.some(row=>row.title==='restored')).toBe(true);
    expect(await getAnalyticsRows('blind-75','dsa')).toHaveLength(1);
    expect(await getAnalyticsRows('all','dsa')).toHaveLength(3);
    expect(await getPatternMasteryRows('neetcode-150','dsa')).toHaveLength(3);
    const history=await getAnalyticsSolvedRows('Europe/Tirane','neetcode-150','dsa');expect(history).toHaveLength(2);expect(history.every(r=>r.studyDate==='2026-10-16')).toBe(true);
    expect(cumulativeSolvedHistory(history,'2026-10-16').at(-1)?.total).toBe(summary.solved.total);
    expect((await getTopicSummaries('2026-10-16','neetcode-150','dsa')).find(t=>t.id===topic.id)).toMatchObject({total:3,solved:2});
  }finally{if(topicId)await db.delete(topics).where(eq(topics.id,topicId));if(ownLists.length)await db.delete(problemLists).where(inArray(problemLists.id,ownLists));await closeDb();}
});
