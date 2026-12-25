// Progressive light simulation. Each pass picks one point on the light and one
// or two bounce points, draws a hard shadow map from each, and adds the result.
// Successive passes average into true soft shadows and bounced light.
import * as THREE from "three";

export const LAYER = { view: 0, caster: 1, fixture: 2, fine: 3, coarse: 4, set: 5 }; // set: seen only in the room view
export const MAT = { plain: 1, skin: 2, suit: 3, hair: 4, eye: 5, floor: 7 };
export const PASSES = 128;
const HEAD_MAP = 768,
  WIDE_MAP = 1280,
  BOUNCE_MAP = 384;

const quadVert = `out vec2 uv0; void main(){ uv0 = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;

const bend = `vec4 world(){return modelMatrix * vec4(position,1.0);}`;
export function surface({
  color = 0x888888,
  id = MAT.plain,
  rough = 0.8,
  spec = 0.04,
  glow = 0,
  hairStyle = 0,
  side = THREE.FrontSide,
} = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side,
    uniforms: {
      color: { value: new THREE.Color(color) },
      id: { value: id },
      rough: { value: rough },
      spec: { value: spec },
      glow: { value: glow },
      hairStyle: { value: hairStyle },
      ...shared,
    },
    vertexShader: `${bend}
      out vec3 wp; out vec3 wn;
      void main(){ vec4 w = world(); wp = w.xyz; wn = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oAlb;
      in vec3 wp; in vec3 wn;  uniform vec3 color; uniform float id, rough, spec, glow, hairStyle; uniform vec3 eyes[2]; uniform vec3 eyeForward;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 n = normalize(wn); if(!gl_FrontFacing) n = -n;
        vec3 c = color; float r = rough, s = spec;
        if(id == ${MAT.skin}.){
          // Use the head's axes so the brows and lip colour follow the face.
          vec3 h = wp - .5*(eyes[0]+eyes[1]), right = normalize(eyes[0]-eyes[1]);
          float x = abs(dot(h,right)), y = dot(h,cross(eyeForward,right)), z = dot(h,eyeForward);
          if(x < .2 && z > -.016 && y > -.26 && y < .12){
            float t = clamp((x-.037)/.135, 0., 1.);
            float arch = .051 + .018*sin(t*2.83) - .007*smoothstep(.62,1.,t);
            float width = mix(.0115,.002,smoothstep(.24,1.,t));
            float brow = smoothstep(.03,.062,x)*(1.-smoothstep(.162,.177,x))*
                         (1.-smoothstep(width*.45,width+.003,abs(y-arch)));
            c = mix(c, vec3(.046,.022,.014), brow*.85);
            float u = clamp(x/.075,0.,1.), upper = -.186 + .006*sin(u*5.) - .018*u*u;
            float lip = smoothstep(-.243+.035*u*u,-.233+.035*u*u,y)*(1.-smoothstep(upper-.005,upper+.003,y));
            lip *= (1.-smoothstep(.062,.076,x))*smoothstep(.065,.09,z);
            c *= mix(vec3(1.),vec3(.94,.39,.48),lip); r -= .09*lip;
            float blush=exp(-pow(abs(x-.144)/.064,2.)-pow(abs(y+.088)/.052,2.))*smoothstep(.008,.075,z);
            c*=mix(vec3(1.),vec3(1.08,.76,.8),blush);
            float socket=exp(-pow(abs(x-.10)/.071,2.)-pow(abs(y-.008)/.038,2.));
            c*=mix(vec3(1.),vec3(.72,.54,.48),socket);
            float freckles=smoothstep(.965,.997,hash(floor(vec2(x,y)*160.)))*blush;
            c*=1.-freckles*.32;
          }
          c*=.96+.08*hash(floor(vec2(wp.x+wp.z,wp.y)*450.));
        }
        if(id == ${MAT.hair}.){
          vec3 h=wp-.5*(eyes[0]+eyes[1]);
          vec3 right=normalize(eyes[0]-eyes[1]);
          float x=dot(h,right), y=dot(h,cross(eyeForward,right)), z=dot(h,eyeForward);
          if(y>.06 || z<-.05 || hairStyle>0.){
            float strand=atan(y-.08,x)*38.+z*3.;
            if(hairStyle==1.)strand=atan(x,z+.19)*68.+sin(8.*y+4.*x)+2.*y;
            if(hairStyle==2.){
              strand=atan(n.x,n.y)*14.+dot(h,n)*38.;
              c*=.74+.36*hash(floor(vec2(x+z,y)*530.));
              r+=.12;
            }
            float hairs=hash(vec2(floor(strand*17.),1.));
            c*=.8+.26*sin(strand*2.3)+.55*hairs;
            r+=.06*sin(strand*4.)+.03*hairs;
          }
        }
        if(id == ${MAT.eye}.){
          vec3 e = distance(wp,eyes[0]) < distance(wp,eyes[1]) ? eyes[0] : eyes[1];
          vec3 d = wp - e; float R = length(d); d /= R; float a = degrees(acos(clamp(dot(d,eyeForward),-1.,1.)));
          vec3 iris = mix(vec3(.18,.087,.038),vec3(.025,.014,.009),smoothstep(16.,26.,a));
          c = mix(mix(vec3(.006),iris,smoothstep(9.,11.,a)), vec3(.62,.58,.55), smoothstep(26.,28.,a));
          n = normalize(d - eyeForward*(.34*(1.-smoothstep(25.,48.,a)))); r = .25; s = .0;
        }
        oPos = vec4(wp, id); oNor = vec4(n, r); oAlb = vec4(c, glow > 0. ? -glow : s);
      }`,
  });
}
const shared = {
  eyes: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  eyeForward: { value: new THREE.Vector3(0, 0, 1) },
};

const distanceMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  side: THREE.DoubleSide,
  uniforms: { origin: { value: new THREE.Vector3() } },
  vertexShader: `${bend} out vec3 wp; void main(){ vec4 w = world(); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `layout(location=0) out vec4 o; in vec3 wp; uniform vec3 origin; void main(){ o = vec4(distance(wp,origin)); }`,
});
// Half-sphere map around a bounce point.
const domeMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  side: THREE.DoubleSide,
  uniforms: {
    origin: { value: new THREE.Vector3() },
    right: { value: new THREE.Vector3() },
    up: { value: new THREE.Vector3() },
    axis: { value: new THREE.Vector3() },
  },
  vertexShader: `${bend} out float d; out float z; uniform vec3 origin,right,up,axis;
    void main(){ vec3 v = world().xyz - origin; d = length(v); vec3 n = v/max(d,1e-4); z = dot(n,axis);
      gl_Position = vec4(vec2(dot(n,right),dot(n,up))/(1.+max(z,-.6)), d/40.*2.-1., 1.); }`,
  fragmentShader: `layout(location=0) out vec4 o; in float d; in float z; void main(){ if(z < 0. || d < .06) discard; o = vec4(d); }`,
});

const goboGLSL = `
  float edge(float d, float w){ return 1. - smoothstep(-w, w, d); }
  float cookie(int g, vec2 p){
    if(g == 1) return edge(abs(p.y) - .011, .003) * edge(abs(p.x) - .16, .004);
    if(g == 2){ float a = p.x*-.17 + p.y; float s = abs(fract(a/.062) - .5)*.062; return edge(s - .0145, .003) * edge(max(abs(p.x) - .3, abs(p.y) - .3), .004); }
    if(g == 3) return edge(length(p) - .15, .003);
    return 1.;
  }`;
export function cookie(g, x, y) {
  if (g === 1) return Math.abs(y) < 0.011 && Math.abs(x) < 0.16 ? 1 : 0;
  if (g === 2) {
    const a = y - 0.17 * x,
      f = a / 0.062;
    return Math.abs(f - Math.floor(f) - 0.5) * 0.062 < 0.0145 && Math.abs(x) < 0.3 && Math.abs(y) < 0.3
      ? 1
      : 0;
  }
  if (g === 3) return Math.hypot(x, y) < 0.15 ? 1 : 0;
  return 1;
}

const lightMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  transparent: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneFactor,
  uniforms: {
    gPos: { value: null },
    gNor: { value: null },
    gAlb: { value: null },
    mapA: { value: null },
    mapB: { value: null },
    mA: { value: new THREE.Matrix4() },
    mB: { value: new THREE.Matrix4() },
    useA: { value: 0 },
    kind: { value: 0 },
    lp: { value: new THREE.Vector3() },
    lf: { value: new THREE.Vector3() },
    lr: { value: new THREE.Vector3() },
    lu: { value: new THREE.Vector3() },
    intensity: { value: new THREE.Vector3() },
    lobe: { value: 1 },
    soft: { value: 2 },
    cone: { value: new THREE.Vector2() },
    gobo: { value: 0 },
    goboScale: { value: 1 },
    projectionShift: { value: new THREE.Vector2() },
    eye: { value: new THREE.Vector3() },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D gPos,gNor,gAlb,mapA,mapB; uniform mat4 mA,mB; uniform int kind, gobo, useA;
    uniform vec3 lp,lf,lr,lu,intensity,eye; uniform vec2 cone,projectionShift; uniform float lobe, soft, goboScale; ${goboGLSL}
    float lit(sampler2D m, mat4 M, vec3 P, float d, float bias, out bool inside){
      vec4 q = M*vec4(P,1.); vec3 s = q.xyz/q.w*.5+.5; inside = q.w > 0. && s.x > .002 && s.x < .998 && s.y > .002 && s.y < .998;
      if(!inside) return 1.; float h = texture(m, s.xy).r; return h > d - bias ? 1. : 0.; }
    void main(){
      vec4 p = texture(gPos,uv0); if(p.w < .5) discard; vec4 nr = texture(gNor,uv0); vec4 al = texture(gAlb,uv0); if(al.a < 0.) discard;
      vec3 P = p.xyz, N = nr.xyz, L = lp - P; float d2 = dot(L,L), d = sqrt(d2); L /= max(d,.0001); d2 = max(.025,d2); float ndl = dot(N,L); if(ndl <= 0.) discard;
      float cl = dot(-L,lf), e;
      if(kind == 3){                                   // bounce point
        if(cl <= 0.) discard; vec3 Q = P + N*.06 - lp; float dq = length(Q); Q /= dq; float z = dot(Q,lf); if(z <= 0.) discard;
        vec2 c = vec2(dot(Q,lr),dot(Q,lu))/(1.+z)*.5+.5; float open = 0.; for(int j = 0; j < 9; j++) open += texture(mapB, c + vec2(j%3-1,j/3-1)*soft/384.).r < dq - .09 - .02*soft ? 0. : 1.; open /= 9.; if(open <= 0.) discard;
        o = vec4(open*al.rgb/3.14159*intensity*pow(cl,lobe)*(lobe+1.)*.5*ndl/max(d2,1.6), 0.); return; }
      if(kind == 0) e = max(cl,0.)*smoothstep(.2,.32,cl);           // diffusion: cosine
      else { e = smoothstep(cone.x,cone.y,cl); if(gobo > 0 && e > 0.) e *= cookie(gobo, (vec2(dot(-L,lr),dot(-L,lu))/cl + projectionShift)*goboScale); }

      if(e <= 0.) discard;
      bool inside = false; float s = 1., slope = clamp(1.-ndl,0.,1.);
      if(useA == 1) s = lit(mapA, mA, P + N*(.003+.006*slope), distance(P + N*(.003+.006*slope), lp), .004, inside);
      if(!inside){ float b = .015+.03*slope; s = lit(mapB, mB, P + N*b, distance(P + N*b, lp), .012, inside); }
      if(s <= 0.) discard;
      vec3 V = normalize(eye - P), H = normalize(L+V); float r = nr.a, f0 = al.a;

      float a2 = r*r*r*r, nh = max(dot(N,H),0.), nv = max(dot(N,V),.05), k = (r+1.)*(r+1.)/8.;
      float D = a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)), G = 1./((ndl*(1.-k)+k)*(nv*(1.-k)+k)), F = f0 + (1.-f0)*pow(1.-max(dot(V,H),0.),5.)*(1.-r);
      vec3 c = al.rgb/3.14159 + vec3(D*G*F*.25);
      o = vec4(c*intensity*e*ndl/d2, 0.);
    }`,
});

// The preview carries linear light between edits. Alpha holds the distance to
// the visible surface so a moving panel cannot leave an afterimage on the model.
const previewMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    sum: { value: null },
    surface: { value: null },
    previous: { value: null },
    normals: { value: null },
    albedo: { value: null },
    radius: { value: 0 },
    eye: { value: new THREE.Vector3() },
    lastEye: { value: new THREE.Vector3() },
    lastClip: { value: new THREE.Matrix4() },
    reproject: { value: false },
    scale: { value: 1 },
    weight: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0;
    uniform sampler2D sum, surface, previous, normals, albedo;
    uniform float radius;
    uniform float scale, weight; uniform bool reproject;
    uniform vec3 eye, lastEye; uniform mat4 lastClip;
    // Filter only fresh, undersampled lighting. Reject other surfaces and
    // restore the local material so detail in the skin and clothing survives.
    vec3 smoothLight(vec4 P,vec3 color){
      if(radius<=0. || P.a==${MAT.eye}. || P.a==${MAT.hair}. || P.a==0.) return color;
      vec3 N=texture(normals,uv0).xyz;
      vec3 base=max(texture(albedo,uv0).rgb,vec3(.02));
      vec3 accum=1.5*color/base;
      float total=1.5;
      vec2 texel=radius/vec2(textureSize(sum,0));
      vec2 dir=vec2(1.,0.);
      for(int i=0;i<12;i++){
        float f=(float(i)+.5)/12.;
        vec2 p=uv0+dir*texel*sqrt(f);
        dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        vec4 samplePos=texture(surface,p);
        vec3 n=texture(normals,p).xyz;
        float k=smoothstep(.95,.999,dot(n,N))*(1.-smoothstep(.008,.05,abs(dot(N,samplePos.xyz-P.xyz))));
        if(samplePos.a!=P.a || k<=0.)continue;
        k*=1.-.72*f;
        accum+=k*texture(sum,p).rgb/max(texture(albedo,p).rgb,vec3(.02));
        total+=k;
      }
      return base*accum/total;
    }
    void main(){
      vec4 P=texture(surface, uv0);
      float d=P.a>0.?distance(P.xyz,eye):0.;
      o=vec4(smoothLight(P,texture(sum,uv0).rgb)*scale,d);
      if(weight<=0. || d<=0.) return;
      vec2 uv=uv0;
      if(reproject){
        vec4 q=lastClip*vec4(P.xyz,1.);
        uv=q.xy/q.w*.5+.5;
        if(q.w<=0. || any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))return;
      }
      vec4 prior=texture(previous,uv);
      float depth=distance(P.xyz,lastEye);
      float visible=1.-smoothstep(.009,.035,abs(prior.a-depth)/max(1.,depth*.2));
      o.rgb=mix(o.rgb,prior.rgb,weight*visible);
    }`,
});

const showMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: { sum: { value: null }, scale: { value: 1 }, mono: { value: false }, overlay: { value: 0 } },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D sum; uniform float scale; uniform bool mono; uniform int overlay;
    // Bands match the legend in the camera view.
    vec3 falseColor(float v){
      if(v<.02) return vec3(.36,.16,.62);
      if(v<.09) return vec3(.12,.36,.86);
      if(v>.985) return vec3(.93,.16,.14);
      if(v>.93) return vec3(.98,.84,.2);
      if(v>.4 && v<.48) return vec3(.25,.72,.32);
      if(v>.6 && v<.7) return vec3(.95,.55,.68);
      return vec3(v);
    }
    vec3 curve(vec3 x){ x *= .9; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
    void main(){
      vec3 c=srgb(curve(texture(sum,uv0).rgb*scale));
      // Fixed, sub-code-value dither for smooth 8-bit backdrop gradients.
      float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      float luma=dot(c,vec3(.2126,.7152,.0722));
      if(mono) c=vec3(luma);
      if(overlay==1) c=falseColor(luma);
      if(overlay==2){
        float stripe=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/14.));
        if(max(c.r,max(c.g,c.b))>.985) c=mix(vec3(.93,.16,.14),vec3(1.),stripe);
        else if(max(c.r,max(c.g,c.b))<.012) c=mix(vec3(.12,.36,.86),vec3(0.),stripe);
      }
      o=vec4(c+noise/255.,1.);
    }`,
});

// One analytical reflection per emitter, including rectangular catchlights.
const baseMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  transparent: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  uniforms: {
    gPos: { value: null },
    gNor: { value: null },
    gAlb: { value: null },
    passes: { value: 1 },
    eye: { value: null },
    ambient: { value: null },
    count: { value: 0 },
    lights: {
      value: Array.from({ length: 16 }, () => ({
        p: new THREE.Vector3(),
        r: new THREE.Vector3(),
        u: new THREE.Vector3(),
        f: new THREE.Vector3(),
        glow: new THREE.Vector3(),
        dims: new THREE.Vector2(),
        roundness: 0,
      })),
    },
  },
  vertexShader: quadVert,
  fragmentShader: `
 out vec4 o;in vec2 uv0;uniform sampler2D gPos,gNor,gAlb;uniform float passes;uniform vec3 eye,ambient;
 struct Light{vec3 p,r,u,f,glow;vec2 dims;float roundness;};
 uniform int count;uniform Light lights[16];
 void main(){
   vec4 p=texture(gPos,uv0),n=texture(gNor,uv0),a=texture(gAlb,uv0);
   vec3 c=a.a<0.?a.rgb*-a.a:a.rgb*ambient*(.5+.2*n.y);
   if(p.w==${MAT.eye}.){
    vec3 R=reflect(normalize(p.xyz-eye),n.xyz);
    for(int i=0;i<count;i++){
     Light l=lights[i];float den=dot(R,l.f);
     float t=dot(l.p-p.xyz,l.f)/den;
     if(t>0.&&den<0.){
      vec3 h=p.xyz+R*t-l.p;
      vec2 q=abs(vec2(dot(h,l.r),dot(h,l.u)))/l.dims;
      float s=l.roundness>.5?length(q):max(q.x,q.y);
      c+=l.glow*.18*(1.-smoothstep(.92,1.04,s));
     }
    }
   }
   o=vec4(min(c,vec3(16.))*passes,0.);
 }`,
});
const radical = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const frac = (x) => x - Math.floor(x);

export class View {
  constructor(camera, layers = [LAYER.view]) {
    this.camera = camera;
    this.layers = layers;
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
    this.count = 0;
    this.on = true;
  }
  resize(w, h, floatBlend) {
    if (this.g && this.w === w && this.h === h) return;
    this.g?.dispose();
    this.sum?.dispose();
    this.previous?.dispose();
    this.composite?.dispose();
    this.previous = this.composite = null;
    this.clearPreview();
    this.w = w;
    this.h = h;
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.g = new THREE.WebGLRenderTarget(w, h, { ...near, type: THREE.FloatType, count: 3 });
    this.sum = new THREE.WebGLRenderTarget(w, h, {
      ...near,
      type: floatBlend ? THREE.FloatType : THREE.HalfFloatType,
      depthBuffer: false,
    });
    this.count = 0;
  }
  clearPreview() {
    this.offset = 0;
    this.history = false;
    this.resolved = false;
    this.persistence = 1;
  }
}

export class Engine {
  constructor(canvas, scene) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.autoClear = false;
    this.scene = scene;
    this.views = [];
    const gl = this.renderer.getContext();
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This browser can't draw the 3D scene.");
    gl.getExtension("OES_texture_float_linear");
    this.floatBlend = !!gl.getExtension("EXT_float_blend");
    const map = (s) =>
      new THREE.WebGLRenderTarget(s, s, {
        type: THREE.FloatType,
        format: THREE.RedFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
      });
    this.head = map(HEAD_MAP);
    this.wide = map(WIDE_MAP);
    this.dome = map(BOUNCE_MAP);
    this.lamp = new THREE.PerspectiveCamera();
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lightMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.batch = 8;
    this.sources = [];
    this.bounces = [];
  }
  reset(view) {
    if (view) view.count = 0;
    else for (const v of this.views) v.count = 0;
  }
  get busy() {
    return this.views.some((v) => v.on && v.count < PASSES);
  }

  fill(target, layers, camera, material, origin) {
    const r = this.renderer;
    r.setRenderTarget(target);
    r.setClearColor(0xffffff, 1);
    r.getContext().clearColor(1e6, 1e6, 1e6, 1);
    r.getContext().clearDepth(1);
    r.getContext().depthMask(true);
    r.getContext().clear(16640);
    material.uniforms.origin.value.copy(origin);
    camera.layers.mask = 0;
    for (const l of layers) camera.layers.enable(l);
    this.scene.overrideMaterial = material;
    r.render(this.scene, camera);
    this.scene.overrideMaterial = null;
  }
  frustum(position, target, up, fov, near, far) {
    const c = this.lamp;
    c.fov = fov;
    c.aspect = 1;
    c.near = near;
    c.far = far;
    c.position.copy(position);
    c.up.copy(up);
    c.lookAt(target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }
  add(views) {
    this.quad.material = lightMaterial;
    const u = lightMaterial.uniforms,
      r = this.renderer;
    for (const v of views) {
      u.gPos.value = v.g.textures[0];
      u.gNor.value = v.g.textures[1];
      u.gAlb.value = v.g.textures[2];
      u.eye.value.copy(v.camera.position);
      r.setRenderTarget(v.sum);
      r.render(this.quadScene, this.quadCam);
    }
  }

  // Move the pinhole across the lens opening and slant the frustum so the plane
  // of focus stays put. Everything nearer or farther spreads into a blur disc.
  aperture(c, j, { radius, focus }) {
    const r = radius * Math.sqrt(frac(j * 0.61803398875)) * Math.min(1, j / 6),
      a = j * 2.39996323,
      x = r * Math.cos(a),
      y = r * Math.sin(a),
      e = c.projectionMatrix.elements;
    c.translateX(x).translateY(y);
    e[8] -= (e[0] * x) / focus;
    e[9] -= (e[5] * y) / focus;
  }
  frame({ headCenter, headRadius, soft = 2, env, sampleOffset = 0 }) {
    lightMaterial.uniforms.soft.value = soft;
    const r = this.renderer,
      active = this.views.filter((v) => v.on && v.count < PASSES);
    if (!active.length) return false;
    const u = lightMaterial.uniforms,
      first = Math.min(...active.map((v) => v.count)),
      n = Math.min(env.lens ? Math.min(3, this.batch) : this.batch, PASSES - first);
    this.scene.updateMatrixWorld();
    for (const v of active) {
      // surfaces, shifted under a pixel each time for smooth edges
      const j = Math.floor(v.count / 2) + 1,
        c = v.camera;
      c.layers.mask = 0;
      for (const l of v.layers) c.layers.enable(l);
      c.setViewOffset(v.w, v.h, radical(j, 2) - 0.5, radical(j, 3) - 0.5, v.w, v.h);
      const center = c.position.clone();
      if (env.lens && v.count > 0) this.aperture(c, j, env.lens);
      r.setRenderTarget(v.g);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(this.scene, c);
      c.position.copy(center);
      c.clearViewOffset();
      c.updateMatrixWorld();
      if (v.count === 0) {
        r.setRenderTarget(v.sum);
        r.clear();
      }
      this.base(v, env, n);
    }

    for (let k = 0; k < n; k++) {
      // Advance around the same sequence during drags instead of replaying
      // the same two hard shadows on every input event.
      const i = (first + k + sampleOffset) % PASSES;
      for (const s of this.sources) {
        const q = s.sample(i, frac(i * 0.7548776662466927 + 0.31), frac(i * 0.5698402909980532 + 0.17));
        if (!q) continue;

        u.kind.value = s.kind;
        u.lp.value.copy(q.position);
        u.lf.value.copy(q.direction || s.forward);
        u.lr.value.copy(s.right);
        u.lu.value.copy(s.up);
        u.gobo.value = s.gobo || 0;
        u.goboScale.value = s.goboScale || 1;
        if (s.gobo) {
          // Rays sampled across the lens agree on the pattern at the focus plane.
          const offset = q.position.clone().sub(s.position).divideScalar(s.focus);
          u.projectionShift.value.set(offset.dot(s.right), offset.dot(s.up));
        }
        u.cone.value.set(...(s.cone || [0, 0]));
        u.intensity.value.copy(q.intensity);
        const toHead = headCenter ? headCenter.distanceTo(q.position) : 0;
        u.useA.value = headCenter && toHead > headRadius * 1.2 ? 1 : 0;
        if (u.useA.value) {
          u.mA.value.copy(
            this.frustum(
              q.position,
              headCenter,
              s.up,
              THREE.MathUtils.radToDeg(2 * Math.asin(headRadius / toHead)),
              0.08,
              toHead + 3,
            ),
          );
          this.fill(this.head, [LAYER.caster, LAYER.fine], this.lamp, distanceMaterial, q.position);
        }
        u.mB.value.copy(
          this.frustum(
            q.position,
            this.lamp.position.clone().copy(q.position).add(s.forward),
            s.up,
            s.spread,
            0.08,
            240,
          ),
        );
        this.fill(this.wide, [LAYER.caster, LAYER.fine], this.lamp, distanceMaterial, q.position);
        u.mapA.value = this.head.texture;
        u.mapB.value = this.wide.texture;
        this.add(active);
      }
      if (this.bounces.length)
        for (let m = 0; m < 2; m++) {
          const b = this.bounces[(i * 2 + m) % this.bounces.length];
          u.kind.value = 3;
          u.useA.value = 0;
          u.lp.value.copy(b.p);
          u.lf.value.copy(b.n);
          u.lr.value.copy(b.r);
          u.lu.value.copy(b.u);
          u.lobe.value = b.lobe || 1;
          u.intensity.value.copy(b.power).multiplyScalar(0.5);
          const d = domeMaterial.uniforms;
          d.right.value.copy(b.r);
          d.up.value.copy(b.u);
          d.axis.value.copy(b.n);
          this.fill(this.dome, [LAYER.caster, LAYER.coarse, LAYER.fixture], this.lamp, domeMaterial, b.p);
          u.mapB.value = this.dome.texture;
          this.add(active);
        }
    }
    for (const v of active) v.count += n;
    return true;
  }

  // Save only frames that reached the screen. Never feed the preview back into
  // the photographic sum. Every edit still resolves to its own 128 samples.
  hold(view, env) {
    if (!view.count) return;
    if (!view.resolved) this.resolvePreview(view, env, 0);
    [view.previous, view.composite] = [view.composite, view.previous];
    view.lastClip.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse);
    view.lastEye.copy(view.camera.position);
    view.offset = (view.offset + view.count) % PASSES;
    view.history = true;
    view.resolved = false;
  }
  resolvePreview(view, env, weight) {
    if (!view.previous) {
      const options = { type: THREE.HalfFloatType, depthBuffer: false };
      view.previous = new THREE.WebGLRenderTarget(view.w, view.h, options);
      view.composite = new THREE.WebGLRenderTarget(view.w, view.h, options);
      view.lastClip = new THREE.Matrix4();
      view.lastEye = new THREE.Vector3();
    }
    const u = previewMaterial.uniforms,
      c = view.camera;
    u.sum.value = view.sum.texture;
    u.surface.value = view.g.textures[0];
    u.normals.value = view.g.textures[1];
    u.albedo.value = view.g.textures[2];
    u.radius.value = !this.sources.some((l) => l.gobo)
      ? Math.min(14, view.h * 0.012) * (1 - THREE.MathUtils.smoothstep(view.count, 2, 24))
      : 0;
    u.previous.value = weight ? view.previous.texture : null;
    u.eye.value.copy(c.position);
    u.lastEye.value.copy(view.lastEye);
    u.lastClip.value.copy(view.lastClip);
    u.reproject.value = !new THREE.Matrix4()
      .multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
      .equals(view.lastClip);
    u.scale.value = env.exposure / view.count;
    u.weight.value = weight;
    this.quad.material = previewMaterial;
    this.renderer.setRenderTarget(view.composite);
    this.renderer.render(this.quadScene, this.quadCam);
  }
  show(view, env, preview = false) {
    // Warm up the filter during the first render, before the first drag.
    const mixed = preview && view.count < 48;
    view.resolved = mixed || (preview && view.count === PASSES);
    if (view.resolved) {
      const weight = view.history
        ? (1 - THREE.MathUtils.smoothstep(view.count, 8, 48)) * Math.exp(-view.count / view.persistence)
        : 0;
      this.resolvePreview(view, env, weight);
    }
    const r = this.renderer,
      { x, y, w, h } = view.rect,
      u = showMaterial.uniforms;
    r.setRenderTarget(null);
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.setScissorTest(true);
    u.sum.value = mixed ? view.composite.texture : view.sum.texture;
    u.scale.value = mixed ? 1 : env.exposure / Math.max(view.count, 1);
    u.mono.value = !!env.mono;
    u.overlay.value = view.overlay || 0;
    this.quad.material = showMaterial;
    r.render(this.quadScene, this.quadCam);
    r.setScissorTest(false);
  }
  base(view, env, passes) {
    const r = this.renderer,
      u = baseMaterial.uniforms;
    u.gPos.value = view.g.textures[0];
    u.gNor.value = view.g.textures[1];
    u.gAlb.value = view.g.textures[2];

    u.eye.value = view.camera.position;
    u.passes.value = passes;
    u.ambient.value = env.ambient;
    u.count.value = this.sources.length;
    this.sources.forEach((s, i) => {
      const l = u.lights.value[i];
      l.p.copy(s.position);
      l.r.copy(s.right);
      l.u.copy(s.up);
      l.f.copy(s.forward);
      l.glow.copy(s.glow);
      l.dims.set(...s.size);
      l.roundness = Number(s.round);
    });
    this.quad.material = baseMaterial;
    r.setRenderTarget(view.sum);
    r.render(this.quadScene, this.quadCam);
  }
  setFigure([a, b], f) {
    shared.eyes.value[0].copy(a);
    shared.eyes.value[1].copy(b);
    shared.eyeForward.value.copy(f);
  }
}
