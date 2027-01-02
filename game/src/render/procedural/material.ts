import * as T from "three";
import { styles, type World } from "./themes";
import { Rng } from "../../core/rng";

export const atlasSize = 512;
// One tile per UV square. Raised edges, broken mortar and an inset key fret.
export function masonry(floor: boolean, world: World) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = atlasSize;
  const c = canvas.getContext("2d")!;
  const rng = new Rng(floor ? 183 : 327);
  const style = styles[world];
  c.fillStyle = floor ? style.path : style.tile;
  c.fillRect(0, 0, 512, 512);
  const stroke = (color: string, width: number, points: number[]) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  };
  if (world !== "qin") {
    const accent = floor ? "#25333561" : style.highlight + "79";
    const base = floor ? "#2b3a465f" : "#10192893";
    const line = (pts: number[], w = 8) => stroke(accent, w, pts);
    const frame = (inset: number, color: string, width: number) => {
      c.lineWidth = width;
      c.strokeStyle = color;
      c.strokeRect(inset, inset, 512 - 2 * inset, 512 - 2 * inset);
    };
    frame(6, base, 14);
    frame(18, "#ffefbf44", 6);
    if (world === "inca") {
      // Bevels on the stone faces; stair-step corners on the terraces.
      frame(39, base, 4);
      for (let i = 0; i < 4; i++) {
        line([35, 166, 79, 166, 79, 116, 118, 116, 118, 77, 165, 77, 165, 36], 13);
        c.translate(512, 0);
        c.rotate(Math.PI / 2);
      }
      if (!floor) {
        stroke("#efffa737", 22, [42, 400, 42, 42, 461, 42]);
        stroke("#1727206b", 22, [42, 461, 461, 461, 461, 42]);
        frame(116, "#14271639", 6);
      }
    } else if (world === "egypt") {
      frame(30, accent, 5);
      for (let i = 0; i < 3; i++) {
        const y = 125 + i * 126;
        stroke("#b96a3930", 6, [12, y, 117, y + 6, 246, y, 498, y - 3]);
      }
      for (let i = 0; i < 2; i++) {
        line([52, 68, 459, 68], 5);
        for (let x = 74; x < 455; x += 48) line([x, 44, x + 13, 61, x + 26, 44], 7);
        c.translate(512, 512);
        c.rotate(Math.PI);
      }
      if (!floor) {
        c.fillStyle = "#69402836";
        c.fillRect(106, 121, 300, 275);
        c.globalAlpha = 0.52;
        line([132, 229, 202, 171, 288, 171, 386, 233, 302, 258, 226, 258, 132, 229], 12);
        line([280, 255, 312, 324, 280, 345, 249, 322], 14);
        c.beginPath();
        c.arc(254, 217, 28, 0, Math.PI * 2);
        c.fillStyle = accent;
        c.fill();
        c.globalAlpha = 1;
      }
    } else if (world === "angkor") {
      for (let j = 0; j < 4; j++) {
        line([34, 201, 34, 36, 194, 36], 6);
        c.beginPath();
        c.arc(87, 96, 36, 0, 5.6);
        c.stroke();
        if (!floor)
          for (let k = 0; k < 37; k++) {
            c.fillStyle = k % 2 ? "#82a14845" : "#28493564";
            c.beginPath();
            c.arc(45 + rng.next() * 370, rng.next() * 53, 4 + rng.next() * 17, 0, Math.PI * 2);
            c.fill();
          }
        c.translate(512, 0);
        c.rotate(Math.PI / 2);
      }
    } else if (world === "atlantis") {
      c.lineWidth = 5;
      c.strokeStyle = floor ? "#d6ffff90" : "#7affff56";
      for (let y = 47; y < 495; y += 73) {
        c.beginPath();
        c.moveTo(12, y);
        c.bezierCurveTo(184, y - 106, 346, y + 106, 500, y);
        c.stroke();
      }
      frame(31, accent, 5);
      const shine = c.createLinearGradient(64, 18, 359, 420);
      shine.addColorStop(0, "#38f6e738");
      shine.addColorStop(0.65, "#1178c308");
      shine.addColorStop(1, "#17107943");
      c.fillStyle = shine;
      c.fillRect(0, 0, 512, 512);
    } else {
      frame(38, accent, 4);
      for (let i = 0; i < 4; i++) {
        line([70, 120, 70, 70, 120, 70]);
        c.translate(512, 0);
        c.rotate(Math.PI / 2);
      }
      c.beginPath();
      c.arc(256, 256, 92, 0, Math.PI * 2);
      c.stroke();
      line([256, 211, 301, 256, 256, 301, 211, 256, 256, 211], 4);
    }
  } else if (!floor) {
    for (let j = 0; j < 4; j++)
      for (let i = -1; i < 2; i++) {
        const x = i * 256 + (j % 2) * 128,
          y = j * 128;
        c.fillStyle = ["#405764", "#435964", "#475d66", "#3a505e"][Math.floor(rng.next() * 4)];
        c.fillRect(x + 2, y + 2, 252, 124);
        stroke("#94bdbe44", 4, [x + 3, y + 124, x + 3, y + 3, x + 252, y + 3]);
        stroke("#11212d99", 5, [x + 253, y, x + 253, y + 126, x + 3, y + 126]);
      }
    // Carved bronze-and-jade lozenges, worn into every other brick.
    for (let j = 0; j < 4; j++)
      for (let i = -1; i < 2; i++) {
        if ((i + j) % 2 !== 0) continue;
        const cx = i * 256 + (j % 2) * 128 + 128,
          cy = j * 128 + 64;
        stroke("#d7a55c2b", 4, [cx - 34, cy, cx, cy - 21, cx + 34, cy, cx, cy + 21, cx - 34, cy]);
        stroke("#06121c55", 4, [cx - 34, cy + 4, cx, cy + 25, cx + 34, cy + 4]);
        c.fillStyle = "#7de3c529";
        c.beginPath();
        c.arc(cx, cy, 5.5, 0, Math.PI * 2);
        c.fill();
      }
  }
  for (let i = 0; i < 5600; i++) {
    c.fillStyle = i % 2 ? "#00142112" : "#fff0cb14";
    c.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 10, 1 + rng.next() * 5);
  }
  for (let i = 0; i < 9; i++) {
    const x = rng.next() * 500,
      y = rng.next() * 500;
    stroke("#11223238", 1 + rng.next() * 3, [x, y, x + 9, y - 26, x + 5, y - 39, x + 23, y - 62]);
  }
  if (floor && world === "qin") {
    for (const margin of [8, 23, 42]) {
      c.strokeStyle = margin === 8 ? "#514b47" : "#6c685d91";
      c.lineWidth = margin === 8 ? 8 : 3;
      c.strokeRect(margin, margin, 512 - margin * 2, 512 - margin * 2);
    }
    for (let i = 0; i < 4; i++) {
      stroke("#796448bd", 7, [31, 135, 31, 31, 135, 31, 135, 69, 72, 69, 72, 118, 102, 118, 102, 99]);
      stroke("#efe1ad85", 4, [49, 152, 49, 50, 121, 50]);
      c.translate(512, 0);
      c.rotate(Math.PI / 2);
    }
    stroke("#6357444d", 4, [256, 201, 311, 256, 256, 311, 201, 256, 256, 201]);
    stroke("#e9bf7a3a", 5, [256, 207, 305, 256, 256, 305, 207, 256, 256, 207]);
    c.beginPath();
    c.arc(256, 256, 7, 0, Math.PI * 2);
    c.fillStyle = "#76e5c340";
    c.fill();
  }
  const shade = c.createRadialGradient(256, 256, 89, 256, 256, 362);
  shade.addColorStop(0, "#0d152000");
  shade.addColorStop(1, "#08172866");
  c.fillStyle = shade;
  c.fillRect(0, 0, 512, 512);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Project a single continuous pattern over the whole room, independent of
// tile orientation. Only stone surfaces catch the moving light.
export function underwaterLight(material: T.MeshLambertMaterial, clock: { value: number }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tideTime = clock;
    shader.vertexShader =
      "varying vec2 tideXZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
      tideXZ=(instanceMatrix*vec4(position,1.0)).xz;`,
      );
    shader.fragmentShader =
      "uniform float tideTime; varying vec2 tideXZ;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      vec2 wave=tideXZ*1.8+sin(tideXZ.yx*1.2+tideTime*.71);
      float rays=abs(sin(wave.x+tideTime*.38)+sin(wave.y-tideTime*.52));
      float light=1.0-smoothstep(.0,.23,rays);
      diffuseColor.rgb+=vec3(.004,.038,.048)*light;`,
      );
  };
}
