# Step-by-Step Guide: Interactive 3D Sand Particle Morphing App

Welcome! This guide walks you through how to build this entire 3D interactive particle app **from scratch**, step by step, using simple language and clear examples.

---

## What Are We Building?

Imagine a cloud of **5,000 tiny grains of sand** floating in 3D space:
1. At the top of the page, the grains form a **3D sphere (ball)**.
2. As you **scroll down the page**, the grains smoothly **morph into a 3D cube (box)**.
3. When you **move or swipe your mouse** across the screen, the grains scatter away like real sand being splashed—and then gently **spring back** into place as if tied by invisible rubber bands.

---

## How the Pieces Fit Together (Big Picture)

Before writing code, here is the simple map of our 4 main files:

| File | Role (in plain English) |
| :--- | :--- |
| `src/index.css` | Makes the background dark and removes default page margins. |
| `src/component/scrollprogress.ts` | Watches how far down you scrolled (from `0` at the top to `1` at the bottom). |
| `src/mat/sphere.tsx` | Creates the 5,000 particles, runs the morph + sand-splash physics, and draws them as soft circles. |
| `src/component/scene.tsx` | Sets up the full-screen 3D camera and canvas. |
| `src/App.tsx` | Puts the fixed 3D scene in the background and adds a tall scrollable page in front of it. |

---

## Step 1: Create a New React + TypeScript Project

Open your terminal and create a new Vite project with React and TypeScript:

```bash
npm create vite@latest my-app -- --template react-ts
cd my-app
npm install
```

Now install the 3D libraries we need:
- **`three`** — the core 3D engine (math, geometry, WebGL).
- **`@react-three/fiber`** — lets us write Three.js scenes as normal React components (`<Canvas>`, `<points>`).
- **`@types/three`** — TypeScript type helpers for Three.js.

```bash
npm install three @react-three/fiber
npm install -D @types/three
```

*(Note: If you run the React 19 version in this repo, `@react-three/fiber` v9+ works cleanly with it.)*

---

## Step 2: Set Up the Dark Background (`src/index.css`)

We want a clean, full-screen dark canvas with no white borders around the edges.

Replace `src/index.css` with:

```css
:root {
  --sans: system-ui, 'Segoe UI', Roboto, sans-serif;
  --heading: system-ui, 'Segoe UI', Roboto, sans-serif;

  font: 18px/145% var(--sans);
  letter-spacing: 0.18px;
  color-scheme: dark;
  color: #fff;
  background: #09090b;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

@media (max-width: 1024px) {
  :root {
    font-size: 16px;
  }
}

body {
  margin: 0;
  background: #09090b;
}

#root {
  width: 100%;
  min-height: 100svh;
}

h1 {
  font-family: var(--heading);
  font-weight: 500;
  font-size: 56px;
  letter-spacing: -1.68px;
  margin: 0;
}

@media (max-width: 1024px) {
  h1 {
    font-size: 36px;
  }
}
```

### Why?
- `margin: 0` on `body` removes the browser's default gap around the page.
- `#09090b` gives a deep dark zinc background so the grey/white particles stand out clearly.

---

## Step 3: Track Scroll Progress (`src/component/scrollprogress.ts`)

We need a number that tells us **how far the user has scrolled**:
- `0` = at the very top of the page (100% sphere)
- `0.5` = halfway down (halfway between sphere and cube)
- `1` = at the very bottom (100% cube)

Create `src/component/scrollprogress.ts`:

```ts
import { useEffect, useRef } from "react";

export function useScrollProgress() {
  const progress = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.current = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return progress;
}
```

### Easy Explanation
- **`max`** is the total distance you *can* scroll (`page height - screen height`).
- **`window.scrollY / max`** converts your scroll position into a clean percentage between `0` and `1`.
- **Why `useRef` instead of `useState`?**
  If we used `useState`, every tiny scroll tick would force React to re-render the component. With `useRef`, the number updates silently in memory, and our 60fps animation loop reads `progress.current` directly with zero lag!
- **`{ passive: true }`** tells the browser: *"I won't block scrolling,"* keeping page scrolling buttery smooth.

---

## Step 4: Build the 3D Particles & Sand Physics (`src/mat/sphere.tsx`)

This is the heart of the app. Let's understand each small piece before putting the full file together.

### 4A. Tuning Constants (The Control Knobs)
At the top of `src/mat/sphere.tsx`, we put easy-to-tweak numbers:

```ts
const COUNT = 5000;

// Sand splash tuning
const SPLASH_RADIUS = 1.05;    // How wide the pointer affects particles
const SPLASH_STRENGTH = 7.0;   // Outward burst force when swiping through sand
const SWIPE_DRAG = 2.2;        // How much particles get flung in the pointer's direction
const HOVER_PUSH = 3.5;        // Gentle parting force when pointer rests still
const SPRING_BACK = 4.5;       // How fast splashed particles return to shape
const DAMPING = 2.6;           // Air/sand resistance (lower = longer splash flight)
```

Think of these as sliders for how the sand feels:
- Want more particles? Increase `COUNT`.
- Want bigger splashes? Increase `SPLASH_STRENGTH`.
- Want grains to float longer before returning? Lower `DAMPING` or `SPRING_BACK`.

### 4B. Generating the Two Shapes (`buildShapes`)
Every single particle (`i` from `0` to `4999`) gets:
1. A **home position on a Sphere** (radius `2`) stored in `sphere`.
2. A **home position inside a Cube** (side length `3`, from `-1.5` to `+1.5`) stored in `cube`.
3. A **current position** (`positions`) and **current speed** (`velocities`).
4. A **personal random number** (`seeds`, between `0` and `1`) so each grain reacts slightly differently—just like real grains of sand aren't identical!

**Why `Float32Array(count * 3)`?**
Each 3D point needs 3 numbers (`x, y, z`). Instead of creating 5,000 JavaScript objects (`{ x, y, z }`), Three.js uses one flat, super-fast typed array: `[x0, y0, z0, x1, y1, z1, ...]`.

### 4C. How the Morphing Works
For any particle, finding the spot between its Sphere position (`sx`) and Cube position (`cx`) is simple blending (linear interpolation):

```ts
targetX = sphereX + (cubeX - sphereX) * morph
```

- When `morph = 0`, `targetX = sphereX`.
- When `morph = 1`, `targetX = cubeX`.
- When `morph = 0.5`, `targetX` is exactly halfway between the two!

We also add a tiny `Math.sin` / `Math.cos` wiggle so the cloud feels alive, like floating dust in sunlight.

### 4D. How the Mouse Sand-Splash Works
1. **Track the pointer**: Listen to `window` `pointermove` and convert mouse coordinates to **NDC** (Normalized Device Coordinates, from `-1` to `+1`).
2. **Shoot an invisible laser (`Raycaster`)**: From the camera through the mouse pointer into 3D space.
3. **Measure swipe speed**: Compare where the pointer hit in 3D space this frame vs. last frame (`worldVel`). Fast swipe = big splash! Still mouse = gentle parting (`HOVER_PUSH`).
4. **Push nearby grains**: In the particle loop, check how far each grain is from the pointer's laser ray. If it's closer than `SPLASH_RADIUS`:
   - Push it outward away from the ray.
   - Drag it along with the mouse's swipe direction (`SWIPE_DRAG`).
   - Add a tiny bit of random sideways spray (`scatterAngle`) so it bursts like sand.

### 4E. How Grains Return Home (Rubber-Band Physics)
Every frame (`useFrame`), for each particle:
1. **Spring force**: Pull the particle back toward its `target` position (`(tx - px) * spring`).
2. **Damping (air resistance)**: Slow down velocity slightly each frame (`vx *= dampingFactor`) so it doesn't bounce forever.
3. **Move**: Update position (`px += vx * dt`).
4. **Tell GPU**: Set `sim.posAttr.needsUpdate = true` so Three.js uploads the new positions to the graphics card.

### 4F. Drawing Soft Round Grains (Custom Shader)
By default, WebGL draws `points` as **hard squares**. Our tiny GLSL shaders fix two things:
- **Vertex Shader**: Makes particles look bigger when closer to the camera and smaller when farther away (`gl_PointSize = uSize / -mv.z`).
- **Fragment Shader**: Checks distance from the center of each square (`gl_PointCoord - 0.5`). If it's outside radius `0.5`, `discard` it—turning every square into a **circle**!

---

### Full Code for `src/mat/sphere.tsx`

Create `src/mat/sphere.tsx` and paste:

```tsx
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
```

---

## Step 5: Create the 3D Canvas Scene (`src/component/scene.tsx`)

Now let's create a component that sets up the 3D camera, background color, and drops `<ParticleMorph />` inside it.

Create `src/component/scene.tsx`:

```tsx
import { Canvas } from "@react-three/fiber";
import { ParticleMorph } from "../mat/sphere";
import { useScrollProgress } from "./scrollprogress";

export function Scene() {
  const progress = useScrollProgress();

  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 60 }}
      dpr={[1, 2]}
      style={{ position: "fixed", inset: 0 }}
    >
      <color attach="background" args={["#09090b"]} />
      <ParticleMorph progress={progress} />
    </Canvas>
  );
}
```

### Easy Explanation
- **`camera={{ position: [0, 0, 5], fov: 60 }}`**: Places the camera 5 units back looking straight at the particles (which sit at `[0, 0, 0]`).
- **`dpr={[1, 2]}`**: Keeps particles crisp on Retina/high-DPI displays without hurting performance.
- **`position: "fixed", inset: 0`**: Pins the 3D canvas to the full viewport so it stays in place while you scroll the page.

---

## Step 6: Wire Everything in `src/App.tsx`

Finally, update `src/App.tsx` so the `<Scene />` stays in the background and a tall `<main>` element gives the user room to scroll (`300vh` = 3 screen heights).

```tsx
import { Scene } from './component/scene'

function App() {
  return (
     <>
      {/* Fixed full-screen canvas behind everything */}
      <Scene />

      {/* Tall scrollable content to drive the animation */}
      <main style={{ position: "relative", height: "300vh", zIndex: 1 }}>
        <section style={{ height: "100vh" }}>
          <h1 style={{ color: "#fff", textAlign: "center", paddingTop: "40vh" }}>

          </h1>
        </section>
      </main>
    </>
  )
}

export default App
```

### Why `height: "300vh"`?
Without height, there would be no scrollbar, so `scrollprogress` would always stay at `0`. Making `<main>` `300vh` tall creates a smooth scrollable track that drives the morph from `0` (Sphere) to `1` (Cube).

---

## Step 7: Run and Test Your App!

Start the development server:

```bash
npm run dev
```

Open the local URL shown in your terminal:
1. You should see **5,000 rotating particles** shaped like a sphere.
2. **Move / swipe your mouse** over the sphere to scatter the sand grains and watch them spring back.
3. **Scroll down** the page to watch the sphere smoothly morph into a cube.

---

## Quick Cheat-Sheet: Ideas to Customize It

- **Change particle color**: In `src/mat/sphere.tsx`, edit `gl_FragColor = vec4(vec3(0.6), 0.55);` (for example, `vec4(0.4, 0.8, 1.0, 0.7)` for bright cyan!).
- **Change particle size**: Change `uSize: { value: 16 }` in `src/mat/sphere.tsx` (try `24` for bigger grains or `10` for finer dust).
- **Change particle count**: Edit `const COUNT = 5000;` at the top of `src/mat/sphere.tsx`.
- **Add scroll text**: Put headings inside extra `<section style={{ height: "100vh" }}>` blocks inside `<main>` in `src/App.tsx`.
