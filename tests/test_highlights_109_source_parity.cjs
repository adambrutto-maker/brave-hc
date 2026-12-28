'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const audit=require('../scripts/audit_highlights_complete_109.cjs');
const saved=require('../docs/261028_Highlights_109_Profile_Parity_Register.json');
const raw=n=>fs.readFileSync(path.join(root,'widgets',n),'utf8');
test('109 registered HTO identities and source completeness matrix are exact and immutable',()=>{
 const now=audit.build();
 assert.deepEqual(JSON.parse(JSON.stringify(now)),saved,'deterministic JSON audit register unchanged');
 assert.equal(now.counts.officialHTOIdentities,109);
 assert.equal(now.rows.length,109);
 assert.equal(new Set(now.rows.map(x=>x.htoPlayerID)).size,109);
 assert.equal(now.counts.nativeHighlightsProfiles,43);
 assert.equal(now.counts.profilesWithoutNativeHighlights,66);
 assert.equal(now.counts.nativeHighlightsOriginalRows,306);
 assert.equal(now.counts.allCapturedHighlightsRows,343);
 for(const row of now.rows){
  assert.ok(row.publicHTOProfile.endsWith('playerID='+row.htoPlayerID));
  assert.equal(row.nativeHighlights.nativeCount<=row.nativeHighlights.count,true);
 }
});
test('published historical award winner evidence counts, source coverage and honest holds',()=>{
 const {counts,rows}=saved;
 assert.equal(counts.officialHistoricalAwardWinnerRows,145);
 assert.equal(counts.awardEventsMatchedNative,143);
 assert.equal(counts.awardEventsMissingNative,1);
 assert.equal(counts.awardNativePeriodConflicts,1);
 assert.equal(counts.awardEventsDuplicateNative,0);
 assert.equal(counts.awardMetricDisagreements,0);
 assert.equal(counts.awardMetricsReconciledByScope,3);
 assert.equal(counts.awardsUnresolvedSourceRows,0);
 assert.equal(counts.officialNoRookieRows,2);
 const winners=rows.flatMap(x=>x.publicAwardHistoryEvents);
 // Player ID, trophy and period keys from the 145-winner register at 196c1b5f.
 const keys=winners.map(x=>x.key).sort();
 assert.equal(crypto.createHash('sha256').update(JSON.stringify(keys)).digest('hex'),
  '5438744e58163a1560f06f332f0ef76415a41d97d22cbd1089ac71670244779a');
 assert.deepEqual(winners.filter(x=>x.officialHistorySourceText.includes(' & ')).map(x=>x.playerName).sort(),
  ['Justin Carosi','Michael Provenzano']);
 assert.ok(winners.every(x=>!x.officialHistorySourceText.includes('No Rookies')));
 assert.equal(counts.approvedAwardDisplays,2);
 assert.equal(counts.awardDisplayHolds,0);
 assert.deepEqual(rows.flatMap(x=>[...x.openAwardSourceHolds,...x.duplicateAwardSourceHolds]),[]);
 assert.deepEqual(winners.filter(x=>x.approvedDisplay).map(x=>[x.key,x.approvedDisplay.action,x.approvedDisplay.displayText]),[
  ['354061|art_ross|Summer 2016','SUPPLEMENT_FROM_HTO_AWARDS','Art Ross Award (23 Points) - Summer 2016'],
  ['612364|lady_byng|Winter 2024/25','CORRECT_SEASON_FOR_DISPLAY','Lady Byng Award for Sportsmanship - Winter 2024/25']
 ]);
 const missing=winners.filter(x=>x.matchStatus==='OFFICIAL_HISTORY_NOT_IN_NATIVE_LEDGER');
 assert.equal(missing.length,1);
 assert.equal(missing[0].officialHistorySourceText,'2016 - Mark Pastore - Summer | 10G, 13A, 23PTS, 0PIM');
 const conflicting=winners.filter(x=>x.matchStatus==='NATIVE_SOURCE_PERIOD_CONFLICT_HOLD');
 assert.equal(conflicting.length,1);
 assert.equal(conflicting[0].playerName,'Mark Arruda');
 assert.equal(conflicting[0].type,'lady_byng');
 assert.equal(conflicting[0].period,'Winter 2024/25');
 assert.equal(conflicting[0].possiblePeriodConflict[0].ledgerSourceText,
  'Lady Byng Award for Sportsmanship - Winter 2025/25');
});
test('two source-gated displays preserve the archive and cannot double count or cross profiles',()=>{
 const api=require('../widgets/player-highlights-award-parity.js');
 const archive=JSON.parse(raw('player-highlights-ledger.json')),history=JSON.parse(raw('history-awards.json'));
 const changed=[];
 for(const row of saved.rows){
  const id=row.htoPlayerID,record=archive.players[id];
  const after=api.project(id,record,history);
  if(after===record)continue;
  changed.push(id);
  const supplement=id==='354061';
  assert.equal(after.items.length,record.items.length+Number(supplement));
  assert.equal(after.items.filter(x=>x.awardDisplay).length,1);
  assert.equal(api.project(id,after,history),after);
  const adjusted=after.items.find(x=>x.awardDisplay);
  if(!supplement){
   assert.equal(adjusted.id,'hto-legacy-612364-03');
   assert.deepEqual(adjusted.sourceRuns,record.items[2].sourceRuns);
   assert.equal(adjusted.displayRuns[0].text,adjusted.displayText);
   const wrong=structuredClone(record);wrong.items[2].id='hto-legacy-612364-22';
   assert.equal(api.project(id,wrong,history),wrong);
  }
  const imported={...record,items:[...record.items,{category:'award',sourceText:adjusted.displayText.replaceAll(' ','\u00a0')}]};
  assert.equal(api.project(id,imported,history),imported);
  const wrongPlayer=archive.players[supplement?'612364':'354061'];
  assert.equal(api.project(id,wrongPlayer,history),wrongPlayer);
  assert.equal(api.project(id,record,null),record);
  const altered=structuredClone(history);
  const group=altered.groups.find(g=>g.items.includes(adjusted.awardDisplay.officialRow));
  const i=group.items.indexOf(adjusted.awardDisplay.officialRow);
  group.items.push(group.items[i]);altered.entryCount++;
  assert.equal(api.project(id,record,altered),record);
  group.items.pop();altered.entryCount--;
  group.items[i]=group.items[i].replace(row.playerName,'Someone Else');
  assert.equal(api.project(id,record,altered),record);
 }
 assert.deepEqual(changed,['354061','612364']);
 assert.deepEqual(archive,JSON.parse(raw('player-highlights-ledger.json')));
 assert.deepEqual(history,JSON.parse(raw('history-awards.json')));
});
test('current and legacy seasons must be explicit and consistent',()=>{
 const parse=audit.parsePeriod;
 assert.equal(parse('Hart Award - Winter Team MVP','2024'),'Winter 2024/25');
 assert.equal(parse('Art Ross Award - Summer','2015','25PTS'),'Summer 2015');
 assert.equal(parse('Art Ross Award','2015','Summer | 25PTS'),'Summer 2015');
 assert.equal(parse('Art Ross Award','2015','Winter | 25PTS'),'Winter 2015/16');
 assert.equal(parse('Rookie of the Year','2025','Winter'),'Winter 2025/26');
 assert.equal(parse('Art Ross Award - Winter','2015','Summer | 25PTS'),null);
 assert.equal(parse('Art Ross Award','2015','25PTS'),null);
 assert.equal(parse('Unknown','2015','Summer'),null);
 assert.equal(parse('Brave H.C. Hall of Fame','2025','Winter'),null);
 assert.equal(parse('Brave H.C. Hall of Fame','2025'),'2025');
});
test('all 219 club entries match dated HTO memberships separately from awards',()=>{
 const awards=JSON.parse(raw('history-awards.json')),native=JSON.parse(raw('player-native-milestones.json'));
 const {players}=JSON.parse(raw('player-career-insights.json'));
 assert.ok(saved.counts.clubMemberships>=219);
 assert.ok(saved.counts.clubCategories>=28);
 assert.equal(saved.counts.clubMemberships,native.membershipCount);
 assert.equal(audit.verifyClubs(awards,native,players).size,saved.counts.clubCategories);
 const steve=native.players['354055'];
 assert.equal(steve.name,'Stephen Logue');
 assert.deepEqual(steve.memberships.filter(m=>m.category==='300 Game Club'),
  [{category:'300 Game Club',date:'2026-12-27',nativeDateLabel:'December 27, 2026',tier:'Platinum'}]);
 const group=awards.groups.find(g=>g.category==='300 Game Club');
 const i=group.items.findIndex(x=>x.includes('Stephen Logue'));
 assert.ok(i>=0);
 const [row]=group.items.splice(i,1);
 assert.throws(()=>audit.verifyClubs(awards,native,players),/INCONSISTENT_HTO_SNAPSHOT/);
 awards.entryCount--;
 assert.throws(()=>audit.verifyClubs(awards,native,players),/MISSING_FROM_AWARDS/);
 group.items.push(row,row);
 awards.entryCount+=2;
 assert.throws(()=>audit.verifyClubs(awards,native,players),/UNMATCHED_CLUB_ROW/);
});
test('three different Art Ross totals retain both values and reconcile to verified playoff splits',()=>{
 const cases=saved.rows.flatMap(x=>x.publicAwardHistoryEvents.filter(a=>a.pointsByScope).map(a=>({
   name:x.playerName,period:a.period,history:a.publishedMetric,native:a.nativeMetric,type:a.type,
   playoffs:a.pointsByScope.playoffs.Pts
 })));
 assert.deepEqual(cases.sort((a,b)=>a.period.localeCompare(b.period)),
 [
  {name:'Ben Sherritt',period:'Summer 2014',history:25,playoffs:2,native:27,type:'art_ross'},
  {name:'Mark Pastore',period:'Summer 2015',history:25,playoffs:9,native:34,type:'art_ross'},
  {name:'Ben Sherritt',period:'Summer 2017',history:32,playoffs:5,native:37,type:'art_ross'}
 ].sort((a,b)=>a.period.localeCompare(b.period)));
});
test('only verified HTO regular and playoff splits with game evidence can explain a difference',()=>{
 const source=saved.rows.flatMap(x=>x.publicAwardHistoryEvents).find(x=>x.pointsByScope);
 const {pointsByScope,...event}=source;
 event.metricComparison='REVIEW_SOURCE_SCOPE_COUNT_DISAGREEMENT';
 const readbacks=require('../'+saved.splitEvidence[0].file).validatedReadbacks;
 const pair=structuredClone(readbacks.filter(x=>x.season.label===event.period&&['0','12'].includes(x.type.value)));
 assert.deepEqual(audit.reconcilePoints(event,pair),pointsByScope);
 assert.equal(audit.reconcilePoints(event,pair,[]),null);
 assert.equal(audit.reconcilePoints(event,pair.slice(0,1)),null);
 assert.equal(audit.reconcilePoints(event,[...pair,pair[0]]),null);
 assert.equal(audit.reconcilePoints({...event,nativeMetric:event.nativeMetric+1},pair),null);
 assert.equal(audit.reconcilePoints({...event,type:'hart'},pair),null);
 const playoff=pair.find(x=>x.type.value==='12');
 const row=playoff.tables[0].rows.find(x=>x.profile&&new URL(x.profile).searchParams.get('playerID')===event.playerId);
 const profile=row.profile;
 row.profile='https://example.org/?playerID='+event.playerId;
 assert.equal(audit.reconcilePoints(event,pair),null);
 row.profile=profile;
 row.cells[7]='0';
 assert.equal(audit.reconcilePoints(event,pair),null);
});
test('all published personal records match official dated HTO records source, no new records',()=>{
 const total=saved.rows.reduce((n,x)=>n+x.nativeRecordRows,0);
 const mismatches=saved.rows.flatMap(x=>x.unmatchedRecordSourceRows);
 const history=JSON.parse(raw('history-records.json'));
 const sourceRows=history.groups.filter(g=>g.section==='Individual Records').flatMap(g=>g.items);
 assert.deepEqual(saved.sourceOnlyRecords,[
  {category:'Summer - Goals Against Average',scope:'Playoffs',sourceText:'3.50 - Rènt Goaliê (2016)',occurrences:1},
  {category:'Summer - Wins',scope:'Playoffs',sourceText:'2 - Rènt Goaliê (2016)',occurrences:1}
 ]);
 assert.ok(total>=233);
 assert.equal(total+saved.sourceOnlyRecords.length,sourceRows.length);
 assert.equal(saved.counts.individualSourceRows,sourceRows.length);
 assert.equal(saved.counts.recordRowsSourceMatched,total);
 assert.deepEqual(mismatches,[]);
 assert.equal(saved.counts.recordRowsHeld,0);
});
test('newer HTO page order is harmless but a changed source value is held',()=>{
 const ids=saved.rows.map(r=>r.htoPlayerID);
 const book=JSON.parse(raw('player-record-book.json')),history=JSON.parse(raw('history-records.json'));
 const before=audit.recordCrosswalk(ids,book,history);
 history.capturedAt=new Date(Date.parse(history.capturedAt)+60000).toISOString();
 history.groups.reverse();
 assert.deepEqual(audit.recordCrosswalk(ids,book,history),before);
 const row='12 - Stephen Logue (2012/13)';
 const group=history.groups.find(g=>g.items.includes(row));
 group.items[group.items.indexOf(row)]='11 - Stephen Logue (2012/13)';
 const after=audit.recordCrosswalk(ids,book,history);
 assert.deepEqual(after.records.filter(x=>x.status==='HTO_RECORD_HISTORY_SOURCE_HOLD').map(x=>x.sourceText),[row]);
 assert.equal(after.sourceOnly.length,before.sourceOnly.length+1);
});
test('record additions and the revised POTG entry each match once for the right player',()=>{
 const book=JSON.parse(raw('player-record-book.json'));
 const ids=saved.rows.map(r=>r.htoPlayerID);
 const {records}=audit.recordCrosswalk(ids,book);
 for(const [id,category,scope,text] of [
  ['354055','Winter - Wins','Season','12 - Stephen Logue (2012/13)'],
  ['354061','Winter - Games with 3+ Points','Season','7 - Mark Pastore (2012/13)'],
  ['354285','Summer - Player of the Game','Playoffs','2 - Ben Sherritt (2017)'],
  ['354285','Winter - Player of the Game','Season','14 - Ben Sherritt (2013/14)']
 ]){
  assert.equal(records.filter(x=>x.playerId===id&&x.category===category&&x.scope===scope&&
    x.sourceText===text&&x.status==='HTO_RECORD_HISTORY_SOURCE_MATCH').length,1);
 }
 const entries=book.players['354055'].entries;
 entries.push(entries[0]);
 assert.equal(audit.recordCrosswalk(ids,book).records.filter(x=>x.status==='HTO_RECORD_HISTORY_SOURCE_HOLD').length,1);
 book.players['354061'].entries.push(entries.pop());
 assert.throws(()=>audit.recordCrosswalk(ids,book),/RECORD_IDENTITY_OR_VALUE_MISMATCH/);
});
test('team leadership crosswalk equals existing source-only service display',()=>{
 assert.equal(saved.counts.leadershipServiceRows,13);
 assert.equal(saved.counts.leadershipPlayers,9);
 const dylan=saved.rows.find(x=>x.htoPlayerID==='525407');
 assert.equal(dylan.playerName,'Dylan Brennan');
 assert.equal(dylan.teamServiceTenures.length,1);
 assert.equal(dylan.teamServiceTenures[0].role,'Team Captain - 2018 to 2019');
 assert.equal(dylan.teamServiceTenures[0].source,'PUBLIC_HTO_BIO');
 assert.equal(dylan.teamServiceTenures[0].display,
  'HIGHLIGHTS_HONORS_SEPARATE_LEADERSHIP_HISTORY');
});
test('nonbreaking spaces, Hall-of-Fame season/year and multiline HTO records match reliably',()=>{
 assert.deepEqual(audit.itemPeriods('Art Ross Award (32 Points) - Winter 2015/16'),['Winter 2015/16']);
 assert.deepEqual(audit.itemPeriods('Maurice "Rocket" Richard Award (27 Goals) - Winter 2017/18'),['Winter 2017/18']);
 assert.equal(audit.matchesAwardPeriod({sourceText:'Hall of Fame Inductee - Winter 2024/25'},'hall_of_fame','2024'),true);
 assert.equal(audit.matchesAwardPeriod({sourceText:'Hall of Fame Inductee - Winter 2023/24'},'hall_of_fame','2024'),false);
 assert.equal(audit.awardType('Bill Masterton Award for Decidation - Summer 2016'),'dedication');
 assert.equal(audit.awardType('Rolaids Relief Man Award - Winter 2024/25'),'rolaids');
 assert.equal(audit.awardType('Elected Captain - Winter 2018/19'),null);
 assert.equal(audit.awardType('A random points leader'),null);
});
test('official historical source winner rows only: no automatic record promotion or invented stats',()=>{
 assert.equal(saved.evidencePolicy,'PUBLIC_HTO_SNAPSHOT_JOINS_ONLY_NO_NEW_AWARD_PUBLICATION');
 assert.equal(saved.outcome,'SOURCE_MATCHES_AND_APPROVED_DISPLAYS_RECONCILED');
 const sourceFiles=saved.sourceInputs;
 assert.equal(sourceFiles.length,10);
 assert.equal(saved.splitEvidence.length,2);
 for(const file of saved.splitEvidence){
  const contents=fs.readFileSync(path.join(root,file.file),'utf8').replace(/\r\n?/g,'\n');
  assert.equal(crypto.createHash('sha256').update(contents).digest('hex'),file.sha256);
 }
 for(const file of sourceFiles){
  const current=crypto.createHash('sha256').update(raw(file.file).replace(/\r\n?/g,'\n')).digest('hex');
  assert.equal(current,file.sha256,file.file+' changed since audit');
 }
 for(const entry of saved.rows.flatMap(x=>x.publicAwardHistoryEvents)){
  assert.ok(entry.officialHistorySourceText);
  assert.equal(entry.scope,'OFFICIAL_AWARD_WINNER_HISTORY_NOT_STATISTICALLY_INFERRED');
  assert.ok(['NATIVE_LEDGER_MATCH','OFFICIAL_HISTORY_NOT_IN_NATIVE_LEDGER','NATIVE_SOURCE_PERIOD_CONFLICT_HOLD'].includes(entry.matchStatus));
  assert.ok(!Object.hasOwn(entry,'promotedToNewAward'));
 }
});
