// Source-gated AW-19 player badge acceptance; original 306 legacy items intact.
const fs=require('fs'),crypto=require('crypto'),assert=require('assert/strict'),vm=require('vm');
const ledger=JSON.parse(fs.readFileSync('widgets/player-highlights-ledger.json','utf8'));
const source=fs.readFileSync('widgets/player-highlights-v2.js','utf8');
assert.equal(ledger.schema,'brave-hc-player-highlights/v1');
assert.equal(Object.keys(ledger.players).length,43);
assert.equal(ledger.supplementalSourceAuthority,'EXACT_VERIFIED_HTO_GAME_DATES_AND_PUBLIC_NATIVE_AWARDS_37');
const items=Object.entries(ledger.players).flatMap(([pid,p])=>p.items.map(item=>({pid,name:p.name,...item})));
const legacy=items.filter(i=>i.provenance==='EXISTING_NATIVE_HTO_HIGHLIGHTS');
const additional=items.filter(i=>i.provenance==='OFFICIAL_DATED_HTO_AWARDS_PARITY');
assert.equal(items.length,343);
assert.equal(legacy.length,306);
assert.equal(additional.length,37);
assert.equal(items.filter(i=>i.category==='milestone').length,134);
assert.equal(Object.values(ledger.players).reduce((n,p)=>n+p.originalCount,0),306);
assert.equal(new Set(additional.map(i=>i.pid+':'+i.awardCategory)).size,37);
assert.equal(new Set(additional.map(i=>i.pid)).size,15);
for(const i of additional){
 assert.equal(i.officialPlayerId,i.pid);
 assert.equal(i.displayText,i.sourceText);
 assert.equal(i.category,'milestone');
 assert.equal(i.publication,'VERIFIED_NATIVE_HTO_AWARD');
 assert.match(i.sourceGameSHA256,/^[a-f0-9]{64}$/);
 assert.match(i.sortDate,/^20\d\d-\d\d-\d\d$/);
 assert(i.sourceText.startsWith(i.awardCategory+' - '));
 const u=new URL(i.sourceGameURL);
 assert.equal(u.hostname,'www.htosports.com');
 assert.equal(u.searchParams.get('p'),'boxscore');
 assert.equal(u.searchParams.get('u'),'BRAVESHOCKEY');
 assert.equal(u.searchParams.get('gameID'),i.sourceGameId);
}
const start=source.indexOf('const achievementDateRank=');
const end=source.indexOf('const newestAchievements=',start);
const validatorStart=source.indexOf('function validSupplementalClub(');
const validatorEnd=source.indexOf('function validDisplayCorrections(',validatorStart);
assert(start>0&&end>start&&validatorStart>0&&validatorEnd>validatorStart);
const categoryNames=[...new Set(items.map(x=>x.category))];
const context={URL,Date,Object,Number,String,Array};
const snippet='const categoryLabel='+JSON.stringify(Object.fromEntries(categoryNames.map(x=>[x,x])))+';\n'+
 source.slice(start,end)+'\n'+source.slice(validatorStart,validatorEnd)+'\nthis.validate=validLedger;\n';
vm.runInNewContext(snippet,context);
assert.equal(context.validate(ledger).players['354285'].name,'Ben Sherritt');
const corrupted=structuredClone(ledger);
const player=corrupted.players[additional[0].pid];
const row=player.items.find(x=>x.id===additional[0].id);
row.sourceGameSHA256='bad';
assert.throws(()=>context.validate(corrupted),/Unapproved highlight state/);
const artStart=source.indexOf('const knownClubValues='),artEnd=source.indexOf('function paintVerifiedFutureClub(',artStart);
const native=JSON.parse(fs.readFileSync('widgets/player-native-milestones.json','utf8'));
const awards=JSON.parse(fs.readFileSync('widgets/history-awards.json','utf8'));
const artctx={};vm.runInNewContext(source.slice(artStart,artEnd)+
 '\nthis.clubArt=clubArtFor;this.setRows=rows=>{nativeMilestoneRows=rows};',artctx);
const groupByCategory=new Map(awards.groups.map(g=>[g.category,g.items]));
assert.equal(native.sourceURL,awards.source.url);
assert.equal(native.capturedAt,awards.capturedAt);
const tiers={};let checked=0;
for(const [pid,player] of Object.entries(native.players)){
 artctx.setRows(player.memberships);
 for(const row of player.memberships){
  checked++;
  const sourceLine=row.date.slice(0,4)+' - '+player.name+' - Earned '+row.nativeDateLabel;
  assert.equal(groupByCategory.get(row.category).filter(t=>t===sourceLine).length,1);
  const item={category:'milestone',sourceText:row.category+' - '+row.nativeDateLabel,nativeMembership:true};
  const art=artctx.clubArt(item);
  assert.equal(artctx.clubArt({...item,nativeMembership:false}),null);
  if(row.tier==='unranked'){assert.equal(art,null);continue;}
  assert.equal(art.tier,row.tier.toLowerCase());
  assert(art.fullCrestFamily);
  if(!art.generated)assert(fs.existsSync('widgets/assets/full-crest-clubs/'+art.file),pid+' '+row.category);
  tiers[art.tier]=(tiers[art.tier]||0)+1;
 }
}
assert.equal(checked,native.membershipCount);
assert.equal(Object.keys(tiers).length,4);
for(const item of additional){
 artctx.setRows(native.players[item.pid]?.memberships||[]);
 assert.equal(artctx.clubArt(item),null,'Archival observations cannot mint a native badge');
}
console.log(JSON.stringify({archivedDatedClubEntries:additional.length,nativeSourceMatches:checked,nativeEarnedTiers:tiers}));
