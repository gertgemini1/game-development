// @ts-nocheck — three.js preview
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Assets } from '../game/assets';
import { buildGun } from '../game/gunModels';
import { WEAPONS } from '../game/weapons';

let shared: Assets | null = null;

/** Slowly turning studio render of a weapon model. */
export function GunPreview({ id }: { id: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef<any>(null);
  useEffect(() => {
    const canvas = ref.current!; const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio)); r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.1;
    shared ??= new Assets(r.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xfff1e0, 2.5); key.position.set(2, 3, 2); const rim = new THREE.DirectionalLight(0xff8a3a, 3); rim.position.set(-3, 1, -2); scene.add(key, rim);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20); const pivot = new THREE.Group(); scene.add(pivot);
    let raf = 0; const t0 = performance.now();
    const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    const loop = () => { raf = requestAnimationFrame(loop); pivot.rotation.y = Math.PI / 2 + Math.sin((performance.now() - t0) / 2500) * 0.6; r.render(scene, cam); };
    loop(); state.current = { pivot, cam };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); r.dispose(); pm.dispose(); };
  }, []);
  useEffect(() => {
    let live = true;
    buildGun(shared!, WEAPONS[id]).then(g => {
      const st = state.current; if (!live || !st) return; st.pivot.clear();
      const obj = g.group.clone(); const box = new THREE.Box3().setFromObject(obj); const c = box.getCenter(new THREE.Vector3()); obj.position.sub(c); st.pivot.add(obj);
      const size = box.getSize(new THREE.Vector3()).length(); st.cam.position.set(0, size * 0.25, size * 1.7); st.cam.lookAt(0, 0, 0);
    });
    return () => { live = false; };
  }, [id]);
  return <canvas ref={ref} className="h-full w-full" />;
}
