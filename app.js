(function () {
  const statusBadge  = document.getElementById("statusBadge");
  const startOverlay = document.getElementById("startOverlay");
  const startMsg     = document.getElementById("startMsg");
  const startBtn     = document.getElementById("startBtn");
  const tips         = document.getElementById("tips");
  const soundBtn     = document.getElementById("soundBtn");
  const guide        = document.getElementById("guide");
  const stage        = document.getElementById("stage");

  let activePack = null;
  let scene = null;
  let videos = [];
  let holds = [];
  let activeIndex = -1;

  const safe = (p) => encodeURI(p);

  const closeBtn = document.createElement("button");
  closeBtn.id = "closeBtn";
  closeBtn.type = "button";
  closeBtn.textContent = "✕ Band karein";
  document.body.appendChild(closeBtn);

  const extraStyle = document.createElement("style");
  extraStyle.textContent =
    "#closeBtn{position:fixed;top:72px;right:16px;z-index:30;display:none;padding:10px 16px;" +
    "border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(7,11,20,.85);" +
    "color:#f1f5f9;font-weight:700;font-size:.88rem;cursor:pointer}" +
    "#closeBtn.show{display:block}";
  document.head.appendChild(extraStyle);

  const THREE = AFRAME.THREE;
  const LOCK_AFTER_FRAMES = 20;

  if (!AFRAME.components["hold-pose"]) {
    AFRAME.registerComponent("hold-pose", {
      schema: { target: { type: "selector" } },
      init: function () {
        this.p = new THREE.Vector3();
        this.q = new THREE.Quaternion();
        this.s = new THREE.Vector3();
        this.m = new THREE.Matrix4();
        this.straight = new THREE.Quaternion();
        this.el.holdFrames = 0;
        this.el.holdFrozen = false;
      },
      tick: function () {
        const el = this.el;
        const t = this.data.target;
        if (!t || !el.holdEnabled || el.holdFrozen || !t.object3D.visible) return;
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
  }

  function setStatus(text, kind) {
    if (!statusBadge) return;
    statusBadge.textContent = text;
    statusBadge.className = "badge" + (kind ? " " + kind : "");
  }

  function showError(msg) {
    startOverlay.classList.remove("hidden");
    startMsg.textContent = msg;
    startMsg.classList.add("err");
    if (tips) tips.style.display = "none";
    startBtn.textContent = "Dobara koshish karein";
    startBtn.disabled = false;
    guide.classList.remove("show");
    soundBtn.classList.remove("show");
    closeBtn.classList.remove("show");
    setStatus("Masla aa gaya", "bad");
  }

  async function exists(url) {
    try {
      const r = await fetch(safe(url), { method: "GET", cache: "no-store" });
      if (!r.ok) return false;
      if (r.body && typeof r.body.cancel === "function") r.body.cancel().catch(() => {});
      return true;
    } catch (e) {
      return false;
    }
  }

  async function loadPack() {
    const bust = "?v=" + Date.now();
    const rawFolder = new URLSearchParams(location.search).get("p") || "";
    const folder = /^[A-Za-z0-9_-]{1,60}$/.test(rawFolder) ? rawFolder : "";

    if (folder) {
      const base = "./assets/" + folder + "/";
      const mind = base + "targets.mind";
      if (!(await exists(mind)) || !(await exists(base + "video1.mp4"))) {
        throw new Error("Folder '" + folder + "' mein targets.mind ya video1.mp4 nahi mili.");
      }
      const targets = [];
      for (let n = 1; n <= 30; n++) {
        const v = base + "video" + n + ".mp4";
        if (!(await exists(v))) break;
        targets.push({ targetIndex: n - 1, name: folder.toUpperCase() + "-" + n, videoUrl: v });
      }
      return { mindFile: mind + bust, targets };
    }

    const res = await fetch("./targets.json" + bust, { cache: "no-store" });
    if (!res.ok) throw new Error("targets.json nahi mili.");
    const data = await res.json();

    if (Array.isArray(data.packs) && data.packs.length) {
      const pack = data.packs.find((p) => p.id === data.defaultPack) || data.packs[0];
      return { mindFile: pack.mindFile + bust, targets: pack.targets || [] };
    }

    if (data.mindFile && Array.isArray(data.targets)) {
      return { mindFile: data.mindFile + bust, targets: data.targets };
    }

    throw new Error("targets.json mein targets missing hain.");
  }

  async function checkFiles(pack) {
    if (!pack.mindFile || !pack.targets.length) {
      throw new Error("mindFile ya targets khali hain.");
    }
    for (const u of [pack.mindFile, ...pack.targets.map((t) => t.videoUrl)]) {
      if (!(await exists(u))) {
        throw new Error("Ye file nahi mili: " + u);
      }
    }
  }

  function buildScene(pack) {
    const assets = pack.targets.map((t, i) =>
      `<video id="vid${i}" src="${safe(t.videoUrl)}" preload="metadata" loop muted playsinline webkit-playsinline crossorigin="anonymous"></video>`
    ).join("");

    const targetsHtml = pack.targets.map((t, i) =>
      `<a-entity id="t${i}" mindar-image-target="targetIndex: ${t.targetIndex ?? i}"></a-entity>`
    ).join("");

    const holdsHtml = pack.targets.map((t, i) =>
      `<a-entity id="hold${i}" hold-pose="target: #t${i}" visible="false">
         <a-video id="plane${i}" src="#vid${i}" position="0 0 0" width="1" height="0.5625"></a-video>
       </a-entity>`
    ).join("");

    stage.innerHTML = `
      <a-scene id="scene"
        mindar-image="imageTargetSrc: ${safe(pack.mindFile)}; autoStart: false; uiLoading: no; uiScanning: no; uiError: no; maxTrack: ${pack.targets.length}; filterMinCF: 0.0005; filterBeta: 0.01; warmupTolerance: 5; missTolerance: 8;"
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
    videos = pack.targets.map((_, i) => document.getElementById("vid" + i));
    holds  = pack.targets.map((_, i) => document.getElementById("hold" + i));
    activeIndex = -1;

    videos.forEach((v, i) => {
      if (!v) return;
      v.addEventListener("loadedmetadata", () => {
        if (v.videoWidth && v.videoHeight) {
          const plane = document.getElementById("plane" + i);
          if (plane) plane.setAttribute("height", (v.videoHeight / v.videoWidth).toFixed(4));
        }
      });
    });

    pack.targets.forEach((t, i) => {
      const el = document.getElementById("t" + i);
      if (el) el.addEventListener("targetFound", () => onFound(i));
    });

    scene.addEventListener("arReady", () => {
      setStatus("Image scan karein");
      guide.classList.add("show");
    });

    scene.addEventListener("arError", () => {
      showError("Camera nahi khul saka. Camera ki ijazat dein aur HTTPS link istemal karein.");
    });
  }

  function onFound(i) {
    const first = activeIndex !== i;
    activeIndex = i;
    guide.classList.remove("show");

    holds.forEach((h, k) => {
      if (!h) return;
      if (k === i) {
        if (first) { h.holdFrames = 0; h.holdFrozen = false; }
        h.holdEnabled = true;
      } else {
        h.holdEnabled = false;
        h.holdFrozen = false;
        h.holdFrames = 0;
        h.object3D.visible = false;
        if (videos[k]) videos[k].pause();
      }
    });

    const name = (activePack.targets[i] && activePack.targets[i].name) || "Target " + (i + 1);
    setStatus("▶ " + name, "ok");

    const v = videos[i];
    if (v) {
      if (v.ended) v.currentTime = 0;
      v.play().catch(() => {});
      soundBtn.classList.add("show");
      closeBtn.classList.add("show");
      soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";
    }
  }

  function closeVideo() {
    if (activeIndex < 0) return;
    const i = activeIndex;
    if (videos[i]) { videos[i].pause(); videos[i].currentTime = 0; }
    if (holds[i]) {
      holds[i].holdEnabled = false;
      holds[i].holdFrozen = false;
      holds[i].holdFrames = 0;
      holds[i].object3D.visible = false;
    }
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
        throw new Error("Camera ke liye HTTPS zaroori hai.");
      }
      activePack = await loadPack();
      await checkFiles(activePack);
      buildScene(activePack);

      videos.forEach((v) => {
        if (!v) return;
        v.muted = true;
        const p = v.play();
        if (p && p.then) p.then(() => { try { v.pause(); } catch (e) {} }).catch(() => {});
      });

      await new Promise((resolve) => {
        if (scene.hasLoaded) resolve();
        else scene.addEventListener("loaded", resolve, { once: true });
      });

      startOverlay.classList.add("hidden");
      setStatus("Camera start ho raha hai...");
      await scene.systems["mindar-image-system"].start();
    } catch (err) {
      console.error(err);
      showError(err.message || "Kuch masla aa gaya.");
    }
  }

  if (startBtn) {
    startBtn.addEventListener("click", startAR);
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
})();
