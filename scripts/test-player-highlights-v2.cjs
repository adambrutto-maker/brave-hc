const fs=require('fs'),vm=require('vm'),crypto=require('crypto'),assert=require('assert/strict');
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.hidden=false;this.attributes={};this.dataset={};this.own='';}
 set textContent(s){this.own=String(s??'');this.children=[];}
 get textContent(){return this.own+this.children.map(c=>typeof c==='string'?c:c.textContent).join('');}
 get childNodes(){return this.children;}
 append(...children){for(const c of children)if(c instanceof Element)c.parentElement=this;this.children.push(...children);}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this);}
 replaceChildren(...children){this.own='';this.children=[...children];}
 setAttribute(k,v){this.attributes[k]=v;}
 querySelector(selector){return new Element(selector);}
 before(...children){this.beforeChildren=(this.beforeChildren||[]).concat(children);}
}
const read=p=>fs.readFileSync(p,'utf8'),parse=p=>JSON.parse(read(p));
const ledger=parse('widgets/player-highlights-ledger.json'),career=parse('widgets/player-career-insights.json'),book=parse('widgets/player-record-book.json'),historyRecords=parse('widgets/history-records.json');
const artManifest=parse('widgets/assets/awards/source-manifest.json');
assert.equal(artManifest.schema,'brave-hc-award-art/v1');
assert.equal(artManifest.assets.length,8);
for(const art of artManifest.assets){
 assert(art.path.startsWith('assets/awards/')&&art.path.endsWith('.webp'),'Only vetted local artwork is allowed');
 const bytes=fs.readFileSync('widgets/'+art.path);
 assert.equal(bytes.length,art.bytes);
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),art.sha256);
 assert.equal(bytes.toString('ascii',0,4),'RIFF');
 assert.equal(bytes.toString('ascii',8,12),'WEBP');
}
const clubManifest=parse('widgets/assets/clubs/source-manifest.json');
assert.equal(clubManifest.schema,'brave-hc-club-milestone-art/v1');
assert.equal(clubManifest.assets.length,22);
for(const art of clubManifest.assets){
 assert(art.path.startsWith('assets/clubs/')&&art.path.endsWith('.svg'));
 const bytes=fs.readFileSync('widgets/'+art.path);
 assert.equal(bytes.length,art.bytes);
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),art.sha256);
 assert(bytes.toString('utf8').includes('<svg')&&!bytes.toString('utf8').includes('<script'));
}
const specialManifest=parse('widgets/assets/special/source-manifest.json');
assert.equal(specialManifest.schema,'brave-hc-special-emblems/v1');
assert.equal(specialManifest.assets.length,3);
for(const a of specialManifest.assets){
 const b=fs.readFileSync('widgets/assets/special/'+a.file);
 assert.equal(b.length,a.bytes);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),a.sha256);
 assert(b.toString('utf8').includes('<svg')&&!b.toString('utf8').includes('<script'));
}
const heritageManifest=parse('widgets/assets/heritage/source-manifest.json');
assert.equal(heritageManifest.schema,'brave-hc-heritage-icons/v1');
assert.equal(heritageManifest.assets.length,6);
for(const art of heritageManifest.assets){
 const bytes=fs.readFileSync('widgets/assets/heritage/'+art.file);
 assert.equal(bytes.length,art.bytes);
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),art.sha256);
 assert(bytes.toString('utf8').includes('<svg')&&!bytes.toString('utf8').includes('<script'));
}
const roundManifest=parse('widgets/assets/round-clubs/source-manifest.json');
assert.equal(roundManifest.schema,'brave-hc-rounded-milestone-art/v1');
assert.equal(roundManifest.assets.length,22);
for(const entry of roundManifest.assets){
 assert(entry.path.startsWith('assets/round-clubs/')&&entry.path.endsWith('.webp'));
 const b=fs.readFileSync('widgets/'+entry.path);
 assert.equal(b.length,entry.bytes);
 assert.equal(crypto.createHash('sha256').update(b).digest('hex'),entry.sha256);
 assert.equal(b.toString('ascii',0,4),'RIFF');
}
const corrections=parse('widgets/player-highlights-display-corrections.json');
const native=parse('widgets/player-native-milestones.json'),historyAwards=parse('widgets/history-awards.json');
assert.equal(native.sourceURL,historyAwards.source.url);
assert.equal(native.capturedAt,historyAwards.capturedAt);
const memberships=Object.values(native.players).flatMap(p=>p.memberships);
assert.equal(memberships.length,native.membershipCount);
const feeds={'player-native-milestones.json':native,'history-awards.json':historyAwards,'player-highlights-ledger.json':ledger,'awards-participants.json':parse('widgets/awards-participants.json'),'player-career-insights.json':career,'player-record-book.json':book,'history-records.json':historyRecords,'player-highlights-display-corrections.json':corrections};
const expectedCorrections={
 'hto-legacy-354046-06':{text:'100 Point Club - August 9, 2015',date:'2015-08-09'},
 'hto-legacy-354055-09':{text:'50 Game Club - July 27, 2014',date:'2014-07-27'},
 'hto-legacy-354060-19':{text:'100 Point Club - May 15, 2016',date:'2016-05-15'},
 'hto-legacy-354285-17':{text:'100 Point Club - November 13, 2016',date:'2016-11-13'}
};
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
const code=read('widgets/player-highlights-v2.js'),links=read('widgets/player-links.js');
async function render(id,overrides={}){
 const ids='playerName playerSub notice legacy careerSummary expand legacySection milestoneSection milestoneGrid milestoneFilters milestoneCount lockerSection lockerTabs lockerMilestones lockerHonors lockerAll lockerRecords lockerMilestonesCount lockerHonorsCount lockerAllCount lockerRecordsCount allSection allGrid allCount allMore honorsSection honorsCount honorsFilters honorsGrid disciplineGroup disciplineGrid honorsMore leadershipHistoryGroup leadershipHistoryGrid historyDetails highsSection highs careerDate recordsSection records recordsMore recordsCount recordsSource performanceDetails currentSection form statsDate profileSource footer'.split(' ');
 const nodes=Object.fromEntries(ids.map(id=>[id,new Element()]));
 for(const id of ['notice','legacySection','milestoneSection','honorsSection','lockerSection','historyDetails','disciplineGroup','leadershipHistoryGroup','highsSection','recordsSection','currentSection'])nodes[id].hidden=true;
 const context=vm.createContext({window:{},URL,URLSearchParams,Date,Number,String,Object,Array,Map,Promise,Error,console,location:{search:'?playerID='+id},document:{getElementById:id=>{if(id==='nativeUnranked')return nodes.milestoneSection.children.find(el=>el.id===id)||null;assert(nodes[id],'missing element '+id);return nodes[id]},createElement:tag=>new Element(tag),createTextNode:s=>String(s)},fetch:async url=>({ok:true,json:async()=>freeze(structuredClone(Object.hasOwn(overrides,url.slice(2))?overrides[url.slice(2)]:feeds[url.slice(2)]))})});
 vm.runInContext(links,context);
 vm.runInContext(read('widgets/player-highlights-award-parity.js'),context);
 vm.runInContext(code,context);await new Promise(setImmediate);return nodes;
}
// Independent exact-source test oracle: three published HTO multiline
// records comprise 7 source-qualified individual achievement lines.
const displayComposites={
 '354058':{
  id:'hto-legacy-354058-04',name:'Alex Pagnotta',
  parts:[['award','James Norris Award - Winter 2019/20'],
         ['leadership','Elected Assistant Captain - Winter 2019/20']]
 },
 '354062':{
  id:'hto-legacy-354062-03',name:'Daniel Buzzelli',
  parts:[['milestone','50 Game Club - September 23, 2018'],
         ['championship','SVHL Cup Champion - Winter 2012/13']]
 },
 '652571':{
  id:'hto-legacy-652571-01',name:'David Corasaniti',
  parts:[['award','Conn Smythe Award Playoff MVP - Winter 2019/20'],
         ['award','Hart Award Team MVP - Winter 2019/20'],
         ['award','Rookie of the Year Award - Winter 2019/20']]
 }
};
function sourceDisplayItems(pid,items){
 const spec=displayComposites[pid];
 if(!spec)return items;
 assert.equal(ledger.players[pid].name,spec.name);
 const entry=items.find(x=>x.id===spec.id);
 assert(entry&&entry.category==='record'&&entry.sourceText===spec.parts.map(x=>x[1]).join('\n'));
 assert.equal(entry.provenance,'EXISTING_NATIVE_HTO_HIGHLIGHTS');
 return items.flatMap(x=>x.id!==spec.id?[x]:spec.parts.map(([category,sourceText],index)=>({
  id:x.id+'::presentation-'+(index+1),category,sourceText,displayText:sourceText,
  sourceRecordID:x.id,presentationOnly:true
 })));
}
(async()=>{
 let profiles=0,highlights=0,records=0,corrected=0,awardLogoDisplays=0,milestoneLogoDisplays=0,retitledDedications=0,specialLogoDisplays=0,heritageLogoDisplays=0,earnedWallBadges=0;
 assert.deepEqual(corrections.corrections.map(c=>[c.itemID,c.displayText,c.sortDate]),Object.entries(expectedCorrections).map(([id,c])=>[id,c.text,c.date]));
 for(const [id,p] of Object.entries(career.players)){
 const n=await render(id);assert.equal(n.playerName.textContent,p.name);assert(n.notice.hidden,id+' unexpected warning');
 const items=ledger.players[id]?.items||[]; // immutable HTO history
 const displayItems=sourceDisplayItems(id,items).slice();
 const supplement=id==='354061'?1:0;
 if(supplement)displayItems.push({category:'award',displayText:'Art Ross Award (23 Points) - Summer 2016'});
 assert.equal(n.legacySection.hidden,items.length===0);
 const nativeRows=native.players[id]?.memberships||[];
 const sourceMilestones=nativeRows.filter(x=>x.tier!=='unranked');
 const unranked=nativeRows.filter(x=>x.tier==='unranked');
 const allCardCount=displayItems.filter(x=>x.category!=='milestone').length+nativeRows.length;
 const unrankedNote=n.milestoneSection.children.find(el=>el.id==='nativeUnranked');
 assert.match(unrankedNote.textContent,/Official HTO Awards memberships/);
 assert.deepEqual(unrankedNote.children.map(el=>el.textContent),unranked.map(x=>x.category+' - Earned '+x.nativeDateLabel+' (unranked historical membership)'));
 const otherItems=displayItems.filter(x=>x.category!=='milestone'&&x.category!=='discipline');
 assert.equal(n.lockerSection.hidden,false,'Every verified player profile has the selectable collection');
 assert.equal(n.historyDetails.hidden,items.length===0);
 assert.equal(n.honorsCount.textContent,otherItems.length+' records');
 assert.equal(n.lockerMilestones.hidden,false);
 assert.equal(n.lockerHonors.hidden,false);
 assert.equal(n.lockerRecords.hidden,false);
 assert.equal(n.lockerAll.hidden,false);
 assert.equal(n.lockerMilestonesCount.textContent,String(sourceMilestones.length));
 assert.equal(n.lockerHonorsCount.textContent,String(otherItems.length));
 assert.equal(n.lockerRecordsCount.textContent,String(book.players[id].entries.length));
 assert.equal(n.lockerAllCount.textContent,String(allCardCount+book.players[id].entries.length));
 if(sourceMilestones.length&&otherItems.length){
  assert.equal(n.milestoneSection.hidden,false);
  n.lockerHonors.onclick();
  assert.equal(n.honorsSection.hidden,false);
  assert.equal(n.milestoneSection.hidden,true);
  assert.equal(n.honorsGrid.children.length,Math.min(6,otherItems.filter(x=>x.category!=='discipline').length));
  assert.equal(n.disciplineGrid.children.length,0,'Discipline must appear under All, not Awards');
  n.lockerMilestones.onclick();
  assert.equal(n.honorsSection.hidden,true);
  assert.equal(n.milestoneSection.hidden,false);
 }
 assert.equal(n.milestoneSection.hidden,sourceMilestones.length===0);
 assert.equal(n.milestoneGrid.children.filter(x=>x.className?.includes('ph-earned-tile')).length,sourceMilestones.length);
 assert.equal(n.milestoneCount.textContent,sourceMilestones.length?sourceMilestones.length+' earned':'');
 earnedWallBadges+=n.milestoneGrid.children.filter(x=>x.className?.includes('ph-earned-tile')).length;
 for(const tile of n.milestoneGrid.children.filter(x=>x.className?.includes('ph-earned-tile'))){
  assert(tile.className.includes('ph-earned-tile')&&tile.textContent.includes('UNLOCKED'),'Earned tile missing');
  assert(tile.children[1].children.some(x=>x.tagName==='img'),'Earned emblem missing');
 }
 assert.deepEqual(
  n.milestoneGrid.children.filter(x=>x.className?.includes('ph-earned-tile'))
   .map(x=>[x.children[2].textContent,x.children[3].textContent,x.children[4].textContent]).sort(),
  sourceMilestones.map(x=>[x.category,'Earned '+x.nativeDateLabel,x.tier.toUpperCase()]).sort(),
  id+' native categories, dates, and tiers');
 if(sourceMilestones.length){
  const games=n.milestoneFilters.children.find(b=>b.textContent.startsWith('Games ('));
  if(games){games.onclick();assert.equal(n.milestoneGrid.children.length,sourceMilestones.filter(x=>x.category.endsWith(' Game Club')).length);
   const all=n.milestoneFilters.children.find(b=>b.textContent.startsWith('All ('));all.onclick();}
  assert.equal(n.milestoneGrid.children.length,sourceMilestones.length);
 }
 const potgCount=sourceMilestones.filter(x=>x.category.endsWith(' POTG Club')).length;
 const potgFilter=n.milestoneFilters.children.find(b=>/^potg \(/i.test(b.textContent));
 assert.equal(Boolean(potgFilter),potgCount>0);
 if(potgFilter){
  potgFilter.onclick();
  assert.equal(n.milestoneGrid.children.length,potgCount);
  assert(n.milestoneGrid.children.every(x=>x.children[2].textContent.endsWith(' POTG Club')));
  n.milestoneFilters.children[0].onclick();
 }
 assert.equal(n.legacy.children.length,Math.min(3,items.length));
 if(items.length>3)n.expand.onclick();
 assert.equal(n.legacy.children.length,items.length+supplement);
 if(supplement||id==='612364'){
  const title=supplement?'Art Ross Award (23 Points)':'Lady Byng Award for Sportsmanship';
  const season=supplement?'Summer 2016':'Winter 2024/25';
  const collections=await render(id);
  collections.lockerHonors.onclick();
  if(!collections.honorsMore.hidden)collections.honorsMore.onclick();
  collections.lockerAll.onclick();
  for(let page=0;!collections.allMore.hidden&&page<10;page++)collections.allMore.onclick();
  assert(collections.allMore.hidden);
  for(const view of [n.legacy,collections.honorsGrid,collections.allGrid]){
   const matching=view.children.filter(x=>x.textContent.includes(title)&&x.textContent.includes(season));
   assert.equal(matching.length,1,id+' award must appear once per collection');
   assert(!view.textContent.includes('Winter 2025/25'));
  }
 }
 awardLogoDisplays+=n.legacy.children.filter(row=>row.children[0].children.some(child=>child.tagName==='img'&&child.src.includes('assets/awards/'))).length;
 milestoneLogoDisplays+=n.legacy.children.filter(row=>row.children[0].children.some(child=>child.tagName==='img'&&child.src.includes('assets/full-crest-clubs/'))).length;
 specialLogoDisplays+=n.legacy.children.filter(row=>row.children[0].children.some(child=>child.tagName==='img'&&child.src.includes('assets/special/'))).length;
 heritageLogoDisplays+=n.legacy.children.filter(row=>row.children[0].children.some(child=>child.tagName==='img'&&child.src.includes('assets/heritage/'))).length;

 for(let i=0;i<items.length;i++){
  const item=items[i],isHistoricDedication=item.category==='award'&&/^Bill Masterton Award for (?:Dedication|Decidation)\b/i.test(item.sourceText);
  const label=item.id==='hto-legacy-612364-03'?'Lady Byng Award for Sportsmanship - Winter 2024/25':item.displayText;
  const expectedText=(expectedCorrections[item.id]?.text||label).replace(isHistoricDedication?/^Bill Masterton Award for (?:Dedication|Decidation)\b/i:/^$/,'Andrew Cristillo Award for Dedication');
  if(isHistoricDedication)retitledDedications++;
  const row=n.legacy.children.find(row=>{const parts=expectedText.split(' - ');const title=item.sourceRuns||item.preserveLines?expectedText:parts.length>1?parts.slice(0,-1).join(' - '):expectedText;return row.children[1].children[0].textContent===title&&(item.sourceRuns||item.preserveLines||parts.length===1||row.children[1].children[1].textContent.endsWith(parts.at(-1)))});assert(row,'Source highlight lost after sorting: '+item.id);const info=row.children[1];
  if(item.category==='milestone')assert(!row.className.includes('ph-tier-'),'Timeline entry is not a native badge: '+item.id);
  else assert(row.children[0].children.some(x=>x.tagName==='img'),'Unbranded historical item: '+id+' '+row.textContent);
  if(expectedCorrections[item.id])corrected++;
  if(item.sourceRuns){const spans=info.children[0].children;assert.equal(spans.map(s=>s.textContent).join(''),expectedText);assert.equal(spans.length,item.sourceRuns.length);for(let j=0;j<spans.length;j++){assert.equal(spans[j].style.fontWeight,item.sourceRuns[j].strong?'800':'400');assert.equal(spans[j].style.fontStyle,item.sourceRuns[j].italic?'italic':'normal');}}
 }
 highlights+=items.length;
 const entries=book.players[id].entries;
 n.lockerRecords.onclick();
 assert.equal(n.recordsSection.hidden,false,'Records view must open within locker');
 assert.equal(n.milestoneSection.hidden,true);
 const rows=n.records.children.filter(x=>x.className?.includes('ph-record-card'));
 assert.equal(rows.length,Math.min(12,entries.length));
 assert.equal(n.recordsCount.textContent,String(entries.length));
 assert.equal(n.recordsMore.hidden,entries.length<=12);
 for(const row of rows)assert(row.textContent.includes('RECORD SET')||row.textContent.includes('RECORD TIED'),'Every official mapped record must have verified set/tied mark');
 if(entries.length>12){n.recordsMore.onclick();
  assert.equal(n.records.children.filter(x=>x.className?.includes('ph-record-card')).length,Math.min(24,entries.length));}
 if(entries.length)records+=entries.length;
 n.lockerAll.onclick();
 assert.equal(n.allSection.hidden,false);
 assert.equal(n.recordsSection.hidden,true);
 assert.equal(n.allCount.textContent,String(allCardCount+entries.length));
 assert.equal(n.allGrid.children.filter(x=>x.className?.includes('ph-inventory-card')).length,
   Math.min(12,allCardCount+entries.length));
 const expectedHighs=p.segments.flatMap(s=>s.highs).length;assert.equal(n.highs.children.length,expectedHighs);assert.equal(n.highsSection.hidden,!expectedHighs);
 assert(!Object.values(n).some(el=>/NaN|Infinity/.test(el.textContent)),id+' non-finite value');
 profiles++;
 }
 const sortedBook=structuredClone(book);sortedBook.players['354054'].entries=[
 {category:'Test',scope:'Career',sourceText:'Old 2013',value:'1',dateLabel:'June 9, 2013'},
 {category:'Test',scope:'Career',sourceText:'Season 2020',value:'2',dateLabel:'2019/20'},
 {category:'Test',scope:'Career',sourceText:'Newest 2026',value:'3',sortDate:'2026-03-22',sourceURLs:['https://www.htosports.com/teams/default.asp?gameID=123','javascript:alert(1)','https://example.com/?gameID=2']},
 {category:'Test',scope:'Career',sourceText:'Milestone 2025',value:'4',dateLabel:'January 5, 2025'},
 {category:'Test',scope:'Career',sourceText:'Undated',value:'5'}];
 const sorted=await render('354054',{'player-record-book.json':sortedBook});
 const sortedRows=sorted.records.children.filter(x=>x.className?.includes('ph-record-card'));
 assert.equal(sortedRows.length,5);
 assert(sortedRows[0].textContent.includes('3'));assert(sortedRows[1].textContent.includes('Jan 5, 2025'));
 assert(sortedRows[2].textContent.includes('2019/20'));assert(sortedRows[4].textContent.includes('Record year unavailable'));
 const sourceLinks=sortedRows[0].children.flatMap(c=>c.children||[]).filter(x=>x.tagName==='a');
 assert.equal(sourceLinks.length,1);assert(sourceLinks[0].href.includes('gameID=123'));
 const participantFeed=feeds['awards-participants.json'];
 assert.equal(participantFeed.status,'UNRANKED_VERIFIED_SEASON_APPEARANCES_NOT_AWARD_SCORES');
 const justinSource=participantFeed.players.filter(p=>p.name==='Carosi, Justin');
 assert.equal(justinSource.length,1,'Exact official Carosi identity required');
 const stats=justinSource[0].officialHTOStats,team=participantFeed.verifiedSourceReadback.team;
 assert.equal(team.GP,participantFeed.officialTeamGames,'Team source GP parity must hold');
 assert(stats.goals<=team.G&&team.G>0,'No inferred share from incomplete team goals');
 assert.equal(stats.points,stats.goals+stats.assists,'Official scoring total parity');
 const sourcePattern=justinSource[0].sourceHTOGamePattern;
 assert.equal(sourcePattern.status,'HTO_PER_GAME_OBSERVATIONS_CROSSCHECKED_TO_CURRENT_SEASON');
 assert.equal(sourcePattern.observedCounts.gamesPlayed,stats.gp);
 const justin=await render('354060');
 assert(justin.form.textContent.includes('Share of team goals'),'Verified HTO team-share card missing');
 assert(justin.form.textContent.includes(Math.round(stats.goals/team.G*100)+'%'),'HTO team-goal share must follow official totals');
 assert(justin.form.textContent.includes(stats.goals+' of '+team.G+' goals'),'HTO team goal denominator stale');
 assert(justin.form.textContent.includes(sourcePattern.observedCounts.pointScoringGames+'/'+stats.gp),'Per-game scoring evidence must follow current source');
 assert(justin.highs.textContent.includes('Winter 2017/2018 · Winter 2022/2023'));
 const conflicting=structuredClone(participantFeed);
 conflicting.verifiedSourceReadback.team.goals=team.G+1;
 const held=await render('354060',{'awards-participants.json':conflicting});
 assert(!held.form.textContent.includes('Share of team goals'),'Conflicting G/goals must not produce a percentage');
 const wrongGP=structuredClone(participantFeed);
 wrongGP.verifiedSourceReadback.team.GP+=1;
 const heldGP=await render('354060',{'awards-participants.json':wrongGP});
 assert(!heldGP.form.textContent.includes('Share of team goals'),'Unreconciled team GP must not create share');
 const legacyGoals=structuredClone(participantFeed);
 legacyGoals.verifiedSourceReadback.team.goals=team.G;
 delete legacyGoals.verifiedSourceReadback.team.G;
 const legacy=await render('354060',{'awards-participants.json':legacyGoals});
 assert(legacy.form.textContent.includes(stats.goals+' of '+team.G+' goals'),'Source-qualified legacy goal spelling must still work');
 const broken=structuredClone(ledger);broken.players['354054'].name='Wrong Player';const withheld=await render('354054',{'player-highlights-ledger.json':broken});assert.equal(withheld.legacy.children.length,0);assert(!withheld.notice.hidden);
 const empty=await render('999999');assert.equal(empty.records.children.length,0);assert.equal(empty.highs.children.length,0);
 assert.equal(corrected,4);
 assert.equal(retitledDedications,10,'All ten historically named award wins must be retitled');
 assert.equal(milestoneLogoDisplays,0,'Do not infer an earned badge from an archived Highlights entry');
 assert.equal(earnedWallBadges,memberships.filter(x=>x.tier!=='unranked').length);
 assert.equal(memberships.length-earnedWallBadges,memberships.filter(x=>x.tier==='unranked').length,
  'Unranked memberships must not earn a trophy');
 assert.equal(awardLogoDisplays,105,'James Norris composite winner must display existing artwork');
 assert.equal(specialLogoDisplays,58,'All 51 championship rows, 1 composite Cup and 6 All-Star rows must show specials');
 assert.equal(heritageLogoDisplays,46+1,'Archived heritage emblems plus one verified Summer 2016 Art Ross');
 assert.equal(highlights,343,'All published archival Highlights remain available');
 assert.equal(ledger.players['354054'].items[0].sourceText,'Bill Masterton Award for Dedication - Winter 2024/25',
   'Native original historical wording must be preserved for audit');
 const expanded=async(id,overrides={})=>{const n=await render(id,overrides);if(!n.expand.hidden)n.expand.onclick();return n;};
 const artCases=[
  ['354060','Andrew Cristillo Award','cristillo-dedication.webp'],
  ['354054','Andrew Cristillo Award','cristillo-dedication.webp'],
  ['354060','Hart Award Team MVP','hart-mvp.webp'],
  ['354060','Conn Smythe Award','conn-smythe.webp'],
  ['354058','James Norris Award','james-norris.webp'],
  ['354059','Lady Byng Award','lady-byng.webp'],
  ['354060','Rookie of the Year Award','rookie-of-the-year.webp'],
  ['354041','Most Improved Award','most-improved.webp'],
  ['736317','Rolaids Relief Man Award','rolaids-relief.webp']
 ];
 for(const [id,label,filename] of artCases){
  const n=await expanded(id),row=n.legacy.children.find(x=>x.children[1].textContent.includes(label));
  assert(row,'Missing verified winning entry '+id+' '+label);
  const icon=row.children[0],img=icon.children[0];
  assert.equal(img?.tagName,'img','Award should have original logo '+id+' '+label);
  assert(img.src.endsWith('/assets/awards/'+filename),label+' image mismatch');
  assert(img.alt.toLowerCase().includes('award'),'Image alt should identify award');
  assert.equal(img.loading,'lazy');
  assert.equal(row.className.includes('ph-with-award-art'),true);
  img.onerror();
  assert.equal(icon.textContent,'AWD','Broken artwork should fall back to award badge');
 }
 for(const [id,label,file] of [
   ['354049','Hall of Fame Inductee','hall-of-fame-inductee.svg'],
   ['354061','Art Ross Award','art-ross.svg'],
   ['354061','Rocket','rocket-richard.svg'],
   ['354054','Elected Captain','captain.svg'],
   ['354054','Elected Assistant Captain','assistant-captain.svg'],
   ['382708','2 Game Suspension','discipline-record.svg']
 ]){
  const n=await expanded(id),row=n.legacy.children.find(x=>x.children[1].textContent.includes(label));
  assert(row,'Missing explicit historic achievement '+id+' '+label);
  const img=row.children[0].children[0];
  assert.equal(img?.tagName,'img','Missing heritage artwork '+label);
  assert(img.src.split('?')[0].endsWith('/assets/heritage/'+file),'Incorrect category logo '+label);
 }
 const forged=structuredClone(ledger);
 const fake=forged.players['354060'].items.find(x=>x.displayText.includes('Hart Award'));
 fake.category='milestone';
 const noFalseWin=await expanded('354060',{'player-highlights-ledger.json':forged});
 assert(noFalseWin.legacy.children.find(x=>x.children[1].textContent.includes('Hart Award')).children[0].children.length===0,
  'Non-award source category must not gain winning emblem');
for(const [id,label,file] of [
  ['354054','SVHL Cup Champion','svhl-cup-champion.svg'],
  ['354285','SVHL Cup Champion (Call-Up)','svhl-cup-champion.svg'],
  ['354054','All-Star Nomination','all-star-nomination.svg'],
  ['354285','All-Star - Winter 2013/14','all-star-selected.svg']
 ]){
  const n=await expanded(id),row=n.legacy.children.find(x=>x.children[1].textContent.includes(label));
  assert(row,'Missing Special achievement '+id+' '+label);
  const img=row.children[0].children[0];assert.equal(img?.tagName,'img');
  assert(img.src.split('?')[0].endsWith('/assets/special/'+file),'Wrong special emblem '+id+' '+label);
 }
 // Negative cases: published source must identify a winner or an inductee, not a prospect.
 for(const [pid,needle,replacement] of [
  ['354060','Art Ross Award','Art Ross Award Nomination'],
  ['354061','Maurice "Rocket" Richard Award','Maurice "Rocket" Richard Award Nominee'],
  ['354049','Hall of Fame Inductee','Hall of Fame Nominee'],
  ['354054','Elected Captain','Considered for Captain']
 ]){
  const testLedger=structuredClone(ledger);
  const target=testLedger.players[pid].items.find(x=>x.sourceText.startsWith(needle));
  assert(target,'Required negative test source missing '+needle);
  target.sourceText=target.sourceText.replace(needle,replacement);
  target.displayText=target.displayText.replace(needle,replacement);
  if(target.sourceRuns)target.sourceRuns=target.sourceRuns.map(run=>({...run,text:run.text.replace(needle,replacement)}));
  const outcome=await expanded(pid,{'player-highlights-ledger.json':testLedger});
  const row=outcome.legacy.children.find(x=>x.children[1].textContent.includes(replacement));
  assert(row,'Missing rendered negative test '+replacement);
  assert(!row.children[0].children.some(x=>x.tagName==='img'), 'Nomination should never inherit an awarded/inducted emblem: '+replacement);
 }
 // Original award artwork must be visible for both documented Rolaids winners.
 for(const [pid,season] of [['595514','Winter 2024/25'],['736317','Winter 2025/26']]){
  const rows=await expanded(pid);
  const row=rows.legacy.children.find(x=>x.children[1].textContent.includes('Rolaids Relief Man Award')&&x.children[1].textContent.includes(season));
  assert(row,'Recorded Rolaids Relief Award missing: '+pid);
  assert(row.children[0].children[0]?.src.includes('/assets/awards/rolaids-relief.webp'),
   'Missing original Rolaids artwork for '+pid);
 }
 // Andrew Cristillo's memorial is the source-owned black 32-73 patch, not a recoloured generic award.
 for(const pid of ['354054','354060','634098']){
  const rows=await expanded(pid);
  const row=rows.legacy.children.find(x=>x.children[1].textContent.includes('Andrew Cristillo Award for Dedication'));
  assert(row,'Missing original memorial record '+pid);
  assert(row.children[0].children[0]?.src.includes('/assets/awards/cristillo-dedication.webp'));
  assert(row.children[0].className.includes('ph-cristillo-black-patch'),
   'Black patch framing should be retained');
 }
 // Independently exercise the actual native Awards source pair and archive separation.
 const milestoneRows=await expanded('354054');
 for(const [label,tier] of [['50 Game Club','bronze'],['100 Game Club','silver'],
  ['200 Game Club','gold'],['300 Game Club','platinum']]){
  const row=milestoneRows.milestoneGrid.children.find(x=>x.textContent.includes(label));
  assert(row?.className.includes('ph-earned-'+tier),'Expected native '+tier+' tier for '+label);
 }
 const future=structuredClone(ledger);
 const existing=future.players['354054'];
 const example=structuredClone(existing.items.find(x=>x.category==='milestone'));
 example.id='hto-legacy-354054-future-fixture';
 example.sourceText='1300 Game Club - January 1, 2040';
 example.displayText=example.sourceText;
 example.sortDate='2040-01-01';
 delete example.sourceRuns;delete example.displayRuns;
 existing.items.push(example);
 existing.originalCount+=1;
 const archivalOnly=await expanded('354054',{'player-highlights-ledger.json':future});
 assert(archivalOnly.legacy.children.some(row=>row.textContent.includes('1300 Game Club')));
 assert(!archivalOnly.milestoneGrid.children.some(tile=>tile.textContent.includes('1300 Game Club')),
  'An archived row alone never confers native membership');
 const newerNative=structuredClone(native),newerAwards=structuredClone(historyAwards);
 const newRow={category:'1300 Game Club',tier:'Platinum',date:'2040-01-01',nativeDateLabel:'January 1, 2040'};
 newerNative.players['354054'].memberships.push(newRow);
 newerNative.membershipCount++;
 const name=newerNative.players['354054'].name;
 newerAwards.groups.push({category:newRow.category,items:['2040 - '+name+' - Earned January 1, 2040']});
 const verifiedFuture=await expanded('354054',{'player-native-milestones.json':newerNative,'history-awards.json':newerAwards});
 assert(verifiedFuture.milestoneGrid.children.some(tile=>tile.textContent.includes('1300 Game Club')&&tile.className.includes('ph-earned-platinum')),
  'An exact future native Awards match earns a dynamically rendered Platinum badge');
 const unmatched=await expanded('354054',{'player-native-milestones.json':newerNative});
 assert.equal(unmatched.lockerMilestonesCount.textContent,'0');
 assert.match(unmatched.milestoneSection.children.find(el=>el.id==='nativeUnranked').textContent,/source unavailable/);
 assert(unmatched.legacy.children.length>0,'Native source failure leaves the archive intact');
 const norrisAlias=structuredClone(ledger);
 const alexAlias=norrisAlias.players['354058'].items.find(x=>x.sourceText.startsWith('James Norris Award'));
 alexAlias.sourceText=alexAlias.sourceText.replace('James Norris Award','James Norris Trophy');
 alexAlias.displayText=alexAlias.displayText.replace('James Norris Award','James Norris Trophy');
 const norrisAliasView=await expanded('354058',{'player-highlights-ledger.json':norrisAlias});
 assert(norrisAliasView.legacy.children.some(x=>x.children[1].textContent.includes('James Norris Trophy')&&
  x.children[0].children[0]?.src.endsWith('/assets/awards/james-norris.webp')),
  'Alternate verified James Norris Trophy label should retain existing image');
 const ben=await expanded('354285'),benRows=ben.legacy.children.map(r=>r.textContent);
 const benPoint=benRows.findIndex(s=>s.includes('100 Point Club')),benGame=benRows.findIndex(s=>s.includes('50 Game Club'));
 assert(benPoint>benGame,'Corrected November13 milestone must follow November20 game milestone');
 assert(benRows[benPoint].includes('November 13, 2016'));assert(!benRows[benPoint].includes('November 20, 2016'));
 assert(benRows[benGame].includes('November 20, 2016'),'Unrelated Ben50-game date changed');
 const ryan=await expanded('354046'),ryanRows=ryan.legacy.children.map(r=>r.textContent);
 assert(ryanRows.findIndex(s=>s.includes('100 Point Club'))<ryanRows.findIndex(s=>s.includes('Elected Assistant Captain')),'Ryan corrected2015 milestone must precede winter2014/15 entry');
 assert(ryanRows.findIndex(s=>s.includes('100 Point Club'))>ryanRows.findIndex(s=>s.includes('100 Game Club')),'Ryan correctedAugust milestone must follow December2015 entry');
 let negativeChecks=0;
 for(const mutate of [
  d=>{d.corrections[0].playerName='Wrong Player';},
  d=>{d.corrections[0].itemID+='-missing';},
  d=>{d.corrections[0].sourceText+=' changed';},
  d=>{d.corrections[0].expectedDisplayText='100 Point Club - August 8, 2014';},
  d=>{d.corrections[0].playerID='354055';},
  d=>{d.corrections.push(structuredClone(d.corrections[0]));},
  d=>{d.corrections[0].sortDate='2015-02-30';},
  d=>{d.corrections[0].sourceURL='javascript:alert(1)';},
  d=>{d.corrections[0].displayText='200 Point Club - August 9, 2015';}
 ]){
  const bad=structuredClone(corrections);mutate(bad);
  const n=await render('354046',{'player-highlights-display-corrections.json':bad});
  assert.equal(n.legacy.children.length,0,'Mismatched correction must not render');assert(!n.notice.hidden);assert(n.records.children.length,'Correction failure must not hide record book');negativeChecks++;
 }
 const unavailable=await render('354046',{'player-highlights-display-corrections.json':null});
 assert.equal(unavailable.legacy.children.length,0);assert(!unavailable.notice.hidden);assert(unavailable.records.children.length);negativeChecks++;
 const unaffectedWithoutFeed=await render('354054',{'player-highlights-display-corrections.json':null});
 assert(unaffectedWithoutFeed.legacy.children.length);assert(unaffectedWithoutFeed.notice.hidden,'Unavailable corrections must not suppress an unaffected profile');
 const wrongTarget=structuredClone(corrections);wrongTarget.corrections[0].itemID+='-missing';
 const unaffected=await render('354054',{'player-highlights-display-corrections.json':wrongTarget});assert(unaffected.legacy.children.length);assert(unaffected.notice.hidden);
 const reformatted=structuredClone(ledger),run=reformatted.players['354046'].items.find(i=>i.id==='hto-legacy-354046-06').sourceRuns[0];
 reformatted.players['354046'].items.find(i=>i.id==='hto-legacy-354046-06').sourceRuns=[{...run,text:'100 Point Club - '},{...run,text:'August 9, 2014'}];
 const changedRuns=await render('354046',{'player-highlights-ledger.json':reformatted});assert.equal(changedRuns.legacy.children.length,0);assert(!changedRuns.notice.hidden);negativeChecks++;
 const repeated=await expanded('354285');assert.deepEqual(repeated.legacy.children.map(r=>r.textContent),benRows,'Repeated rendering must not accumulate changes');
 console.log(JSON.stringify({profiles,expandedHighlightItems:highlights,nativeEarnedBadges:earnedWallBadges,nativeUnrankedMemberships:memberships.length-earnedWallBadges,recordBookEntries:records,awardLogoDisplays,milestoneLogoDisplays,specialLogoDisplays,heritageLogoDisplays,retitledDedications,displayCorrections:corrected,negativeCorrectionChecks:negativeChecks,identityMismatchWithheld:true,unregisteredIdentityWithheld:true,formattingRunsPreserved:true,frozenSourceInputsPreserved:true,correctedChronology:true,unrelatedBenMilestonePreserved:true,unaffectedProfileSurvivesUnavailableCorrections:true}));
})().catch(e=>{console.error(e);process.exitCode=1});
