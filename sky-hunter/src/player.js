// src/player.js — Player / Camera Controller

export class Player {
  constructor(camera, canvas) {
    this.camera  = camera;
    this.canvas  = canvas;
    this.yaw     = 0;
    this.pitch   = 0;
    this.maxPitch = Math.PI / 3;

    // Ammo
    this.maxAmmo  = 8;
    this.ammo     = this.maxAmmo;
    this.reloading = false;
    this.reloadTime = 1800; // ms

    // Shooting state
    this.canShoot   = true;
    this.shootCooldown = 150; // ms

    // Combo
    this.combo      = 1;
    this.maxCombo   = 1;
    this.comboTimer = null;
    this.comboWindow = 2200; // ms to keep combo alive

    // Score
    this.score = 0;
    this.birdsDown = 0;

    // Power-ups
    this.slowMotion   = false;
    this.multiShot    = false;
    this.explosive    = false;

    // Input tracking
    this._mouse   = { x: 0, y: 0, dx: 0, dy: 0 };
    this._touch   = null;
    this._pointerLocked = false;

    this._bindEvents();
  }

  _bindEvents() {
    const c = this.canvas;

    // Pointer lock (desktop)
    c.addEventListener('click', () => {
      if (!this._pointerLocked && !document.getElementById('hud').classList.contains('hidden')) {
        c.requestPointerLock && c.requestPointerLock();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this._pointerLocked = !!document.pointerLockElement;
    });
    document.addEventListener('mousemove', e => {
      if (this._pointerLocked) {
        this._mouse.dx = e.movementX;
        this._mouse.dy = e.movementY;
      }
    });

    // Touch (mobile)
    c.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.touches[0];
      this._touch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }, { passive: false });
    c.addEventListener('touchmove', e => {
      e.preventDefault();
      for (let t of e.touches) {
        if (this._touch && t.identifier === this._touch.id) {
          this._mouse.dx = (t.clientX - this._touch.x) * 2;
          this._mouse.dy = (t.clientY - this._touch.y) * 2;
          this._touch.x = t.clientX;
          this._touch.y = t.clientY;
        }
      }
    }, { passive: false });
    c.addEventListener('touchend', e => {
      e.preventDefault();
      this._touch = null;
    }, { passive: false });
  }

  update(dt) {
    const sens = this.slowMotion ? 0.0008 : 0.0016;
    this.yaw   -= this._mouse.dx * sens;
    this.pitch  -= this._mouse.dy * sens;
    this.pitch   = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.pitch));
    this._mouse.dx = 0;
    this._mouse.dy = 0;

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  tryShoot(onShoot) {
    if (!this.canShoot || this.reloading) return false;
    if (this.ammo <= 0) { this.startReload(onShoot); return false; }

    this.ammo--;
    this.canShoot = false;
    setTimeout(() => this.canShoot = true, this.shootCooldown);

    if (this.ammo <= 0) {
      setTimeout(() => this.startReload(onShoot), 200);
    }

    return true;
  }

  startReload(cb) {
    if (this.reloading) return;
    this.reloading = true;
    setTimeout(() => {
      this.ammo = this.maxAmmo;
      this.reloading = false;
      cb && cb();
    }, this.reloadTime);
  }

  addScore(pts) {
    const earned = pts * this.combo;
    this.score += earned;
    return earned;
  }

  incrementCombo() {
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    clearTimeout(this.comboTimer);
    this.comboTimer = setTimeout(() => { this.combo = 1; }, this.comboWindow);
    return this.combo;
  }

  breakCombo() {
    this.combo = 1;
    clearTimeout(this.comboTimer);
  }

  activatePowerup(type, duration) {
    if (type === 'slow')      { this.slowMotion = true;  setTimeout(() => this.slowMotion = false, duration); }
    if (type === 'multi')     { this.multiShot = true;   setTimeout(() => this.multiShot = false, duration); }
    if (type === 'explosive') { this.explosive = true;   setTimeout(() => this.explosive = false, duration); }
  }

  getStats() {
    return {
      score: this.score,
      birds: this.birdsDown,
      combo: this.maxCombo,
    };
  }
}
