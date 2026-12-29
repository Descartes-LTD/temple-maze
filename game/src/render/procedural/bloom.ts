import * as T from "three";

// Bright pass at quarter resolution. The full-size pass only blends four
// filtered taps so the text and mini-map stay sharp on their own layers.
export class Bloom {
  private base = new T.WebGLRenderTarget(1, 1, { samples: 2 });
  private bright = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private screen = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial());
  private pixel = new T.Vector2();
  private pass(code: string) {
    return new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        source: { value: this.base.texture },
        glow: { value: this.bright.texture },
        pixel: { value: this.pixel },
      },
      vertexShader: `varying vec2 st;
        void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 st;uniform sampler2D source,glow;uniform vec2 pixel;
        vec3 blur(sampler2D tex,vec2 d){
          return .25*(texture2D(tex,st+d).rgb+texture2D(tex,st-d).rgb+
          texture2D(tex,st+vec2(-d.x,d.y)).rgb+texture2D(tex,st+vec2(d.x,-d.y)).rgb);
        }
        void main(){${code}}`,
    });
  }
  private extract = this.pass(`vec3 x=blur(source,pixel*1.2);
    gl_FragColor=vec4(max(x-.56,vec3(0.)),1.);`);
  private combine = this.pass(`vec3 x=texture2D(source,st).rgb;
    gl_FragColor=vec4(x+blur(glow,pixel*4.)*.48+blur(glow,pixel*10.)*.28,1.);
    #include <colorspace_fragment>
  `);
  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
    const { width: w, height: h } = renderer.domElement;
    this.base.setSize(w, h);
    this.bright.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.pixel.set(1 / w, 1 / h);
    renderer.setRenderTarget(this.base);
    renderer.render(scene, camera);
    renderer.setRenderTarget(this.bright);
    this.screen.material = this.extract;
    renderer.render(this.screen, this.camera);
    renderer.setRenderTarget(null);
    this.screen.material = this.combine;
    renderer.render(this.screen, this.camera);
  }
  release() {
    this.base.dispose();
    this.bright.dispose();
  }
}
