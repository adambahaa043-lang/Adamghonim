// src/ui.js — UI Manager

export class UI {
  constructor() {
    this.startMenu       = document.getElementById('start-menu');
    this.hud             = document.getElementById('hud');
    this.gameoverScreen  = document.getElementById('gameover-screen');
    this.scoreDisplay    = document.getElementById('score-display');
    this.ammoDisplay     = document.getElementById('ammo-display');
    this.comboDisplay    = document.getElementById('combo-display');
    this.comboCount      = document.getElementById('combo-count');
    this.waveDisplay     = document.getElementById('wave-display');
    this.hitMarker       = document.getElementById('hit-marker');
    this.reloadIndicator = document.getElementById('reload-indicator');
    this.reloadFill      = document.getElementById('reload-fill');
    this.crosshair       = document.getElementById('crosshair');
    this.killFeed        = document.getElementById('kill-feed');
    this.powerupBar      = document.getElementById('powerup-bar');
    this.powerupLabel    = document.getElementById('powerup-label');
    this.powerupFill     = document.getElementById('powerup-fill');

    this._comboTimer = null;
    this._hitTimer   = null;
  }

  showScreen(name) {
    [this.startMenu, this.hud, this.gameoverScreen].forEach(el => {
      el.classList.remove('active');
      el.classList.add('hidden');
    });
    if (name === 'menu') {
      this.startMenu.classList.remove('hidden');
      this.startMenu.classList.add('active');
    } else if (name === 'hud') {
      this.hud.classList.remove('hidden');
      this.hud.classList.add('active');
    } else if (name === 'gameover') {
      this.gameoverScreen.classList.remove('hidden');
      this.gameoverScreen.classList.add('active');
    }
  }

  setScore(val) {
    this.scoreDisplay.textContent = val.toLocaleString();
  }

  setAmmo(val, max) {
    this.ammoDisplay.textContent = val;
    const ratio = val / max;
    this.ammoDisplay.style.color = ratio > 0.3 ? '' : '#e83030';
    this.ammoDisplay.style.textShadow = ratio > 0.3 ? '' : '0 0 20px rgba(232,48,48,0.6)';
  }

  setCombo(val) {
    if (val <= 1) {
      this.comboDisplay.classList.add('hidden');
      return;
    }
    this.comboDisplay.classList.remove('hidden');
    this.comboCount.textContent = val;
    // Re-trigger animation
    this.comboDisplay.style.animation = 'none';
    requestAnimationFrame(() => {
      this.comboDisplay.style.animation = '';
    });
    clearTimeout(this._comboTimer);
    this._comboTimer = setTimeout(() => {
      this.comboDisplay.classList.add('hidden');
    }, 2500);
  }

  setWave(val) {
    this.waveDisplay.textContent = `WAVE ${val}`;
  }

  flashHitMarker() {
    clearTimeout(this._hitTimer);
    this.hitMarker.classList.remove('hidden');
    this.hitMarker.style.animation = 'none';
    requestAnimationFrame(() => {
      this.hitMarker.style.animation = '';
    });
    this._hitTimer = setTimeout(() => this.hitMarker.classList.add('hidden'), 300);
  }

  setCrosshairFiring(active) {
    this.crosshair.classList.toggle('firing', active);
  }

  showReload(durationMs) {
    this.reloadIndicator.classList.remove('hidden');
    this.reloadFill.style.transition = 'none';
    this.reloadFill.style.width = '0%';
    requestAnimationFrame(() => {
      this.reloadFill.style.transition = `width ${durationMs}ms linear`;
      this.reloadFill.style.width = '100%';
    });
  }

  hideReload() {
    this.reloadIndicator.classList.add('hidden');
  }

  addKillFeedEntry(text, type = 'normal') {
    const el = document.createElement('div');
    el.className = `kill-entry ${type}`;
    el.textContent = text;
    this.killFeed.appendChild(el);
    setTimeout(() => el.remove(), 2100);
    // cap feed at 4
    while (this.killFeed.children.length > 4) {
      this.killFeed.removeChild(this.killFeed.firstChild);
    }
  }

  showPowerup(label, durationMs) {
    this.powerupBar.classList.remove('hidden');
    this.powerupLabel.textContent = label;
    this.powerupFill.style.transition = 'none';
    this.powerupFill.style.width = '100%';
    requestAnimationFrame(() => {
      this.powerupFill.style.transition = `width ${durationMs}ms linear`;
      this.powerupFill.style.width = '0%';
    });
    clearTimeout(this._powerupTimer);
    this._powerupTimer = setTimeout(() => {
      this.powerupBar.classList.add('hidden');
    }, durationMs + 100);
  }

  showGameOver(stats) {
    document.getElementById('go-score').textContent = stats.score.toLocaleString();
    document.getElementById('go-birds').textContent = stats.birds;
    document.getElementById('go-combo').textContent = `x${stats.combo}`;
    document.getElementById('go-waves').textContent = stats.waves;
    this.showScreen('gameover');
  }

  flashScreen() {
    const el = document.createElement('div');
    el.className = 'flash-overlay';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 200);
  }
}
