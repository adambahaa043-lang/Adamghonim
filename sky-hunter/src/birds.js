// src/birds.js — Bird AI, Geometry, Flocking

const BIRD_TYPES = {
  normal:   { color: 0x4a7fa5, scale: 1.0,   speed: 1.0, hp: 1, points: 100, label: '🦅 BIRD DOWN' },
  fast:     { color: 0x60d060, scale: 0.75,  speed: 2.2, hp: 1, points: 200, label: '⚡ FAST KILL' },
  armored:  { color: 0x808090, scale: 1.4,   speed: 0.7, hp: 3, points: 350, label: '🛡 ARMORED DOWN', rare: true },
  golden:   { color: 0xf0c040, scale: 1.1,   speed: 1.5, hp: 1, points: 800, label: '✨ GOLDEN BIRD!', rare: true, golden: true },
};

function buildBirdGeometry(scene, type, pool) {
  const data = BIRD_TYPES[type] || BIRD_TYPES.normal;
  const group = new THREE.Group();

  // Body
  const bodyGeo = new THREE.ConeGeometry(0.08, 0.38, 6);
  bodyGeo.rotateX(Math.PI / 2);
  const bodyMat = new THREE.MeshPhongMaterial({
    color: data.color,
    emissive: data.golden ? 0xf0c040 : 0x000000,
    emissiveIntensity: data.golden ? 0.4 : 0,
    shininess: data.armored ? 80 : 30,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  // Wings (left + right) — will be animated
  const wingGeo = new THREE.BufferGeometry();
  const wingVerts = new Float32Array([
    0, 0, 0,   -0.55, 0.1, 0.05,   -0.15, 0, 0.18,
    0, 0, 0,   -0.15, 0, 0.18,     0, 0, 0.3,
  ]);
  wingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
  wingGeo.computeVertexNormals();
  const wingMat = new THREE.MeshPhongMaterial({
    color: data.color, side: THREE.DoubleSide,
    emissive: data.golden ? 0xffd040 : 0x000000,
    emissiveIntensity: data.golden ? 0.3 : 0,
  });

  const leftWing  = new THREE.Mesh(wingGeo, wingMat);
  const rightWing = new THREE.Mesh(wingGeo, wingMat.clone());
  rightWing.scale.x = -1;

  group.add(leftWing);
  group.add(rightWing);

  group.userData = {
    type,
    data,
    hp: data.hp,
    leftWing, rightWing,
    wingPhase: Math.random() * Math.PI * 2,
    // Movement
    velocity: new THREE.Vector3(),
    target: new THREE.Vector3(),
    age: 0,
    arcOffset: (Math.random() - 0.5) * 2,
    alive: true,
    hitFlash: 0,
  };

  scene.add(group);
  return group;
}

export class BirdSystem {
  constructor(scene) {
    this.scene = scene;
    this.birds = [];       // active bird groups
    this._pool = [];       // dead birds for reuse (TODO: full pooling)
    this.wave = 1;
    this.spawnTimer = 0;
    this.spawnInterval = 2.0; // seconds
    this.maxBirds = 12;
    this._totalSpawned = 0;
  }

  setWave(w) {
    this.wave = w;
    this.spawnInterval = Math.max(0.6, 2.0 - w * 0.15);
    this.maxBirds = Math.min(28, 12 + w * 2);
  }

  update(dt, wind = { x: 0, z: 0 }) {
    this.spawnTimer += dt;
    if (this.spawnTimer >= this.spawnInterval && this.birds.length < this.maxBirds) {
      this.spawnTimer = 0;
      this._spawnBird();
    }

    for (let i = this.birds.length - 1; i >= 0; i--) {
      const bird = this.birds[i];
      this._updateBird(bird, dt, wind);
      if (!bird.userData.alive) {
        this.scene.remove(bird);
        this.birds.splice(i, 1);
      }
    }
  }

  _spawnBird() {
    // Weighted type selection
    const roll = Math.random();
    let type = 'normal';
    if (this.wave >= 3 && roll < 0.04) type = 'golden';
    else if (this.wave >= 2 && roll < 0.12) type = 'armored';
    else if (roll < 0.28) type = 'fast';

    const bird = buildBirdGeometry(this.scene, type);
    const s = BIRD_TYPES[type].scale * (0.9 + Math.random() * 0.2);
    bird.scale.setScalar(s);

    // Spawn position — far out on the horizon sphere
    const angle = Math.random() * Math.PI * 2;
    const radius = 60 + Math.random() * 40;
    const height = 4 + Math.random() * 14;
    bird.position.set(
      Math.cos(angle) * radius,
      height,
      Math.sin(angle) * radius
    );

    // Aim roughly toward center with scatter
    const targetAngle = angle + Math.PI + (Math.random() - 0.5) * 1.2;
    const tRadius = 8 + Math.random() * 20;
    bird.userData.target.set(
      Math.cos(targetAngle) * tRadius,
      height + (Math.random() - 0.5) * 6,
      Math.sin(targetAngle) * tRadius
    );

    const speed = BIRD_TYPES[type].speed * (0.85 + Math.random() * 0.3) * (1 + this.wave * 0.08);
    const dir = bird.userData.target.clone().sub(bird.position).normalize();
    bird.userData.velocity.copy(dir).multiplyScalar(speed);
    bird.userData.alive = true;

    this.birds.push(bird);
    this._totalSpawned++;
  }

  _updateBird(bird, dt, wind) {
    const ud = bird.userData;
    ud.age += dt;

    // Arc motion — sinusoidal vertical drift
    const arcY = Math.sin(ud.age * 1.2 + ud.arcOffset) * 0.3;

    // Flock-like lateral drift
    const lateralDrift = Math.sin(ud.age * 0.7 + ud.wingPhase) * 0.15;

    const vel = ud.velocity.clone();
    vel.y += arcY * dt * 3;
    vel.x += lateralDrift * dt * 2;
    vel.x += wind.x * 0.4 * dt;
    vel.z += wind.z * 0.4 * dt;

    bird.position.addScaledVector(vel, dt);

    // Rotate bird to face direction of travel
    const flatDir = vel.clone();
    flatDir.y = 0;
    if (flatDir.lengthSq() > 0.001) {
      const angle = Math.atan2(flatDir.x, flatDir.z);
      bird.rotation.y = angle;
    }
    bird.rotation.z = -lateralDrift * 0.5;

    // Wing flap animation
    ud.wingPhase += dt * (4 + ud.data.speed * 1.5);
    const flapAngle = Math.sin(ud.wingPhase) * 0.6;
    ud.leftWing.rotation.z  =  flapAngle;
    ud.rightWing.rotation.z = -flapAngle;

    // Hit flash
    if (ud.hitFlash > 0) {
      ud.hitFlash -= dt * 8;
      const intensity = Math.max(0, ud.hitFlash);
      bird.traverse(c => {
        if (c.isMesh && c.material) {
          c.material.emissive && c.material.emissive.setRGB(intensity, 0, 0);
        }
      });
    }

    // Remove if too far or past camera
    if (bird.position.length() > 130) {
      ud.alive = false;
    }
  }

  hitBird(bird, explosive = false) {
    const ud = bird.userData;
    ud.hp -= explosive ? 3 : 1;
    ud.hitFlash = 1.0;

    if (ud.hp <= 0) {
      ud.alive = false;
      return { killed: true, type: ud.type, data: ud.data, position: bird.position.clone() };
    }
    return { killed: false, type: ud.type, data: ud.data, position: bird.position.clone() };
  }

  getBirdsForRaycast() {
    return this.birds;
  }

  clear() {
    for (const b of this.birds) this.scene.remove(b);
    this.birds = [];
  }
}
