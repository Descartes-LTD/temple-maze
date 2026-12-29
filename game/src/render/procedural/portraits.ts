import * as T from "three";

// Use the same geometry as the maze and the existing WebGL context. Render
// only when a codex page is first opened, leaving the game canvas untouched.
export function portrait(renderer: T.WebGLRenderer, geometry: T.BufferGeometry) {
  const size = 192;
  const target = new T.WebGLRenderTarget(size, size, { colorSpace: T.SRGBColorSpace });
  const scene = new T.Scene();
  const material = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const actor = new T.Mesh(geometry, material);
  actor.rotation.set(0.28, -0.42, 0, "XYZ");
  const bounds = new T.Box3().setFromObject(actor, true);
  actor.position.sub(bounds.getCenter(new T.Vector3()));
  const radius = Math.max(...bounds.getSize(new T.Vector3()).toArray()) * 0.56;
  const camera = new T.OrthographicCamera(-radius, radius, radius, -radius, 0.1, 12);
  camera.position.z = 5;
  const sun = new T.DirectionalLight(0xffebce, 2.4);
  sun.position.set(-3, 6, 4);
  const rim = new T.DirectionalLight(0x91e5ff, 2.1);
  rim.position.set(3, 2, -1);
  scene.add(actor, sun, rim, new T.HemisphereLight(0xe2f7ff, 0xb2a3ba, 1.65));
  const old = renderer.getRenderTarget(),
    alpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(size * size * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  } finally {
    renderer.setRenderTarget(old);
    renderer.setClearAlpha(alpha);
    target.dispose();
    material.dispose();
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const result = context.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const row = (size - 1 - y) * size * 4;
    result.data.set(pixels.subarray(row, row + size * 4), y * size * 4);
  }
  context.putImageData(result, 0, 0);
  return canvas.toDataURL();
}
