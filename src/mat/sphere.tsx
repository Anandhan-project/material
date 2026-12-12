import { type RefObject, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const COUNT = 5000;

// Sand splash tuning
const SPLASH_RADIUS = 1.05;    // How wide the pointer affects particles
const SPLASH_STRENGTH = 7.0;   // Outward burst force when swiping through sand
const SWIPE_DRAG = 2.2;        // How much particles get flung in the pointer's direction
const HOVER_PUSH = 3.5;        // Gentle parting force when pointer rests still
const SPRING_BACK = 4.5;       // How fast splashed particles return to shape
const DAMPING = 2.6;           // Air/sand resistance (lower = longer splash flight)

// Build two shapes: sphere and cube, plus per-grain randomness
function buildShapes(count: number) {
  const sphere = new Float32Array(count * 3);
  const cube = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Sphere (radius 2)
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = 2;
    const sx = r * Math.sin(phi) * Math.cos(theta);
    const sy = r * Math.sin(phi) * Math.sin(theta);
    const sz = r * Math.cos(phi);

    sphere[i * 3] = sx;
    sphere[i * 3 + 1] = sy;
    sphere[i * 3 + 2] = sz;

    positions[i * 3] = sx;
    positions[i * 3 + 1] = sy;
    positions[i * 3 + 2] = sz;

    // Cube (side 3)
    cube[i * 3] = (Math.random() - 0.5) * 3;
    cube[i * 3 + 1] = (Math.random() - 0.5) * 3;
    cube[i * 3 + 2] = (Math.random() - 0.5) * 3;

    seeds[i] = Math.random();
  }
  return { sphere, cube, positions, velocities, seeds };
}

type Props = {
  /** Scroll progress 0 → 1, passed from the parent */
  progress: RefObject<number>;
};

export function ParticleMorph({ progress }: Props) {
  const pointsRef = useRef<THREE.Points>(null);
  const pointerState = useRef({ ndcX: 0, ndcY: 0, active: false, hasPrev: false });
  const prevWorldHit = useRef(new THREE.Vector3());

  // Reusable math objects (zero allocations inside useFrame)
  const math = useMemo(
    () => ({
      ndc: new THREE.Vector2(),
      raycaster: new THREE.Raycaster(),
      hitPlane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
      worldHit: new THREE.Vector3(),
      worldVel: new THREE.Vector3(),
      localVel: new THREE.Vector3(),
      invMatrix: new THREE.Matrix4(),
      normalMatrix: new THREE.Matrix3(),
      localRay: new THREE.Ray(),
    }),
    [],
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerState.current.ndcX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerState.current.ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
      pointerState.current.active = true;
    };
    const onPointerLeave = () => {
      pointerState.current.active = false;
      pointerState.current.hasPrev = false;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("blur", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onPointerLeave);
    };
  }, []);

  const sim = useMemo(() => {
    const data = buildShapes(COUNT);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(data.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", posAttr);
    return { ...data, geo, posAttr };
  }, []);

  useEffect(() => {
    return () => sim.geo.dispose();
  }, [sim.geo]);

  const uniforms = useMemo(
    () => ({
      uSize: { value: 16 },
    }),
    [],
  );

  const currentScroll = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const points = pointsRef.current;
    if (!points) return;

    // Gentle continuous rotation
    points.rotation.y += dt * 0.12;
    points.rotation.x += dt * 0.05;
    points.updateMatrixWorld();

    // Smooth scroll morph progress
    currentScroll.current += (progress.current - currentScroll.current) * Math.min(1, dt * 5);
    const morph = currentScroll.current;
    const t = state.clock.elapsedTime;

    // Compute pointer ray & swipe velocity in mesh-local space
    let pointerActive = pointerState.current.active;
    let speed = 0;

    if (pointerActive) {
      math.ndc.set(pointerState.current.ndcX, pointerState.current.ndcY);
      math.raycaster.setFromCamera(math.ndc, state.camera);

      // Face hitPlane toward camera through origin for pointer velocity
      state.camera.getWorldDirection(math.hitPlane.normal).negate();
      math.hitPlane.constant = 0;

      if (math.raycaster.ray.intersectPlane(math.hitPlane, math.worldHit)) {
        if (pointerState.current.hasPrev && dt > 0.0001) {
          math.worldVel.subVectors(math.worldHit, prevWorldHit.current).divideScalar(dt);
          if (math.worldVel.length() > 25) {
            math.worldVel.setLength(25);
          }
        } else {
          math.worldVel.set(0, 0, 0);
          pointerState.current.hasPrev = true;
        }
        prevWorldHit.current.copy(math.worldHit);

        math.invMatrix.copy(points.matrixWorld).invert();
        math.localRay.copy(math.raycaster.ray).applyMatrix4(math.invMatrix);
        math.normalMatrix.getNormalMatrix(math.invMatrix);
        math.localVel.copy(math.worldVel).applyMatrix3(math.normalMatrix);
        speed = math.localVel.length();
      } else {
        pointerActive = false;
      }
    }

    const ox = math.localRay.origin.x;
    const oy = math.localRay.origin.y;
    const oz = math.localRay.origin.z;
    const dx = math.localRay.direction.x;
    const dy = math.localRay.direction.y;
    const dz = math.localRay.direction.z;
    const lvx = math.localVel.x;
    const lvy = math.localVel.y;
    const lvz = math.localVel.z;

    const { sphere, cube, positions, velocities, seeds } = sim;
    const dampingFactor = Math.exp(-DAMPING * dt);

    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3;
      const seed = seeds[i];

      // Rest target position (morphed shape + subtle organic drift)
      const sx = sphere[i3];
      const sy = sphere[i3 + 1];
      const sz = sphere[i3 + 2];
      const phase = sx * 2.1 + sy * 1.7 + sz * 1.3;

      const tx = sx + (cube[i3] - sx) * morph + Math.sin(t * 1.2 + phase) * 0.06;
      const ty = sy + (cube[i3 + 1] - sy) * morph + Math.cos(t * 1.0 + phase * 1.3) * 0.06;
      const tz = sz + (cube[i3 + 2] - sz) * morph + Math.sin(t * 0.9 + phase * 0.7) * 0.06;

      let px = positions[i3];
      let py = positions[i3 + 1];
      let pz = positions[i3 + 2];

      let vx = velocities[i3];
      let vy = velocities[i3 + 1];
      let vz = velocities[i3 + 2];

      // Sand splash interaction along pointer ray
      if (pointerActive) {
        const toPx = px - ox;
        const toPy = py - oy;
        const toPz = pz - oz;
        const proj = toPx * dx + toPy * dy + toPz * dz;

        const rx = toPx - dx * proj;
        const ry = toPy - dy * proj;
        const rz = toPz - dz * proj;
        const distSq = rx * rx + ry * ry + rz * rz;

        if (distSq < SPLASH_RADIUS * SPLASH_RADIUS) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / SPLASH_RADIUS;
          const weight = falloff * falloff;

          const invDist = dist > 0.0001 ? 1 / dist : 0;
          const nx = invDist ? rx * invDist : Math.cos(seed * Math.PI * 2);
          const ny = invDist ? ry * invDist : Math.sin(seed * Math.PI * 2);
          const nz = invDist ? rz * invDist : 0;

          // Gentle parting while stationary + big splash impulse when swiping
          const push = weight * HOVER_PUSH * dt;
          const splash = weight * speed * SPLASH_STRENGTH * dt * (0.6 + 0.8 * seed);

          // Per-grain angular scatter for sandy spray
          const scatterAngle = seed * 6.28318 + t * 7.0;
          const scatter = splash * 0.45;

          vx += nx * (push + splash) + lvx * weight * SWIPE_DRAG * dt + Math.cos(scatterAngle) * scatter;
          vy += ny * (push + splash) + lvy * weight * SWIPE_DRAG * dt + Math.sin(scatterAngle) * scatter;
          vz += nz * (push + splash) + lvz * weight * SWIPE_DRAG * dt + (seed - 0.5) * scatter;
        }
      }

      // Spring back toward morphed target (slightly varied per grain)
      const spring = SPRING_BACK * (0.75 + 0.5 * seed) * dt;
      vx += (tx - px) * spring;
      vy += (ty - py) * spring;
      vz += (tz - pz) * spring;

      // Apply drag and integrate position
      vx *= dampingFactor;
      vy *= dampingFactor;
      vz *= dampingFactor;

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;

      velocities[i3] = vx;
      velocities[i3 + 1] = vy;
      velocities[i3 + 2] = vz;
    }

    sim.posAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={sim.geo}>
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={`
          uniform float uSize;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = uSize / -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `}
        fragmentShader={`
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            if (length(c) > 0.5) discard;
            gl_FragColor = vec4(vec3(0.6), 0.55);
          }
        `}
        transparent
        depthWrite={false}
      />
    </points>
  );
}
