import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
export const box = (x: number, y: number, z: number) => new T.BoxGeometry(x, y, z);
export const drum = (r: number, h: number, top = r, n = 8) => new T.CylinderGeometry(top, r, h, n);
export const gem = (r: number) => new T.OctahedronGeometry(r);
export const ring = (r: number, t: number, n = 12) => new T.TorusGeometry(r, t, 5, n);

export function part(shape: T.BufferGeometry, color: number, y = 0, x = 0, z = 0) {
  const g = shape.index ? shape.toNonIndexed() : shape;
  g.translate(x, y, z);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const tint = new T.Color(color);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  return g;
}
export function model(...parts: T.BufferGeometry[]) {
  return mergeGeometries(parts);
}
export const pair = (pieces: (sign: number) => T.BufferGeometry[]) => [-1, 1].flatMap(pieces);
