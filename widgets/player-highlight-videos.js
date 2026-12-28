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
        s.period < 1 || s.period > 9 || typeof s.clock !== 'string' || !/^\d{1,2}:[0-5]\d(?:\.\d+)?$/.test(s.clock)) return false;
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

  function makePlayer(game,segment) {
    const src = embedUrl(videoIdFor(game,segment),segment?.startSeconds,segment?.endSeconds);
    if (!src || !root.document) return null;
    const frame = root.document.createElement('iframe');
    frame.title = club+' vs '+game.opponent+' · '+game.date+(segment ? ' · P'+segment.period+' '+segment.clock : '');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.style.cssText = 'display:block;width:100%;aspect-ratio:16/9;height:auto;border:0;background:#000';
    frame.src = src;
    return frame;
  }

  function render(panel,plays) {
    const el = (tag,cls,text) => {
      const item = root.document.createElement(tag);
      item.className = cls;
      if (text) item.textContent = text;
      return item;
    };
    const format = new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
    const content = panel.querySelector('#playerVideoPlays');
    const seasons = new Map();
    let active;
    function close() {
      if (!active) return;
      active.slot.replaceChildren();
      active.slot.hidden = true;
      active.button.setAttribute('aria-expanded','false');
      active = null;
    }
    panel.addEventListener('toggle',() => { if (!panel.open) close(); });
    for (const {game,segment,role,action} of plays) {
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
      const slot = el('div','ph-video-screen');
      slot.id = 'video-'+game.gameId+'-'+segment.id;
      slot.hidden = true;
      button.type = 'button';
      button.setAttribute('aria-controls',slot.id);
      button.setAttribute('aria-expanded','false');
      const seconds = Math.floor(segment.startSeconds);
      const stamp = Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      const label = {goal:'Goal',assist:'Assist',penalty:'Penalty'}[role];
      const detail = role === 'assist' && action.scorer?.name ? 'on '+action.scorer.name+'’s goal' :
        role === 'penalty' ? [action.infraction,action.minutes && action.minutes+' min'].filter(Boolean).join(' · ') :
        ({PP:'Power play',SH:'Short-handed',EN:'Empty net'}[action.strength] || '');
      const clock = 'P'+action.period+' · '+(action.approximate ? '≈' : '')+action.clock;
      const description = el('span','ph-video-description');
      description.append(el('strong','ph-video-'+role,label),el('span','',clock));
      if (detail) description.append(el('small','',detail));
      button.append(description,el('span','ph-video-time',stamp));
      button.setAttribute('aria-label', [label,detail,clock,match,'video at '+stamp].filter(Boolean).join(', '));
      button.addEventListener('click',() => {
        const same = active?.button === button;
        close();
        if (same) return;
        const frame = makePlayer(game,segment);
        if (!frame) return;
        slot.append(frame);
        slot.hidden = false;
        button.setAttribute('aria-expanded','true');
        active = {slot,button};
      });
      const link = el('a','ph-video-link','YouTube ↗');
      link.href = youtubeUrl(videoIdFor(game,segment),segment.startSeconds);
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      link.setAttribute('aria-label','Watch '+label+' on YouTube at '+stamp+' · '+match+' (new tab)');
      row.append(button,link,slot);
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

  const api = Object.freeze({load,validate,gameFor,playsFor,videoIdFor,youtubeUrl,embedUrl,makePlayer});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BraveHighlightVideos = api;
    const panel = root.document?.getElementById('playerHighlightVideos');
    if (panel) mount(panel).catch(() => { panel.hidden = true; });
  }
})(typeof window === 'undefined' ? globalThis : window);
