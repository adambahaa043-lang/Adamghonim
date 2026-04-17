// src/game.js — Main Game Orchestrator

import { Player }        from './player.js';
import { BirdSystem }    from './birds.js';
import { EffectsSystem } from './effects.js';
import { UI }            from './ui.js';
import { AudioSystem }   from './audio.js';

export class Game {
  constructor(canvas) {
    this.canvas  = canvas;
    this.running = false;
    this.paused  = false;
    this._raf    = null;
    this._lastTime = 0;

    // Wave / progression
    this.wave         = 1;
    this.waveTimer    = 0;
    this.waveDuration = 30; // seconds per wave
    this.timeLimit    = 60; // total game seconds (increases per wave)

    // Weather
    this.wind = { x: 0, z: 0 };
    this._windTimer = 0;

    // Device quality tier
    this.quality = this._detectQuality();

    this._initRenderer();
    this._initScene();
    this._initSystems();
    this._bindShoot();

    window.addEventListener('resize', () => this._onResize());
  }

  // ───────────────────── INIT ─────────────────────

  _detectQuality() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return 'low';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return 'medium';
    const renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL).toLowerCase();
    if (renderer.includes('apple') || renderer.includes('adreno') || renderer.includes('mali')) return 'medium';
    return 'high';
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality === 'high' ? 2 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
  }

  _initScene() {
    this.scene  = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 600);
    this.camera.position.set(0, 2.2, 0);

    // Fog
    this.scene.fog = new THREE.FogExp2(0x7ab8d8, 0.006);

    // Raycaster
    this.raycaster = new THREE.Raycaster();
    this._screenCenter = new THREE.Vector2(0, 0);

    // ── Environment ──
    this._buildSky();
    this._buildTerrain();
    this._buildLighting();
    this._buildClouds();
    this._buildSun();
  }

  _buildSky() {
    // Sky sphere with gradient shader
    const skyGeo = new THREE.SphereGeometry(400, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        topColor:    { value: new THREE.Color(0x0a1a3a) },
        midColor:    { value: new THREE.Color(0x1a6090) },
        bottomColor: { value: new THREE.Color(0x60b0e0) },
        dayTime:     { value: 0.5 },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        varying vec3 vPos;
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        uniform float dayTime;
        void main() {
          float t = clamp((vPos.y + 20.0) / 220.0, 0.0, 1.0);
          vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.4, t));
          col = mix(col, topColor, smoothstep(0.3, 1.0, t));
          // night tint
          float night = 1.0 - clamp(dayTime * 2.0, 0.0, 1.0);
          col = mix(col, vec3(0.02, 0.03, 0.08), night * 0.8);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this._sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this._sky);
    this._skyMat = skyMat;
    this._dayTime = 0.8; // 0=night 1=day
  }

  _buildTerrain() {
    // Ground plane with subtle color
    const groundGeo = new THREE.PlaneGeometry(800, 800, 32, 32);
    // Slight height variation
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, Math.sin(x * 0.03) * 0.8 + Math.cos(z * 0.05) * 0.5);
    }
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x3a6030 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    ground.receiveShadow = this.quality === 'high';
    this.scene.add(ground);

    // Distant mountains (instanced boxes)
    const mGeo = new THREE.ConeGeometry(1, 1, 5);
    const mMat = new THREE.MeshLambertMaterial({ color: 0x2a4025 });
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(mGeo, mMat);
      const angle = (i / 30) * Math.PI * 2;
      const r = 180 + Math.random() * 60;
      const h = 8 + Math.random() * 20;
      m.position.set(Math.cos(angle) * r, -2 + h / 2, Math.sin(angle) * r);
      m.scale.set(12 + Math.random() * 10, h, 12 + Math.random() * 10);
      this.scene.add(m);
    }
  }

  _buildLighting() {
    // Ambient
    this._ambientLight = new THREE.AmbientLight(0x404060, 0.6);
    this.scene.add(this._ambientLight);

    // Directional (sun)
    this._sunLight = new THREE.DirectionalLight(0xfff0d0, 1.2);
    this._sunLight.position.set(80, 100, 60);
    if (this.quality === 'high') {
      this._sunLight.castShadow = true;
      this._sunLight.shadow.mapSize.set(1024, 1024);
      this._sunLight.shadow.camera.near = 10;
      this._sunLight.shadow.camera.far = 250;
      this._sunLight.shadow.camera.left = -100;
      this._sunLight.shadow.camera.right = 100;
    }
    this.scene.add(this._sunLight);

    // Hemisphere
    this._hemiLight = new THREE.HemisphereLight(0x7ab8e8, 0x445522, 0.5);
    this.scene.add(this._hemiLight);
  }

  _buildClouds() {
    this._clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
    });

    for (let i = 0; i < (this.quality === 'low' ? 20 : 40); i++) {
      const g = new THREE.Group();
      const numPuffs = 3 + Math.floor(Math.random() * 4);
      for (let j = 0; j < numPuffs; j++) {
        const geo = new THREE.SphereGeometry(2 + Math.random() * 3, this.quality === 'low' ? 4 : 7, 4);
        const puff = new THREE.Mesh(geo, cloudMat);
        puff.position.set(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 6
        );
        g.add(puff);
      }
      const angle = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 120;
      g.position.set(
        Math.cos(angle) * r,
        18 + Math.random() * 18,
        Math.sin(angle) * r
      );
      g.userData.speed = 0.5 + Math.random() * 1.2;
      g.userData.angle = angle;
      g.userData.radius = r;
      this.scene.add(g);
      this._clouds.push(g);
    }
  }

  _buildSun() {
    const sunGeo = new THREE.SphereGeometry(4, 12, 8);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xffffc0 });
    this._sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this._sunMesh.position.set(80, 60, -120);
    this.scene.add(this._sunMesh);

    // Sun glow (sprite-like billboard plane)
    const glowGeo = new THREE.PlaneGeometry(28, 28);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffee80,
      transparent: true, opacity: 0.18,
      depthWrite: false,
    });
    this._sunGlow = new THREE.Mesh(glowGeo, glowMat);
    this._sunGlow.position.copy(this._sunMesh.position);
    this.scene.add(this._sunGlow);
  }

  _initSystems() {
    this.ui      = new UI();
    this.audio   = new AudioSystem();
    this.player  = new Player(this.camera, this.canvas);
    this.birds   = new BirdSystem(this.scene);
    this.effects = new EffectsSystem(this.scene, this.camera);

    // Power-up drops
    this._powerupDrops = [];
  }

  _bindShoot() {
    const shoot = (e) => {
      e && e.preventDefault();
      if (!this.running) return;
      this.audio.resume();
      this._attemptShoot();
    };
    this.canvas.addEventListener('mousedown', shoot);
    this.canvas.addEventListener('touchstart', shoot, { passive: false });
  }

  // ───────────────────── GAME LIFECYCLE ─────────────────────

  start() {
    this.ui.flashScreen();
    this.ui.showScreen('hud');
    this.audio.resume();
    this.audio.startWind();
    this._resetState();
    this.running = true;
    this._lastTime = performance.now();
    this._loop();
  }

  _resetState() {
    this.wave = 1;
    this.waveTimer = 0;
    this.timeLimit = 60;
    this._gameTime = 0;
    this.wind = { x: 0, z: 0 };

    this.birds.clear();
    this.birds.setWave(1);
    this.effects.clear();

    // Re-create player to reset stats
    this.player = new Player(this.camera, this.canvas);
    this._bindShootAfterReset();

    this.ui.setScore(0);
    this.ui.setAmmo(this.player.ammo, this.player.maxAmmo);
    this.ui.setCombo(1);
    this.ui.setWave(1);
    this.ui.hideReload();
  }

  _bindShootAfterReset() {
    // Player rebinding handled via canvas events in Player; no extra needed
  }

  restart() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    this.start();
  }

  _endGame() {
    this.running = false;
    this.audio.stopWind();
    this.birds.clear();
    this.effects.clear();
    cancelAnimationFrame(this._raf);

    const stats = this.player.getStats();
    stats.waves = this.wave;
    this.ui.showGameOver(stats);
  }

  // ───────────────────── MAIN LOOP ─────────────────────

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop());
    const now = performance.now();
    let rawDt = (now - this._lastTime) / 1000;
    this._lastTime = now;

    // Clamp dt
    rawDt = Math.min(rawDt, 0.05);

    const dt = this.player.slowMotion ? rawDt * 0.3 : rawDt;

    this._update(dt, rawDt);
    this._render();
  }

  _update(dt, rawDt) {
    if (!this.running) return;

    this._gameTime += rawDt;

    // Wave advancement
    this.waveTimer += rawDt;
    if (this.waveTimer >= this.waveDuration) {
      this.waveTimer = 0;
      this.wave++;
      this.birds.setWave(this.wave);
      this.ui.setWave(this.wave);
      this._spawnPowerupDrop();
      this._shiftDayNight();
    }

    // Wind shift
    this._windTimer += rawDt;
    if (this._windTimer > 8) {
      this._windTimer = 0;
      this.wind.x = (Math.random() - 0.5) * 0.6;
      this.wind.z = (Math.random() - 0.5) * 0.6;
    }

    this.player.update(dt);
    this.birds.update(dt, this.wind);
    this.effects.update(dt);
    this._updateClouds(dt);
    this._updatePowerupDrops(dt);
    this._updateSkyTime(rawDt);
    this._sunGlow.lookAt(this.camera.position);
  }

  _updateClouds(dt) {
    for (const c of this._clouds) {
      c.userData.angle += dt * c.userData.speed * 0.003;
      c.position.x = Math.cos(c.userData.angle) * c.userData.radius;
      c.position.z = Math.sin(c.userData.angle) * c.userData.radius;
      // drift with wind
      c.position.x += this.wind.x * dt * 4;
      c.position.z += this.wind.z * dt * 4;
    }
  }

  _updateSkyTime(dt) {
    // Slowly cycle time for atmosphere
    const speed = 0.004;
    this._dayTime = Math.max(0.1, Math.min(1, this._dayTime - dt * speed * Math.sin(this._gameTime * 0.02)));
    this._skyMat.uniforms.dayTime.value = this._dayTime;
    this._ambientLight.intensity = 0.3 + this._dayTime * 0.5;
    this._sunLight.intensity     = 0.5 + this._dayTime * 0.9;
    const sunColor = new THREE.Color().lerpColors(
      new THREE.Color(0xff6020), new THREE.Color(0xfff0d0), this._dayTime
    );
    this._sunLight.color.copy(sunColor);
  }

  _shiftDayNight() {
    this._dayTime = Math.random() > 0.5 ? 0.2 + Math.random() * 0.3 : 0.6 + Math.random() * 0.4;
  }

  // ───────────────────── SHOOTING ─────────────────────

  _attemptShoot() {
    const success = this.player.tryShoot(() => {
      // Reload complete callback
      this.ui.hideReload();
      this.ui.setAmmo(this.player.maxAmmo, this.player.maxAmmo);
      this.audio.playReload();
    });

    if (this.player.reloading && !success) {
      this.ui.showReload(this.player.reloadTime);
      return;
    }

    if (!success) return;

    this.audio.resume();
    this.audio.playShot(this.player.explosive);
    this.ui.setAmmo(this.player.ammo, this.player.maxAmmo);
    this.ui.setCrosshairFiring(true);
    setTimeout(() => this.ui.setCrosshairFiring(false), 100);

    // Muzzle flash
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    this.effects.muzzleFlash(this.camera.position, dir);

    // Raycast
    this.raycaster.setFromCamera(this._screenCenter, this.camera);

    let hitSomething = false;

    // Multi-shot: additional rays with spread
    const rays = [this.raycaster.ray];
    if (this.player.multiShot) {
      for (let i = 0; i < 2; i++) {
        const spreadDir = dir.clone()
          .add(new THREE.Vector3(
            (Math.random() - 0.5) * 0.15,
            (Math.random() - 0.5) * 0.15,
            (Math.random() - 0.5) * 0.15
          )).normalize();
        rays.push({ origin: this.camera.position.clone(), direction: spreadDir });
      }
    }

    const birdMeshes = [];
    const birdMap = new Map();
    for (const bird of this.birds.getBirdsForRaycast()) {
      bird.traverse(child => {
        if (child.isMesh) {
          birdMeshes.push(child);
          birdMap.set(child.uuid, bird);
        }
      });
    }

    const hitBirds = new Set();

    for (const ray of rays) {
      if (ray !== this.raycaster.ray) {
        this.raycaster.set(ray.origin, ray.direction);
      }
      const hits = this.raycaster.intersectObjects(birdMeshes);
      if (hits.length > 0) {
        const hitChild = hits[0].object;
        const bird = birdMap.get(hitChild.uuid);
        if (bird && bird.userData.alive && !hitBirds.has(bird)) {
          hitBirds.add(bird);
        }
      }
    }

    for (const bird of hitBirds) {
      const result = this.birds.hitBird(bird, this.player.explosive);
      hitSomething = true;

      this.audio.playHit(result.type === 'golden');
      this.ui.flashHitMarker();
      this.effects.shakeCamera(0.012);

      if (this.player.explosive) {
        this.effects.spawnExplosion(result.position);
        // Splash damage to nearby birds
        for (const nearBird of this.birds.getBirdsForRaycast()) {
          if (nearBird !== bird && nearBird.userData.alive) {
            if (nearBird.position.distanceTo(result.position) < 6) {
              this.birds.hitBird(nearBird, true);
            }
          }
        }
      } else if (result.type === 'golden') {
        this.effects.spawnGoldenBurst(result.position);
      } else {
        this.effects.spawnFeathers(result.position, 8 + Math.floor(result.data.scale * 4));
        this.effects.spawnBloodPuff(result.position);
      }

      if (result.killed) {
        const combo = this.player.incrementCombo();
        const pts   = this.player.addScore(result.data.points);
        this.player.birdsDown++;

        this.ui.setScore(this.player.score);
        this.ui.setCombo(combo);

        let feedType = 'normal';
        if (result.type === 'golden')  feedType = 'golden';
        else if (result.data.rare)     feedType = 'rare';

        this.ui.addKillFeedEntry(
          `${result.data.label}  +${pts.toLocaleString()}`,
          feedType
        );

        if (combo >= 2) this.audio.playCombo(combo);
      }
    }

    if (!hitSomething) {
      this.player.breakCombo();
      this.ui.setCombo(1);
    }
  }

  // ───────────────────── POWER-UP DROPS ─────────────────────

  _spawnPowerupDrop() {
    const types = ['slow', 'multi', 'explosive'];
    const labels = { slow: '⏱ SLOW MOTION', multi: '💥 MULTI-SHOT', explosive: '🔥 EXPLOSIVE' };
    const colors = { slow: 0x30b8f0, multi: 0xc050ff, explosive: 0xff6020 };
    const type = types[Math.floor(Math.random() * types.length)];

    const geo  = new THREE.OctahedronGeometry(0.5);
    const mat  = new THREE.MeshPhongMaterial({
      color: colors[type], emissive: colors[type], emissiveIntensity: 0.6,
      transparent: true, opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);

    // Spawn in a visible spot ahead of camera
    const angle = this.player.yaw + (Math.random() - 0.5) * 0.6;
    mesh.position.set(
      Math.sin(angle) * (15 + Math.random() * 10),
      3 + Math.random() * 5,
      Math.cos(angle) * (15 + Math.random() * 10)
    );

    // Orbit light
    const light = new THREE.PointLight(colors[type], 1.5, 8);
    light.position.copy(mesh.position);
    this.scene.add(light);
    this.scene.add(mesh);

    this._powerupDrops.push({ mesh, light, type, label: labels[type], life: 12 });
  }

  _updatePowerupDrops(dt) {
    for (let i = this._powerupDrops.length - 1; i >= 0; i--) {
      const p = this._powerupDrops[i];
      p.life -= dt;
      p.mesh.rotation.y += dt * 2;
      p.mesh.rotation.x += dt * 1.3;
      p.mesh.position.y += Math.sin(Date.now() * 0.002) * dt * 0.8;

      // Check pickup
      const d = p.mesh.position.distanceTo(this.camera.position);
      if (d < 3) {
        // Collected
        this.player.activatePowerup(p.type, 8000);
        this.audio.playPowerup();
        this.ui.showPowerup(p.label, 8000);
        this.effects.spawnExplosion(p.mesh.position);
        this.scene.remove(p.mesh);
        this.scene.remove(p.light);
        this._powerupDrops.splice(i, 1);
        continue;
      }

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.scene.remove(p.light);
        this._powerupDrops.splice(i, 1);
      }
    }
  }

  // ───────────────────── RENDER ─────────────────────

  _render() {
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
