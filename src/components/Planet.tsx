import { Float } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { WorldId } from "../App";

type Props = {
  id: WorldId;
  position: [number, number, number];
  radius: number;
  color: string;
  accent: string;
  onSelect: (id: WorldId) => void;
  isSelected: boolean;
  isTransitioning: boolean;
};

function makeSurfaceTexture(base: string, accent: string, seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let value = seed;
  const random = () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };

  for (let i = 0; i < 1800; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const r = 2 + random() * 34;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (1.3 + random()), r * 0.55, random() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.025 + random() * 0.13;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fine surface grain gives each world a subtly individual, tactile finish.
  for (let i = 0; i < 12000; i++) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    ctx.fillStyle = random() > 0.5 ? "#ffffff" : "#000000";
    ctx.globalAlpha = random() * 0.09;
    ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 2);
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export default function Planet({
  id, position, radius, color, accent, onSelect, isSelected, isTransitioning,
}: Props) {
  const [hovered, setHovered] = useState(false);
  const group = useRef<THREE.Group>(null);
  const texture = useMemo(() => makeSurfaceTexture(color, accent, id === "past" ? 11 : id === "future" ? 29 : 47), [color, accent, id]);

  useFrame((_, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * (isSelected ? 0.34 : 0.12);
      group.current.rotation.x = Math.sin(performance.now() * 0.00018) * 0.035;
      const target = isTransitioning && isSelected ? 1.13 : hovered && !isTransitioning ? 1.055 : 1;
      group.current.scale.lerp(new THREE.Vector3(target, target, target), 1 - Math.exp(-delta * 5));
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (!isTransitioning) onSelect(id);
  };

  return (
    <Float speed={0.75} rotationIntensity={0.08} floatIntensity={0.2}>
      <group ref={group} position={position}>
        <mesh
          onClick={handleClick}
          onPointerOver={(event) => {
            event.stopPropagation();
            if (!isTransitioning) {
              setHovered(true);
              document.body.style.cursor = "pointer";
            }
          }}
          onPointerOut={() => {
            setHovered(false);
            document.body.style.cursor = "auto";
          }}
        >
          <sphereGeometry args={[radius, 96, 96]} />
          <meshStandardMaterial map={texture} roughness={0.92} metalness={0.02} />
        </mesh>
        <mesh scale={1.055}>
          <sphereGeometry args={[radius, 64, 64]} />
          <meshBasicMaterial
            color={accent}
            transparent
            opacity={hovered ? 0.16 : 0.075}
            side={THREE.BackSide}
          />
        </mesh>
        <pointLight color={accent} intensity={hovered ? 1.5 : 0.75} distance={radius * 6} />
      </group>
    </Float>
  );
}
