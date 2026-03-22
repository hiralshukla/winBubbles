'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const NUM_BUBBLES = 22;
const BUBBLE_TEXTURES = 6;
const RADIUS = 90;           // pixels — visual/geometry radius
const COLLIDER_RADIUS = 0.55 * RADIUS; // smaller to match the visible circle inside the square PNG
const SPEED = 1.2;           // pixels per frame (at 60fps)

interface Bubble {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  r: number; // radius in pixels
  vx: number;
  vy: number;
  wobbleOffset: number;
  wobbleSpeed: number;
  wobbleAmp: number;
}

interface Props {
  className?: string;
}

function randomBetween(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

export default function BubblesScreensaver({ className = '' }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let W = mount.clientWidth;
    let H = mount.clientHeight;

    // ── Renderer ──────────────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(W, H);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    // ── Orthographic camera exactly matching pixel dimensions ─────────────────
    // left=0, right=W, top=0, bottom=H  (y increases downward like screen coords)
    const camera = new THREE.OrthographicCamera(0, W, H, 0, -10, 10);

    const scene = new THREE.Scene();

    // ── Load textures ─────────────────────────────────────────────────────────
    const loader = new THREE.TextureLoader();
    const textures: THREE.Texture[] = Array.from({ length: BUBBLE_TEXTURES }, (_, i) =>
      loader.load(`/bubbles/bubble${i + 1}.png`)
    );

    // ── Create bubbles ────────────────────────────────────────────────────────
    const bubbles: Bubble[] = [];

    for (let i = 0; i < NUM_BUBBLES; i++) {
      const r = RADIUS;
      const texture = textures[Math.floor(Math.random() * textures.length)];

      // PlaneGeometry sized to diameter — no scaling tricks, just set size directly
      const geometry = new THREE.PlaneGeometry(r * 2, r * 2);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.01,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>(
        geometry,
        material
      );

      mesh.position.set(
        randomBetween(r, W - r),
        randomBetween(r, H - r),
        randomBetween(-1, 1)
      );

      const angle = Math.random() * Math.PI * 2;
      const speed = SPEED * randomBetween(0.6, 1.4);

      bubbles.push({
        mesh,
        r: COLLIDER_RADIUS,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        wobbleOffset: Math.random() * Math.PI * 2,
        wobbleSpeed: randomBetween(0.5, 1.2),
        wobbleAmp: randomBetween(0.008, 0.018),
      });

      scene.add(mesh);
    }

    // ── Animation loop ────────────────────────────────────────────────────────
    let animId: number;
    let lastTime = performance.now();

    const animate = (now: number): void => {
      animId = requestAnimationFrame(animate);

      const dt = Math.min((now - lastTime) / 16.67, 3);
      lastTime = now;

      // Move
      bubbles.forEach((b) => {
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y += b.vy * dt;

        // Subtle wobble — uniform scale so shape never distorts
        const wobble = 1 + b.wobbleAmp * Math.sin(now * 0.001 * b.wobbleSpeed + b.wobbleOffset);
        b.mesh.scale.setScalar(wobble);

      });

      // Wall bounce
      bubbles.forEach((b) => {
        const p = b.mesh.position;
        if (p.x - b.r < 0) { p.x = b.r;     b.vx =  Math.abs(b.vx); }
        if (p.x + b.r > W) { p.x = W - b.r; b.vx = -Math.abs(b.vx); }
        if (p.y - b.r < 0) { p.y = b.r;     b.vy =  Math.abs(b.vy); }
        if (p.y + b.r > H) { p.y = H - b.r; b.vy = -Math.abs(b.vy); }
      });

      // 2D circle-circle collision
      for (let i = 0; i < bubbles.length; i++) {
        for (let j = i + 1; j < bubbles.length; j++) {
          const a = bubbles[i];
          const b = bubbles[j];

          const dx = b.mesh.position.x - a.mesh.position.x;
          const dy = b.mesh.position.y - a.mesh.position.y;
          const distSq = dx * dx + dy * dy;
          const minDist = a.r + b.r;

          if (distSq < minDist * minDist && distSq > 0) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;

            // Separate — push each bubble out by half the overlap
            const overlap = (minDist - dist) / 2;
            a.mesh.position.x -= nx * overlap;
            a.mesh.position.y -= ny * overlap;
            b.mesh.position.x += nx * overlap;
            b.mesh.position.y += ny * overlap;

            // Only exchange velocity if they're approaching each other
            const dvx = b.vx - a.vx;
            const dvy = b.vy - a.vy;
            const dot = dvx * nx + dvy * ny;

            if (dot < 0) {
              // Dampen slightly so collisions don't compound energy
              const restitution = 0.85;
              const impulse = dot * restitution;
              a.vx += impulse * nx;
              a.vy += impulse * ny;
              b.vx -= impulse * nx;
              b.vy -= impulse * ny;
            }
          }
        }
      }

      renderer.render(scene, camera);
    };

    animate(performance.now());

    // ── Resize ────────────────────────────────────────────────────────────────
    const onResize = (): void => {
      W = mount.clientWidth;
      H = mount.clientHeight;
      renderer.setSize(W, H);
      camera.right = W;
      camera.top = H;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onResize);

    // ── Cleanup ───────────────────────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      bubbles.forEach(({ mesh }) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={className}
      style={{ width: '100%', height: '100%', background: '#000', overflow: 'hidden' }}
    />
  );
}