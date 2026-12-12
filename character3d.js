/*!
 * character3d.js — Rigged 3D Human Character for City Drive (Three.js)
 * ---------------------------------------------------------------
 * * Real skeleton + skinning (19 bones, SkinnedMesh, no external assets)
 * * Animation clips: idle / walk / run / jump / sit
 * * Smooth speed based blending (idle <-> walk <-> run)
 * * Enter / exit vehicle
 * * Mobile friendly: ~2.5k verts, 1 material, Lambert shading
 *
 * Works as a classic script (no ES module => safe on file:// in Android WebView).
 * Needs a global THREE (three.js r140+) or pass { THREE } explicitly.
 *
 *   const ch = createCharacter3D({ THREE: THREE, scene: scene });
 *   // each frame:
 *   ch.setSpeed(currentSpeedInMetersPerSecond);
 *   ch.update(dt);
 */
(function (global) {
  'use strict';

  var PALETTE = {
    skin: 0x0, shirt: 0x0, pants: 0x0, shoe: 0x0, hair: 0x0
  };
  PALETTE.skin = 0xd8a07b;
  PALETTE.shirt = 0x2f6fb3;
  PALETTE.pants = 0x2c3542;
  PALETTE.shoe = 0x16181c;
  PALETTE.hair = 0x201a16;

  /* name, parent, local x, y, z (bind pose, character faces +Z, 1.78 m tall) */
  var SKELETON = [
    ['hips', null, 0, 0.95, 0],
    ['spine', 'hips', 0, 0.16, 0],
    ['chest', 'spine', 0, 0.20, 0],
    ['neck', 'chest', 0, 0.15, 0],
    ['head', 'neck', 0, 0.09, 0],
    ['shoulderL', 'chest', 0.08, 0.11, 0],
    ['upperArmL', 'shoulderL', 0.14, -0.02, 0],
    ['lowerArmL', 'upperArmL', 0.02, -0.26, 0],
    ['handL', 'lowerArmL', 0.01, -0.24, 0],
    ['shoulderR', 'chest', -0.08, 0.11, 0],
    ['upperArmR', 'shoulderR', -0.14, -0.02, 0],
    ['lowerArmR', 'upperArmR', -0.02, -0.26, 0],
    ['handR', 'lowerArmR', -0.01, -0.24, 0],
    ['thighL', 'hips', 0.10, -0.03, 0],
    ['shinL', 'thighL', 0.01, -0.40, 0],
    ['footL', 'shinL', 0, -0.40, 0.02],
    ['thighR', 'hips', -0.10, -0.03, 0],
    ['shinR', 'thighR', -0.01, -0.40, 0],
    ['footR', 'shinR', 0, -0.40, 0.02]
  ];

  var WALK_SPEED = 1.4;   // m/s where walk animation is 1:1
  var RUN_SPEED = 5.0;    // m/s where run animation is 1:1

  /* ---------------------------------------------------------------- rig --- */

  function buildBones(THREE) {
    var bones = [], byName = {}, heads = {};
    for (var i = 0; i < SKELETON.length; i++) {
      var s = SKELETON[i];
      var b = new THREE.Bone();
      b.name = s[0];
      b.position.set(s[2], s[3], s[4]);
      bones.push(b);
      byName[s[0]] = b;
      var ph = s[1] ? heads[s[1]] : new THREE.Vector3(0, 0, 0);
      heads[s[0]] = new THREE.Vector3(
        ph.x + s[2], ph.y + s[3], ph.z + s[4]
      );
      if (s[1]) byName[s[1]].add(b);
    }
    return { bones: bones, byName: byName, heads: heads };
  }

  function partsFor(THREE, heads, palette) {
    var COLORS = palette || PALETTE;
    var P = [];
    function add(geo, bone, parent, color, blend, weights) {
      P.push({
        geo: geo, bone: bone, parent: parent,
        color: color, blend: blend || 0, weights: weights || null
      });
    }
    function box(w, h, d, x, y, z) {
      return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    }
    function ball(r, x, y, z, sx, sy, sz, seg) {
      var g = new THREE.SphereGeometry(r, seg || 8, Math.max(4, (seg || 8) - 2));
      g.scale(sx || 1, sy || 1, sz || 1);
      return g.translate(x, y, z);
    }
    /* low segment counts: mobile friendly, still smooth at game distance */
    function capsule(r, len, x, y, z) {
      return new THREE.CapsuleGeometry(r, len, 2, 7).translate(x, y, z);
    }

    /* torso */
    add(box(0.36, 0.36, 0.23, 0, 1.27, 0), 'chest', 'spine', COLORS.shirt, 0.09);
    add(box(0.31, 0.18, 0.21, 0, 1.10, 0), 'spine', 'hips', COLORS.shirt, 0.07);
    add(box(0.34, 0.20, 0.22, 0, 0.99, 0), 'hips', null, COLORS.pants, 0);

    /* neck + head */
    add(new THREE.CylinderGeometry(0.055, 0.062, 0.12, 8).translate(0, 1.50, 0),
      'neck', 'chest', COLORS.skin, 0.05);
    add(ball(0.115, 0, 1.66, 0, 0.92, 1.06, 1.0, 12), 'head', 'neck', COLORS.skin, 0.05);
    var hair = new THREE.SphereGeometry(0.121, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.42);
    hair.scale(0.96, 1.05, 1.03).translate(0, 1.664, -0.006);
    add(hair, 'head', 'neck', COLORS.hair, 0.04);

    /* limbs */
    [1, -1].forEach(function (sx) {
      var s = sx > 0 ? 'L' : 'R';
      add(capsule(0.055, 0.19, 0.23 * sx, 1.27, 0),
        'upperArm' + s, 'shoulder' + s, COLORS.skin, 0.08);
      add(capsule(0.048, 0.20, 0.245 * sx, 1.02, 0),
        'lowerArm' + s, 'upperArm' + s, COLORS.skin, 0.06);
      add(box(0.075, 0.11, 0.055, 0.25 * sx, 0.855, 0.005),
        'hand' + s, 'lowerArm' + s, COLORS.skin, 0.03);

      add(capsule(0.082, 0.26, 0.105 * sx, 0.72, 0),
        'thigh' + s, 'hips', COLORS.pants, 0.10);
      add(capsule(0.062, 0.28, 0.11 * sx, 0.32, 0),
        'shin' + s, 'thigh' + s, COLORS.pants, 0.08);
      add(box(0.10, 0.075, 0.24, 0.11 * sx, 0.10, 0.055),
        'foot' + s, 'shin' + s, COLORS.shoe, 0.03);

      /* joint spheres: 50/50 skin so joints bend without seams */
      var w = {};
      w['upperArm' + s] = 0.5; w['shoulder' + s] = 0.5;
      add(ball(0.062, 0.22 * sx, 1.40, 0), 'upperArm' + s, null, COLORS.skin, 0, w);
      w = {}; w['lowerArm' + s] = 0.5; w['upperArm' + s] = 0.5;
      add(ball(0.05, 0.24 * sx, 1.14, 0), 'lowerArm' + s, null, COLORS.skin, 0, w);
      w = {}; w['thigh' + s] = 0.5; w['hips'] = 0.5;
      add(ball(0.085, 0.10 * sx, 0.92, 0), 'thigh' + s, null, COLORS.pants, 0, w);
      w = {}; w['shin' + s] = 0.5; w['thigh' + s] = 0.5;
      add(ball(0.065, 0.11 * sx, 0.52, 0), 'shin' + s, null, COLORS.pants, 0, w);
      w = {}; w['foot' + s] = 0.5; w['shin' + s] = 0.5;
      add(ball(0.05, 0.11 * sx, 0.12, 0.02), 'foot' + s, null, COLORS.shoe, 0, w);
    });
    return P;
  }

  function buildGeometry(THREE, parts, index, heads) {
    var pos = [], nrm = [], col = [], skinI = [], skinW = [];
    var c = new THREE.Color();
    parts.forEach(function (p) {
      var g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      /* kept in mesh space on purpose: boneInverse moves it into bone space */
      var head = heads[p.bone];
      var pa = g.attributes.position.array;
      var na = g.attributes.normal.array;
      c.setHex(p.color);
      var bi = index[p.bone];
      var pi = p.parent ? index[p.parent] : -1;
      for (var i = 0; i < pa.length; i += 3) {
        var y = pa[i + 1];                 // mesh space, used for the position
        var fromJoint = y - head.y;        // distance to this bone's head
        pos.push(pa[i], y, pa[i + 2]);
        nrm.push(na[i], na[i + 1], na[i + 2]);
        col.push(c.r, c.g, c.b);
        var idx = [0, 0, 0, 0], wt = [0, 0, 0, 0], k = 0;
        if (p.weights) {
          for (var n in p.weights) {
            if (!Object.prototype.hasOwnProperty.call(p.weights, n)) continue;
            idx[k] = index[n]; wt[k] = p.weights[n]; k++;
          }
        } else {
          var wp = 0;
          if (pi >= 0 && p.blend > 0) {
            wp = 0.5 * Math.max(0, 1 - Math.abs(fromJoint) / p.blend);
          }
          if (pi >= 0 && wp > 0) {
            idx[0] = bi; wt[0] = 1 - wp;
            idx[1] = pi; wt[1] = wp;
          } else {
            idx[0] = bi; wt[0] = 1;
          }
        }
        skinI.push(idx[0], idx[1], idx[2], idx[3]);
        skinW.push(wt[0], wt[1], wt[2], wt[3]);
      }
      g.dispose();
    });

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    geo.computeBoundingSphere();
    return geo;
  }

  /* ----------------------------------------------------------- animation --- */

  function makeClips(THREE) {
    var clips = {};

    function q(bone, frames) {
      var times = [], values = [];
      var e = new THREE.Euler(0, 0, 0), qq = new THREE.Quaternion();
      frames.forEach(function (f) {
        times.push(f[0]);
        e.set(f[1] || 0, f[2] || 0, f[3] || 0);
        qq.setFromEuler(e);
        values.push(qq.x, qq.y, qq.z, qq.w);
      });
      return new THREE.QuaternionKeyframeTrack(bone + '.quaternion', times, values);
    }
    function py(bone, frames, baseY) {
      var times = [], values = [];
      frames.forEach(function (f) {
        times.push(f[0]);
        values.push(0, baseY + (f[1] || 0), 0);
      });
      return new THREE.VectorKeyframeTrack(bone + '.position', times, values);
    }

    var hipsY = 0.95;

    /* idle — breathing, tiny sway (3.2 s) */
    clips.idle = new THREE.AnimationClip('idle', 3.2, [
      q('spine', [[0, 0, 0, 0], [1.6, 0.035, 0.01, 0], [3.2, 0, 0, 0]]),
      q('chest', [[0, 0.01, 0, 0], [1.6, 0.045, 0.015, 0], [3.2, 0.01, 0, 0]]),
      q('head', [[0, 0, 0, 0], [1.6, -0.02, -0.05, 0], [3.2, 0, 0, 0]]),
      q('upperArmL', [[0, 0, 0, 0.06], [1.6, 0.03, 0, 0.09], [3.2, 0, 0, 0.06]]),
      q('upperArmR', [[0, 0, 0, -0.06], [1.6, 0.03, 0, -0.09], [3.2, 0, 0, -0.06]]),
      q('lowerArmL', [[0, 0.12, 0, 0.05], [3.2, 0.12, 0, 0.05]]),
      q('lowerArmR', [[0, 0.12, 0, -0.05], [3.2, 0.12, 0, -0.05]]),
      py('hips', [[0, 0], [1.6, 0.008], [3.2, 0]], hipsY)
    ]);

    /* walk — 1 step cycle 0.96 s */
    clips.walk = new THREE.AnimationClip('walk', 0.96, [
      q('thighL', [[0, -0.45, 0, 0], [0.24, 0, 0, 0], [0.48, 0.42, 0, 0], [0.72, 0, 0, 0], [0.96, -0.45, 0, 0]]),
      q('shinL', [[0, 0.12, 0, 0], [0.24, 0.05, 0, 0], [0.48, 0.30, 0, 0], [0.72, 0.85, 0, 0], [0.96, 0.12, 0, 0]]),
      q('footL', [[0, -0.10, 0, 0], [0.48, 0.15, 0, 0], [0.72, 0.30, 0, 0], [0.96, -0.10, 0, 0]]),
      q('thighR', [[0, 0.42, 0, 0], [0.24, 0, 0, 0], [0.48, -0.45, 0, 0], [0.72, 0, 0, 0], [0.96, 0.42, 0, 0]]),
      q('shinR', [[0, 0.30, 0, 0], [0.24, 0.85, 0, 0], [0.48, 0.12, 0, 0], [0.72, 0.05, 0, 0], [0.96, 0.30, 0, 0]]),
      q('footR', [[0, 0.15, 0, 0], [0.48, -0.10, 0, 0], [0.72, 0.10, 0, 0], [0.96, 0.15, 0, 0]]),
      q('upperArmL', [[0, 0.38, 0, 0.07], [0.48, -0.34, 0, 0.07], [0.96, 0.38, 0, 0.07]]),
      q('upperArmR', [[0, -0.34, 0, -0.07], [0.48, 0.38, 0, -0.07], [0.96, -0.34, 0, -0.07]]),
      q('lowerArmL', [[0, 0.30, 0, 0], [0.48, 0.22, 0, 0], [0.96, 0.30, 0, 0]]),
      q('lowerArmR', [[0, 0.22, 0, 0], [0.48, 0.30, 0, 0], [0.96, 0.22, 0, 0]]),
      q('chest', [[0, 0.03, 0.05, 0], [0.48, 0.03, -0.05, 0], [0.96, 0.03, 0.05, 0]]),
      py('hips', [[0, 0], [0.24, 0.02], [0.48, 0], [0.72, 0.02], [0.96, 0]], hipsY)
    ]);

    /* run — 0.6 s cycle, leaning forward, bigger stride */
    clips.run = new THREE.AnimationClip('run', 0.6, [
      q('thighL', [[0, -0.85, 0, 0], [0.15, -0.2, 0, 0], [0.3, 0.55, 0, 0], [0.45, 0.05, 0, 0], [0.6, -0.85, 0, 0]]),
      q('shinL', [[0, 0.55, 0, 0], [0.15, 0.15, 0, 0], [0.3, 0.45, 0, 0], [0.45, 1.35, 0, 0], [0.6, 0.55, 0, 0]]),
      q('footL', [[0, -0.15, 0, 0], [0.3, 0.25, 0, 0], [0.45, 0.45, 0, 0], [0.6, -0.15, 0, 0]]),
      q('thighR', [[0, 0.55, 0, 0], [0.15, 0.05, 0, 0], [0.3, -0.85, 0, 0], [0.45, -0.2, 0, 0], [0.6, 0.55, 0, 0]]),
      q('shinR', [[0, 0.45, 0, 0], [0.15, 1.35, 0, 0], [0.3, 0.55, 0, 0], [0.45, 0.15, 0, 0], [0.6, 0.45, 0, 0]]),
      q('footR', [[0, 0.25, 0, 0], [0.3, -0.15, 0, 0], [0.45, 0.10, 0, 0], [0.6, 0.25, 0, 0]]),
      q('upperArmL', [[0, 0.95, 0, 0.10], [0.3, -0.9, 0, 0.10], [0.6, 0.95, 0, 0.10]]),
      q('upperArmR', [[0, -0.9, 0, -0.10], [0.3, 0.95, 0, -0.10], [0.6, -0.9, 0, -0.10]]),
      q('lowerArmL', [[0, 1.15, 0, 0], [0.3, 0.85, 0, 0], [0.6, 1.15, 0, 0]]),
      q('lowerArmR', [[0, 0.85, 0, 0], [0.3, 1.15, 0, 0], [0.6, 0.85, 0, 0]]),
      q('chest', [[0, 0.35, 0.10, 0], [0.3, 0.35, -0.10, 0], [0.6, 0.35, 0.10, 0]]),
      q('head', [[0, -0.18, 0, 0], [0.6, -0.18, 0, 0]]),
      py('hips', [[0, 0], [0.15, 0.045], [0.3, 0], [0.45, 0.045], [0.6, 0]], hipsY)
    ]);

    /* jump — crouch, launch, tuck, land (0.8 s, plays once) */
    clips.jump = new THREE.AnimationClip('jump', 0.8, [
      q('thighL', [[0, -0.1, 0, 0], [0.14, -0.6, 0, 0], [0.32, -0.15, 0, 0], [0.55, -0.55, 0, 0], [0.8, -0.1, 0, 0]]),
      q('thighR', [[0, -0.1, 0, 0], [0.14, -0.55, 0, 0], [0.32, -0.05, 0, 0], [0.55, -0.45, 0, 0], [0.8, -0.1, 0, 0]]),
      q('shinL', [[0, 0.15, 0, 0], [0.14, 1.05, 0, 0], [0.32, 0.12, 0, 0], [0.55, 0.95, 0, 0], [0.8, 0.15, 0, 0]]),
      q('shinR', [[0, 0.15, 0, 0], [0.14, 1.0, 0, 0], [0.32, 0.10, 0, 0], [0.55, 0.85, 0, 0], [0.8, 0.15, 0, 0]]),
      q('upperArmL', [[0, 0, 0, 0.08], [0.14, 0.65, 0, 0.08], [0.32, -1.75, 0, 0.25], [0.55, -1.1, 0, 0.2], [0.8, 0, 0, 0.08]]),
      q('upperArmR', [[0, 0, 0, -0.08], [0.14, 0.65, 0, -0.08], [0.32, -1.75, 0, -0.25], [0.55, -1.1, 0, -0.2], [0.8, 0, 0, -0.08]]),
      q('lowerArmL', [[0, 0.15, 0, 0], [0.32, 0.35, 0, 0], [0.8, 0.15, 0, 0]]),
      q('lowerArmR', [[0, 0.15, 0, 0], [0.32, 0.35, 0, 0], [0.8, 0.15, 0, 0]]),
      q('chest', [[0, 0, 0, 0], [0.14, 0.3, 0, 0], [0.32, -0.12, 0, 0], [0.55, 0.2, 0, 0], [0.8, 0, 0, 0]]),
      py('hips', [[0, 0], [0.14, -0.12], [0.32, 0.05], [0.55, -0.06], [0.8, 0]], hipsY)
    ]);

    /* sit — driver pose (used inside the car) */
    clips.sit = new THREE.AnimationClip('sit', 2.0, [
      q('thighL', [[0, -1.5, 0, 0.06], [1.0, -1.52, 0, 0.06], [2.0, -1.5, 0, 0.06]]),
      q('thighR', [[0, -1.5, 0, -0.06], [1.0, -1.52, 0, -0.06], [2.0, -1.5, 0, -0.06]]),
      q('shinL', [[0, 1.45, 0, 0], [2.0, 1.45, 0, 0]]),
      q('shinR', [[0, 1.45, 0, 0], [2.0, 1.45, 0, 0]]),
      q('footL', [[0, 0.05, 0, 0], [2.0, 0.05, 0, 0]]),
      q('footR', [[0, 0.05, 0, 0], [2.0, 0.05, 0, 0]]),
      q('chest', [[0, 0.07, 0, 0], [1.0, 0.1, 0, 0], [2.0, 0.07, 0, 0]]),
      q('upperArmL', [[0, -1.05, 0, 0.18], [2.0, -1.05, 0, 0.18]]),
      q('upperArmR', [[0, -1.05, 0, -0.18], [2.0, -1.05, 0, -0.18]]),
      q('lowerArmL', [[0, -0.35, 0, 0], [2.0, -0.35, 0, 0]]),
      q('lowerArmR', [[0, -0.35, 0, 0], [2.0, -0.35, 0, 0]]),
      py('hips', [[0, -0.04], [2.0, -0.04]], hipsY)
    ]);

    return clips;
  }

  /* ---------------------------------------------------------- character --- */

  function Character3D(opts) {
    opts = opts || {};
    var THREE = opts.THREE || global.THREE;
    if (!THREE) throw new Error('character3d: THREE not found (load three.js first or pass { THREE }).');
    if (!THREE.SkinnedMesh) throw new Error('character3d: three.js r128 or newer is required.');

    this.THREE = THREE;
    this.scene = opts.scene || null;
    this.speed = 0;
    this.mode = 'onFoot';              // onFoot | entering | inCar | exiting
    this.jumpTime = 0;
    this.w = { idle: 1, walk: 0, run: 0, sit: 0, jump: 0 };

    var built = buildBones(THREE);
    this.bones = built.bones;
    this.bone = built.byName;

    var index = {};
    this.bones.forEach(function (b, i) { index[b.name] = i; });

    var palette = {};
    for (var pk in PALETTE) palette[pk] = PALETTE[pk];
    if (opts.colors) for (var ck in opts.colors) palette[ck] = opts.colors[ck];

    var geo = buildGeometry(THREE, partsFor(THREE, built.heads, palette), index, built.heads);
    var mat = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.FrontSide
    });

    var mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = 'Character3D';
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;   // bounding sphere ignores bone motion
    mesh.add(this.bones[0]);
    mesh.updateMatrixWorld(true);

    this.skeleton = new THREE.Skeleton(this.bones);
    mesh.bind(this.skeleton);

    this.object = mesh;
    this.mixer = new THREE.AnimationMixer(mesh);

    var clips = makeClips(THREE);
    this.actions = {};
    var self = this;
    ['idle', 'walk', 'run', 'sit'].forEach(function (name) {
      var a = self.mixer.clipAction(clips[name]);
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.play();
      a.setEffectiveWeight(name === 'idle' ? 1 : 0);
      self.actions[name] = a;
    });
    var jumpClip = this.mixer.clipAction(clips.jump);
    jumpClip.setLoop(THREE.LoopOnce, 1);
    jumpClip.clampWhenFinished = true;
    jumpClip.setEffectiveWeight(0);
    jumpClip.play();
    this.actions.jump = jumpClip;

    if (opts.position) mesh.position.copy(opts.position);
    else mesh.position.set(0, 0, 0);
    if (typeof opts.heading === 'number') mesh.rotation.y = opts.heading;
    if (opts.scale) mesh.scale.setScalar(opts.scale);

    if (this.scene) this.scene.add(mesh);
    this.update(0);
  }

  Character3D.prototype.setSpeed = function (mps) {
    this.speed = Math.max(0, mps || 0);
  };

  Character3D.prototype.jump = function () {
    if (this.mode !== 'onFoot' || this.jumpTime > 0) return false;
    this.actions.jump.reset();
    this.jumpTime = 0.8;
    return true;
  };

  Character3D.prototype.enterVehicle = function (car, opts) {
    if (this.mode !== 'onFoot' || !car) return false;
    opts = opts || {};
    var THREE = this.THREE;
    this.mode = 'entering';
    this._car = car;
    this._t = 0;
    this._seat = (opts.seat || new THREE.Vector3(0.34, 0.28, 0.15)).clone();
    this._door = (opts.door || new THREE.Vector3(0.95, 0, 0.05)).clone();
    this._seatYaw = opts.seatYaw || 0;

    var from = new THREE.Vector3(), to = new THREE.Vector3();
    this.object.getWorldPosition(from);
    to.copy(this._door);
    car.localToWorld(to);
    this._fromPos = from.clone();
    this._toPos = to.clone();
    this._fromYaw = this.object.rotation.y;
    this._toYaw = carYaw(THREE, car);
    return true;
  };

  Character3D.prototype.exitVehicle = function (opts) {
    if (this.mode !== 'inCar') return false;
    opts = opts || {};
    var THREE = this.THREE;
    var car = this._car;
    this.mode = 'exiting';
    this._t = 0;

    var from = new THREE.Vector3(), to = new THREE.Vector3();
    this.object.getWorldPosition(from);
    to.copy(this._door);
    car.localToWorld(to);
    this._fromPos = from.clone();
    this._toPos = to.clone();
    to.y = 0;

    var yaw = carYaw(THREE, car) + (opts.side === -1 ? -Math.PI / 2 : Math.PI / 2);
    this._fromYaw = this.object.rotation.y;
    this._toYaw = yaw;
    this._fromPos = this.object.getWorldPosition(new THREE.Vector3());

    if (this.scene) this.scene.add(this.object);
    return true;
  };

  Character3D.prototype.update = function (dt) {
    dt = Math.max(0, Math.min(dt || 0, 0.1));
    var THREE = this.THREE;

    /* --- enter / exit transition ------------------------------------- */
    if (this.mode === 'entering' || this.mode === 'exiting') {
      this._t = Math.min(1, this._t + dt / 0.42);
      var e = this._t * this._t * (3 - 2 * this._t);
      this.object.position.lerpVectors(this._fromPos, this._toPos, e);
      this.object.rotation.y = lerpAngle(this._fromYaw, this._toYaw, e);
      if (this._t >= 1) {
        if (this.mode === 'entering') {
          this._car.add(this.object);
          this.object.position.copy(this._seat);
          this.object.rotation.set(0, this._seatYaw, 0);
          this.mode = 'inCar';
        } else {
          this._car = null;
          this.mode = 'onFoot';
        }
      }
    }

    /* --- target animation weights ------------------------------------ */
    var target = { idle: 0, walk: 0, run: 0, sit: 0, jump: 0 };
    if (this.mode === 'inCar' || this.mode === 'entering') {
      target.sit = 1;
    } else if (this.mode === 'exiting') {
      target.sit = 1 - this._t;
      target.idle = this._t;
    } else if (this.jumpTime > 0) {
      target.jump = 1;
      this.jumpTime = Math.max(0, this.jumpTime - dt);
    } else {
      var s = this.speed;
      if (s <= 0.05) {
        target.idle = 1;
      } else if (s <= WALK_SPEED) {
        var t1 = s / WALK_SPEED;
        target.walk = t1;
        target.idle = 1 - t1;
      } else {
        var t2 = Math.min(1, (s - WALK_SPEED) / (RUN_SPEED - WALK_SPEED));
        target.run = t2;
        target.walk = 1 - t2;
      }
    }

    /* smooth (no snapping when speed changes) */
    var k = 1 - Math.exp(-dt * 11);
    for (var name in this.w) {
      if (!Object.prototype.hasOwnProperty.call(this.w, name)) continue;
      this.w[name] += (target[name] - this.w[name]) * k;
      this.actions[name].setEffectiveWeight(this.w[name]);
    }

    /* keep the feet in sync with the actual ground speed */
    if (this.actions.walk) {
      this.actions.walk.timeScale = clamp(this.speed / WALK_SPEED, 0.55, 1.8);
    }
    if (this.actions.run) {
      this.actions.run.timeScale = clamp(this.speed / RUN_SPEED, 0.7, 1.5);
    }

    this.mixer.update(dt);
  };

  Character3D.prototype.getPosition = function (target) {
    return this.object.getWorldPosition(target || new this.THREE.Vector3());
  };

  Character3D.prototype.setPosition = function (x, y, z) {
    this.object.position.set(x, y === undefined ? 0 : y, z);
  };

  Character3D.prototype.setHeading = function (rad) {
    this.object.rotation.y = rad;
  };

  Character3D.prototype.dispose = function () {
    this.object.geometry.dispose();
    this.object.material.dispose();
    if (this.object.parent) this.object.parent.remove(this.object);
  };

  /* ------------------------------------------------------------- helpers --- */

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function lerpAngle(a, b, t) {
    var d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function carYaw(THREE, car) {
    var q = car.getWorldQuaternion(new THREE.Quaternion());
    var e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return e.y;
  }

  function createCharacter3D(opts) {
    return new Character3D(opts);
  }

  global.Character3D = Character3D;
  global.createCharacter3D = createCharacter3D;

})(typeof globalThis !== 'undefined' ? globalThis : this);
