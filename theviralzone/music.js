// Floating music player built on the YouTube IFrame Player API.
// The video stays visible at 200x200 (YouTube's minimum embed size). It starts muted on load,
// then turns the sound on at the visitor's first click, tap or key press (browsers block sound
// before that). Position and on/off state carry over between pages.
(function () {
  var TRACKS = ['8LO8teVP3qo'];               // YouTube video IDs, played in order and looped
  var KEY = 'tvz-music';
  var state = { i: 0, t: 0, off: false, min: false };
  try { Object.assign(state, JSON.parse(sessionStorage.getItem(KEY) || '{}')); } catch (e) {}
  var save = function () { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };

  // ---------- UI ----------
  var box = document.createElement('aside');
  box.className = 'music' + (state.min ? ' min' : '');
  box.setAttribute('aria-label', 'Music player');
  box.innerHTML =
    '<div class="music-frame"><div id="music-yt"></div></div>' +
    '<div class="music-bar">' +
      '<button type="button" class="m-play" aria-label="Play">▶</button>' +
      '<div class="m-info"><span class="m-label">● NOW PLAYING</span><span class="m-title">TheViralZone Radio</span></div>' +
      '<button type="button" class="m-next" aria-label="Next track">⏭</button>' +
      '<button type="button" class="m-min" aria-label="Minimise player">–</button>' +
    '</div>' +
    '<button type="button" class="m-open" aria-label="Open music player">♪ Music</button>';
  document.body.appendChild(box);
  var $ = function (s) { return box.querySelector(s); };
  if (TRACKS.length < 2) $('.m-next').hidden = true;

  var player = null, ready = false, soundOn = false;

  function setPlayIcon() {
    var playing = ready && player.getPlayerState() === YT.PlayerState.PLAYING && soundOn;
    $('.m-play').textContent = playing ? '❚❚' : '▶';
    $('.m-play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    box.classList.toggle('playing', playing);
  }
  function showTitle() {
    try { var t = player.getVideoData().title; if (t) $('.m-title').textContent = t; } catch (e) {}
  }
  function startSound() {                     // needs a user gesture; called from gesture handlers only
    if (!ready || state.off || state.min) return;
    player.unMute(); player.setVolume(70); player.playVideo();
    soundOn = true; setPlayIcon();
  }

  // ---------- YouTube player ----------
  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player('music-yt', {
      width: 200, height: 200, videoId: TRACKS[state.i % TRACKS.length],
      playerVars: { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1, start: Math.floor(state.t) },
      events: {
        onReady: function () {
          ready = true;
          player.mute();
          if (!state.off && !state.min) player.playVideo();   // muted autoplay is allowed everywhere
          showTitle(); setPlayIcon();
        },
        onStateChange: function (e) {
          if (e.data === YT.PlayerState.PLAYING) showTitle();
          if (e.data === YT.PlayerState.ENDED) {
            state.i = (state.i + 1) % TRACKS.length; state.t = 0; save();
            player.loadVideoById(TRACKS[state.i]);
          }
          setPlayIcon();
        },
        onError: function () {
          $('.m-title').textContent = 'This track can\'t play here';
          if (TRACKS.length > 1) { state.i = (state.i + 1) % TRACKS.length; state.t = 0; save(); player.loadVideoById(TRACKS[state.i]); }
        }
      }
    });
  };
  var s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(s);

  // First click / tap / key press anywhere turns the sound on.
  function firstGesture(e) {
    if (box.contains(e.target)) return;       // the player's own buttons handle themselves
    if (!soundOn) startSound();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, firstGesture, { capture: true, passive: true }); });

  // ---------- controls ----------
  $('.m-play').addEventListener('click', function () {
    if (!ready) return;
    var playing = player.getPlayerState() === YT.PlayerState.PLAYING && soundOn;
    if (playing) { player.pauseVideo(); state.off = true; }
    else { state.off = false; startSound(); }
    save(); setPlayIcon();
  });
  $('.m-next').addEventListener('click', function () {
    if (!ready) return;
    state.i = (state.i + 1) % TRACKS.length; state.t = 0; state.off = false; save();
    player.loadVideoById(TRACKS[state.i]); startSound();
  });
  $('.m-min').addEventListener('click', function () {   // minimising pauses: a hidden player must not play
    state.min = true; save(); box.classList.add('min');
    if (ready) player.pauseVideo();
    setPlayIcon();
  });
  $('.m-open').addEventListener('click', function () {
    state.min = false; state.off = false; save(); box.classList.remove('min');
    startSound();
  });

  // Remember the position so the song continues on the next page.
  function remember() { if (ready) { try { state.t = player.getCurrentTime() || state.t; save(); } catch (e) {} } }
  setInterval(remember, 1500);
  window.addEventListener('pagehide', remember);
})();
