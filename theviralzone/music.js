// Compact music tab (previous / play-pause / next) driven by a hidden YouTube IFrame player.
// Sound starts at the visitor's first click, tap or key press (browsers block sound before that),
// and the song resumes from the same spot on the next page.
(function () {
  // Music player switched OFF for now (kept, not deleted). Set to true to bring it back.
  var ENABLED = false;
  if (!ENABLED) return;

  var TRACKS = ['8LO8teVP3qo'];               // YouTube video IDs, played in order and looped
  var KEY = 'tvz-music';
  var state = { i: 0, t: 0, off: false, vol: 50, muted: false };
  try { Object.assign(state, JSON.parse(sessionStorage.getItem(KEY) || '{}')); } catch (e) {}
  var save = function () { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };

  var tab = document.createElement('div');
  tab.className = 'music';
  tab.setAttribute('role', 'group');
  tab.setAttribute('aria-label', 'Music');
  tab.innerHTML =
    '<span class="m-eq" aria-hidden="true"><i></i><i></i><i></i></span>' +
    '<button type="button" class="m-prev" aria-label="Previous track">⏮</button>' +
    '<button type="button" class="m-play" aria-label="Play music">▶</button>' +
    '<button type="button" class="m-next" aria-label="Next track">⏭</button>' +
    '<span class="m-vol"><button type="button" class="m-mute" aria-label="Mute">🔊</button>' +
    '<input type="range" class="m-range" min="0" max="100" step="5" aria-label="Volume"></span>' +
    '<div class="m-hidden" aria-hidden="true"><div id="music-yt"></div></div>';
  document.body.appendChild(tab);
  var $ = function (s) { return tab.querySelector(s); };

  var player = null, ready = false, wantPlay = false;

  function isPlaying() { return ready && player.getPlayerState() === YT.PlayerState.PLAYING; }
  function paint() {
    var on = isPlaying();
    $('.m-play').textContent = on ? '❚❚' : '▶';
    $('.m-play').setAttribute('aria-label', on ? 'Pause music' : 'Play music');
    tab.classList.toggle('playing', on);
  }
  // ---------- volume ----------
  var range = $('.m-range'), muteBtn = $('.m-mute');
  function paintVolume() {
    var v = state.muted ? 0 : state.vol;
    range.value = v;
    range.style.setProperty('--fill', v + '%');
    muteBtn.textContent = v === 0 ? '🔇' : v < 50 ? '🔉' : '🔊';
    muteBtn.setAttribute('aria-label', v === 0 ? 'Unmute' : 'Mute');
  }
  function applyVolume() {
    if (!ready) return;
    player.setVolume(state.vol);
    if (state.muted || state.vol === 0) player.mute(); else player.unMute();
  }
  range.addEventListener('input', function () {
    state.vol = +range.value; state.muted = state.vol === 0; save(); applyVolume(); paintVolume();
  });
  muteBtn.addEventListener('click', function () {
    if (state.muted || state.vol === 0) { state.muted = false; if (state.vol === 0) state.vol = 50; }
    else state.muted = true;
    save(); applyVolume(); paintVolume();
  });
  paintVolume();

  function play() {                           // call from a user gesture
    state.off = false; save();
    if (!ready) { wantPlay = true; return; }
    applyVolume(); player.playVideo();
  }
  function load(i) {
    state.i = (i + TRACKS.length) % TRACKS.length; state.t = 0; state.off = false; save();
    if (ready) { player.loadVideoById(TRACKS[state.i]); applyVolume(); }
  }

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player('music-yt', {
      width: 200, height: 200, videoId: TRACKS[state.i % TRACKS.length],
      playerVars: { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, start: Math.floor(state.t) },
      events: {
        onReady: function () { ready = true; if (wantPlay) play(); paint(); },
        onStateChange: function (e) {
          if (e.data === YT.PlayerState.ENDED) load(state.i + 1);
          paint();
        },
        onError: function () { if (TRACKS.length > 1) load(state.i + 1); else tab.classList.add('error'); }
      }
    });
  };
  var s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(s);

  // First click / tap / key press anywhere on the page starts the music (unless the visitor paused it).
  function firstGesture(e) {
    if (tab.contains(e.target)) return;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.removeEventListener(ev, firstGesture, true); });
    if (!state.off) play();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, firstGesture, { capture: true, passive: true }); });

  $('.m-play').addEventListener('click', function () {
    if (isPlaying()) { player.pauseVideo(); state.off = true; save(); } else play();
  });
  $('.m-next').addEventListener('click', function () { load(state.i + 1); play(); });
  $('.m-prev').addEventListener('click', function () {
    if (ready && player.getCurrentTime() > 3) { player.seekTo(0, true); play(); }   // restart the song
    else { load(state.i - 1); play(); }
  });

  function remember() { if (ready) { try { state.t = player.getCurrentTime() || state.t; save(); } catch (e) {} } }
  setInterval(remember, 1500);
  window.addEventListener('pagehide', remember);
})();
