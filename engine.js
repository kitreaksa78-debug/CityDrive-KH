/*!
 * engine.js — small fixed-step game loop for City Drive.
 * - simulation runs at a constant step, so driving and people move the same
 *   speed on fast and slow phones.
 * - automatic pixel-ratio scaling when frames get slow.
 */
(function (global) {
  'use strict';

  function GameEngine(opts) {
    opts = opts || {};
    this.step = opts.step || 1 / 60;
    this.maxSteps = opts.maxSteps || 4;
    this.update = opts.update || function () {};
    this.render = opts.render || function () {};
    this.onQuality = opts.onQuality || function () {};
    this.scale = 1;
    this.fps = 60;
    this.frameMs = 16.7;
    this.acc = 0;
    this.last = 0;
    this.running = false;
    this._frames = 0;
    this._cool = 0;
    var self = this;
    this._loop = function (now) {
      if (!self.running) return;
      var dt = (now - self.last) / 1000;
      self.last = now;
      if (!(dt > 0)) dt = self.step;
      dt = Math.min(dt, 0.25);
      self.acc = Math.min(self.acc + dt, self.step * self.maxSteps);
      var steps = 0;
      while (self.acc >= self.step && steps < self.maxSteps) {
        self.update(self.step);
        self.acc -= self.step;
        steps++;
      }
      self.render();
      self.frameMs = self.frameMs * 0.9 + dt * 1000 * 0.1;
      self.fps = Math.round(1000 / Math.max(1, self.frameMs));
      self._frames++;
      self._cool -= dt;
      if (self._frames > 90 && self._cool <= 0) {
        self._frames = 0;
        if (self.frameMs > 26 && self.scale > 0.6) {
          self.scale = Math.max(0.6, self.scale - 0.15);
          self._cool = 3;
          self.onQuality(self.scale);
        } else if (self.frameMs < 15 && self.scale < 1) {
          self.scale = Math.min(1, self.scale + 0.1);
          self._cool = 5;
          self.onQuality(self.scale);
        }
      }
      requestAnimationFrame(self._loop);
    };
  }

  GameEngine.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  };

  GameEngine.prototype.stop = function () {
    this.running = false;
  };

  global.GameEngine = GameEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
