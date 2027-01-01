/* Player and game recaps share a public index of published video segments. */
(function(root) {
  'use strict';
  const club = 'Brave H.C.';
  const validId = v => (typeof v === 'string' || typeof v === 'number') && /^[1-9]\d{0,11}$/.test(String(v));
  const validVideo = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(v);
  const validText = v => typeof v === 'string' && !!v.trim() && v.length <= 120 && !/[<>\x00-\x1f]/.test(v);
  const validTime = v => Number.isFinite(v) && v >= 0 && v <= 86400;
  const validDuration = d => d == null || (validTime(d) && d > 0);
  const validDate = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;

  function validCredit(p, team) {
    if (p == null) return true;
    if (typeof p !== 'object' || Array.isArray(p) || (p.name != null && !validText(p.name)) ||
        (p.number != null && (!Number.isInteger(p.number) || p.number < 0 || p.number > 999))) return false;
    if (p.playerID == null) return true;
    if (team !== club || !Number.isSafeInteger(p.playerID) || !validId(p.playerID) || !validText(p.name)) return false;
    const roster = root.BravePlayerLinks;
    return !roster || roster.identityById?.(p.playerID)?.name === p.name;
  }

  function validAction(s, game) {
    if (!s || ![club,game.opponent,null].includes(s.team) || !Number.isInteger(s.period) ||
        s.period < 1 || s.period > 9) return false;
    // Some historical edits identify the play and period without a rink clock.
    // Require an explicit marker and a bounded clip, never a guessed game time.
    if (s.clockUnavailable === true) {
      if (s.clock !== null || s.approximate || !validTime(s.startSeconds) ||
          !validTime(s.endSeconds) || s.endSeconds <= s.startSeconds) return false;
    } else if (typeof s.clock !== 'string' || !/^\d{1,2}:[0-5]\d(?:\.\d+)?$/.test(s.clock)) return false;
    if (s.type === 'penalty') return validCredit(s.player,s.team) &&
      (s.infraction == null || validText(s.infraction)) && (s.minutes == null || (Number.isInteger(s.minutes) && s.minutes > 0));
    if (s.type !== 'goal' || !Array.isArray(s.assists) || s.assists.length > 2 ||
        !['ES','PP','SH','EN',undefined,null].includes(s.strength)) return false;
    const credits = [s.scorer,...s.assists];
    const ids = credits.map(p => p?.playerID).filter(Boolean);
    return credits.every(p => validCredit(p,s.team)) && ids.length === new Set(ids).size;
  }

  function unique(keys) {
    const seen = new Set(), duplicates = new Set();
    for (const key of keys) {
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
    }
    return key => !duplicates.has(key);
  }

  // Full-game and condensed editions have independent timelines. A segment
  // may select a second edition only from the same game's published list.
  const asEdition = v => typeof v === 'string' ? {videoId:v} : v;
  function videoSource(game,segment) {
    if (!validVideo(game?.videoId)) return null;
    const id = segment?.videoId ?? game.videoId;
    if (id === game.videoId) return game;
    if (!validVideo(id) || !Array.isArray(game.otherVideos)) return null;
    const matches = game.otherVideos.map(asEdition).filter(v => v?.videoId === id);
    return matches.length === 1 ? matches[0] : null;
  }

  function videoIdFor(game,segment) {
    const source = videoSource(game,segment);
    if (!source || !validDuration(source.durationSeconds)) return null;
    if (segment) {
      const {startSeconds:start,endSeconds:end} = segment;
      if (!validTime(start) || (end != null && (!validTime(end) || end <= start))) return null;
      if (source.durationSeconds != null && (start >= source.durationSeconds || end > source.durationSeconds)) return null;
    }
    return source.videoId;
  }

  // Original and Golden seek windows are pinned independently for each release.
  const march8 = {"G01": [47, 10, 28], "G02": [274, 29, 44], "P01": [359, 46, 71], "G03": [393, 72, 88], "P02": [567, 89, 114], "G04": [688, 116, 131], "G05": [812, 132, 148], "G06": [1216, 151, 167], "G07": [1353, 169, 184], "P03": [1385, 185, 211], "G08": [2075, 214, 230], "G09": [2148, 231, 247]};
  const releases = new Map([
    [1835544, ['PIN04-A/1','6BasWShBP8U','usVdc5sP7XQ',253,march8]],
    [1835541,["PIN04-C/1","usxHb7i04P8","SSz4EFSpukM",192,{"P01":[315,9,24],"G01":[358,24,42],"G02":[435,42,66],"P02":[616,66,93],"P03":[616,66,93],"G03":[1158,93,110],"G04":[1362,110,124],"G05":[1417,124,145],"G06":[1753,145,167],"G07":[2027,167,192]}]],
    [1835538,["PIN04-D/1","BNWgwNj1E4E","Zs6TJNjSeDY",261,{"G01":[210,9,20],"G02":[418,20,34],"G03":[585,34,50],"P01":[669,50,68],"P02":[720,68,80],"P03":[808,80,98],"G04":[1107,98,113],"G05":[1299,113,129],"G06":[1406,129,148],"G07":[1485,148,157],"P04":[1590,157,170],"G08":[1687,170,188],"G09":[1862,188,213],"P05":[1947,213,225],"P06":[2152,225,244],"G10":[2193,244,261]}]],
    [1835543, ['PIN04-B/1','ta7hrP-aHlM','jOup2-Upcdw',228,{"P01":[84,9,30],"P02":[84,9,30],"P03":[429,30,43],"P04":[454,43,62],"G01":[479,62,85],"P05":[688,85,102],"G02":[717,102,122],"G03":[1816,162,181],"G04":[2023,181,202]}]]
  ]);
  const directLinks = game => releases.has(game?.gameId);
  function goldenFor(game,segment) {
    if (!directLinks(game)) return null;
    const [revision,original,golden,duration,windows] = releases.get(game.gameId);
    const count = Object.keys(windows).length;
    if (game?.r5 !== revision || game.segments?.length !== count ||
        new Set(game.segments.map(s=>s.id)).size !== count ||
        !game.segments.every(s=>{ const w=windows[s.id], a=s.editions?.golden; return w && s.videoId == null && s.startSeconds===w[0] && a?.videoId===golden && a.startSeconds===w[1] && a.endSeconds===w[2]; }) ||
        game.videoId !== original ||
        !game.segments?.includes(segment) || segment.videoId != null) return null;
    const alt = segment.editions?.golden, times = windows[segment.id];
    if (!alt || !times || alt.videoId !== golden ||
        !Number.isSafeInteger(alt.startSeconds) || !Number.isSafeInteger(alt.endSeconds) ||
        alt.startSeconds < 0 || alt.startSeconds >= alt.endSeconds || alt.endSeconds > duration ||
        segment.startSeconds !== times[0] || alt.startSeconds !== times[1] || alt.endSeconds !== times[2] ||
        videoSource(game,alt)?.durationSeconds !== duration || !videoIdFor(game,alt)) return null;
    return {...segment,videoId:alt.videoId,startSeconds:alt.startSeconds,endSeconds:alt.endSeconds};
  }

  function editionPicker(game,segment,screen,link,initial) {
    if (!goldenFor(game,segment)) return null;
    const bar=el('div','brave-editions');
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Replay edition');
    bar.style.cssText='display:flex;justify-content:center;background:#112a42;gap:4px;padding:3px';
    const buttons=['Original','Golden Highlights'].map(label=>el('button','',label));
    function paint(active) {
      buttons.forEach((button,i)=>{
        button.setAttribute('aria-pressed',String(i===active));
        button.style.cssText='font:600 13px Arial;border:1px solid #95aabd;border-radius:5px;min-height:38px;padding:4px 10px;cursor:pointer;'+
          (i===active?'color:#112a42;background:#ffda9f':'color:white;background:#18384f');
      });
    }
    buttons.forEach((button,i)=>{
      button.type='button';
      button.addEventListener('click',()=>{
        if(button.getAttribute('aria-pressed')==='true') return;
        const chosen=(i && goldenFor(game,segment)) || segment;
        const replacement=makePlayer(game,chosen);
        if(!replacement) return;
        replacement.title=initial.title;
        screen.replaceChildren(replacement);
        if(link) {
          link.href=youtubeUrl(videoIdFor(game,chosen),chosen.startSeconds);
          link.textContent='Watch on YouTube at '+timestamp(chosen.startSeconds)+' ↗';
        }
        paint(chosen===segment?0:1);
      });
      bar.append(button);
    });
    paint(0);
    return bar;
  }

  // Pilot-only viewport owner. Links remain available even when the player cannot fit.
  function mountR5(host,game,segment,{originalOnly=false}={}) {
    if(!directLinks(game)) return null;
    const box=el('div','r5-links');
    box.style.cssText='display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:8px;box-sizing:border-box;width:100%;max-height:100%;overflow:auto;background:#081828;color:white;font:15px/1.35 Arial';
    const alt=originalOnly ? null : goldenFor(game,segment);
    for(const [title,item] of [['Golden Highlights',alt],['Original condensed game',segment]]) {
      if(!item) continue;
      const url=youtubeUrl(videoIdFor(game,item),item.startSeconds);
      if(!url) continue;
      const a=el('a','',title+' at '+timestamp(item.startSeconds));
      a.href=url;
      a.target='_blank';
      a.rel='noopener noreferrer';
      a.style.cssText='display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 10px;box-sizing:border-box;max-width:100%;text-align:center;color:#fff;background:#19496b;border-radius:5px;text-decoration:underline';
      box.append(a);
    }
    const note=el('span','', 'Opens YouTube in a new tab. Playback continues after the play.');
    note.style.cssText='width:100%;text-align:center;font-size:13px';
    box.append(note);
    host.replaceChildren(box);
    return ()=>box.remove();
  }

  function validate(data) {
    if (data?.schema !== 'brave-hc-game-video-index/v1' || !Array.isArray(data.games)) return [];
    const byGame = unique(data.games.map(g => g?.gameId)), byVideo = unique(data.games.map(g => g?.videoId));
    const byEdition = unique(data.games.flatMap(g => [g?.videoId,
      ...(Array.isArray(g?.otherVideos) ? g.otherVideos.map(v => asEdition(v)?.videoId) : [])]));
    const games = [];
    for (const g of data.games) {
      if (!g || !Number.isSafeInteger(g.gameId) || !validId(g.gameId) || !byGame(g.gameId) ||
          !validVideo(g.videoId) || !byVideo(g.videoId) || !validDate(g.date) ||
          !validText(g.season) || !validText(g.opponent) || !Array.isArray(g.segments) ||
          !validDuration(g.durationSeconds)) continue;
      const game = {...g};
      if (directLinks(game)) {
        const [,original,,,windows] = releases.get(game.gameId);
        if (game.videoId !== original || game.segments.some(s =>
            !s || s.videoId != null || !Object.prototype.hasOwnProperty.call(windows,s.id) ||
            s.startSeconds !== windows[s.id][0])) continue;
      }
      if (game.otherVideos != null) game.otherVideos = Array.isArray(g.otherVideos) ?
        g.otherVideos.map(asEdition).filter(v => validVideo(v?.videoId) && byEdition(v.videoId) && validDuration(v.durationSeconds)) : [];
      const bySegment = unique(g.segments.map(s => s?.id));
      // Identity is game + segment ID. Simultaneous calls can share a start,
      // and many historical links have no recorded end. Never infer an end.
      const segments = g.segments.filter(s =>
        s && typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(s.id) && bySegment(s.id) &&
        videoIdFor(game,s) && validAction(s,g) &&
        (s.additionalPenalties == null || (Array.isArray(s.additionalPenalties) &&
         s.additionalPenalties.every(p => p?.type === 'penalty' && validAction(p,g) &&
           p.period === s.period && p.clock === s.clock)))
      ).sort((a,b) => a.startSeconds-b.startSeconds);
      game.segments = segments;
      games.push(game);
    }
    return games.sort((a,b) => b.date.localeCompare(a.date) || b.gameId-a.gameId);
  }

  async function load(url='./game-video-index.json') {
    try {
      const response = await root.fetch(url,{credentials:'omit'});
      return response.ok ? validate(await response.json()) : [];
    } catch { return []; }
  }

  function gameFor(games,gameId) {
    return validId(gameId) && Array.isArray(games) ? games.find(g => g?.gameId === Number(gameId)) || null : null;
  }

  function playsFor(games,playerID,playerName) {
    if (!validId(playerID) || !validText(playerName) || !Array.isArray(games)) return [];
    const id = Number(playerID), roster = root.BravePlayerLinks;
    if (roster && roster.identityById?.(id)?.name !== playerName) return [];
    const match = p => p?.playerID === id && p.name === playerName;
    const plays = [];
    for (const game of games) {
      if (!Array.isArray(game?.segments)) continue;
      for (const segment of game.segments) {
        for (const action of [segment,...(segment.additionalPenalties || [])]) {
          if (action.team !== club) continue;
          const goal = action.type === 'goal';
          const player = goal ? [action.scorer,...action.assists].find(match) : action.player;
          if (!match(player)) continue;
          const role = goal ? (player === action.scorer ? 'goal' : 'assist') : 'penalty';
          plays.push({game, segment, role, player, action});
          break;
        }
      }
    }
    return plays;
  }

  function youtubeUrl(videoId,seconds=0) {
    if (!validVideo(videoId) || !validTime(seconds)) return null;
    return 'https://www.youtube.com/watch?v='+videoId+'&t='+Math.floor(seconds)+'s';
  }

  function embedUrl(videoId,seconds=0,endSeconds) {
    if (!validVideo(videoId) || !validTime(seconds) ||
        (endSeconds != null && (!validTime(endSeconds) || endSeconds <= seconds))) return null;
    return 'https://www.youtube-nocookie.com/embed/'+videoId+'?start='+Math.floor(seconds)+
      (endSeconds != null ? '&end='+Math.ceil(endSeconds) : '')+'&autoplay=1&playsinline=1&rel=0';
  }

  function periodLabel(action, separator = ' ') {
    const period = 'P' + action.period;
    return action.clockUnavailable === true ? period :
      period + separator + (action.approximate ? '≈' : '') + action.clock;
  }

  function makePlayer(game,segment) {
    const src = embedUrl(videoIdFor(game,segment),segment?.startSeconds,segment?.endSeconds);
    if (!src || !root.document) return null;
    const frame = root.document.createElement('iframe');
    frame.title = club+' vs '+game.opponent+' · '+game.date+(segment ? ' · '+periodLabel(segment) : '');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.style.cssText = 'display:block;width:100%;aspect-ratio:16/9;height:auto;border:0;background:#000';
    frame.src = src;
    return frame;
  }

  function el(tag,cls,text) {
    const item = root.document.createElement(tag);
    item.className = cls;
    if (text) item.textContent = text;
    return item;
  }

  const format = new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const labels = {goal:'Goal',assist:'Assist',penalty:'Penalty'};
  function timestamp(start) {
    const seconds = Math.floor(start);
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }

  // Match only credits on this particular play. An article may also mention
  // the opposing goalie, who must not be described as a scorer or assistant.
  function replayTitle(action,name) {
    const tag = validText(name) ? name : '';
    const clean = tag.replace(/ "[^"]+" /g,' ');
    const credits = action.type === 'penalty' ? [[action.player,'penalty']] :
      [[action.scorer,'goal'],...action.assists.map(a=>[a,'assist'])];
    const matches = credits.filter(([p])=>p?.name && (p.name === clean || p.name.endsWith(' '+clean)));
    if (matches.length === 1) return matches[0][0].name+' · '+labels[matches[0][1]];
    return [tag,action.team,labels[action.type]].filter(Boolean).join(' · ');
  }

  let activeReplay;
  function closeReplay() { activeReplay?.(); }

  // The HTO profile frame can be taller than the window displaying it.
  // Use only child coordinates. A cross-origin parent need not grant DOM access.
  function positionProfileReplay(dialog, opener) {
    const html = root.document.documentElement;
    const style = dialog.style;
    style.position = 'fixed';
    style.marginBlock = '0';
    style.bottom = 'auto';
    style.boxSizing = 'border-box';
    function place(top, bottom) {
      const height = dialog.getBoundingClientRect().height;
      const trigger = opener.getBoundingClientRect();
      const anchor = trigger.top + trigger.height / 2;
      const y = Math.max(top + 6, Math.min(anchor - height / 2, bottom - height - 6));
      style.top = Math.round(Math.min(y, Math.max(0, root.innerHeight - height))) + 'px';
    }
    const visible = root.IntersectionObserver && new root.IntersectionObserver(([entry]) => {
      if (!dialog.open) return;
      const r = entry.intersectionRect;
      if (r.height > 0) place(Math.max(0, r.top), Math.min(root.innerHeight, r.bottom));
    });
    function refresh() {
      place(0, root.innerHeight);
      // A new observation samples the current visible slice, even at the same ratio.
      visible?.disconnect();
      visible?.observe(html);
    }
    refresh();
    root.addEventListener('resize', refresh);
    return () => {
      visible?.disconnect();
      root.removeEventListener('resize', refresh);
    };
  }

  function openReplay(game,segment,{trigger,name,mainFrame,action=segment,held=false}={}) {
    const document = root.document;
    if (!document?.body || !game?.segments?.includes(segment) || segment.finishVerified === false ||
        !(action === segment || segment.additionalPenalties?.includes(action))) return false;
    const dialog = el('dialog','brave-replay');
    if (!dialog.showModal) return false; // Ordinary timestamped YouTube link remains available.
    const frame = directLinks(game) ? null : makePlayer(game,segment);
    if (!frame && !directLinks(game)) return false;
    closeReplay();
    const opener = trigger || document.activeElement;
    const {documentElement:html,body} = document;
    const overflow = [html.style.overflow,body.style.overflow];
    const {scrollX,scrollY} = root;
    const card = el('div','brave-replay-card');
    const header = el('div','brave-replay-header');
    const heading = el('h2','brave-replay-title',held ? 'Play under review' : replayTitle(action,name));
    const context = el('p','brave-replay-context',
      format.format(new Date(game.date))+' · vs '+game.opponent+' · '+periodLabel(action));
    const caption = el('div','brave-replay-caption');
    const close = el('button','brave-replay-close','Close');
    close.type = 'button';
    close.autofocus = true;
    const screen = el('div','brave-replay-screen');
    const link = el('a','brave-replay-external','Watch on YouTube at '+timestamp(segment.startSeconds)+' ↗');
    link.href = youtubeUrl(videoIdFor(game,segment),segment.startSeconds);
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    heading.id = 'brave-replay-title';
    context.id = 'brave-replay-context';
    dialog.setAttribute('aria-labelledby',heading.id);
    dialog.setAttribute('aria-describedby',context.id);
    dialog.setAttribute('data-brave-no-link','');
    if(frame) frame.title = heading.textContent+' · '+context.textContent;
    caption.append(heading,context);
    header.append(caption,close);
    card.append(header);
    const pick=frame && editionPicker(game,segment,screen,link,frame);
    if(pick && !directLinks(game)) card.append(pick);
    card.append(screen,link);
    dialog.append(card);

    let disposeR5, stopPositioning;
    const profilePilot = directLinks(game) && trigger && !mainFrame;
    function dismiss() {
      if (activeReplay !== dismiss) return;
      activeReplay = null;
      stopPositioning?.();
      disposeR5?.();
      screen.replaceChildren(); // Destroy the embedded player and stop playback immediately.
      if (dialog.open) dialog.close();
      dialog.remove();
      html.style.overflow = overflow[0];
      body.style.overflow = overflow[1];
      if (opener?.isConnected !== false) opener?.focus?.({preventScroll:true});
      if (root.scrollX !== scrollX || root.scrollY !== scrollY) {
        root.scrollTo({left:scrollX,top:scrollY,behavior:'instant'});
      }
    }
    close.addEventListener('click',dismiss);
    dialog.addEventListener('cancel',event=>{ event.preventDefault(); dismiss(); });
    dialog.addEventListener('close',dismiss);
    dialog.addEventListener('click',event=>{ if (event.target === dialog) dismiss(); });
    body.append(dialog);
    if (profilePilot) {
      // Seed the browser's initial autofocus near the selected row.
      dialog.style.top = Math.max(0, trigger.getBoundingClientRect().top - 50) + 'px';
      dialog.style.bottom = 'auto';
      dialog.style.marginBlock = '0';
    }
    try { dialog.showModal(); } catch { dialog.remove(); return false; }
    activeReplay = dismiss;
    html.style.overflow = body.style.overflow = 'hidden';
    close.focus({preventScroll:true});
    // Pause the existing article player in place, preserving its position.
    mainFrame?.contentWindow?.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}),
      'https://www.youtube-nocookie.com');
    if(directLinks(game)) {screen.style.aspectRatio='auto';link.style.display='none';disposeR5=mountR5(screen,game,segment,{originalOnly:held});}
    else screen.append(frame);
    if (profilePilot) stopPositioning = positionProfileReplay(dialog, trigger);
    return true;
  }

  function render(panel,plays) {
    const content = panel.querySelector('#playerVideoPlays');
    const seasons = new Map();
    panel.addEventListener('toggle',() => { if (!panel.open) closeReplay(); });
    for (const {game,segment,role,action,player} of plays) {
      if (!seasons.has(game.season)) {
        const section = el('section','ph-video-season');
        section.append(el('h2','',game.season));
        seasons.set(game.season,{section,dates:new Map()});
        content.append(section);
      }
      const {section,dates} = seasons.get(game.season);
      const match = format.format(new Date(game.date))+' · vs '+game.opponent;
      if (!dates.has(game.gameId)) {
        const list = el('ul','ph-video-list');
        section.append(el('h3','',match),list);
        dates.set(game.gameId,list);
      }
      const row = el('li','ph-video-row');
      const button = el('button','ph-video-button');
      button.type = 'button';
      button.id = 'video-'+game.gameId+'-'+segment.id;
      button.setAttribute('aria-haspopup','dialog');
      const stamp = timestamp(segment.startSeconds);
      // PIN06: retain the existing Original link while G01 assist attribution is unresolved.
      const held = game.gameId===1835541 && segment.id==='G01' && role==='assist';
      const label = held ? 'Play under review' : labels[role];
      const detail = held ? 'Original only' : role === 'assist' && action.scorer?.name ? 'on '+action.scorer.name+'’s goal' :
        role === 'penalty' ? [action.infraction,action.minutes && action.minutes+' min'].filter(Boolean).join(' · ') :
        ({PP:'Power play',SH:'Short-handed',EN:'Empty net'}[action.strength] || '');
      const clock = periodLabel(action,' · ');
      const description = el('span','ph-video-description');
      description.append(el('strong','ph-video-'+role,label),el('span','',clock));
      if (detail) description.append(el('small','',detail));
      button.append(description,el('span','ph-video-time',stamp));
      button.setAttribute('aria-label', [label,detail,clock,match,'video at '+stamp].filter(Boolean).join(', '));
      const link = el('a','ph-video-link','YouTube ↗');
      link.href = youtubeUrl(videoIdFor(game,segment),segment.startSeconds);
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      link.setAttribute('aria-label','Watch '+label+' on YouTube at '+stamp+' · '+match+' (new tab)');
      button.addEventListener('click',() => {
        if (!openReplay(game,segment,{trigger:button,name:player.name,action,held})) link.click();
      });
      row.append(button,link);
      dates.get(game.gameId).append(row);
    }
    panel.querySelector('#playerVideoCount').textContent = plays.length+(plays.length === 1 ? ' play' : ' plays');
    panel.hidden = !plays.length;
  }

  async function mount(panel) {
    const params = new URLSearchParams(root.location.search).getAll('playerID');
    if (params.length !== 1 || !validId(params[0])) return;
    const id = Number(params[0]), player = root.BravePlayerLinks?.identityById?.(id);
    if (player?.playerID !== id) return;
    const plays = playsFor(await load(),id,player.name);
    if (plays.length) render(panel,plays);
  }

  const api = Object.freeze({directLinks,mountR5,goldenFor,editionPicker,load,validate,gameFor,playsFor,videoIdFor,youtubeUrl,embedUrl,makePlayer,openReplay,closeReplay});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BraveHighlightVideos = api;
    root.addEventListener?.('pagehide',closeReplay);
    const panel = root.document?.getElementById('playerHighlightVideos');
    if (panel) mount(panel).catch(() => { panel.hidden = true; });
  }
})(typeof window === 'undefined' ? globalThis : window);
