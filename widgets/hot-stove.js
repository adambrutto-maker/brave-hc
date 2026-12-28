(function(){
"use strict";
const root=document.querySelector("#hot-stove-root");
const isReview=document.documentElement.dataset.review==="true";
const params=new URLSearchParams(location.search);
if(params.has("embed"))document.body.classList.add("embedded");
const pathname=document.documentElement.dataset.feed;
const initialTab=["feature","preview","archive"].includes(params.get("tab"))?params.get("tab"):"feature";
const videos=window.BraveHighlightVideos;
let videoGames=[];
let publication=null,activeId=initialTab==="archive"?params.get("article"):null,mode=initialTab;
const $=(tag,cls,text)=>{
 const n=document.createElement(tag);if(cls)n.className=cls;
 if(text!==undefined)n.textContent=String(text);return n;
};
function link(text,url){
 if(!url||!/^https:\/\/(www\.htosports\.com|leagues\.sportsvillage\.ca)\//.test(url))
   throw Error("Article external link not whitelisted");
 const a=$("a",null,text);a.href=url;a.rel="noopener noreferrer";a.target="_blank";return a;
}
// A player-name link may resolve to a game only when a verified HTO boxscore URL
// is supplied for the specific game. Other mentions use the recorded season.
function contextForGame(el, sourceUrl){
 const verified=window.BravePlayerLinks?.officialGame?.(sourceUrl);
 if(verified)el.dataset.htoGameUrl=verified;
 return el;
}
function gameGoalParagraph(paragraph,article){
 if(typeof paragraph!=="string"||!Array.isArray(article.goalEvents))return false;
 if(!/\b(?:scored|scores|scoring|assists?)\b/i.test(paragraph))return false;
 return article.goalEvents.some(e=>{
  if(!e||typeof e.player!=="string"||!e.officialText)return false;
  const [last,first]=e.player.split(",").map(x=>x.trim());
  return !!(first&&last&&paragraph.includes(first+" "+last));
 });
}
function founderApprovedPending(a){
 return !!(a&&a.gameId===3375684&&a.id==="recap-3375684"&&
 a.verification?.status==="FOUNDER_APPROVED_HTO_PENDING"&&a.verification?.officialHtoScoringPending===true&&
 a.publicationApproval?.decision==="FOUNDER_AUTHORIZE_POST_2026-11-10"&&a.editorialState==="FOUNDER_APPROVED"&&
 a.boxScore?.opponent==="Other Way"&&a.boxScore?.ourGoals===5&&a.boxScore?.theirGoals===6&&
 a.sourceUrls?.[0]==="https://leagues.sportsvillage.ca/Leagues.aspx?leagueid=570&page_type=Adult&sc=HOCKEY");
}
function founderApprovedCreditsVerified(a){
 return !!(a&&a.gameId===3375684&&a.id==="recap-3375684"&&
  a.verification?.status==="FOUNDER_APPROVED_HTO_CREDITS_VERIFIED_TIMING_REVIEW"&&
  a.verification?.officialHtoScoringPending===false&&
  a.verification?.officialGoalChronologyPending===true&&
  a.verification?.verifiedHtoScoringCredits===true&&
  a.verification?.htoReadback?.checksPassed===12&&a.verification?.htoReadback?.checksTotal===12&&
  a.publicationApproval?.decision==="FOUNDER_AUTHORIZE_POST_2026-11-10"&&
  a.editorialState==="FOUNDER_APPROVED"&&
  a.boxScore?.opponent==="Other Way"&&a.boxScore?.ourGoals===5&&a.boxScore?.theirGoals===6);
}
function articleFacts(a){
 if(!a||!a.headline||!a.boxScore||!a.sourceUrls?.length||
    !Array.isArray(a.paragraphs)||a.paragraphs.length<3||
    !(a.verification?.status==="SOURCE_VERIFIED"||founderApprovedPending(a)||founderApprovedCreditsVerified(a)))throw Error("Article source validation absent");
 if(!Number.isInteger(a.boxScore.ourGoals)||!Number.isInteger(a.boxScore.theirGoals)||
    !a.boxScore.opponent)throw Error("Untrusted score");
 return a;
}
function header(){
 const shell=$("div","shell");
 const panel=$("main","panel");
 shell.append(panel);
 if(isReview)panel.append($("div","review-ribbon","EDITORIAL DRAFT · NOT APPROVED FOR HTO"));
 const brand=$("div","brand");
 const img=$("img");img.src="./brave_hc_logo.png";img.alt="Brave H.C. logo";
 const heading=$("div","heading");
 heading.append($("div","eyebrow","HOCKEYOS · TEAM NEWS"));
 heading.append($("h1",null,"BRAVE H.C. HOT STOVE"));
 heading.append($("p",null,"Game recaps · Pregame outlook · Season archive"));
 brand.append(img,heading);panel.append(brand);
 if(!isReview){
  const view=$("a","expand-article","Open full article in a new tab ↗");
  view.href=location.origin+location.pathname;
  if(mode==="archive"&&activeId)view.href+="?tab=archive&article="+encodeURIComponent(activeId);
  view.target="_blank";view.rel="noopener noreferrer";
  view.setAttribute("aria-label","Open the complete Brave H.C. Hot Stove article without the HTO frame");
  panel.append(view);
 }
 return {shell,panel};
}
function tabs(panel){
 const bar=$("nav","tabs");
 for(const [id,label] of [["feature","Latest recap"],["preview","Next game"],["archive","Archive"]]){
  const button=$("button","tab",label);
  button.type="button";
  button.dataset.tab=id;
  button.setAttribute("aria-selected",String(mode===id));
  button.addEventListener("click",()=>{mode=id;activeId=null;render();});
  bar.append(button);
 }
 panel.append(bar);
}
function verifiedClubNotes(section){
 const notes=publication.teamNotes;
 if(!notes||!Array.isArray(notes.items)||!notes.items.length||notes.coverage!=="VERIFIED_SUPPORTED_CATEGORIES_ONLY")return;
 const area=$("section","milestone-panel");
 area.append($("h3","section-header","Around the club · Career milestones"));
 const list=$("div","milestone-list");
 for(const event of notes.items.slice(0,4)){
  if(event.kind!=="MILESTONE_REACHED"||event.evidenceStatus!=="HTO_GAME_AND_WORKBOOK_VERIFIED")continue;
  const item=$("div","milestone-item");
  item.append(contextForGame($("p",null,event.message),event.sourceBoxScore));
  item.append(link("HTO verification ↗",event.sourceBoxScore));
  list.append(item);
 }
 if(list.children.length){area.append(list);section.append(area)}
}
function archivedArticleMilestones(section,a){
 const records=Array.isArray(a.milestones)?a.milestones.filter(m=>m.kind==="MILESTONE_REACHED"&&m.evidenceStatus==="HTO_GAME_AND_WORKBOOK_VERIFIED"):[];
 if(!records.length)return;
 const area=$("section","article-milestones");
 area.append($("h3","section-header","Career milestones · This game"));
 for(const milestone of records){
  const item=$("div","milestone-item");
  item.append(contextForGame($("p",null,milestone.message),milestone.sourceBoxScore));
  item.append(link("Verified HTO game record ↗",milestone.sourceBoxScore));
  area.append(item);
 }
 section.append(area);
}
function archivedNextGame(section,p){
 if(!p||!p.sourceUrl||!Array.isArray(p.paragraphs))return;
 const area=$("section","archive-retrospective");
 const inner=$("div","preview");
 inner.append($("h3","section-header",p.headline));
 const h=headToHeadStats(p);if(h)inner.append(h);
 for(const paragraph of p.paragraphs)inner.append($("p",null,paragraph));
 inner.append(link("Official HTO game record ↗",p.sourceUrl));
 area.append(inner);
 section.append(area);
}
function playerSpotlight(section,p,compact=false){
 const m=p?.playerOutlook;
 if(!m||m.status!=="VERIFIED_HISTORICAL_SCOUTING_NOT_LINEUP_OR_FORECAST"||!Array.isArray(m.players)||!m.players.length)return;
 const wrapper=$("section","player-outlook");
 wrapper.append($("h3","section-header",compact?"Matchup watch":"Players to watch · Matchup and recent form"));
 const paragraphs=compact?m.paragraphs.slice(0,2):m.paragraphs;
 for(const line of paragraphs){
  if(typeof line!=="string"||line.length>1200)throw Error("Invalid source-bound scouting narrative");
  wrapper.append($("p","scouting-narrative",line));
 }
 const grid=$("div","player-outlook-grid");
 for(const row of m.players.slice(0,compact?2:5)){
  if(!row.displayName||row.availability!=="NOT_CONFIRMED")throw Error("Player scouting availability missing");
  const h=row.historical,t=row.recent;
  if(!h||!t||![h.gp,h.g,h.a,h.pts,t.gp,t.g,t.a,t.pts].every(Number.isFinite))throw Error("Player scouting invalid source stats");
  const card=$("div","player-outlook-card");
  card.append($("strong","scout-name",row.displayName));
  card.append($("span","scout-stat",h.pts+" pts ("+h.g+"G, "+h.a+"A) · "+h.gp+" prior meetings"));
  card.append($("span","scout-form","Last "+row.recentWindowGames+" team games: "+t.pts+" pts in "+t.gp+" appearances"));
  grid.append(card);
 }
 wrapper.append(grid);
 wrapper.append($("p","scouting-caveat",
 "Historical performances and recent scoring do not guarantee future results. No upcoming player participation is confirmed."));
 section.append(wrapper);
}
function verifiedUpcomingWatch(section,p){
 if(!p||!Array.isArray(p.milestoneWatch)||!p.milestoneWatch.length)return;
 const block=$("section","milestone-radar");
 block.append($("h3","section-header","Milestones in reach"));
 const subset=p.milestoneWatch.filter(x=>x.kind==="MILESTONE_APPROACHING"&&[1,2].includes(x.remaining)).slice(0,4);
 for(const r of subset)block.append($("p",null,r.player+": "+r.description));
 if(subset.length)section.append(block);
}
function rosterDepthNotes(section,a){
 const c=a?.rosterContext;
 if(!c||c.completeGameRoster!==true||!Array.isArray(c.visitingPlayers)||!Array.isArray(c.fullTimersNotListed))return;
 const block=$("section","roster-context");
 block.append($("h3","section-header","Rolaids Relief Man watch · Game-night lineup"));
 const absent=c.fullTimersNotListed.map(x=>x.name);
 if(absent.length){
  block.append($("p","roster-narrative","Full-timers out of the lineup: "+absent.join(", ")+"."));
 }else{
  block.append($("p","roster-narrative","All skaters classified as full-timers in the current-season reference roster appear in this game's official stat sheet."));
 }
 const named=c.visitingPlayers.filter(p=>p.identified);
 const callups=named.filter(p=>p.status==="CU");
 const dropins=named.filter(p=>p.status==="DI");
 const unknown=c.visitingPlayers.filter(p=>!p.identified);
 let countLine="";
 if(callups.length)countLine+=callups.length+" call-up"+(callups.length===1?"":"s")+" played in relief";
 if(dropins.length)countLine+=(countLine?" and ":"")+dropins.length+" drop-in"+(dropins.length===1?"":"s")+" played in relief";
 if(unknown.length)countLine+=(countLine?", along with ":"")+unknown.length+" unidentified HTO drop-in entry";
 if(countLine)block.append($("p","roster-narrative",countLine+". Appearance totals below are through this game, not the eventual season totals."));
 if(c.visitingPlayers.length){
  const grid=$("div","roster-depth-grid");
  for(const p of c.visitingPlayers){
   const card=$("div","roster-depth-card");
   const name=$("strong","scout-name",p.name);
   if(p.identified===true)contextForGame(name,a.sourceUrls?.[0]);
   card.append(name);
   card.append($("span","roster-type",p.status==="CU"?"CALL-UP":"DROP-IN"));
   card.append($("p",null,"2026–27 relief appearance #"+p.seasonGPThroughGame+"."));
   if(p.identified){
    const game=p.gameStats,h=p.headToHeadBeforeGame;
    card.append($("p",null,"This game: "+game.g+" G, "+game.a+" A, "+game.pts+" pts."));
    if(h&&h.gp>0){
     card.append($("p",null,"Before puck drop vs. "+c.opponent+": "+h.pts+" pts ("+h.g+" G, "+h.a+" A) in "+h.gp+" recorded regular-season appearance"+(h.gp===1?"":"s")+"."));
    }else{
     card.append($("p",null,"No verified prior regular-season appearance vs. "+c.opponent+" in the historical workbook."));
    }
   }else{
    card.append($("p",null,"The official roster uses a placeholder; the player's identity and personal matchup record are not independently verified."));
   }
   grid.append(card);
  }
  block.append(grid);
 }
 if(Array.isArray(c.gameGoalies)&&c.gameGoalies.length){
  const goalie=c.gameGoalies.map(g=>{
   const h=g.opponentHistoryBeforeGame;
   let line=g.name+" ("+g.role+") — "+g.seasonGPThroughGame+" season appearance"+(g.seasonGPThroughGame===1?"":"s")+" through this game.";
   if(g.opponentHistoryStatus==="MASTER_WORKBOOK_GOALIESTATS_BYGAME_VERIFIED"&&h){
    line+=" Prior regular-season meetings vs. "+c.opponent+": "+h.gp+" GP";
    if(h.gp)line+=", "+h.wins+" W, "+h.losses+" L, "+h.goalsAgainst+" goals against";
    line+=".";
   }
   return line;
  });
  block.append($("h4","goalie-heading","In goal"));
  for(const line of goalie)block.append(contextForGame($("p","goalie-note",line),a.sourceUrls?.[0]));
 }
 block.append($("p","roster-caveat","Full-time, call-up and drop-in labels reflect the October 19 season roster classification, which may differ from a particular game-day designation. “Not listed” does not establish why someone missed a game. Player statistics come from official HTO sheets; opponent histories are drawn from recorded workbook game logs."));
 section.append(block);
}
const approvedHighlights = new Map([
 [3384271,"https://www.youtube.com/watch?v=QPlVHW_z94o"],
 [3384270,"https://www.youtube.com/watch?v=-9pztgWHxIk"]
]);
// Keep the article and original links usable if the optional video index is missing.
async function loadVideos(){
 if(isReview||!videos)return;
 let timeout;
 try{
  videoGames=await Promise.race([videos.load(),new Promise(resolve=>{
   timeout=setTimeout(()=>resolve([]),3500);
  })]);
 }catch(_err){videoGames=[]}
 finally{clearTimeout(timeout)}
}
function videoTime(seconds){
 const t=Math.floor(seconds);
 return Math.floor(t/60)+":"+String(t%60).padStart(2,"0");
}
function recapVideo(section,a){
 const game=videos?.gameFor(videoGames,a.gameId);
 if(!game||game.date!==a.date)return null;
 const approved=approvedHighlights.get(a.gameId);
 if(approved&&approved!=="https://www.youtube.com/watch?v="+game.videoId)return null;
 const box=$("section","recap-video"),bar=$("div","recap-video-bar");
 const title=$("h3",null,"Game highlights");
 const external=$("a","recap-video-external","YouTube ↗");
 external.target="_blank";external.rel="noopener noreferrer";
 const screen=$("div","recap-video-screen");
 screen.id="recap-video-"+game.gameId;
 const status=$("div","recap-video-now");
 status.setAttribute("aria-live","polite");
 const restart=$("button","recap-video-restart","Play from start");
 restart.type="button";
 const controls=$("div","recap-video-controls");
 controls.append(status,restart);
 bar.append(title,external);
 box.append(bar,screen,controls);
 function show(segment,autoplay){
  const frame=videos.makePlayer(game,segment);
  if(!frame)return false;
  if(!autoplay){
   const url=new URL(frame.src);
   url.searchParams.set("autoplay","0");
   frame.src=url.href;
   frame.loading="lazy";
  }
  const start=segment?.startSeconds||0;
  external.href=videos.youtubeUrl(videos.videoIdFor(game,segment),start);
  external.setAttribute("aria-label","Watch on YouTube at "+videoTime(start)+" (new tab)");
  controls.hidden=!segment;
  status.textContent=segment?videoTime(start)+" · "+(segment.type==="penalty"?"Penalty":"Goal")+
   " · P"+segment.period+" "+(segment.approximate?"≈":"")+segment.clock:"";
  screen.replaceChildren(frame);
  if(autoplay){
   box.scrollIntoView({block:"center",behavior:"instant"});
   frame.focus({preventScroll:true});
  }
  return true;
 }
 restart.addEventListener("click",()=>show(null,true));
 if(!show(null,false))return null;
 section.append(box);
 return {game,screen,show};
}
// Only decorate the exact occurrence selected for this game and paragraph.
// Ambiguous or stale selections retain the ordinary HTO player-link behaviour.
function videoMentions(line,paragraph,index,video){
 if(!Array.isArray(video?.game.articleLinks))return;
 const matches=[];
 for(const ref of video.game.articleLinks){
  if(!ref||ref.p!==index||typeof ref.text!=="string"||!ref.text.trim()||ref.text.length>120||
     !Number.isInteger(ref.occurrence)||ref.occurrence<0||ref.occurrence>=paragraph.length)continue;
  const segment=video.game.segments.find(s=>s.id===ref.segment);
  if(!segment||segment.finishVerified===false)continue;
  let start=-1;
  for(let n=0;n<=ref.occurrence;n++){
   start=paragraph.indexOf(ref.text,n?start+ref.text.length:0);
   if(start<0)break;
  }
  const end=start+ref.text.length;
  if(start<0||/[\p{L}\p{N}]/u.test(paragraph[start-1]||"")||/[\p{L}\p{N}]/u.test(paragraph[end]||""))continue;
  matches.push({start,end,segment});
 }
 const ranges=matches.filter(m=>!matches.some(x=>x!==m&&x.start<m.end&&x.end>m.start));
 if(!ranges.length)return;
 line.replaceChildren();
 let cursor=0;
 for(const {start,end,segment} of ranges.sort((x,y)=>x.start-y.start)){
  const name=paragraph.slice(start,end);
  const anchor=$("a","recap-video-mention",name);
  anchor.href=videos.youtubeUrl(videos.videoIdFor(video.game,segment),segment.startSeconds);
  anchor.target="_blank";anchor.rel="noopener noreferrer";
  anchor.title="Watch at "+videoTime(segment.startSeconds)+" · P"+segment.period+" "+(segment.approximate?"≈":"")+segment.clock;
  anchor.setAttribute("aria-label",name+" · "+anchor.title);
  anchor.setAttribute("aria-controls",video.screen.id);
  anchor.addEventListener("click",event=>{
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   if(video.show(segment,true))event.preventDefault();
  });
  line.append(document.createTextNode(paragraph.slice(cursor,start)),anchor);
  cursor=end;
 }
 line.append(document.createTextNode(paragraph.slice(cursor)));
}
function feature(section,a,includePreview){
 articleFacts(a);
 section.append($("span","tag",includePreview?"Latest game recap":"From the season archive"));
 // This currently covers the verified 2026/27 season archive. Explicit game
 // scope is assigned only to sources proving a specific player appearance.
 if(/^2026-\d{2}-\d{2}$/.test(a.date||""))section.dataset.htoSeason="Winter_2026/2027";
 const headline=$("h2",null,a.headline);
 const gameHref=window.BravePlayerLinks?.officialGame?.(a.sourceUrls?.[0]);
 if(gameHref && Array.isArray(a.goalEvents))for(const event of a.goalEvents){
  // A one-word scoring headline is not a full name; disambiguate it using
  // the scorer's verified HTO event before making a player hyperlink.
  const last=String(event.player||"").split(",")[0].trim();
  if(event.officialText && last.length>=3 && a.headline.startsWith(last+" ")){
   const playerAnchor=link(last,gameHref);
   playerAnchor.classList.add("brave-player-link");
   headline.replaceChildren(playerAnchor,document.createTextNode(a.headline.slice(last.length)));
   break;
  }
 }
 section.append(headline);
 section.append($("p","lead",a.dek));
 section.append($("div","meta",a.displayDate+(founderApprovedCreditsVerified(a)?" - Team-approved report - HTO scorer credits verified; goal timing under review":founderApprovedPending(a)?" · Team-approved report · HTO scoring pending":" · Verified HTO box score")));
 const b=a.boxScore,score=$("div","score");
 score.append($("span","team-name","BRAVE H.C."));
 const nums=$("div","numbers");nums.append($("span",null,String(b.ourGoals)));
 nums.append($("b",null," : "));nums.append($("span",null,String(b.theirGoals)));
 score.append(nums,$("span","team-name",b.opponent));section.append(score);
 const video=recapVideo(section,a);
 const h=a.opponentHistory?.beforeGame;
 if(h&&Number.isInteger(h.gp)&&h.gp>0){
  section.append($("h3","section-header","Head-to-head · Before puck drop"));
  const metrics=headToHeadStats({headToHead:{regularSeason:h}});
  if(metrics)section.append(metrics);
 }
 const body=$("div","article-body");
 const highlightUrl=approvedHighlights.get(a.gameId);
 for(const [index,paragraph] of a.paragraphs.entries()){
  if(typeof paragraph!=="string"||paragraph.length>900)throw Error("Invalid article paragraph");
  if(a.sectionHeadings?.includes(paragraph)){
   const heading=$("h3","section-header",paragraph);
   videoMentions(heading,paragraph,index,video);
   body.append(heading);continue;
  }
  if(video&&paragraph==="[Watch the game highlights](https://www.youtube.com/watch?v="+video.game.videoId+")")continue;
  if(highlightUrl && paragraph==="[Watch the game highlights]("+highlightUrl+")"){
   const highlights=$("a",null,"Watch the game highlights");
   highlights.href=highlightUrl;
   highlights.target="_blank";highlights.rel="noopener noreferrer";
   const row=$("p");row.append(highlights);body.append(row);continue;
  }
  const line=$("p",null,paragraph);
  videoMentions(line,paragraph,index,video);
  // A scorer and listed assists in the verified game event link to that game's
  // boxscore; absence and scouting references remain season-scoped.
  if(gameGoalParagraph(paragraph,a))contextForGame(line,a.sourceUrls?.[0]);
  body.append(line);
 }
 section.append(body);
 const footer=$("div","links");footer.append(link(founderApprovedPending(a)?"Official league standings ↗":"Official HTO box score ↗",a.sourceUrls[0]));section.append(footer);
 rosterDepthNotes(section,a);
 archivedArticleMilestones(section,a);
 if(!includePreview&&a.followingGamePreview)archivedNextGame(section,a.followingGamePreview);
 if(includePreview)verifiedClubNotes(section);
 if(includePreview&&publication.gamePreview){
  section.append($("p","next-tab-hint","For the full matchup outlook, select Next game above."));
 }
}
function headToHeadStats(p){
 const h=p?.headToHead?.regularSeason;
 if(!h||!Number.isInteger(h.gp)||h.gp<1)return null;
 const wrap=$("div","h2h-stats");
 for(const item of [
  ["REGULAR-SEASON H2H",h.w+"–"+h.l+"–"+h.t],
  ["MEETINGS",h.gp],
  ["GOALS FOR / AGAINST",h.gf+" / "+h.ga]
 ]){
  const slot=$("div","h2h-metric");
  slot.append($("span","h2h-number",item[1]),$("span","h2h-label",item[0]));
  wrap.append(slot);
 }
 return wrap;
}
function preview(section){
 section.dataset.htoSeason="Winter_2026/2027";
 const p=publication.gamePreview;
 if(!p){section.append($("p","loading","Next-game opponent and time are being reconciled between league and HTO schedules."));return}
 const scheduleName=p.sourceUrl?.startsWith("https://leagues.sportsvillage.ca/")?"SVHL":"HTO";
 section.append($("span","tag","Pregame preview · "+scheduleName+" schedule"));
 section.append($("h2",null,p.headline));
 if(typeof p.gameDateLine==="string"&&p.gameDateLine.length<=160)
  section.append($("p","meta",p.gameDateLine));
 const summary=$("div","preview");
 const statbar=headToHeadStats(p);
 if(statbar)summary.append(statbar);
 const blocks=Array.isArray(p.sections)&&p.sections.length&&p.sections.every(s=>
  s&&(!s.heading||typeof s.heading==="string")&&Array.isArray(s.paragraphs)&&
  s.paragraphs.every(line=>typeof line==="string"&&line.length<=1200))?p.sections:null;
 if(blocks){
  for(const block of blocks){
   if(block.heading)summary.append($("h3","section-header",block.heading));
   for(const line of block.paragraphs)summary.append($("p",null,line));
  }
 }else if(Array.isArray(p.paragraphs)){
  for(const line of p.paragraphs)summary.append($("p",null,line));
 }
 summary.append(link("View official schedule ↗",p.sourceUrl));section.append(summary);
 playerSpotlight(section,p,false);
 verifiedUpcomingWatch(section,p);
 section.append($("p","note","Based on the latest published "+scheduleName+" schedule. Projected lineups and player availability are unverified."));
}
function archive(section){
 const items=[publication.latestArticle,...publication.archive.map(x=>x.article)];
 if(activeId){
  const selected=items.find(x=>x.id===activeId);
  if(selected){
   const back=$("button","tab","← Back to archive");back.type="button";
   back.addEventListener("click",()=>{activeId=null;render()});section.append(back);
   feature(section,selected,false);return;
  }
 }
 section.append($("h2",null,"Season Game Archive"));
 const list=$("div","archive");
 for(const a of items){
  const btn=$("button");
  btn.type="button";
  btn.append($("span",null,a.headline));
  btn.append($("span","date",a.displayDate));
  btn.addEventListener("click",()=>{activeId=a.id;render()});
  list.append(btn);
 }
 section.append(list);
}
function render(){
 root.replaceChildren();
 const {shell,panel}=header();
 tabs(panel);
 const content=$("section","page");
 panel.append(content);
 if(mode==="feature")feature(content,publication.latestArticle,true);
 if(mode==="preview")preview(content);
 if(mode==="archive")archive(content);
 panel.append($("p","note",
 isReview?"Editorial review only. Stats and scheduling facts are validated against official HTO sources. This is NOT published to the HTO Hot Stove page. Founder approval is required. No LiveBarn coverage or quotations have been used.":
 founderApprovedPending(publication.latestArticle)?"Founder-approved game report; Sports Village standings support the final result. Individual scoring credits for November 8 await the official HTO sheet. No unverified video or quotations included.":"Approved Brave H.C. Hot Stove article. Game facts sourced from official HTO box scores. Video and player quotations are included only when independently verified."));
 root.append(shell);
}
async function applyArchiveEditorial(data){
 if(!isReview||!Array.isArray(data.archive))return;
 try{
  const response=await fetch("./hot-stove-archive-editorial.json",{cache:"no-store"});
  if(!response.ok)return;
  const overlay=await response.json();
  if(overlay.schema!=="brave-hc-hot-stove-archive-editorial/v1"||
     overlay.editorialState!=="DRAFT_NOT_APPROVED"||!Array.isArray(overlay.articles))return;
  const byId=new Map(overlay.articles.map(a=>[a.id,a]));
  for(const entry of data.archive){
   const a=entry.article,edit=byId.get(a?.id);
   if(!edit||a.verification?.status!=="SOURCE_VERIFIED"||
      a.id!==edit.id||a.date!==edit.date||a.gameId!==edit.gameId||
      a.evidenceFingerprint!==edit.evidenceFingerprint||
      a.boxScore?.opponent!==edit.opponent||
      a.boxScore?.ourGoals!==edit.ourGoals||a.boxScore?.theirGoals!==edit.theirGoals)continue;
   if(typeof edit.headline!=="string"||typeof edit.dek!=="string"||
      !Array.isArray(edit.paragraphs)||edit.paragraphs.length<3||
      edit.paragraphs.some(p=>typeof p!=="string"||p.length>900))continue;
   const outlook=edit.followingGamePreview;
   if(!outlook||!Array.isArray(outlook.paragraphs)||
      !outlook.paragraphs.every(p=>typeof p==="string"&&p.length<=1200)||
      !/^https:\/\/www\.htosports\.com\//.test(outlook.sourceUrl||""))continue;
   a.headline=edit.headline;a.dek=edit.dek;
   a.paragraphs=edit.paragraphs;a.followingGamePreview=outlook;
  }
 }catch(_err){/* Generated source article remains available if the editorial overlay cannot load. */}
}
async function applyVerifiedRosterContext(data){
 try{
  const response=await fetch("./hot-stove-roster-context.json",{cache:"no-store"});
  if(!response.ok)return;
  const overlay=await response.json();
  if(overlay.schema!=="brave-hc-hot-stove-roster-context/v1"||overlay.team!==data.team||
     overlay.season!=="W2026/27"||!Array.isArray(overlay.articles))return;
  const byGame=new Map(overlay.articles.map(x=>[x.gameId,x]));
  const articles=[data.latestArticle,...(data.archive||[]).map(x=>x.article)];
  for(const article of articles){
   const context=byGame.get(article?.gameId);
   if(!context||!context.completeGameRoster||article.verification?.status!=="SOURCE_VERIFIED"||
      article.date!==context.date||article.boxScore?.opponent!==context.opponent||
      article.boxScore?.ourGoals!==context.score?.ours||
      article.boxScore?.theirGoals!==context.score?.theirs||
      article.evidenceFingerprint!==context.evidenceFingerprint||
      !Array.isArray(context.visitingPlayers)||!Array.isArray(context.fullTimersNotListed)||
      !Array.isArray(context.gameGoalies))continue;
   if(context.visitingPlayers.some(p=>!["CU","DI"].includes(p.status)||
      !Number.isInteger(p.seasonGPThroughGame)||p.seasonGPThroughGame<1||
      !p.headToHeadBeforeGame||!Number.isInteger(p.headToHeadBeforeGame.gp)))continue;
   article.rosterContext=context;
  }
 }catch(_err){/* Never block publication because optional attendance analysis could not load. */}
}
async function boot(){
 try{
  const response=await fetch(pathname,{cache:"no-store"});
  if(!response.ok)throw Error("No approved article feed");
  const data=await response.json();
  if(data.team!=="Brave H.C."||data.schema!=="brave-hc-hot-stove-editorial-preview/v1")throw Error("Unexpected Hot Stove data");
  if(isReview&&data.editorialState!=="DRAFT_NOT_APPROVED")throw Error("Not a review draft");
  if(!isReview&&data.editorialState!=="FOUNDER_APPROVED")throw Error("Unapproved article cannot publish");
  articleFacts(data.latestArticle);
  await applyArchiveEditorial(data);
  await Promise.all([applyVerifiedRosterContext(data),loadVideos()]);
  publication=data;render();
 }catch(e){
  root.replaceChildren();
  const {shell,panel}=header();
  panel.append($("p","loading",isReview?"Review preview temporarily unavailable.":"Hot Stove is awaiting its first approved game article."));
  if(isReview)panel.append($("p","error",String(e.message).slice(0,130)));
  root.append(shell);
 }
}
boot();
})();
