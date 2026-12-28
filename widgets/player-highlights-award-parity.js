/* Two display changes approved December 28, 2026. Resolve against the public
 * Awards page independently of points, rankings and the archived ledger.
 * The offline audit uses this same projection. Never change either input.
 */
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory());
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.BraveHighlightsAwardParity=api;
})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 const team='https://www.htosports.com/teams/default.asp?u=BRAVESHOCKEY&s=hockey&p=';
 const rules=new Map([
  ['354061',{
   name:'Mark Pastore',category:'Art Ross Award',season:'Summer 2016',
   key:'354061|art_ross|Summer 2016',
   evidence:'2016 - Mark Pastore - Summer | 10G, 13A, 23PTS, 0PIM',
   label:'Art Ross Award (23 Points) - Summer 2016',
   action:'SUPPLEMENT_FROM_HTO_AWARDS'
  }],
  ['612364',{
   name:'Mark Arruda',category:'Lady Byng Award for Sportsmanship',season:'Winter 2024/25',
   key:'612364|lady_byng|Winter 2024/25',
   evidence:'2024 - Mark Arruda - Winter | 5G, 10A, 15PTS, 4PIM',
   itemId:'hto-legacy-612364-03',
   archived:'Lady Byng Award for Sportsmanship - Winter 2025/25',
   label:'Lady Byng Award for Sportsmanship - Winter 2024/25',
   action:'CORRECT_SEASON_FOR_DISPLAY'
  }]
 ]);
 function verifiedWinner(history,rule){
  if(history?.schema!=='brave-hc-hto-history-snapshot/v1'||history.type!=='awards'||
     history.source?.authority!=='OFFICIAL_HTO_PUBLIC_READBACK'||history.source.url!==team+'awards'||
     !Number.isFinite(Date.parse(history.capturedAt))||!Array.isArray(history.groups)||
     !history.groups.every(g=>Array.isArray(g?.items)&&g.items.every(x=>typeof x==='string'))||
     history.entryCount!==history.groups.reduce((n,g)=>n+g.items.length,0))return false;
  const groups=history.groups.filter(g=>g.category===rule.category);
  if(groups.length!==1||groups[0].section!=='Brave H.C. Awards & Honors')return false;
  const [season,year]=rule.season.split(' ');
  const candidates=groups[0].items.filter(x=>x.startsWith(year.slice(0,4)+' - ')&&
   x.split(' - ')[2]?.split('|')[0].trim()===season);
  return candidates.length===1&&candidates[0]===rule.evidence;
 }
 function project(playerId,record,history){
  const id=String(playerId),rule=rules.get(id);
  if(!rule||record?.name!==rule.name||record.profileUrl!==team+'profile&playerID='+id||
     !Array.isArray(record.items)||!verifiedWinner(history,rule))return record;
  const items=record.items;
  // If HTO imports the missing award later, do not add a second card.
  const normal=text=>String(text).replace(/\s+/g,' ').trim().toLowerCase();
  const trophy=rule.category.split(' Award')[0].toLowerCase();
  if(items.some(x=>[x.sourceText,x.displayText].some(text=>String(text).split('\n').some(line=>
    normal(line).includes(trophy)&&normal(line).includes(rule.season.toLowerCase())))))return record;
  const approval={key:rule.key,action:rule.action,approvedOn:'2026-12-28',
   officialRow:rule.evidence,sourceURL:history.source.url,displayText:rule.label};
  if(rule.action==='SUPPLEMENT_FROM_HTO_AWARDS'){
   const supplement={id:'hto-awards-'+id+'-summer-2016-art-ross',category:'award',
    sourceText:rule.label,displayText:rule.label,sourceEmphasis:false,presentationOnly:true,
    provenance:'OFFICIAL_HTO_PUBLIC_READBACK',publication:'APPROVED_AWARDS_HISTORY_DISPLAY',
    awardDisplay:approval};
   if(items.some(x=>x.id===supplement.id))return record;
   return {...record,items:[supplement,...items]};
  }
  const matches=items.filter(x=>x.id===rule.itemId),item=matches[0];
  if(matches.length!==1||item.category!=='award'||item.provenance!=='EXISTING_NATIVE_HTO_HIGHLIGHTS'||
     item.publication!=='EXISTING_HTO_MANUAL_RECORD'||item.sourceText!==rule.archived||
     item.displayText!==rule.archived||item.sourceRuns?.length!==1||item.sourceRuns[0].text!==rule.archived||
     items.filter(x=>x.sourceText===rule.archived).length!==1)return record;
  const corrected={...item,displayText:rule.label,displayRuns:[{...item.sourceRuns[0],text:rule.label}],
   awardDisplay:approval};
  return {...record,items:items.map(x=>x===item?corrected:x)};
 }
 return {project,appliesTo:id=>rules.has(String(id))};
});
