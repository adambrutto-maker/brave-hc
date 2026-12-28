'use strict';
const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
const r=require('../docs/261028_Highlights_109_Profile_Parity_Register.json'),c=r.counts;
const lines=[];
function add(...items){lines.push(...items);}
const captured=file=>r.sourceInputs.find(x=>x.file===file).capturedAt;
const byPeriod=(a,b)=>a.period.localeCompare(b.period);
const awards=r.rows.flatMap(x=>x.publicAwardHistoryEvents);
const resolved=awards.filter(x=>x.pointsByScope).sort(byPeriod);
const unresolved=r.rows.flatMap(row=>row.conflictingAwardMetrics).sort(byPeriod);
const escapeCell=s=>String(s).replaceAll('|','\\|');
add('# Brave H.C. Highlights audit for '+c.officialHTOIdentities+' players','',
'This audit compares public HTO awards, club memberships and individual records with the team’s player profiles. It preserves the original values from each source and tracks approved display changes separately.','',
'## Audit results','',
'| Check | Result |','|:--|:--|',
'| Player identities | All '+c.officialHTOIdentities+' IDs match the names on file. |',
'| Awards | '+c.awardEventsMatchedNative+' winner entries match the original Highlights. '+c.approvedAwardDisplays+' approved display changes bring coverage to '+(c.awardEventsMatchedNative+c.approvedAwardDisplays)+' of '+c.officialHistoricalAwardWinnerRows+'. '+c.awardDisplayHolds+' entries await display review. |',
'| Milestones | '+c.clubMemberships+' dated memberships match across '+c.clubCategories+' clubs. Each is counted separately from seasonal awards. |',
'| Art Ross points | '+c.awardMetricsReconciledByScope+' differences explained by playoff points. '+c.awardMetricDisagreements+' unexplained. |',
'| Individual records | '+c.recordRowsSourceMatched+' of '+c.publishedRecordRows+' player records match by name, category, scope, value and date. HTO lists '+c.individualSourceRows+' individual records in total. |',
'| Team leadership | '+c.leadershipServiceRows+' terms across '+c.leadershipPlayers+' players, including Dylan Brennan’s 2018–19 captaincy. |','',
'## Why the Art Ross totals differ','',
'The Awards page gives regular-season points for these winners. The original Highlights totals include the playoffs. Each split below links to the HTO stats for that season. Games played, goals, assists and points add up to the corresponding career archive row. Each split also passed the game-by-game comparison.','',
'| Player | Season | Regular season (Awards) | Playoffs | Total (Highlights) |',
'|:--|:--|--:|--:|--:|');
for(const x of resolved){
 const {regular,playoffs,combined}=x.pointsByScope;
 add('| '+x.playerName+' | '+x.period+' | ['+regular.Pts+']('+regular.url+') | ['+playoffs.Pts+']('+playoffs.url+') | '+combined+' |');
}
if(unresolved.length){
 add('','### Unexplained figures','');
 for(const x of unresolved)add('- '+x.playerName+' ('+x.period+') has '+x.publishedMetric+' on Awards and '+x.nativeMetric+' in Highlights. Review the sources before making a change.');
}
add('','## Approved award displays','');
for(const x of awards.filter(x=>x.approvedDisplay)){
 const d=x.approvedDisplay;
 const detail=d.action==='SUPPLEMENT_FROM_HTO_AWARDS'?
  'The archive omits this award. The profile includes one entry from the official winner list.':
  'The original entry reads “'+x.possiblePeriodConflict[0].ledgerSourceText+'”. Only the displayed season changes.';
 add('- **'+x.playerName+' — '+d.displayText+'.** '+detail+' Approved '+d.approvedOn+'.');
}
add('',
'## Records without an individual player ID','',
'These entries identify a rental goalie. They remain in the full record book without credit to a named player.','');
for(const x of r.sourceOnlyRecords)add('- '+x.category+' ('+x.scope+') — '+x.sourceText);
add('','## Sources and limits','',
'- [HTO Awards & Honors]('+r.officialAwardProvenance.source+') captured '+r.officialAwardProvenance.capturedAt+'.',
'- [HTO Records](https://www.htosports.com/teams/default.asp?u=BRAVESHOCKEY&s=hockey&p=records) captured '+captured('history-records.json')+'.',
'- The [original Highlights archive](../widgets/player-highlights-ledger.json) captured '+captured('player-highlights-ledger.json')+' contains '+c.nativeHighlightsOriginalRows+' original items across '+c.nativeHighlightsProfiles+' profiles. Another '+(c.allCapturedHighlightsRows-c.nativeHighlightsOriginalRows)+' supplemental items bring the archive to '+c.allCapturedHighlightsRows+'. The archive and the current club list overlap. Their counts cannot be added together.',
'- The archive has no Highlights capture for '+c.profilesWithoutNativeHighlights+' players. The separate season list covers '+c.partialSeasonEvidencePlayers+' players. Neither gap establishes a player’s attendance, eligibility or entitlement to an award.',
'- An October 29, 2026 check found the correct player ID in both Bio and Highlights on all 109 public profiles. This was an identity check only.',
'- The [audit register](261028_Highlights_109_Profile_Parity_Register.json) records the source hashes, individual results and links to each profile. It uses [season statistics]('+r.splitEvidence[0].file.slice(5)+') and [game comparisons]('+r.splitEvidence[1].file.slice(5)+') to verify the scoring totals.','',
'## Results by player','',
'**Award history** shows original matches and approved displays divided by the number of published winner entries. **Highlights** counts archived items, including supplements. A zero means the source had no entry.','',
'| Player | HTO ID | Highlights | Award history | Leadership terms | Player records | Open holds |',
'|:--|--:|--:|:--|--:|--:|:--|');
for(const row of [...r.rows].sort((a,b)=>a.playerName.localeCompare(b.playerName))){
 const matched=row.publicAwardHistoryEvents.filter(x=>x.matchStatus==='NATIVE_LEDGER_MATCH'||x.approvedDisplay).length;
 const all=row.publicAwardHistoryEvents.length;
 const holds=[
  ...row.openAwardSourceHolds.map(x=>'MISSING '+x.type+' '+x.period),
  ...row.duplicateAwardSourceHolds.map(x=>'CONFLICT '+x.type+' '+x.period),
  ...row.conflictingAwardMetrics.map(x=>'POINTS '+x.type+' '+x.period),
  ...row.unmatchedRecordSourceRows.map(x=>'RECORD '+x.category)
 ];
 add('| ['+escapeCell(row.playerName)+']('+row.publicHTOProfile+') | '+row.htoPlayerID+' | '+
  row.nativeHighlights.count+' | '+matched+'/'+all+' | '+row.teamServiceTenures.length+
  ' | '+row.nativeRecordRows+' | '+(holds.map(escapeCell).join(', ')||'—')+' |');
}
add('','## Reproduce this audit','',
'Run these checks from the repository root. They read the saved evidence without changing HTO.','',
'```sh',
'node scripts/audit_highlights_complete_109.cjs --check',
'node scripts/build_highlights_109_audit_report.cjs --check',
'node --test tests/test_highlights_109_source_parity.cjs',
'node scripts/test-player-highlights-v2.cjs',
'```','');
const output=lines.join('\n'),file=path.join(root,'docs/261028_Highlights_109_Profile_Source_Parity_Audit.md');
if(process.argv.includes('--check')){
 if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==output){console.error('HIGHLIGHTS_REPORT_STALE');process.exit(2);}
 console.log('HIGHLIGHTS_109_REPORT_REPRODUCIBLE',r.rows.length);process.exit(0);
}
fs.writeFileSync(file,output,'utf8');
console.log('HIGHLIGHTS_109_AUDIT_REPORT_WRITTEN',output.length,'characters');
