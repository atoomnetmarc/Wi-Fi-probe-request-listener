/**
 * Tag Cloud View - Drifting Tags 🏷️
 * Classic tag cloud with drifting animation
 * Size = detection count, Color = signal strength, Position = random with drift
 */

import { BaseView } from "./base-view.js";
import { RSSI_EXCELLENT, RSSI_GOOD, RSSI_FAIR } from "../utils.js";

/**
 * Tag class - represents a single SSID tag
 */
class Tag {
  constructor(x, y, text, fontSize, color, ssid, count) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.fontSize = fontSize;
    this.targetFontSize = fontSize;
    this.color = color;
    this.ssid = ssid;
    this.count = count;
    this.vx = 0;
    this.vy = 0;
    this.alpha = 0;
    this.targetAlpha = 1;
    this.rotation = (Math.random() - 0.5) * 0.2; // Slight random rotation
    this.createdAt = Date.now();
    this.lastSeen = Date.now();
    this.width = 0;
    this.height = 0;
    this.boostIntensity = 0; // 0-1 boost intensity for glow and repulsion
    this.boostDecay = 0.985; // ~5 seconds decay at 60fps
  }

  /**
   * Apply a boost effect when a new probe is detected
   */
  boost() {
    this.boostIntensity = 1;
  }

  /**
   * Measure tag dimensions
   * @param {CanvasRenderingContext2D} ctx - Canvas context
   */
  measure(ctx) {
    ctx.font = `bold ${this.fontSize}px JetBrains Mono, monospace`;
    const metrics = ctx.measureText(this.text);
    this.width = metrics.width + 20;
    this.height = this.fontSize * 1.5;
  }

  /**
   * Update tag physics
   * @param {number} width - Canvas width
   * @param {number} height - Canvas height
   */
  update(width, height) {
    // Smooth font size transition
    this.fontSize += (this.targetFontSize - this.fontSize) * 0.05;

    // Smooth alpha transition
    this.alpha += (this.targetAlpha - this.alpha) * 0.05;

    // Decay boost intensity
    this.boostIntensity *= this.boostDecay;
    if (this.boostIntensity < 0.01) this.boostIntensity = 0;

    // Skip physics if being dragged
    if (this.isDragging) {
      return;
    }

    // Apply velocity
    this.x += this.vx;
    this.y += this.vy;

    // Dampen velocity
    this.vx *= 0.98;
    this.vy *= 0.98;

    // Gentle drift (slow movement)
    this.vx += (Math.random() - 0.5) * 0.05;
    this.vy += (Math.random() - 0.5) * 0.05;

    // Keep within bounds with bouncing
    const margin = this.width / 2 + 10;
    if (this.x < margin) {
      this.x = margin;
      this.vx = Math.abs(this.vx) * 0.5;
    }
    if (this.x > width - margin) {
      this.x = width - margin;
      this.vx = -Math.abs(this.vx) * 0.5;
    }
    if (this.y < margin) {
      this.y = margin;
      this.vy = Math.abs(this.vy) * 0.5;
    }
    if (this.y > height - margin) {
      this.y = height - margin;
      this.vy = -Math.abs(this.vy) * 0.5;
    }
  }

  /**
   * Draw tag on canvas
   * @param {CanvasRenderingContext2D} ctx - Canvas context
   */
  draw(ctx) {
    if (this.alpha < 0.01) return;

    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    // Draw text with glow effect
    ctx.font = `bold ${this.fontSize}px JetBrains Mono, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Glow effect (enhanced when boosted)
    const baseGlow = 15;
    const boostGlow = this.boostIntensity * 30;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = baseGlow + boostGlow;
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, 0, 0);

    // Flash ring when boosted
    if (this.boostIntensity > 0.1) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${this.boostIntensity * 0.7})`;
      ctx.lineWidth = 1 + this.boostIntensity * 2;
      ctx.shadowColor = "white";
      ctx.shadowBlur = 20 * this.boostIntensity;
      const padding = 3 + this.boostIntensity * 8;
      ctx.strokeRect(
        -this.width / 2 - padding,
        -this.height / 2 - padding,
        this.width + padding * 2,
        this.height + padding * 2,
      );
    }

    // Draw again for sharper text
    ctx.shadowBlur = 0;
    ctx.fillText(this.text, 0, 0);

    // Draw count below
    if (this.fontSize > 16) {
      ctx.font = `${Math.min(10, this.fontSize / 2)}px JetBrains Mono, monospace`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
      ctx.fillText(`(${this.count})`, 0, this.fontSize / 2 + 5);
    }

    ctx.restore();
  }

  /**
   * Check if point is inside tag bounds
   * @param {number} px - Point X
   * @param {number} py - Point Y
   * @returns {boolean}
   */
  containsPoint(px, py) {
    const dx = px - this.x;
    const dy = py - this.y;
    return Math.abs(dx) < this.width / 2 && Math.abs(dy) < this.height / 2;
  }
}

export class TagCloudView extends BaseView {
  constructor(container, deviceManager, ssidManager, options) {
    super(container, deviceManager, ssidManager, options);

    // Canvas and context
    this.canvas = null;
    this.ctx = null;

    // Animation state
    this.animationId = null;

    // Tags map
    this.tags = new Map(); // ssid -> Tag

    // Ghost tags for hidden networks (no SSID)
    this.ghostTags = [];
    this.hiddenProbeCount = 0;
    this.ghostTexts = ["[?]", "[hidden]", "[■■■]", "[unknown]"];

    // Rockets and explosion particles
    this.rockets = [];
    this.explosionParticles = [];

    // Colors based on RSSI
    this.colors = {
      excellent: "#00f5d4", // cyan
      good: "#4ade80", // green
      fair: "#fbbf24", // yellow
      weak: "#ff6b35", // orange
    };

    // Drag state
    this.draggedTag = null;
    this.dragOffsetX = 0;
    this.dragOffsetY = 0;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.lastMouseTime = 0;
    this.mouseVelX = 0;
    this.mouseVelY = 0;

    // Bound handlers
    this.boundResize = this.onResize.bind(this);
    this.boundMouseDown = this.onMouseDown.bind(this);
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
  }

  /**
   * Initialize the view
   */
  async init() {
    // Create container structure
    this.container.innerHTML = `
      <div class="tag-cloud-view">
        <div class="tag-cloud-canvas-container">
          <canvas id="tagCloudCanvas"></canvas>
        </div>
      </div>
    `;

    // Get canvas
    this.canvas = document.getElementById("tagCloudCanvas");
    this.ctx = this.canvas.getContext("2d");

    // Add styles
    this.addStyles();

    // Set canvas size
    this.resizeCanvas();

    // Handle resize
    window.addEventListener("resize", this.boundResize);

    // Handle mouse events for dragging
    this.canvas.addEventListener("mousedown", this.boundMouseDown);
    this.canvas.addEventListener("mousemove", this.boundMouseMove);
    this.canvas.addEventListener("mouseup", this.boundMouseUp);
    this.canvas.addEventListener("mouseleave", this.boundMouseUp);

    // Start animation
    this.isInitialized = true;
    this.animate();
  }

  /**
   * Add CSS styles for the tag cloud view
   */
  addStyles() {
    const styleId = "tag-cloud-view-styles";
    if (document.getElementById(styleId)) return;

    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      .tag-cloud-view {
        width: 100%;
        height: 100%;
        padding: 0;
      }

      .tag-cloud-canvas-container {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
      }

      .tag-cloud-canvas-container canvas {
        display: block;
        width: 100%;
        height: 100%;
      }

    `;
    document.head.appendChild(style);
  }

  /**
   * Resize canvas to fit container
   */
  resizeCanvas() {
    if (!this.canvas) return;

    const container = this.canvas.parentElement;
    const rect = container.getBoundingClientRect();

    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
  }

  /**
   * Handle individual probe request - track hidden networks
   * @param {Object} probe - Probe request data
   */
  onProbe(probe) {
    // Track hidden networks (empty SSID)
    if (!probe.ssid || probe.ssid.trim() === "") {
      this.hiddenProbeCount++;
      this.spawnGhostTag(probe.rssi);
    }
  }

  /**
   * Spawn a new ghost tag for a hidden network probe
   * @param {number} rssi - Signal strength
   */
  spawnGhostTag(rssi) {
    if (!this.canvas) return;

    const width = this.canvas.width;
    const height = this.canvas.height;

    // Limit ghost tags to prevent performance issues
    if (this.ghostTags.length >= 20) return;

    const text =
      this.ghostTexts[Math.floor(Math.random() * this.ghostTexts.length)];
    const x = Math.random() * width;
    const y = Math.random() * height;
    const fontSize = 12 + Math.random() * 8;

    const ghost = {
      x,
      y,
      text,
      fontSize,
      color: "rgba(128, 128, 128, 0.8)",
      alpha: 0,
      targetAlpha: 0.7,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      rotation: (Math.random() - 0.5) * 0.2,
      createdAt: Date.now(),
      lifetime: 2400, // 2400ms total
      width: 0,
      height: 0,
    };

    // Measure text
    this.ctx.font = `${fontSize}px JetBrains Mono, monospace`;
    const metrics = this.ctx.measureText(text);
    ghost.width = metrics.width + 16;
    ghost.height = fontSize * 1.4;

    this.ghostTags.push(ghost);
  }

  /**
   * Update the view with new data
   * @param {Object} stats - Statistics object
   */
  update(stats) {
    if (!this.isInitialized) return;

    const ssids = this.ssidManager.getSortedList();

    const maxCount = Math.max(...ssids.map((s) => s.detectionCount), 1);
    const width = this.canvas.width;
    const height = this.canvas.height;

    // Update or create tags
    const currentSSIDs = new Set(ssids.map((s) => s.name));

    // Remove tags for SSIDs that no longer exist
    for (const [name, tag] of this.tags) {
      if (!currentSSIDs.has(name)) {
        tag.targetAlpha = 0;
        if (tag.alpha < 0.05) {
          this.tags.delete(name);
        }
      }
    }

    // Update or create tags for current SSIDs
    ssids.forEach((ssid) => {
      let tag = this.tags.get(ssid.name);

      const fontSize = this.calculateFontSize(ssid.detectionCount, maxCount);
      const color = this.getRSSIColor(ssid.lastRssi);

      if (tag) {
        // Check if count increased (new probe)
        if (ssid.detectionCount > tag.count) {
          // Launch rocket to tag (random chance to avoid too many rockets)
          if (Math.random() < 0.3) {
            this.launchRocket(tag);
          }
        }
        // Update existing tag
        tag.targetFontSize = fontSize;
        tag.color = color;
        tag.count = ssid.detectionCount;
        tag.lastSeen = ssid.lastSeen;
        tag.targetAlpha = 1;
      } else {
        // Create new tag at random position
        const x = Math.random() * width;
        const y = Math.random() * height;

        tag = new Tag(
          x,
          y,
          ssid.name,
          fontSize,
          color,
          ssid.name,
          ssid.detectionCount,
        );
        tag.measure(this.ctx);
        this.tags.set(ssid.name, tag);
      }
    });
  }

  /**
   * Calculate font size based on detection count
   * @param {number} count - Detection count
   * @param {number} maxCount - Maximum detection count
   * @returns {number}
   */
  calculateFontSize(count, maxCount) {
    if (count === 0) return 12;
    const logScale = Math.log(count + 1) / Math.log(1000);
    const normalized = Math.min(1, logScale);
    return 12 + normalized * 36; // 12 to 48
  }

  /**
   * Get color based on RSSI value
   * @param {number} rssi - Signal strength in dBm
   * @returns {string}
   */
  getRSSIColor(rssi) {
    if (rssi >= RSSI_EXCELLENT) return this.colors.excellent;
    if (rssi >= RSSI_GOOD) return this.colors.good;
    if (rssi >= RSSI_FAIR) return this.colors.fair;
    return this.colors.weak;
  }

  /**
   * Animation loop
   */
  animate() {
    if (!this.isInitialized) return;

    this.draw();
    this.animationId = requestAnimationFrame(() => this.animate());
  }

  /**
   * Draw the tag cloud
   */
  draw() {
    if (!this.ctx || !this.canvas) return;

    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Draw subtle grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.02)";
    ctx.lineWidth = 1;
    const gridSize = 40;
    for (let x = 0; x < width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Update and draw ghost tags
    this.updateGhostTags(width, height);

    // Update and draw tags
    const tagArray = Array.from(this.tags.values());

    // Apply repulsion between tags
    for (let i = 0; i < tagArray.length; i++) {
      for (let j = i + 1; j < tagArray.length; j++) {
        const tagA = tagArray[i];
        const tagB = tagArray[j];

        // Calculate half-dimensions
        const halfWidthA = tagA.width / 2;
        const halfHeightA = tagA.height / 2;
        const halfWidthB = tagB.width / 2;
        const halfHeightB = tagB.height / 2;

        // Boosted tags have expanded repulsion radius
        const boostRadiusA = tagA.boostIntensity * 80; // Extra radius when boosted
        const boostRadiusB = tagB.boostIntensity * 80;

        // Calculate overlap on both axes (including boost radius)
        const overlapX =
          halfWidthA +
          halfWidthB +
          boostRadiusA +
          boostRadiusB -
          Math.abs(tagB.x - tagA.x);
        const overlapY =
          halfHeightA +
          halfHeightB +
          boostRadiusA +
          boostRadiusB -
          Math.abs(tagB.y - tagA.y);

        // Check if rectangles overlap (including boost radius)
        if (overlapX > 0 && overlapY > 0) {
          // Determine push direction (smallest overlap axis)
          let pushX = 0;
          let pushY = 0;

          // Force scales with boost intensity
          const maxBoost = Math.max(tagA.boostIntensity, tagB.boostIntensity);
          const force = 0.008 + maxBoost * 0.02; // Base force + boost force

          if (overlapX < overlapY) {
            // Push horizontally
            pushX = tagA.x < tagB.x ? -overlapX * force : overlapX * force;
          } else {
            // Push vertically
            pushY = tagA.y < tagB.y ? -overlapY * force : overlapY * force;
          }

          // Apply force to both tags (opposite directions)
          tagA.vx += pushX;
          tagA.vy += pushY;
          tagB.vx -= pushX;
          tagB.vy -= pushY;
        }
      }
    }

    tagArray.forEach((tag) => {
      tag.update(width, height);
      tag.draw(ctx);
    });

    // Update and draw rockets
    this.updateRockets(width, height);
    this.drawRockets(ctx);

    // Update and draw explosion particles
    this.updateExplosionParticles();
    this.drawExplosionParticles(ctx);
  }

  /**
   * Launch a rocket towards a tag
   * @param {Tag} targetTag - The tag to target
   */
  launchRocket(targetTag) {
    if (!this.canvas) return;

    const width = this.canvas.width;
    const height = this.canvas.height;

    // Spawn from random edge
    let startX, startY;
    const edge = Math.floor(Math.random() * 4);
    switch (edge) {
      case 0: // Top
        startX = Math.random() * width;
        startY = -20;
        break;
      case 1: // Right
        startX = width + 20;
        startY = Math.random() * height;
        break;
      case 2: // Bottom
        startX = Math.random() * width;
        startY = height + 20;
        break;
      case 3: // Left
        startX = -20;
        startY = Math.random() * height;
        break;
    }

    const rocket = {
      x: startX,
      y: startY,
      targetTag: targetTag,
      speed: 8 + Math.random() * 4,
      angle: 0,
      trail: [],
      maxTrailLength: 15,
      color: `hsl(${Math.random() * 60 + 10}, 100%, 60%)`, // Orange/yellow
      size: 6,
    };

    this.rockets.push(rocket);
  }

  /**
   * Update rockets
   * @param {number} width - Canvas width
   * @param {number} height - Canvas height
   */
  updateRockets(width, height) {
    this.rockets = this.rockets.filter((rocket) => {
      const target = rocket.targetTag;

      // Calculate direction to target
      const dx = target.x - rocket.x;
      const dy = target.y - rocket.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Update angle
      rocket.angle = Math.atan2(dy, dx);

      // Move towards target
      if (dist > 10) {
        rocket.x += (dx / dist) * rocket.speed;
        rocket.y += (dy / dist) * rocket.speed;

        // Add to trail
        rocket.trail.push({ x: rocket.x, y: rocket.y });
        if (rocket.trail.length > rocket.maxTrailLength) {
          rocket.trail.shift();
        }

        return true;
      } else {
        // Reached target - explode and boost!
        this.createExplosion(rocket.x, rocket.y, rocket.color, rocket.angle);
        rocket.targetTag.boost();
        return false;
      }
    });
  }

  /**
   * Draw rockets
   * @param {CanvasRenderingContext2D} ctx - Canvas context
   */
  drawRockets(ctx) {
    for (const rocket of this.rockets) {
      // Draw trail
      if (rocket.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(rocket.trail[0].x, rocket.trail[0].y);
        for (let i = 1; i < rocket.trail.length; i++) {
          ctx.lineTo(rocket.trail[i].x, rocket.trail[i].y);
        }
        ctx.strokeStyle = rocket.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Draw rocket
      ctx.save();
      ctx.translate(rocket.x, rocket.y);
      ctx.rotate(rocket.angle);

      // Rocket body
      ctx.fillStyle = rocket.color;
      ctx.shadowColor = rocket.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(rocket.size, 0);
      ctx.lineTo(-rocket.size, -rocket.size / 2);
      ctx.lineTo(-rocket.size * 0.6, 0);
      ctx.lineTo(-rocket.size, rocket.size / 2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Create explosion particles and shockwave
   * @param {number} x - X position
   * @param {number} y - Y position
   * @param {string} color - Base color
   * @param {number} rocketAngle - Angle of the rocket (for shockwave direction)
   */
  createExplosion(x, y, color, rocketAngle) {
    const particleCount = 20 + Math.floor(Math.random() * 15);

    for (let i = 0; i < particleCount; i++) {
      const angle = (Math.PI * 2 * i) / particleCount + Math.random() * 0.5;
      const speed = 2 + Math.random() * 4;
      const size = 2 + Math.random() * 3;

      this.explosionParticles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: size,
        color: color,
        alpha: 1,
        decay: 0.02 + Math.random() * 0.02,
        gravity: 0.05,
      });
    }

    // Shockwave: push nearby tags away from explosion
    const shockwaveRadius = 150;
    const shockwaveForce = 5;
    const tagArray = Array.from(this.tags.values());

    for (const tag of tagArray) {
      const dx = tag.x - x;
      const dy = tag.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < shockwaveRadius && dist > 0) {
        // Push away from explosion point
        const force = (1 - dist / shockwaveRadius) * shockwaveForce;
        tag.vx += (dx / dist) * force;
        tag.vy += (dy / dist) * force;
      }
    }
  }

  /**
   * Update explosion particles
   */
  updateExplosionParticles() {
    this.explosionParticles = this.explosionParticles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.alpha -= p.decay;
      p.size *= 0.98;

      return p.alpha > 0.01 && p.size > 0.5;
    });
  }

  /**
   * Draw explosion particles
   * @param {CanvasRenderingContext2D} ctx - Canvas context
   */
  drawExplosionParticles(ctx) {
    for (const p of this.explosionParticles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Update and draw ghost tags
   * @param {number} width - Canvas width
   * @param {number} height - Canvas height
   */
  updateGhostTags(width, height) {
    const now = Date.now();
    const ctx = this.ctx;

    // Update and draw each ghost tag
    this.ghostTags = this.ghostTags.filter((ghost) => {
      const age = now - ghost.createdAt;

      // Remove if expired
      if (age > ghost.lifetime) {
        return false;
      }

      // Quick fade in (first 20%) then fade out (remaining 80%)
      const progress = age / ghost.lifetime;
      if (progress < 0.2) {
        // Fade in (480ms of the 2400ms lifetime)
        ghost.alpha = (progress / 0.2) * ghost.targetAlpha;
      } else {
        // Fade out (1920ms of the 2400ms lifetime)
        ghost.alpha = (1 - (progress - 0.2) / 0.8) * ghost.targetAlpha;
      }

      // Move ghost
      ghost.x += ghost.vx;
      ghost.y += ghost.vy;

      // Draw ghost tag
      if (ghost.alpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = ghost.alpha;
        ctx.translate(ghost.x, ghost.y);
        ctx.rotate(ghost.rotation);

        // Draw text with subtle glow
        ctx.font = `${ghost.fontSize}px JetBrains Mono, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(128, 128, 128, 0.5)";
        ctx.shadowBlur = 10;
        ctx.fillStyle = ghost.color;
        ctx.fillText(ghost.text, 0, 0);

        // Draw again for sharper text
        ctx.shadowBlur = 0;
        ctx.fillText(ghost.text, 0, 0);

        ctx.restore();
      }

      return true;
    });
  }

  /**
   * Clean up resources when view is destroyed
   */
  destroy() {
    // Cancel animation
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }

    // Remove resize listener
    window.removeEventListener("resize", this.boundResize);

    // Remove mouse listeners
    if (this.canvas) {
      this.canvas.removeEventListener("mousedown", this.boundMouseDown);
      this.canvas.removeEventListener("mousemove", this.boundMouseMove);
      this.canvas.removeEventListener("mouseup", this.boundMouseUp);
      this.canvas.removeEventListener("mouseleave", this.boundMouseUp);
    }

    // Clear tags
    this.tags.clear();

    // Clear canvas
    if (this.canvas) {
      this.ctx = null;
      this.canvas = null;
    }

    // Clear container
    this.container.innerHTML = "";

    this.isInitialized = false;
  }

  /**
   * Handle window resize
   */
  onResize() {
    this.resizeCanvas();
  }

  /**
   * Get mouse position relative to canvas
   * @param {MouseEvent} e - Mouse event
   * @returns {{x: number, y: number}}
   */
  getMousePos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  /**
   * Handle mouse down - start dragging a tag
   * @param {MouseEvent} e - Mouse event
   */
  onMouseDown(e) {
    const pos = this.getMousePos(e);

    // Find tag under mouse (check in reverse order for top-most tag)
    const tagArray = Array.from(this.tags.values());
    for (let i = tagArray.length - 1; i >= 0; i--) {
      const tag = tagArray[i];
      if (tag.containsPoint(pos.x, pos.y)) {
        this.draggedTag = tag;
        tag.isDragging = true;
        tag.vx = 0;
        tag.vy = 0;
        this.dragOffsetX = tag.x - pos.x;
        this.dragOffsetY = tag.y - pos.y;
        this.lastMouseX = pos.x;
        this.lastMouseY = pos.y;
        this.lastMouseTime = performance.now();
        this.mouseVelX = 0;
        this.mouseVelY = 0;
        this.canvas.style.cursor = "grabbing";
        break;
      }
    }
  }

  /**
   * Handle mouse move - drag the tag
   * @param {MouseEvent} e - Mouse event
   */
  onMouseMove(e) {
    const pos = this.getMousePos(e);

    if (this.draggedTag) {
      // Calculate mouse velocity
      const now = performance.now();
      const dt = now - this.lastMouseTime;
      if (dt > 0) {
        this.mouseVelX = ((pos.x - this.lastMouseX) / dt) * 16; // Normalize to ~60fps
        this.mouseVelY = ((pos.y - this.lastMouseY) / dt) * 16;
      }
      this.lastMouseX = pos.x;
      this.lastMouseY = pos.y;
      this.lastMouseTime = now;

      // Update tag position
      this.draggedTag.x = pos.x + this.dragOffsetX;
      this.draggedTag.y = pos.y + this.dragOffsetY;
    } else {
      // Update cursor when hovering over tags
      const tagArray = Array.from(this.tags.values());
      let hovering = false;
      for (const tag of tagArray) {
        if (tag.containsPoint(pos.x, pos.y)) {
          hovering = true;
          break;
        }
      }
      this.canvas.style.cursor = hovering ? "grab" : "default";
    }
  }

  /**
   * Handle mouse up - stop dragging
   * @param {MouseEvent} e - Mouse event
   */
  onMouseUp(e) {
    if (this.draggedTag) {
      // Transfer mouse velocity to tag for momentum effect
      this.draggedTag.vx = this.mouseVelX;
      this.draggedTag.vy = this.mouseVelY;
      this.draggedTag.isDragging = false;
      this.draggedTag = null;
      this.canvas.style.cursor = "default";
    }
  }
}
