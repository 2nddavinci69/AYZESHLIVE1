// AYZESHLIVE — AR scan logic (targets.json se chalta hai)
// Scan hone ke baad video usi jagah fix rehti hai aur chalti rehti hai, chahe camera hat jaye.
(function () {
  const statusBadge  = document.getElementById("statusBadge");
  const startOverlay = document.getElementById("startOverlay");
  const startMsg     = document.getElementById("startMsg");
  const startBtn     = document.getElementById("startBtn");
  const tips         = document.getElementById("tips");
  const soundBtn     = document.getElementById("soundBtn");
  const guide        = document.getElementById("guide");
  const stage        = document.getElementById("stage");

  let config = null;
  let scene = null;
  let videos = [];
  let holds = [];
  let activeIndex = -1;

  const safe = (p) => encodeURI(p);

  // "Band karein" button (video ko hatane aur dobara scan karne ke liye)
  const closeBtn = document.createElement("button");
  closeBtn.id = "closeBtn";
  closeBtn.type = "button";
  closeBtn.textContent = "✕ Band karein";
  document.body.appendChild(closeBtn);
  const extraStyle = document.createElement("style");
  extraStyle.textContent =
    "#closeBtn{position:fixed;top:72px;right:16px;z-index:30;display:none;padding:10px 16px;" +
    "border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(7,11,20,.85);" +
    "color:#f1f5f9;font-weight:700;font-size:.88rem;cursor:pointer;" +
    "backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}" +
    "#closeBtn.show{display:block}";
  document.head.appendChild(extraStyle);

  // Scan hone par video ki jagah thori der (20 frame, lagbhag 0.3 second) target ke sath chalti hai,
  // phir wahin LOCK ho jati hai. Uske baad camera aage peche ho to video ka size aur jagah nahi badalti.
  // Video seedhi (screen ke samne) rakhi jati hai, tirchi nahi.
  const THREE = AFRAME.THREE;
  const LOCK_AFTER_FRAMES = 20;
  AFRAME.registerComponent("hold-pose", {
    schema: { target: { type: "selector" } },
    init: function () {
      this.p = new THREE.Vector3();
      this.q = new THREE.Quaternion();
      this.s = new THREE.Vector3();
      this.m = new THREE.Matrix4();
      this.straight = new THREE.Quaternion(); // koi ghumao nahi
      this.el.holdFrames = 0;
      this.el.holdFrozen = false;
    },
    tick: function () {
      const el = this.el;
      const t = this.data.target;
      if (!t || !el.holdEnabled || el.holdFrozen) return;
      if (!t.object3D.visible) return;
      t.object3D.matrix.decompose(this.p, this.q, this.s);
      this.m.compose(this.p, this.straight, this.s);
      const o = el.object3D;
      o.matrixAutoUpdate = false;
      o.matrix.copy(this.m);
      o.matrixWorldNeedsUpdate = true;
      o.visible = true;
      el.holdFrames++;
      if (el.holdFrames >= LOCK_AFTER_FRAMES) el.holdFrozen = true;
    }
  });

  function setStatus(text, kind) {
    statusBadge.textContent = text;
    statusBadge.className = "badge" + (kind ? " " + kind : "");
  }

  function showError(msg) {
    startOverlay.classList.remove("hidden");
    startMsg.textContent = msg;
    startMsg.classList.add("err");
    tips.style.display = "none";
    startBtn.textContent = "Dobara koshish karein";
    startBtn.disabled = false;
    guide.classList.remove("show");
    soundBtn.classList.remove("show");
    closeBtn.classList.remove("show");
    setStatus("Masla aa gaya", "bad");
  }

  // ---------- Khud-ba-khud (automatic) setup ----------
  // assets folder mein sirf ye naam rakhein, koi code badalne ki zaroorat nahi:
  //   targets.mind, video1.mp4, video2.mp4, video3.mp4 ...
  // video1 = pehli image, video2 = doosri image, aur isi tarah aage.
  // Folder: link mein ?p=folder-ka-naam ho to assets/folder-ka-naam/ istemal hota hai,
  // warna seedha assets/ folder. Sirf harf, number, - aur _ ki ijazat hai (hifazat ke liye).
  const rawFolder = new URLSearchParams(location.search).get("p") || "";
  const FOLDER = /^[A-Za-z0-9_-]{1,60}$/.test(rawFolder) ? rawFolder : "";
  const BASE = FOLDER ? "./assets/" + FOLDER + "/" : "./assets/";
  const AUTO_MIND = BASE + "targets.mind";
  const videoName = (n) => BASE + "video" + n + ".mp4";
  const MAX_TARGETS = 30;

  async function exists(url) {
    try {
      const r = await fetch(safe(url), { method: "HEAD", cache: "no-store" });
      return r.ok;
    } catch (e) {
      return false;
    }
  }

  async function loadConfig() {
    const bust = "?v=" + Date.now(); // naya .mind upload karne par purani file na dikhe

    // 1) Automatic: targets.mind + video1.mp4, video2.mp4 ...
    if ((await exists(AUTO_MIND)) && (await exists(videoName(1)))) {
      const targets = [];
      for (let n = 1; n <= MAX_TARGETS; n++) {
        if (!(await exists(videoName(n)))) break;
        targets.push({ targetIndex: n - 1, name: "Video " + n, videoUrl: videoName(n) });
      }
      return { mindFile: AUTO_MIND + bust, targets };
    }

    // Folder wale link par files na milen to saaf batayein (targets.json par na jayen)
    if (FOLDER) {
      throw new Error("Folder '" + FOLDER + "' mein targets.mind aur video1.mp4 nahi mili. Link ya folder ka naam check karein.");
    }

    // 2) Purana tareeqa: targets.json (agar upar wale naam na hon)
    const res = await fetch("./targets.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error("Files nahi mili. assets folder mein targets.mind aur video1.mp4 upload karein.");
    }
    const data = await res.json();
    if (!data.mindFile || !Array.isArray(data.targets) || !data.targets.length) {
      throw new Error("targets.json mein mindFile ya targets missing hain.");
    }
    data.mindFile = data.mindFile + bust;
    return data;
  }

  // Files maujood hain ya nahi, pehle hi check kar lein
  async function checkFiles(cfg) {
    const urls = [cfg.mindFile, ...cfg.targets.map((t) => t.videoUrl)];
    for (const u of urls) {
      try {
        const r = await fetch(safe(u), { method: "HEAD", cache: "no-store" });
        if (!r.ok) throw new Error();
      } catch (e) {
        throw new Error("Ye file nahi mili: " + u + ". Isse assets folder mein upload karein.");
      }
    }
  }

  function buildScene(cfg) {
    const assets = cfg.targets.map((t, i) =>
      `<video id="vid${i}" src="${safe(t.videoUrl)}" preload="auto" loop muted playsinline webkit-playsinline crossorigin="anonymous"></video>`
    ).join("");

    const targetsHtml = cfg.targets.map((t, i) =>
      `<a-entity id="t${i}" mindar-image-target="targetIndex: ${t.targetIndex ?? i}"></a-entity>`
    ).join("");

    const holdsHtml = cfg.targets.map((t, i) =>
      `<a-entity id="hold${i}" hold-pose="target: #t${i}" visible="false">
         <a-video id="plane${i}" src="#vid${i}" position="0 0 0" width="1" height="0.5625"></a-video>
       </a-entity>`
    ).join("");

    stage.innerHTML = `
      <a-scene id="scene"
        mindar-image="imageTargetSrc: ${safe(cfg.mindFile)}; autoStart: false; uiLoading: no; uiScanning: no; uiError: no; maxTrack: ${cfg.targets.length}; filterMinCF: 0.0005; filterBeta: 0.01; warmupTolerance: 5; missTolerance: 8;"
        color-space="sRGB"
        renderer="colorManagement: true; physicallyCorrectLights: true"
        vr-mode-ui="enabled: false"
        device-orientation-permission-ui="enabled: false">
        <a-assets>${assets}</a-assets>
        <a-camera position="0 0 0" look-controls="enabled: false"></a-camera>
        ${targetsHtml}
        ${holdsHtml}
      </a-scene>`;

    scene = document.getElementById("scene");
    videos = cfg.targets.map((_, i) => document.getElementById("vid" + i));
    holds  = cfg.targets.map((_, i) => document.getElementById("hold" + i));
    activeIndex = -1;

    videos.forEach((v, i) => {
      v.addEventListener("loadedmetadata", () => {
        if (v.videoWidth && v.videoHeight) {
          document.getElementById("plane" + i).setAttribute("height", v.videoHeight / v.videoWidth);
        }
      });
    });

    cfg.targets.forEach((t, i) => {
      const el = document.getElementById("t" + i);
      el.addEventListener("targetFound", () => onFound(i));
      // targetLost par kuch nahi karte: video fix rehti hai aur chalti rehti hai
    });

    scene.addEventListener("arReady", () => {
      setStatus("Image scan karein");
      guide.classList.add("show");
    });
    scene.addEventListener("arError", () => {
      showError("Camera nahi khul saka. Camera ki ijazat (permission) dein aur site HTTPS par kholein.");
    });
  }

  function onFound(i) {
    const first = activeIndex !== i;
    activeIndex = i;
    guide.classList.remove("show");

    holds.forEach((h, k) => {
      if (k === i) {
        if (first) { h.holdFrames = 0; h.holdFrozen = false; }
        h.holdEnabled = true;
      } else {
        h.holdEnabled = false;
        h.holdFrozen = false;
        h.holdFrames = 0;
        h.object3D.visible = false;
        videos[k].pause();
      }
    });

    const name = config.targets[i].name || "Target " + (i + 1);
    setStatus("▶ " + name, "ok");

    const v = videos[i];
    v.play().catch(() => {});
    soundBtn.classList.add("show");
    closeBtn.classList.add("show");
    soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";

    if (first) {
      const plane = document.getElementById("plane" + i);
      plane.removeAttribute("animation__pop");
      plane.setAttribute("scale", "0.01 0.01 0.01");
      plane.setAttribute("animation__pop", "property: scale; from: 0.01 0.01 0.01; to: 1 1 1; dur: 600; easing: easeOutBack");
      if (navigator.vibrate) navigator.vibrate(40);
    }
  }

  function closeVideo() {
    if (activeIndex < 0) return;
    const i = activeIndex;
    videos[i].pause();
    videos[i].currentTime = 0;
    holds[i].holdEnabled = false;
    holds[i].holdFrozen = false;
    holds[i].holdFrames = 0;
    holds[i].object3D.visible = false;
    activeIndex = -1;
    setStatus("Image scan karein");
    guide.classList.add("show");
    soundBtn.classList.remove("show");
    closeBtn.classList.remove("show");
  }

  soundBtn.addEventListener("click", () => {
    const v = videos[activeIndex];
    if (!v) return;
    v.muted = !v.muted;
    v.play().catch(() => {});
    soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";
  });

  closeBtn.addEventListener("click", closeVideo);

  async function startAR() {
    startBtn.disabled = true;
    startMsg.classList.remove("err");
    setStatus("Loading...");
    try {
      if (!window.isSecureContext) {
        throw new Error("Camera ke liye HTTPS zaroori hai (GitHub Pages par ye khud hota hai).");
      }
      if (!config) config = await loadConfig();
      await checkFiles(config);

      if (scene) { try { scene.systems["mindar-image-system"].stop(); } catch (e) {} }
      buildScene(config);

      // User ke tap ke andar videos unlock karein (mobile autoplay rules)
      videos.forEach((v) => { v.play().then(() => v.pause()).catch(() => {}); });

      await new Promise((resolve) => {
        if (scene.hasLoaded) resolve(); else scene.addEventListener("loaded", resolve, { once: true });
      });

      startOverlay.classList.add("hidden");
      setStatus("Camera start ho raha hai...");
      await scene.systems["mindar-image-system"].start();
    } catch (err) {
      console.error(err);
      showError(err.message || "Kuch masla aa gaya.");
    }
  }

  startBtn.addEventListener("click", startAR);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
})();
