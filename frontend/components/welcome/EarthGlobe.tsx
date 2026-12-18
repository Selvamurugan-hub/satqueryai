"use client";

import React, { useEffect, useRef } from "react";

const CLOUDS_IMG_URL =
  "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-clouds.png";
const EARTH_IMG_URL =
  "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg";
const BUMP_IMG_URL =
  "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png";

const CLOUDS_ALT = 0.004;
const CLOUDS_ROTATION_SPEED = -0.006; // deg/frame

export function EarthGlobe() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let animationFrameId: number | null = null;
    let isDisposed = false;
    let globeInstance: any = null;
    let handleResize: (() => void) | null = null;

    (async () => {
      const [{ default: Globe }, THREE] = await Promise.all([
        import("globe.gl"),
        import("three"),
      ]);

      if (isDisposed || !containerRef.current) return;

      const world = new Globe(containerRef.current, { animateIn: false })
        .width(containerRef.current.clientWidth)
        .height(containerRef.current.clientHeight)
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl(EARTH_IMG_URL)
        .bumpImageUrl(BUMP_IMG_URL)
        .showAtmosphere(true)
        .atmosphereColor("#38bdf8")
        .atmosphereAltitude(0.18);

      globeInstance = world;

      const controls = world.controls();
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.45;
      controls.enableZoom = false;
      controls.enablePan = false;

      // Center view slightly tilted toward Africa/Europe/Asia like the reference
      world.pointOfView({ lat: 18, lng: 28, altitude: 1.95 });

      // Add rotating cloud sphere (from vasturiano/globe.gl clouds example)
      new THREE.TextureLoader().load(CLOUDS_IMG_URL, (cloudsTexture) => {
        if (isDisposed) return;
        const clouds = new THREE.Mesh(
          new THREE.SphereGeometry(
            world.getGlobeRadius() * (1 + CLOUDS_ALT),
            75,
            75
          ),
          new THREE.MeshPhongMaterial({
            map: cloudsTexture,
            transparent: true,
            opacity: 0.85,
          })
        );
        world.scene().add(clouds);

        const rotateClouds = () => {
          if (isDisposed) return;
          clouds.rotation.y += (CLOUDS_ROTATION_SPEED * Math.PI) / 180;
          animationFrameId = requestAnimationFrame(rotateClouds);
        };
        rotateClouds();
      });

      handleResize = () => {
        if (!containerRef.current || !globeInstance) return;
        globeInstance
          .width(containerRef.current.clientWidth)
          .height(containerRef.current.clientHeight);
      };
      window.addEventListener("resize", handleResize);
    })();

    return () => {
      isDisposed = true;
      if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
      if (handleResize) window.removeEventListener("resize", handleResize);
      if (globeInstance && typeof globeInstance._destructor === "function") {
        globeInstance._destructor();
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D rotating Earth"
    />
  );
}
