// AYZESHLIVE — AR scan logic (targets.json se chalta hai)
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
  let activeIndex = -1;

  const safe = (p) => encodeURI(p);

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
    setStatus("Masla aa gaya", "bad");
  }

  async function loadConfig() {
    const res = await fetch("./targets.json", { cache: "no-store" });
    if (!res.ok) throw new Error("targets.json nahi mili. Check karein ke file upload hui hai.");
    const data = await res.json();
    if (!data.mindFile || !Array.isArray(data.targets) || !data.targets.length) {
      throw new Error("targets.json mein mindFile ya targets missing hain.");
    }
    return data;
  }

  // Files maujood hain ya nahi, pehle hi check kar lein
  async function checkFiles(cfg) {
    const urls = [cfg.mindFile, ...cfg.targets.map((t) => t.videoUrl)];
    for (const u of urls) {
      try {
        const r = await fetch(safe(u), { method: "GET", cache: "no-store" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        // Body stream close karein taake memory zaya na ho
        if (r.body && typeof r.body.cancel === "function") {
          r.body.cancel().catch(() => {});
        }
      } catch (e) {
        throw new Error("Ye file nahi mili: " + u + ". Isse assets folder mein upload karein.");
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

  function buildScene(cfg) {
    const assets = cfg.targets.map((t, i) =>
      `<video id="vid${i}" src="${safe(t.videoUrl)}" preload="metadata" loop muted playsinline webkit-playsinline crossorigin="anonymous"></video>`
    ).join("");

    const entities = cfg.targets.map((t, i) =>
      `<a-entity id="t${i}" mindar-image-target="targetIndex: ${t.targetIndex ?? i}">
         <a-video id="plane${i}" src="#vid${i}" position="0 0 0" width="1" height="0.5625"
           animation__pop="property: scale; from: 0.01 0.01 0.01; to: 1 1 1; dur: 600; easing: easeOutBack; startEvents: targetFound"></a-video>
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
        ${entities}
      </a-scene>`;

    scene = document.getElementById("scene");
    videos = cfg.targets.map((_, i) => document.getElementById("vid" + i));

    videos.forEach((v, i) => {
      if (!v) return;
      v.addEventListener("loadedmetadata", () => {
        if (v.videoWidth && v.videoHeight) {
          const plane = document.getElementById("plane" + i);
          if (plane) plane.setAttribute("height", (v.videoHeight / v.videoWidth).toFixed(4));
        }
      });
    });

    cfg.targets.forEach((t, i) => {
      const el = document.getElementById("t" + i);
      if (!el) return;
      el.addEventListener("targetFound", () => onFound(i));
      el.addEventListener("targetLost", () => onLost(i));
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
    activeIndex = i;
    guide.classList.remove("show");
    const name = config.targets[i].name || "Target " + (i + 1);
    setStatus("▶ " + name, "ok");
    videos.forEach((v, k) => {
      if (k !== i && v) {
        try { v.pause(); } catch (e) {}
      }
    });
    const v = videos[i];
    if (v) {
      safePlay(v);
      soundBtn.classList.add("show");
      soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";
    }
    if (navigator.vibrate) {
      try { navigator.vibrate(40); } catch (e) {}
    }
  }

  function onLost(i) {
    if (activeIndex !== i) return;
    activeIndex = -1;
    const v = videos[i];
    if (v) {
      try { v.pause(); } catch (e) {}
    }
    setStatus("Image scan karein");
    guide.classList.add("show");
    soundBtn.classList.remove("show");
  }

  soundBtn.addEventListener("click", () => {
    const v = videos[activeIndex];
    if (!v) return;
    v.muted = !v.muted;
    safePlay(v);
    soundBtn.textContent = v.muted ? "🔇 Unmute" : "🔊 Mute";
  });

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

      if (scene) {
        try { scene.systems["mindar-image-system"].stop(); } catch (e) {}
      }
      buildScene(config);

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
