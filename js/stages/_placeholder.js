// Placeholder used until a real stage module exists. Also the reference template for stage authors.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { makeScene, makeCamera, grid, rect, label, reveal, seg, ease } from '../cad.js';

export function placeholder(meta) {
  let box, cam;
  return {
    ...meta,
    async build(ctx) {
      const scene = makeScene();
      scene.add(grid(60, 1, 10));
      box = rect(10, 6, PAL.line);
      scene.add(box);
      const l = label(`${meta.sheet} ${meta.title}\n(under construction)`, { height: 1.4, color: PAL.label });
      l.position.set(0, 1.2, 0); scene.add(l);
      cam = makeCamera(40);
      return { scene, camera: cam };
    },
    update(t) {
      reveal(box, ease.out(seg(t, 0.05, 0.5)));
      cam.position.set(Math.sin(t * 2) * 6, 14 - t * 4, 16);
      cam.lookAt(0, 0, 0);
    },
    readout: t => `t ${t.toFixed(2)}`,
  };
}
