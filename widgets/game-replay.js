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
  async function setVisible(next) {
    if (next === visible) return;
    visible = next;
    const ticket = ++requested;
    stage.replaceChildren();
    if (!visible) return;
    stage.textContent = 'Loading replay…';
    try {
      if (!media || params.getAll('game').length !== 1 || params.getAll('play').length !== 1) throw Error('Invalid play');
      data = data || media.load();
      const game = media.gameFor(await data,params.get('game'));
      if (ticket !== requested) return;
      const segment = game?.segments.find(s=>s.id === params.get('play'));
      const frame = segment && media.makePlayer(game,segment);
      if (!frame) throw Error('Unknown play');
      stage.replaceChildren(frame);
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
