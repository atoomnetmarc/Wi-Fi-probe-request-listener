/**
 * Mood Cloud 3D Renderer
 * Visualizes SSIDs as a floating 3D word cloud
 * Size = detection count, Color = signal strength
 */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RSSI_EXCELLENT, RSSI_GOOD, RSSI_FAIR } from "./utils.js";

export class MoodCloudRenderer {
  /**
   * @param {string} containerId - ID of the container element
   */
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.ssidSprites = new Map(); // ssid -> { sprite, data, targetPos, velocity }
    this.particles = [];
    this.maxParticles = 300;
    this.animationId = null;
    this.isInitialized = false;

    // Cloud settings
    this.cloudRadius = 40;
    this.minFontSize = 12;
    this.maxFontSize = 72;

    // Colors based on RSSI
    this.colors = {
      excellent: new THREE.Color(0x00f5d4), // cyan
      good: new THREE.Color(0x4ade80), // green
      fair: new THREE.Color(0xfbbf24), // yellow
      weak: new THREE.Color(0xff6b35), // orange
    };

    // Bound resize handler for proper cleanup
    this.boundOnResize = this.onResize.bind(this);
  }

  /**
   * Initialize the 3D scene
   */
  init() {
    if (this.isInitialized) return;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0a0f);

    // Camera
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
    this.camera.position.set(0, 0, 80);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 30;
    this.controls.maxDistance = 150;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.3;

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambient);

    const pointLight1 = new THREE.PointLight(0x00f5d4, 1, 100);
    pointLight1.position.set(30, 30, 30);
    this.scene.add(pointLight1);

    const pointLight2 = new THREE.PointLight(0xf72585, 1, 100);
    pointLight2.position.set(-30, -30, 30);
    this.scene.add(pointLight2);

    // Particle system for ambient effect
    this.createAmbientParticles();

    // Handle resize
    window.addEventListener("resize", this.boundOnResize);

    this.isInitialized = true;
    this.animate();
  }

  /**
   * Dispose of resources and clean up event listeners
   */
  dispose() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }

    window.removeEventListener("resize", this.boundOnResize);

    // Dispose of Three.js resources
    if (this.renderer) {
      this.renderer.dispose();
    }

    // Clear sprites
    this.ssidSprites.forEach((spriteData) => {
      if (spriteData.sprite) {
        spriteData.sprite.material.dispose();
        spriteData.sprite.geometry.dispose();
      }
    });
    this.ssidSprites.clear();

    this.isInitialized = false;
  }

  /**
   * Create ambient floating particles
   */
  createAmbientParticles() {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(this.maxParticles * 3);
    const colors = new Float32Array(this.maxParticles * 3);

    for (let i = 0; i < this.maxParticles; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 30 + Math.random() * 40;

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);

      const color = new THREE.Color().setHSL(
        Math.random() * 0.2 + 0.45,
        0.8,
        0.6,
      );
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    // Add size attribute for twinkle effect
    const sizes = new Float32Array(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i++) {
      sizes[i] = 0.5;
    }
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.PointsMaterial({
      size: 0.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.ambientParticles = new THREE.Points(geometry, material);
    this.scene.add(this.ambientParticles);

    // Store original sizes for twinkle effect
    this.particleOriginalSizes = new Float32Array(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i++) {
      this.particleOriginalSizes[i] = 0.5;
    }
    this.twinklingParticles = new Map(); // index -> { startTime, duration }
  }

  /**
   * Create flash sprite for twinkle effect
   * @param {THREE.Color} color - Color for the flash
   */
  createFlashSprite(color) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");

    // Convert THREE.Color to CSS color
    const r = Math.floor(color.r * 255);
    const g = Math.floor(color.g * 255);
    const b = Math.floor(color.b * 255);

    // Create radial gradient for lens flare effect
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, `rgba(255, 255, 255, 1)`);
    gradient.addColorStop(0.2, `rgba(${r}, ${g}, ${b}, 0.8)`);
    gradient.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.3)`);
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    return new THREE.Sprite(material);
  }

  /**
   * Trigger a twinkle effect on random particles (for probes without SSID)
   * @param {number} count - Number of particles to twinkle
   * @param {number} rssi - RSSI value for color
   */
  triggerTwinkle(count = 3, rssi = -70) {
    if (!this.ambientParticles) return;

    const positions = this.ambientParticles.geometry.attributes.position.array;
    const particleCount = positions.length / 3;

    // Get color based on RSSI
    const color = this.getRSSIColor(rssi);

    // Find active particles (not hidden at y = -100) and not already twinkling
    const activeIndices = [];
    for (let i = 0; i < particleCount; i++) {
      if (positions[i * 3 + 1] > -50 && !this.twinklingParticles.has(i)) {
        activeIndices.push(i);
      }
    }

    // Pick random particles to twinkle
    const numToTwinkle = Math.min(count, activeIndices.length);
    for (let i = 0; i < numToTwinkle; i++) {
      const randomIndex = Math.floor(Math.random() * activeIndices.length);
      const particleIndex = activeIndices[randomIndex];
      activeIndices.splice(randomIndex, 1);

      // Create flash sprite at particle position with RSSI color
      const flash = this.createFlashSprite(color);
      flash.position.set(
        positions[particleIndex * 3],
        positions[particleIndex * 3 + 1],
        positions[particleIndex * 3 + 2],
      );
      flash.scale.set(0.1, 0.1, 1);
      this.scene.add(flash);

      this.twinklingParticles.set(particleIndex, {
        startTime: Date.now(),
        duration: 250, // 250ms - shorter
        sprite: flash,
      });
    }
  }

  /**
   * Update twinkling particles
   */
  updateTwinkles() {
    if (this.twinklingParticles.size === 0) return;

    const now = Date.now();

    this.twinklingParticles.forEach((twinkle, index) => {
      const elapsed = now - twinkle.startTime;
      const progress = Math.min(1, elapsed / twinkle.duration);

      if (progress >= 1) {
        // Remove flash sprite
        if (twinkle.sprite) {
          this.scene.remove(twinkle.sprite);
          twinkle.sprite.material.map.dispose();
          twinkle.sprite.material.dispose();
        }
        this.twinklingParticles.delete(index);
      } else {
        // Animate flash: subtle expand and fade
        if (twinkle.sprite) {
          const pulse = Math.sin(progress * Math.PI);
          const scale = 0.5 + pulse * 1.5; // Subtler: 0.5 to 2
          twinkle.sprite.scale.set(scale, scale, 1);
          twinkle.sprite.material.opacity = pulse * 0.4; // Max 40% opacity
        }
      }
    });
  }

  /**
   * Get color based on RSSI value
   * @param {number} rssi - Signal strength in dBm
   * @returns {THREE.Color}
   */
  getRSSIColor(rssi) {
    if (rssi >= RSSI_EXCELLENT) return this.colors.excellent.clone();
    if (rssi >= RSSI_GOOD) return this.colors.good.clone();
    if (rssi >= RSSI_FAIR) return this.colors.fair.clone();
    return this.colors.weak.clone();
  }

  /**
   * Calculate font size based on detection count
   * Uses a stable logarithmic scale that doesn't shrink when new SSIDs are added
   * @param {number} count - Detection count
   * @param {number} maxCount - Maximum detection count (used as reference, not strict max)
   * @returns {number}
   */
  calculateFontSize(count, maxCount) {
    if (count === 0) return this.minFontSize;
    // Use a fixed reference scale based on logarithmic growth
    // This ensures sizes stay stable even when new high-count SSIDs appear
    const logScale = Math.log(count + 1) / Math.log(1000); // Reference at 1000 detections
    const normalized = Math.min(1, logScale);
    return (
      this.minFontSize + normalized * (this.maxFontSize - this.minFontSize)
    );
  }

  /**
   * Create text sprite for SSID
   * @param {string} text - SSID name
   * @param {number} fontSize - Font size
   * @param {THREE.Color} color - Text color
   * @returns {THREE.Sprite}
   */
  createTextSprite(text, fontSize, color) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    // Measure text width to determine canvas size
    context.font = `bold ${fontSize}px JetBrains Mono, monospace`;
    const textMetrics = context.measureText(text);
    const textWidth = textMetrics.width;

    // Dynamic canvas width based on text length (with padding)
    const padding = 40;
    const canvasWidth = Math.max(256, Math.ceil(textWidth + padding * 2));
    const canvasHeight = Math.ceil(fontSize * 1.5);

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    // Clear canvas
    context.clearRect(0, 0, canvas.width, canvas.height);

    // Draw text with glow effect
    context.font = `bold ${fontSize}px JetBrains Mono, monospace`;
    context.textAlign = "center";
    context.textBaseline = "middle";

    // Glow effect
    context.shadowColor = `#${color.getHexString()}`;
    context.shadowBlur = 20;
    context.fillStyle = `#${color.getHexString()}`;
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    // Draw again for sharper text
    context.shadowBlur = 0;
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const sprite = new THREE.Sprite(material);
    const scale = fontSize / 10;
    // Dynamic width based on actual text width
    const aspectRatio = canvasWidth / canvasHeight;
    sprite.scale.set(scale * aspectRatio, scale, 1);

    return sprite;
  }

  /**
   * Get position in cloud based on recency
   * Recent SSIDs float to front (higher Z), older ones spread to sides and back
   * @param {number} lastSeen - Timestamp of last detection
   * @returns {THREE.Vector3}
   */
  getCloudPosition(lastSeen) {
    const now = Date.now();
    const age = now - lastSeen;
    const maxAge = 60000; // 1 minute for full transition

    // Recency factor: 1 = just detected, 0 = old
    const recency = Math.max(0, 1 - age / maxAge);

    // Recent items: closer to camera (higher Z), centered
    // Old items: spread out to sides and back (lower Z)
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    // Radius increases with age (older = more spread out)
    const baseRadius = 10;
    const maxRadius = this.cloudRadius;
    const radius = baseRadius + (1 - recency) * (maxRadius - baseRadius);

    // Z position: recent = positive (front), old = negative (back)
    const zRange = this.cloudRadius * 0.8;
    const z = recency * zRange - (1 - recency) * zRange * 0.5;

    // X and Y: recent = centered, old = spread out
    const xySpread = (1 - recency) * this.cloudRadius * 0.6;
    const x = Math.cos(theta) * radius + (Math.random() - 0.5) * xySpread;
    const y = Math.sin(theta) * radius + (Math.random() - 0.5) * xySpread;

    return new THREE.Vector3(x, y, z);
  }

  /**
   * Create or update SSID sprite
   * @param {Object} ssidData - SSID data
   * @param {number} maxCount - Maximum detection count
   */
  createOrUpdateSSID(ssidData, maxCount) {
    const existing = this.ssidSprites.get(ssidData.name);

    const fontSize = this.calculateFontSize(ssidData.detectionCount, maxCount);
    const color = this.getRSSIColor(ssidData.lastRssi);

    if (existing) {
      // Update existing sprite
      const sprite = existing.sprite;

      // Update scale based on font size (smooth transition)
      const targetScale = fontSize / 10;
      const textMetrics = this.measureText(ssidData.name, fontSize);
      const aspectRatio = textMetrics.width / textMetrics.height;

      sprite.scale.x = THREE.MathUtils.lerp(
        sprite.scale.x,
        targetScale * aspectRatio,
        0.05, // Slower lerp for smoother transitions
      );
      sprite.scale.y = THREE.MathUtils.lerp(sprite.scale.y, targetScale, 0.05);

      // Only recreate texture if color or count changed significantly
      const currentColorHex = existing.lastColorHex || "";
      const newColorHex = color.getHexString();
      const currentCount = existing.lastCount || 0;
      const newCount = ssidData.detectionCount;

      if (
        currentColorHex !== newColorHex ||
        Math.abs(currentCount - newCount) > 5
      ) {
        // Recreate texture with new color and count
        const spriteData = this.createTextSpriteData(
          ssidData.name,
          fontSize,
          color,
          newCount,
          ssidData.lastSeen,
        );

        sprite.material.map.dispose();
        sprite.material.map = spriteData.texture;
        sprite.material.map.needsUpdate = true;

        existing.lastColorHex = newColorHex;
        existing.lastCount = newCount;
        existing.lastSeen = ssidData.lastSeen;
      }

      // Update velocity for floating animation (gentler)
      existing.velocity.x += (Math.random() - 0.5) * 0.005;
      existing.velocity.y += (Math.random() - 0.5) * 0.005;
      existing.velocity.z += (Math.random() - 0.5) * 0.005;

      // Dampen velocity more aggressively
      existing.velocity.multiplyScalar(0.95);

      // Keep within bounds
      const dist = sprite.position.length();
      if (dist > this.cloudRadius * 0.8) {
        existing.velocity.multiplyScalar(-0.3);
      }

      // Update data
      existing.data = ssidData;
    } else {
      // Create new sprite
      const spriteData = this.createTextSpriteData(
        ssidData.name,
        fontSize,
        color,
        ssidData.detectionCount,
        ssidData.lastSeen,
      );
      const sprite = new THREE.Sprite(spriteData.material);
      const position = this.getCloudPosition(ssidData.lastSeen);
      sprite.position.copy(position);
      sprite.scale.copy(spriteData.scale);

      this.scene.add(sprite);

      this.ssidSprites.set(ssidData.name, {
        sprite,
        data: ssidData,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 0.02,
          (Math.random() - 0.5) * 0.02,
          (Math.random() - 0.5) * 0.02,
        ),
        baseY: position.y,
        baseZ: position.z,
        phase: Math.random() * Math.PI * 2,
        lastColorHex: color.getHexString(),
        lastCount: ssidData.detectionCount,
        lastSeen: ssidData.lastSeen,
        targetZ: position.z,
      });
    }
  }

  /**
   * Measure text dimensions
   * @param {string} text - Text to measure
   * @param {number} fontSize - Font size
   * @returns {Object} { width, height }
   */
  measureText(text, fontSize) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.font = `bold ${fontSize}px JetBrains Mono, monospace`;
    const metrics = context.measureText(text);
    return {
      width: metrics.width + 80, // Add padding
      height: fontSize * 1.5,
    };
  }

  /**
   * Format time ago string
   * @param {number} timestamp - Timestamp in ms
   * @returns {string} Formatted time ago string
   */
  formatTimeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);

    if (minutes < 1) return "nu";
    if (minutes < 60) return `${minutes}m`;
    if (hours < 4) return `${hours}u`;
    return null; // Don't show if older than 4 hours
  }

  /**
   * Create text sprite data (texture, material, scale)
   * @param {string} text - SSID name
   * @param {number} fontSize - Font size
   * @param {THREE.Color} color - Text color
   * @param {number} detectionCount - Number of detections
   * @param {number} lastSeen - Timestamp of last detection
   * @returns {Object} { texture, material, scale }
   */
  createTextSpriteData(
    text,
    fontSize,
    color,
    detectionCount = 0,
    lastSeen = 0,
  ) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    // Use higher resolution for crisp text when zooming
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
    const canvasScale = pixelRatio * 2; // Extra scale for even sharper text

    // Measure text width to determine canvas size
    context.font = `bold ${fontSize}px JetBrains Mono, monospace`;
    const textMetrics = context.measureText(text);
    const textWidth = textMetrics.width;

    // Dynamic canvas width based on text length (with padding)
    const padding = 40;
    const baseWidth = Math.max(256, Math.ceil(textWidth + padding * 2));
    const baseHeight = Math.ceil(fontSize * 1.5); // Height for name + small counter

    // Scale up canvas for higher resolution
    canvas.width = baseWidth * canvasScale;
    canvas.height = baseHeight * canvasScale;

    // Scale context to draw at correct size
    context.scale(canvasScale, canvasScale);

    // Clear canvas
    context.clearRect(0, 0, baseWidth, baseHeight);

    // Draw SSID name with glow effect (centered)
    context.font = `bold ${fontSize}px JetBrains Mono, monospace`;
    context.textAlign = "center";
    context.textBaseline = "middle";

    // Glow effect
    context.shadowColor = `#${color.getHexString()}`;
    context.shadowBlur = 20;
    context.fillStyle = `#${color.getHexString()}`;
    context.fillText(text, baseWidth / 2, baseHeight * 0.45);

    // Draw again for sharper text
    context.shadowBlur = 0;
    context.fillText(text, baseWidth / 2, baseHeight * 0.45);

    // Draw detection count and time ago (subtle, smaller, below the name)
    if (detectionCount > 0) {
      const counterFontSize = Math.max(10, fontSize * 0.35);
      context.font = `bold ${counterFontSize}px JetBrains Mono, monospace`;
      context.fillStyle = "rgba(255, 255, 255, 0.6)";
      context.shadowBlur = 0;

      const timeAgo = this.formatTimeAgo(lastSeen);
      const counterText = timeAgo
        ? `${detectionCount}x • ${timeAgo}`
        : `${detectionCount}x`;

      context.fillText(counterText, baseWidth / 2, baseHeight * 0.82);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const spriteScaleValue = fontSize / 10;
    const aspectRatio = baseWidth / baseHeight;
    const spriteScale = new THREE.Vector3(
      spriteScaleValue * aspectRatio,
      spriteScaleValue,
      1,
    );

    return { texture, material, scale: spriteScale };
  }

  /**
   * Update the cloud with new SSID data
   * @param {Array} ssidList - Array of SSID data objects
   */
  update(ssidList) {
    if (!this.isInitialized) {
      this.init();
    }

    const maxCount = Math.max(...ssidList.map((s) => s.detectionCount), 1);

    // Update or create SSID sprites
    ssidList.forEach((ssidData) => {
      this.createOrUpdateSSID(ssidData, maxCount);
    });

    // Remove sprites for SSIDs no longer in list
    const currentSSIDs = new Set(ssidList.map((s) => s.name));
    this.ssidSprites.forEach((obj, ssid) => {
      if (!currentSSIDs.has(ssid)) {
        this.scene.remove(obj.sprite);
        obj.sprite.material.map.dispose();
        obj.sprite.material.dispose();
        this.ssidSprites.delete(ssid);
      }
    });
  }

  /**
   * Animation loop
   */
  animate() {
    this.animationId = requestAnimationFrame(() => this.animate());

    if (this.controls) {
      this.controls.update();
    }
    // Animate SSID sprites with depth based on recency
    const time = Date.now() * 0.001;
    const now = Date.now();

    // Calculate repulsion forces between sprites
    const sprites = Array.from(this.ssidSprites.values());
    const repulsionStrength = 0.2;
    const minDistance = 12;
    const containmentStrength = 0.02;
    const centeringStrength = 0.005;

    for (let i = 0; i < sprites.length; i++) {
      for (let j = i + 1; j < sprites.length; j++) {
        const objA = sprites[i];
        const objB = sprites[j];

        const dx = objA.sprite.position.x - objB.sprite.position.x;
        const dy = objA.sprite.position.y - objB.sprite.position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < minDistance && dist > 0.01) {
          const force = ((minDistance - dist) / dist) * repulsionStrength;
          const fx = dx * force;
          const fy = dy * force;

          objA.sprite.position.x += fx;
          objA.sprite.position.y += fy;
          objB.sprite.position.x -= fx;
          objB.sprite.position.y -= fy;
        }
      }
    }

    // Apply containment and centering forces
    sprites.forEach((obj) => {
      const pos = obj.sprite.position;
      const distFromCenter = Math.sqrt(pos.x * pos.x + pos.y * pos.y);

      // Containment force - push back if too far from center
      if (distFromCenter > this.cloudRadius * 0.7) {
        const excess = distFromCenter - this.cloudRadius * 0.7;
        const force = excess * containmentStrength;
        pos.x -= (pos.x / distFromCenter) * force;
        pos.y -= (pos.y / distFromCenter) * force;
      }

      // Gentle centering force
      pos.x -= pos.x * centeringStrength;
      pos.y -= pos.y * centeringStrength;
    });

    this.ssidSprites.forEach((obj) => {
      const age = now - obj.data.lastSeen;
      const maxAge = 30000; // 30 seconds for full transition
      const recency = Math.max(0, 1 - age / maxAge);

      // Target Z position: recent = front (positive), old = back (negative)
      const targetZ = recency * 20 - (1 - recency) * 15;

      // Smooth transition to target depth
      obj.sprite.position.z = THREE.MathUtils.lerp(
        obj.sprite.position.z,
        targetZ,
        0.03,
      );

      // Floating animation (Y axis) - gentler for older items
      const floatAmplitude = 0.3 + recency * 0.4;
      obj.sprite.position.y =
        obj.baseY + Math.sin(time + obj.phase) * floatAmplitude;

      // Horizontal drift - more spread for older items
      const driftSpeed = 0.01 + (1 - recency) * 0.02;
      obj.sprite.position.x += Math.sin(time * 0.5 + obj.phase) * driftSpeed;

      // Keep within horizontal bounds
      const horizontalDist = Math.sqrt(
        obj.sprite.position.x * obj.sprite.position.x +
          obj.sprite.position.y * obj.sprite.position.y,
      );
      if (horizontalDist > this.cloudRadius * 0.85) {
        const scale = (this.cloudRadius * 0.85) / horizontalDist;
        obj.sprite.position.x *= scale;
        obj.sprite.position.y *= scale;
      }
    });

    // Rotate ambient particles
    if (this.ambientParticles) {
      this.ambientParticles.rotation.y += 0.0005;
      this.ambientParticles.rotation.x += 0.0002;
    }

    // Update twinkling particles
    this.updateTwinkles();

    // Render
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Handle window resize
   */
  onResize() {
    if (!this.container || !this.camera || !this.renderer) return;

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * Clear all SSID sprites
   */
  clear() {
    this.ssidSprites.forEach((obj) => {
      this.scene.remove(obj.sprite);
      obj.sprite.material.map.dispose();
      obj.sprite.material.dispose();
    });
    this.ssidSprites.clear();
  }

  /**
   * Dispose of resources
   */
  dispose() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }

    this.clear();

    if (this.ambientParticles) {
      this.scene.remove(this.ambientParticles);
      this.ambientParticles.geometry.dispose();
      this.ambientParticles.material.dispose();
    }

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement && this.renderer.domElement.parentNode) {
        this.renderer.domElement.parentNode.removeChild(
          this.renderer.domElement,
        );
      }
    }

    this.isInitialized = false;
  }
}
