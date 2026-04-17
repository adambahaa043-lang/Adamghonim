// src/effects.js — Particles, Camera Shake, Muzzle Flash

export class EffectsSystem {
  constructor(scene, camera) {
    this.scene  = scene;
    this.camera = camera;
    this.particles = []; // { mesh, vel, life, maxLife }
    this.shakeIntensity = 0;
    this._cameraBasePos = camera.position.clone();

    // Shared geometries
    this._featherGeo  = new THREE.BoxGeometry(0.04, 0.16, 0.01);
    this._smokeGeo    = new THREE.SphereGeometry(0.06, 4, 4);
    this._sparkGeo    = new THREE.BoxGeometry(0.03, 0.03, 0.03);
    this._glowGeo     = new THREE.SphereGeometry(0.35, 8, 8);

    // Muzzle flash (always at camera, briefly)
    this._muzzleLight = new THREE.PointLight(0xffd080, 0, 5);
    scene.add(this._muzzleLight);
  }

  spawnFeathers(position, count = 8) {
    for (let i = 0; i < count; i++) {
      const hue = 0.55 + Math.random() * 0.3;
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(hue, 0.3, 0.7 + Math.random() * 0.3),
        transparent: true, opacity: 1,
      });
      const mesh = new THREE.Mesh(this._featherGeo, mat);
      mesh.position.copy(position);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 3,
        Math.random() * 2 + 1,
        (Math.random() - 0.5) * 3
      );

      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 1, maxLife: 1 + Math.random() * 0.8, rotSpeed: (Math.random() - 0.5) * 4 });
    }
  }

  spawnBloodPuff(position) {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcc2222,
        transparent: true, opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this._smokeGeo, mat);
      mesh.position.copy(position);
      mesh.scale.setScalar(0.3 + Math.random() * 0.4);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.5,
        (Math.random() - 0.5) * 2
      );
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0.6, maxLife: 0.6, scale: true });
    }
  }

  spawnExplosion(position) {
    // Big burst for explosive
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i < 10 ? 0xff6020 : (i < 18 ? 0xffcc40 : 0xaaaaaa),
        transparent: true, opacity: 1,
      });
      const geo = i < 18 ? this._sparkGeo : this._smokeGeo;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);
      const speed = 3 + Math.random() * 6;
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() - 0.3,
        (Math.random() - 0.5) * 2
      ).normalize().multiplyScalar(speed);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel: dir, life: 0.8 + Math.random() * 0.4, maxLife: 1.2, rotSpeed: Math.random() * 5 });
    }

    // Brief glow
    const glow = new THREE.Mesh(this._glowGeo, new THREE.MeshBasicMaterial({
      color: 0xff8030, transparent: true, opacity: 0.8,
    }));
    glow.position.copy(position);
    this.scene.add(glow);
    this.particles.push({ mesh: glow, vel: new THREE.Vector3(), life: 0.3, maxLife: 0.3, scale: true });
  }

  spawnGoldenBurst(position) {
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0c040, transparent: true, opacity: 1,
      });
      const mesh = new THREE.Mesh(this._sparkGeo, mat);
      mesh.position.copy(position);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 2,
        (Math.random() - 0.5) * 2
      ).normalize().multiplyScalar(2 + Math.random() * 4);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel: dir, life: 1.2, maxLife: 1.2, rotSpeed: Math.random() * 6 });
    }
  }

  muzzleFlash(cameraPos, cameraDir) {
    this._muzzleLight.position.copy(cameraPos);
    this._muzzleLight.position.addScaledVector(cameraDir, 1);
    this._muzzleLight.intensity = 3;
    setTimeout(() => { this._muzzleLight.intensity = 0; }, 60);
  }

  shakeCamera(intensity = 0.015) {
    this.shakeIntensity = intensity;
  }

  update(dt) {
    // Update shake
    if (this.shakeIntensity > 0) {
      this.camera.position.x = (Math.random() - 0.5) * this.shakeIntensity * 2;
      this.camera.position.y = (Math.random() - 0.5) * this.shakeIntensity * 2;
      this.shakeIntensity -= dt * 0.12;
      if (this.shakeIntensity < 0) {
        this.shakeIntensity = 0;
        this.camera.position.set(0, 0, 0);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry && p.mesh.material && p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.life / p.maxLife; // 1 → 0

      // Move
      p.vel.y -= dt * 3; // gravity
      p.mesh.position.addScaledVector(p.vel, dt);

      // Rotate
      if (p.rotSpeed) {
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.z += p.rotSpeed * dt * 0.7;
      }

      // Fade out
      if (p.mesh.material.transparent) {
        p.mesh.material.opacity = t * (p.scale ? 1 : 0.9);
      }

      // Scale puff outward
      if (p.scale) {
        const s = 1 + (1 - t) * 2;
        p.mesh.scale.setScalar(s);
      }
    }
  }

  clear() {
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
  }
}
