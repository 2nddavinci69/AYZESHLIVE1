// AYZESHLIVE — AR scan logic (multi-pack + automatic folder + hold-pose)
// Scan hone ke baad video usi jagah fix rehti hai aur chalti rehti hai, chahe camera hat jaye.
(function () {
  const scanTop      = document.querySelector(".scan-top");
  const statusBadge  = document.getElementById("statusBadge");
  const startOverlay = document.getElementById("startOverlay");
  const startMsg     = document.getElementById("startMsg");
  const startBtn     = document.getElementById("startBtn");
  const tips         = document.getElementById("tips");
  const soundBtn     = document.getElementById("soundBtn");
  const guide        = document.getElementById("guide");
  const stage        = document.getElementById("stage");

  let config = null;
  let activePack = null;
  let scene = null;
  let videos = [];
  let holds = [];
  let activeIndex = -1;
  let packSelect = null;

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
    "#closeBtn.show{display:block}" +
    "#packSelect{max-width:125px;padding:5px 8px;border-radius:999px;" +
    "border:1px solid rgba(249,115,22,0.45);background:rgba(13,20,36,0.95);" +
    "color:#f1f5f9;font-size:0.75rem;font-weight:700;cursor:pointer}";
  document.head.appendChild(extraStyle);

  // Scan hone par video ki jagah thori der (20 frame, lagbhag 0.3 second) target ke sath chalti hai,
  // phir wahin LOCK ho jati hai. Uske baad camera aage peche ho to video ka size aur jagah nahi badalti.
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
  }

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

  const rawFolder = new URLSearchParams(location.search).get("p") || "";
  const FOLDER = /^[A-Za-z0-9_-]{1,60}$/.test(rawFolder) ? rawFolder : "";
  const MAX_TARGETS = 30;

  async function exists(url) {
    try {
      const r = await fetch(safe(url), { method: "GET", cache: "no-store" });
      if (!r.ok) return false;
      if (r.body && typeof r.body.cancel === "function") {
        r.body.cancel().catch(() => {});
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  async function scanAutoFolder(folderName, bust) {
    const base = folderName ? "./assets/" + folderName + "/" : "./assets/";
    const mindUrl = base + "targets.mind";
    const vid1 = base + "video1.mp4";
    if (!((await exists(mindUrl)) && (await exists(vid1)))) return null;

    const targets = [];
    for (let n = 1; n <= MAX_TARGETS; n++) {
      const vUrl = base + "video" + n + ".mp4";
      if (!(await exists(vUrl))) break;
      targets.push({
        targetIndex: n - 1,
        name: (folderName ? folderName.toUpperCase() + "-" : "VIDEO-") + n,
        videoUrl: vUrl
      });
    }
    return {
      id: folderName || "auto-root",
      label: folderName || "Main Set",
      mindFile: mindUrl + bust,
      targets
    };
  }

  async function parseJsonPacks(bust) {
    const res = await fetch("./targets.json" + bust, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();

    if (Array.isArray(data.packs) && data.packs.length) {
      const packs = data.packs.map((p, idx) => ({
        id: p.id || "pack-" + idx,
        label: p.label || p.id || "Set " + (idx + 1),
        mindFile: p.mindFile ? p.mindFile + bust : "",
        targets: Array.isArray(p.targets) ? p.targets : []
      }));
      const chosen = packs.find((p) => p.id === data.defaultPack) || packs[0];
      return { packs, activePackId: chosen.id };
    }

    if (data.mindFile && Array.isArray(data.targets) && data.targets.length) {
      const single = {
        id: "default",
        label: data.brand || "Default",
        mindFile: data.mindFile + bust,
        targets: data.targets
      };
      return { packs: [single], activePackId: "default" };
    }

    return null;
  }

  function ensurePackSelector() {
    if (!config || !Array.isArray(config.packs) || config.packs.length <= 1 || !scanTop) return;

    if (!packSelect) {
      packSelect = document.createElement("select");
      packSelect.id = "packSelect";
      packSelect.setAttribute("aria-label", "Select AR Set");

      packSelect.addEventListener("change", () => {
        config.activePackId = packSelect.value;
        activePack = config.packs.find((p) => p.id === config.activePackId) || config.packs[0];
        stopCurrentAR();
        startOverlay.classList.remove("hidden");
        startMsg.classList.remove("err");
        tips.style.display = "";
        startMsg.textContent = activePack.label + " set tayyar hai. Start Scan dabayein.";
        startBtn.textContent = "📷 Start Scan";
        startBtn.disabled = false;
        setStatus(activePack.label + " tayyar");
      });

      scanTop.insertBefore(packSelect, statusBadge);
    }

    packSelect.innerHTML = config.packs
      .map((p) => `<option value="${p.id}"${p.id === config.activePackId ? " selected" : ""}>${p.label}</option>`)
      .join("");
  }

  function stopCurrentAR() {
    activeIndex = -1;
    videos.forEach((v) => {
      if (!v) return;
      try {
        v.pause();
        v.removeAttribute("src");
        v.load();
      } catch (e) {}
    });
    videos = [];
    holds = [];
    soundBtn.classList.remove("show");
    closeBtn.classList.remove("show");
    guide.classList.remove("show");

    if (scene) {
      try {
        const sys = scene.systems && scene.systems["mindar-image-system"];
        if (sys && typeof sys.stop === "function") sys.stop();
      } catch (e) {}
    }
    stage.innerHTML = "";
    scene = null;
  }

  async function loadConfig() {
    const bust = "?v=" + Date.now();
    const packs = [];

    // Agar URL mein ?p=folder-name diya gaya hai to pehle usay check karein
    if (FOLDER) {
      const qPack = await scanAutoFolder(FOLDER, bust);
      if (!qPack) {
        throw new Error("Folder '" + FOLDER + "' mein targets.mind aur video1.mp4 nahi mili.");
      }
      packs.push(qPack);
    }

    // targets.json se packs ya targets parhein
    const jsonCfg = await parseJsonPacks(bust);
    if (jsonCfg && jsonCfg.packs.length) {
      jsonCfg.packs.forEach((jp) => {
        if (!packs.some((existing) => existing.id === jp.id)) {
          packs.push(jp);
        }
      });
    }

    // Root assets/ ka automatic scan (agar pehle se shamil na ho)
    if (!FOLDER) {
      const rootAuto = await scanAutoFolder("", bust);
      if (rootAuto && !packs.some((p) => p.mindFile.startsWith("./assets/targets.mind"))) {
        packs.unshift(rootAuto);
      }
    }

    if (!packs.length) {
      throw new Error("Koi .mind ya video pack nahi mila. targets.json ya assets folder check karein.");
    }

    const preferredId = (config && config.activePackId) || (jsonCfg && jsonCfg.activePackId) || packs[0].id;
    config = { packs, activePackId: preferredId };
    activePack = config.packs.find((p) => p.id === config.activePackId) || config.packs[0];

    if (!activePack.mindFile || !activePack.targets.length) {
      throw new Error("Selected pack mein mindFile ya targets missing hain.");
    }

    ensurePackSelector();
    return activePack;
  }

  async function checkFiles(pack) {
    const urls = [pack.mindFile, ...pack.targets.map((t) => t.videoUrl)];
    for (const u of urls) {
      const ok = await exists(u);
      if (!ok) {
        throw new Error("Ye file nahi mili: " + u + ". Sahi folder mein upload karein.");
      }
    }
  }

  function safePlay(v) {
    if (!v) return;
    if (v.ended) {
      try { v.currentTime = 0; } catch (e) {}
    }
    const p = v.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {});
    }
  }

  function buildScene(pack) {
    const assets = pack.targets.map((t, i) =>
      `<video id="vid${i}" src="${safe(t.videoUrl)}" preload="auto" loop muted playsinline webkit-playsinline crossorigin="anonymous"></video>`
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
      if (!el) return;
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
      if (!h) return;
      if (k === i) {
        if (first) { h.holdFrames = 0; h.holdFrozen = false; }
        h.holdEnabled = true;
      } else {
        h.holdEnabled = false;
        h.holdFrozen = false;
        h.holdFrames = 0;
        h.object3D.visible = false;
        if (videos[k]) {
          try { videos[k].pause(); } catch (e) {}
        }
      }
    });

    const name = (activePack.targets[i] && activePack.targets[i].name) || "Target " + (i + 1);
    setStatus("▶ " + name, "ok");

    const v = videos[i];
    if (v) {
      safePlay(v);
      soundBtn.classList.add("show");
      closeBtn.classList.add("show");
      soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";
    }

    if (first) {
      const plane = document.getElementById("plane" + i);
      if (plane) {
        plane.removeAttribute("animation__pop");
        plane.setAttribute("scale", "0.01 0.01 0.01");
        plane.setAttribute("animation__pop", "property: scale; from: 0.01 0.01 0.01; to: 1 1 1; dur: 600; easing: easeOutBack");
      }
      if (navigator.vibrate) {
        try { navigator.vibrate(40); } catch (e) {}
      }
    }
  }

  function closeVideo() {
    if (activeIndex < 0) return;
    const i = activeIndex;
    if (videos[i]) {
      try {
        videos[i].pause();
        videos[i].currentTime = 0;
      } catch (e) {}
    }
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
    safePlay(v);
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
      const pack = await loadConfig();
      await checkFiles(pack);

      stopCurrentAR();
      buildScene(pack);

      // User ke tap ke andar videos unlock karein (mobile autoplay rules)
      videos.forEach((v) => {
        if (!v) return;
        v.muted = true;
        const p = v.play();
        if (p && typeof p.then === "function") {
          p.then(() => { try { v.pause(); } catch (e) {} }).catch(() => {});
        }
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

  startBtn.addEventListener("click", startAR);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
})();
