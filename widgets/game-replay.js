// Native HTO articles use one Bootstrap dialog for each tagged play.
// Start a player only inside a visible dialog. Removing it stops sound even
// when the dialog closes through Escape or a click outside the panel.
(function(root) {
  'use strict';
  const stage = root.document.getElementById('replay');
  const media = root.BraveHighlightVideos;
  const params = new URLSearchParams(root.location.search);
  let requested = 0;
  let visible = false;
  let data;
  let disposeR5;
  async function setVisible(next) {
    if (next === visible) return;
    visible = next;
    const ticket = ++requested;
    disposeR5?.(); disposeR5=null;
    stage.replaceChildren();
    if (!visible) return;
    stage.textContent = 'Loading replay…';
    try {
      if (!media || params.getAll('game').length !== 1 || params.getAll('play').length !== 1) throw Error('Invalid play');
      data = data || media.load();
      const game = media.gameFor(await data,params.get('game'));
      if (ticket !== requested) return;
      const segment = game?.segments.find(s=>s.id === params.get('play'));
      if(segment && (game.gameId===1835544 || media.directLinks?.(game)) && media.mountR5) {disposeR5=media.mountR5(stage,game,segment,{bounded:true});return;}
      const frame = segment && media.makePlayer(game,segment);
      if (!frame) throw Error('Unknown play');
      const screen=document.createElement('div');
      const picker=media.editionPicker?.(game,segment,screen,null,frame);
      if (!picker) stage.replaceChildren(frame);
      else {
        screen.style.cssText='width:100%;height:100%;min-height:0';
        screen.append(frame);
        const shell=document.createElement('div');
        shell.style.cssText='display:grid;grid-template-rows:auto minmax(0,1fr);width:100%;height:100%';
        shell.append(picker,screen);
        stage.replaceChildren(shell);
      }
    } catch {
      if (ticket === requested) {
        data = null;
        stage.textContent = 'This replay is unavailable. Use the YouTube link above.';
      }
    }
  }
  const observer = new IntersectionObserver(entries=>{
    const last = entries[entries.length-1];
    if (last) setVisible(last.isIntersecting && last.intersectionRect.width > 0 && last.intersectionRect.height > 0);
  });
  observer.observe(stage);
  root.addEventListener('pagehide',()=>setVisible(false));
})(window);
