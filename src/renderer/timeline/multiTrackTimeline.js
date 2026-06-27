export class MultiTrackTimeline {
  constructor({ canvas, player }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.player = player;
    this.duration = 300;
    this.markers = [];
    this.thumbnails = []; // { time, bitmap } — preenchido progressivamente
    this.zoom = 1;
    this.offset = 0;
    this.renderScheduled = false;
    this.bind();
    this.render();
  }

  setData({ duration = 300, markers = [] }) {
    this.duration = duration || 300;
    this.markers = markers || [];
    this.scheduleRender();
  }

  /** Chamado pelo app.js progressivamente à medida que os frames ficam prontos. */
  setThumbnails(thumbs) {
    this.thumbnails = thumbs || [];
    this.scheduleRender();
  }

  /** Limpa thumbnails (ao carregar novo arquivo). */
  clearThumbnails() {
    this.thumbnails = [];
    this.scheduleRender();
  }

  bind() {
    this.player.addEventListener("timeupdate", () => this.scheduleRender());

    this.canvas.addEventListener("click", e => {
      this.player.currentTime = this.xToTime(e.offsetX);
      this.scheduleRender();
    });

    this.canvas.addEventListener("wheel", e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.12;
      this.zoom = Math.max(1, Math.min(40, this.zoom * factor));
      this.scheduleRender();
    }, { passive: false });

    // Hover: detecta marcador mais próximo e dispara callbacks externos
    let _hovered = null;
    this.canvas.addEventListener("mousemove", e => {
      const found = this._nearestMarker(e.offsetX, e.offsetY);
      if (found) {
        if (_hovered?.id !== found.id) {
          _hovered = found;
          this.canvas.style.cursor = "crosshair";
          this.onMarkerHover?.({ marker: found, clientX: e.clientX, clientY: e.clientY });
        }
      } else {
        if (_hovered) {
          _hovered = null;
          this.canvas.style.cursor = "";
          this.onMarkerLeave?.();
        }
      }
    });

    this.canvas.addEventListener("mouseleave", () => {
      if (_hovered) {
        _hovered = null;
        this.onMarkerLeave?.();
      }
    });
  }

  // Retorna o marker mais próximo do ponto (mx, my), dentro de ±12px no eixo X
  // e dentro da faixa vertical do seu track.
  _nearestMarker(mx, my) {
    let best = null, bestDist = Infinity;
    for (const m of this.markers) {
      const x    = this.timeToX(m.time || 0);
      const dist = Math.abs(x - mx);
      if (dist > 12) continue;
      const { top, bot } = this.trackBand(m.type);
      if (my < top - 6 || my > bot + 6) continue;
      if (dist < bestDist) { best = m; bestDist = dist; }
    }
    return best;
  }

  visibleDuration() { return this.duration / this.zoom; }
  timeToX(time)     { return ((time - this.offset) / this.visibleDuration()) * this.canvas.width; }
  xToTime(x)        { return this.offset + (x / this.canvas.width) * this.visibleDuration(); }

  scheduleRender() {
    if (this.renderScheduled) return;
    this.renderScheduled = true;
    requestAnimationFrame(() => { this.render(); this.renderScheduled = false; });
  }

  // Faixa vertical de cada track (pixels no canvas 320px de altura)
  trackBand(type) {
    if (type === "video" || type === "container") return { top: 2,   bot: 68  };
    if (type === "audio")                         return { top: 72,  bot: 158 };
    if (type === "lufs")                          return { top: 162, bot: 238 };
    return                                               { top: 242, bot: 316 }; // qc / outros
  }

  colorFor(severity) {
    if (severity === "fail")    return "#ff3b3b";
    if (severity === "warning") return "#ffcc33";
    return "#5ac8fa";
  }

  // Mantido para compatibilidade com código que usa trackY
  trackY(type) {
    const { top, bot } = this.trackBand(type);
    return Math.round((top + bot) / 2);
  }

  render() {
    const ctx  = this.ctx;
    const W    = this.canvas.width;
    const H    = this.canvas.height;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0b0b0b";
    ctx.fillRect(0, 0, W, H);

    // Separadores horizontais de track
    ctx.strokeStyle = "#2a2a2a";
    [70, 160, 240].forEach(y => {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    });

    // V1: thumbnails reais — renderiza bitmaps extraídos do vídeo
    // Enquanto não há bitmaps (carregando), mostra placeholders cinzas
    const TW = 80, TH = 45; // 16:9
    const TY = Math.round((this.trackBand("video").top + this.trackBand("video").bot - TH) / 2);
    if (this.thumbnails.length === 0) {
      // placeholder até os frames chegarem
      ctx.fillStyle = "#1c1c1c";
      for (let x = 2; x < W; x += TW + 2) ctx.fillRect(x, TY, TW, TH);
    } else {
      // Renderiza cada bitmap na posição de tempo correspondente
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, this.trackBand("video").top, W, this.trackBand("video").bot - this.trackBand("video").top);
      ctx.clip(); // não vaza para outros tracks
      for (const { time, bitmap } of this.thumbnails) {
        const cx = Math.round(this.timeToX(time)); // centro do thumbnail
        const bx = cx - Math.round(TW / 2);
        if (bx + TW < 0 || bx > W) continue;
        try {
          ctx.drawImage(bitmap, bx, TY, TW, TH);
          // borda sutil entre frames
          ctx.strokeStyle = "#0b0b0b";
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, TY, TW, TH);
        } catch { /* bitmap invalidado — ignora */ }
      }
      ctx.restore();
    }

    // A1: mock waveform
    ctx.strokeStyle = "#49d17d";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < W; i++) {
      const y = 115 + Math.sin(i * 0.04) * 28 + Math.sin(i * 0.013) * 15;
      i === 0 ? ctx.moveTo(i, y) : ctx.lineTo(i, y);
    }
    ctx.stroke();

    // LUFS: mock
    ctx.strokeStyle = "#555";
    ctx.beginPath();
    for (let i = 0; i < W; i++) {
      const y = 200 + Math.sin(i * 0.02) * 18;
      i === 0 ? ctx.moveTo(i, y) : ctx.lineTo(i, y);
    }
    ctx.stroke();
    ctx.lineWidth = 1;

    // Markers — renderizar em ordem crescente de severidade
    // (info por baixo, fail por cima) para que críticos nunca fiquem ocultos
    const SORDER = { info: 0, warning: 1, fail: 2 };
    const sorted = [...this.markers].sort(
      (a, b) => (SORDER[a.severity] ?? 0) - (SORDER[b.severity] ?? 0)
    );

    for (const m of sorted) {
      const x   = Math.round(this.timeToX(m.time || 0));
      if (x < -10 || x > W + 10) continue; // fora da janela visível

      const { top, bot } = this.trackBand(m.type);
      const color = this.colorFor(m.severity);
      const laneH = bot - top;

      if (m.severity === "fail") {
        // Barra vermelha larga + flag triangular no topo
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = color;
        ctx.fillRect(x - 1, top, 3, laneH);
        ctx.beginPath();
        ctx.moveTo(x,      top);
        ctx.lineTo(x + 6,  top + 9);
        ctx.lineTo(x - 6,  top + 9);
        ctx.closePath();
        ctx.fill();

      } else if (m.severity === "warning") {
        // Barra amarela média, levemente transparente
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = color;
        ctx.fillRect(x - 1, top, 2, laneH);
        ctx.globalAlpha = 1.0;

      } else {
        // Barra azul fina, discreta
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = color;
        ctx.fillRect(x, top, 1, laneH);
        ctx.globalAlpha = 1.0;
      }
    }

    // Playhead (sempre na camada mais alta)
    const ph = this.timeToX(this.player.currentTime || 0);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ph, 0); ctx.lineTo(ph, H);
    ctx.stroke();
  }
}
