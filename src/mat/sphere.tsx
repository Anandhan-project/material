import { type RefObject, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const COUNT = 3000;

// Build two shapes: sphere and cube
function buildShapes(count: number) {
  const sphere = new Float32Array(count * 3);
  const cube = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    // Sphere (radius 2)
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = 2;
    sphere[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    sphere[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    sphere[i * 3 + 2] = r * Math.cos(phi);

    // Cube (side 3)
    cube[i * 3]     = (Math.random() - 0.5) * 3;
    cube[i * 3 + 1] = (Math.random() - 0.5) * 3;
    cube[i * 3 + 2] = (Math.random() - 0.5) * 3;
  }
  return { sphere, cube };
}

type Props = {
  /** Scroll progress 0 → 1, passed from the parent */
  progress: RefObject<number>;
};

export function ParticleMorph({ progress }: Props) {
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const pointerTarget = useRef({ x: 0, y: 0, active: false });

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerTarget.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerTarget.current.y = -(e.clientY / window.innerHeight) * 2 + 1;
      pointerTarget.current.active = true;
    };
    const onPointerLeave = () => {
      pointerTarget.current.active = false;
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

  const geometry = useMemo(() => {
    const { sphere, cube } = buildShapes(COUNT);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(sphere, 3));
    geo.setAttribute("target", new THREE.BufferAttribute(cube, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  const uniforms = useMemo(
    () => ({
      uProgress: { value: 0 },
      uSize: { value: 16 },
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uHover: { value: 0 },
    }),
    [],
  );

  // Smooth the incoming progress each frame
  const current = useRef(0);

  useFrame((state, delta) => {
    // Ease toward the scroll progress (0.08 = smoothing factor)
    current.current += (progress.current - current.current) * 0.08;
    if (materialRef.current) {
      const u = materialRef.current.uniforms;
      u.uProgress.value = current.current;
      u.uTime.value = state.clock.elapsedTime;

      const pointerEase = 1 - Math.exp(-12 * delta);
      u.uPointer.value.x += (pointerTarget.current.x - u.uPointer.value.x) * pointerEase;
      u.uPointer.value.y += (pointerTarget.current.y - u.uPointer.value.y) * pointerEase;

      const hoverTarget = pointerTarget.current.active ? 1 : 0;
      const hoverEase = 1 - Math.exp(-8 * delta);
      u.uHover.value += (hoverTarget - u.uHover.value) * hoverEase;
    }
    if (pointsRef.current) {
      pointsRef.current.rotation.y += delta * 0.15;
      pointsRef.current.rotation.x += delta * 0.06;
    }
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={`
          uniform float uProgress;
          uniform float uSize;
          uniform float uTime;
          uniform vec2 uPointer;
          uniform float uHover;
          attribute vec3 target;
          void main() {
            vec3 pos = mix(position, target, uProgress);
            float phase = position.x * 2.1 + position.y * 1.7 + position.z * 1.3;
            pos += vec3(
              sin(uTime * 1.2 + phase),
              cos(uTime * 1.0 + phase * 1.3),
              sin(uTime * 0.9 + phase * 0.7)
            ) * 0.06;
            vec4 mv = modelViewMatrix * vec4(pos, 1.0);

            // Pointer repulsion in view space along the cursor ray
            vec2 pointerView = vec2(
              uPointer.x * (-mv.z) / projectionMatrix[0][0],
              uPointer.y * (-mv.z) / projectionMatrix[1][1]
            );
            vec2 diff = mv.xy - pointerView;
            float dist = length(diff);

            //radius
            float radius = 0.9;
            if (dist < radius && uHover > 0.001) {
              float t = 1.0 - dist / radius;
              float force = t * t * uHover;
              vec2 dir = dist > 0.0001 ? diff / dist : vec2(1.0, 0.0);


              //Push strength (how far particles scatter)
              mv.xy += dir * force *0.9;
              mv.z -= force * 0.2;
            }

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
