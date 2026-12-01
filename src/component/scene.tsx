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
