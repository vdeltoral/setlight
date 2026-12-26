// Progressive light simulation. Each pass picks one point on the light and up
// to four bounce points, draws a hard shadow map from each, and adds the result.
// While something moves, a glide frame takes over. It draws every frame with the
// same points on the light and in the lens, so nothing shimmers. See glideFrame.
// Successive passes average into true soft shadows and bounced light.
import * as THREE from "three";
import { GLASS, paneGrid } from "./spaces.js";
import { emissionGLSL, minDistanceSq, sampleSource, spots, LIFT, SKIN_LIFT, PASSES } from "./emitters.js";
export { PASSES };

export const LAYER = { view: 0, caster: 1, fixture: 2, fine: 3, coarse: 4, set: 5 }; // set: seen only in the room view
export const MAT = { plain: 1, skin: 2, suit: 3, hair: 4, eye: 5, paper: 6, floor: 7 };
const HEAD_MAP = 768,
  WIDE_MAP = 1280,
  BOUNCE_MAP = 640,
  BAYS = 16;

const quadVert = `out vec2 uv0; void main(){ uv0 = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;

// A steady tangent frame around a normal (Duff et al. 2017).
const frameGLSL = `
  void frame(vec3 n, out vec3 t, out vec3 b){
    float s = n.z >= 0. ? 1. : -1., a = -1./(s+n.z), c = n.x*n.y*a;
    t = vec3(1.+s*n.x*n.x*a, s*c, -s*n.x); b = vec3(c, s+n.y*n.y*a, -n.y);
  }`;
const bend = `vec4 world(){return modelMatrix * vec4(position,1.0);}`;
export function surface({
  color = 0x888888,
  id = MAT.plain,
  rough = 0.8,
  spec = 0.04,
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
      emitting: { value: false },
      glow: { value: new THREE.Vector3() },
      kind: { value: 0 },
      cone: { value: new THREE.Vector2() },
      gobo: { value: 0 },
      goboScale: { value: 1 },
      focus: { value: 1 },
      bright: { value: new THREE.Vector4(0, 0, 1, 0) },
      level: { value: 1 },
      grid: { value: 0 },
      gradient: { value: 0 },
      ground: { value: new THREE.Vector3() },
      sunDirection: { value: new THREE.Vector3() },
      sunGlow: { value: new THREE.Vector3() },
      extent: { value: new THREE.Vector2(1, 1) },
      hairStyle: { value: hairStyle },
      ...shared,
    },
    vertexShader: `${bend}
      out vec3 wp, wn, local, viewLocal;
      void main(){
        vec4 w = world(); wp = w.xyz; local = position;
        viewLocal = transpose(mat3(modelMatrix)) * (cameraPosition-wp);
        wn = transpose(mat3(viewMatrix)) * normalMatrix * normal;
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oAlb;
      in vec3 wp, wn, local, viewLocal;
      uniform vec3 color, glow; uniform float id, rough, spec, hairStyle;
      uniform vec3 eyes[2], eyeForward;
      uniform bool emitting, reflection, trace; uniform int kind, gobo;
      uniform vec2 cone, extent; uniform float goboScale, focus, level, grid; uniform vec4 bright;
      uniform vec3 sunDirection, sunGlow;
      ${emissionGLSL}
      ${frameGLSL}
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      vec3 grain(vec3 p){
        p = fract(p*vec3(.1031,.11369,.13787));
        p += dot(p,p.yzx+19.19);
        return fract((p.xxy+p.yzz)*p.zyx)-.5;
      }
      vec3 texture3DNoise(vec3 p){
        vec3 i = floor(p), f = smoothstep(vec3(0.),vec3(1.),fract(p));
        vec3 a = vec3(1,0,0), b = vec3(0,1,0), c = vec3(0,0,1);
        return mix(mix(mix(grain(i),grain(i+a),f.x),mix(grain(i+b),grain(i+b+a),f.x),f.y),
                   mix(mix(grain(i+c),grain(i+c+a),f.x),mix(grain(i+c+b),grain(i+1.),f.x),f.y),f.z);
      }
      void main(){
        if(trace){ oPos = vec4(wp,id); return; }
        vec3 n = normalize(wn); if(!gl_FrontFacing) n = -n;
        vec3 c = color; float r = rough, s = spec, materialId = id;
        if(emitting && gl_FrontFacing){
          vec3 dir = normalize(viewLocal);
          float k = distribution(dir.z, dir.y, cone, kind) / max(dir.z, .0001);
          k *= level*brightness(bright, local.xy/extent)*louver(dir.xy/max(dir.z,.0001), grid);
          if(gobo > 0 && k > 0.) k *= cookie(gobo, (dir.xy/dir.z + local.xy/focus)*goboScale);
          c = glow*k*outlook(dir.y,kind); s = -1.;
          // The disc of the sun, half a degree across, seen through the glass.
          if(kind == 2) c += sunGlow*smoothstep(.0049,.0044,distance(-dir,sunDirection));
        }
        if(reflection){
          oPos = vec4(s<0. ? min(c,vec3(65000.)) : vec3(0.),1.);
          return;
        }
        if(id == ${MAT.skin}.){
          // Use the head's axes so the brows and lip colour follow the face.
          vec3 h = (wp-.5*(eyes[0]+eyes[1]))*(.1985/distance(eyes[0],eyes[1]));
          vec3 right = normalize(eyes[0]-eyes[1]);
          float x = abs(dot(h,right)), y = dot(h,cross(eyeForward,right)), z = dot(h,eyeForward);
          float nose = exp(-pow(x/.055,2.)-pow(abs(y+.064)/.094,2.));
          float forehead = exp(-pow(x/.13,2.)-pow(abs(y-.145)/.08,2.));
          r -= (.105*nose+.07*forehead)*smoothstep(-.04,.02,z);
          if(x < .2 && z > -.016 && y > -.26 && y < .12){
            float t = clamp((x-.037)/.135, 0., 1.);
            float arch = .051 + .018*sin(t*2.83) - .007*smoothstep(.62,1.,t);
            float width = mix(.0115,.002,smoothstep(.24,1.,t));
            float brow = smoothstep(.03,.062,x)*(1.-smoothstep(.162,.177,x))*
                         (1.-smoothstep(width*.45,width+.003,abs(y-arch)));
            c = mix(c, vec3(.046,.022,.014), brow*.85);
            r += .12*brow;
            float u = clamp(x/.075,0.,1.), upper = -.186 + .006*sin(u*5.) - .018*u*u;
            float lip = smoothstep(-.243+.035*u*u,-.233+.035*u*u,y)*(1.-smoothstep(upper-.005,upper+.003,y));
            lip *= (1.-smoothstep(.062,.076,x))*smoothstep(.065,.09,z);
            c *= mix(vec3(1.),vec3(.85,.35,.42),lip); r = mix(r,.33,lip);
            float blush=exp(-pow(abs(x-.144)/.064,2.)-pow(abs(y+.088)/.052,2.))*smoothstep(.008,.075,z);
            c*=mix(vec3(1.),vec3(1.08,.76,.8),blush);
            float socket=exp(-pow(abs(x-.10)/.068,2.)-pow(abs(y-.012)/.038,2.));
            c*=mix(vec3(1.),vec3(.75,.69,.66),socket);
            float freckles=smoothstep(.34,.48,texture3DNoise(local*164.).x)*blush;
            c*=1.-freckles*.32;
          }
          // Fine surface relief breaks up highlights at portrait distances.
          // Attach it to the mesh and filter out detail below a pixel.
          float tint = texture3DNoise(local*36.).r;
          c *= 1.+vec3(.044,.10,.092)*tint;
          float detail = 1.-smoothstep(.002,.008,max(length(dFdx(local)),length(dFdy(local))));
          vec3 relief = texture3DNoise(local*470.)*detail;
          n = normalize(n+.045*(right*relief.x+cross(eyeForward,right)*relief.y));
          r += .06*relief.z+.032*tint;
        }
        if(id == ${MAT.hair}.){
          vec3 h=wp-.5*(eyes[0]+eyes[1]);
          vec3 right=normalize(eyes[0]-eyes[1]);
          vec3 above=cross(eyeForward,right);
          float x=dot(h,right), y=dot(h,above), z=dot(h,eyeForward);
          // The strands run along the lines where the pattern below is constant:
          // back to the bun, or down from the parting. Curls run every way.
          vec3 across = hairStyle==1. ? (z+.19)*right-x*eyeForward : x*above-(y-.08)*right+.08*dot(h,h)*eyeForward;
          if(hairStyle==2.) across = texture3DNoise(local*21.);
          vec3 strandDir = cross(across,n), t, b;
          frame(n,t,b);
          s = atan(dot(strandDir,b),dot(strandDir,t))/6.2831853+.5;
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
          vec3 right = normalize(eyes[0]-eyes[1]);
          float az = atan(dot(d,cross(eyeForward,right)),dot(d,right));
          vec3 iris = mix(vec3(.21,.108,.052),vec3(.036,.021,.013),smoothstep(17.,23.,a));
          iris *= .79+.42*hash(vec2(floor(az*41.),1.));
          vec3 white = mix(vec3(.70,.68,.64),vec3(.56,.43,.39),smoothstep(29.,55.,a));
          c = mix(mix(vec3(.004),iris,smoothstep(8.,10.,a)), white, smoothstep(23.,26.,a));
          // The upper lid covers more of the eye towards the corners.
          float x = dot(d,right), y = dot(d,cross(eyeForward,right));
          c *= 1.-.67*smoothstep(-.085,.27,y+.32*x*x);
          n = normalize(d-eyeForward*(.34*(1.-smoothstep(25.,48.,a))));
          r = .21; s = .025;
        }
        oPos = vec4(wp, materialId); oNor = vec4(n, r); oAlb = vec4(c, s);
      }`,
  });
}
const shared = {
  reflection: { value: false },
  trace: { value: false },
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
      gl_Position = vec4(vec2(dot(n,right),dot(n,up))/(1.+max(z,-.6)), d/450.*2.-1., 1.); }`,
  fragmentShader: `layout(location=0) out vec4 o; in float d; in float z; void main(){ if(z < 0. || d < .06) discard; o = vec4(d); }`,
});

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
    clip: { value: new THREE.Matrix4() },
    turn: { value: new THREE.Vector2() },
    gate: { value: new THREE.Vector3() },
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
    bounceNormal: { value: new THREE.Vector3() },
    origin: { value: new THREE.Vector3() },
    radiusSq: { value: 0 },
    lift: { value: 0 },
    texelAngle: { value: 0 },
    soft: { value: 2 },
    cell: { value: 0 },
    cone: { value: new THREE.Vector2() },
    gobo: { value: 0 },
    goboScale: { value: 1 },
    grid: { value: 0 },
    gradient: { value: 0 },
    ground: { value: new THREE.Vector3() },
    slack: { value: 0 },
    wallAt: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    wallIn: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    wallRight: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    bays: { value: [new THREE.Vector2(), new THREE.Vector2()] },
    windows: { value: Array.from({ length: 2 * BAYS }, () => new THREE.Vector4()) },
    projectionShift: { value: new THREE.Vector2() },
    eye: { value: new THREE.Vector3() },
    eyes: shared.eyes,
    eyeForward: shared.eyeForward,
    skinTone: { value: null },
    patchPos: { value: [] },
    patchNor: { value: [] },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D gPos,gNor,gAlb,mapA,mapB; uniform mat4 mA,mB,clip; uniform int kind, gobo, useA;
    uniform vec3 lp,lf,lr,lu,intensity,eye,eyes[2],eyeForward,skinTone,patchPos[4],patchNor[4];
    uniform vec2 cone,projectionShift,turn;
    uniform float lobe, soft, cell, goboScale, grid;
    uniform vec3 origin, gate, bounceNormal; uniform float radiusSq, lift, texelAngle, slack;
    uniform vec3 wallAt[2], wallIn[2], wallRight[2]; uniform vec2 bays[2]; uniform vec4 windows[${2 * BAYS}];
    ${emissionGLSL}
    ${frameGLSL}
    const float PI = 3.14159265;

    // Height-correlated Smith masking and GGX distribution. The specular
    // term stays the colour of the source, including on dark skin.
    float ggx(float nh, float nv, float nl, float r){
      float a2 = r*r*r*r;
      float f = nh*nh*(a2-1.)+1.;
      float vis = nl*sqrt(nv*nv*(1.-a2)+a2) + nv*sqrt(nl*nl*(1.-a2)+a2);
      return .5*a2/(PI*f*f*max(vis,.00001));
    }
    float lobeAt(float x, float w){ return exp(-.5*x*x/(w*w))/(w*2.5066283); }
    // Marschner's fibre model. A strand reflects light into a cone around its
    // length: a white highlight, and a broader one tinted by the pigment.
    vec3 strands(vec3 n, vec3 v, vec3 l, vec4 al, float r, float wide){
      vec3 t, b;
      frame(n,t,b);
      float a = (al.a-.5)*6.2831853;
      vec3 T = cos(a)*t+sin(a)*b;
      float sl = clamp(dot(T,l),-1.,1.), sv = clamp(dot(T,v),-1.,1.);
      float tl = asin(sl), tv = asin(sv), along = .5*(tl+tv)+1.7*(r-.52), cd = cos(.5*(tl-tv));
      vec3 lp = l-sl*T, vp = v-sv*T;
      float around = sqrt(clamp(.5+.5*dot(lp,vp)/sqrt(max(dot(lp,lp)*dot(vp,vp),1e-5)),0.,1.));
      float f = .046+.954*pow(1.-clamp(cd*around,0.,1.),5.);
      vec3 pigment = pow(al.rgb,vec3(.4/max(cd,.3)));
      vec3 shine = vec3(f*around*.14*lobeAt(along-.06,length(vec2(.13,wide)))) + pigment*.05*around*lobeAt(along+.1,length(vec2(.26,wide)));
      return al.rgb*(.85/PI) + shine/max(cd*cd,.2);
    }
    // "wide" is the angular radius of the patch that a point on the light stands for.
    vec3 reflectance(vec3 n, vec3 v, vec3 l, float nl, vec4 al, float r, float id, float wide){
      if(id == ${MAT.hair}.) return strands(n,v,l,al,r,.5*wide);
      r = sqrt(min(1.,r*r+.5*wide));
      vec3 h = normalize(l+v);
      float nh = clamp(dot(n,h),0.,1.), nv = max(dot(n,v),.001);
      float f = al.a + (1.-al.a)*pow(1.-clamp(dot(v,h),0.,1.),5.);
      if(id == ${MAT.eye}. && kind != 3) return al.rgb*((1.-f)/PI);
      float shine = ggx(nh,nv,nl,r);
      if(id == ${MAT.skin}.) shine = mix(shine, ggx(nh,nv,nl,.63), .32);
      return al.rgb*((1.-f)/PI) + f*shine;
    }

    float depthGap(sampler2D m, mat4 M, vec3 from, vec3 p, out float coverage){
      vec4 q = M*vec4(p,1.);
      vec3 s = q.xyz/q.w;
      float edge = max(abs(s.x),abs(s.y));
      coverage = 0.;
      if(q.w<=0. || edge>=1. || abs(s.z)>=1.) return 0.;
      coverage = 1.-smoothstep(.67,.99,edge);
      return distance(p,from)-texture(m,s.xy*.5+.5).r;
    }
    // How far along a ray the plane of the surface lies. The body curves, so trust
    // the plane only near the point, "off" being the distance to the side.
    float expected(vec3 N, vec3 ray, float plane, float away, float off){
      float facing = dot(N,ray), limit = min(3.*off,.12);
      float far = facing<0. ? plane/facing*length(ray) : 1e6;
      return clamp(far,away-limit,away+limit)-.03*off;
    }
    // The share of a small disc of the light that a surface can see. Looks for what
    // stands in the way, then averages over the blur that its distance gives.
    // Each lookup is compared with the plane of the surface, not with its centre,
    // so a slanted surface never shadows itself.
    float seen(sampler2D m, mat4 M, vec3 from, vec3 p, vec3 N, float bias, out float coverage){
      vec4 q = M*vec4(p,1.);
      vec2 c = q.xy/q.w;
      float edge = max(abs(c.x),abs(c.y));
      coverage = 0.;
      if(q.w<=0. || edge>=1. || abs(q.z/q.w)>=1.) return 0.;
      coverage = 1.-smoothstep(.67,.99,edge);
      vec3 X = vec3(M[0].x,M[1].x,M[2].x), Y = vec3(M[0].y,M[1].y,M[2].y), Z = vec3(M[0].w,M[1].w,M[2].w);
      float f = length(X), plane = dot(N,p-from), away = distance(p,from);
      vec3 axis = Z+(X*c.x+Y*c.y)/(f*f);
      float total = 0., found = 0., least = 6./float(textureSize(m,0).x);
      // Right beside the edge of a shirt the blur is close to nothing. Keep it
      // wide enough to hide the cells of the shadow map.
      float reach = max(least,cell*f*(1./max(q.w-1.6,.3*q.w)-1./q.w));
      for(int j=0; j<10; j++){
        vec2 d = reach*sqrt((float(j)+.5)/10.)*vec2(cos(float(j)*2.39996+turn.y*6.2831853),sin(float(j)*2.39996+turn.y*6.2831853));
        vec3 ray = axis+(X*d.x+Y*d.y)/(f*f);
        float near = texture(m,(c+d)*.5+.5).r;
        if(near < expected(N,ray,plane,away,length(d)*q.w/f)-bias){
          // Behind two things, the closer one shapes the shadow.
          float z = near/length(ray), k = z*z*z*z*z*z;
          total += k*z; found += k;
        }
      }
      if(found==0.) return 1.;
      float z = total/found, blur = clamp(cell*f*max(0.,1./z-1./q.w),least,reach), open = 0.;
      for(int j=0; j<16; j++){
        vec2 d = blur*sqrt((float(j)+.5)/16.)*vec2(cos(float(j)*2.39996+turn.y*6.2831853),sin(float(j)*2.39996+turn.y*6.2831853));
        vec3 ray = axis+(X*d.x+Y*d.y)/(f*f);
        if(texture(m,(c+d)*.5+.5).r >= expected(N,ray,plane,away,length(d)*q.w/f)-bias) open++;
      }
      return open/16.;
    }
    // Follow the ray toward the sun out of the room. It counts if it leaves
    // through glass. The layout matches paneGrid() and panes().
    float glazed(vec3 P, vec3 L, float away){
      float open = 0.;
      for(int w=0; w<2; w++){
        float slope = dot(L,wallIn[w]), far = dot(wallAt[w]-P,wallIn[w])/slope;
        if(bays[w].x<.5 || slope>=0. || far<=0.) continue;
        vec3 q = P+L*far-wallAt[w];
        float across = dot(q,wallRight[w]), width = bays[w].y/bays[w].x, bay = floor(across/width+.5*bays[w].x);
        if(bay<0. || bay>=bays[w].x) continue;
        vec4 h = windows[w*${BAYS}+int(bay)];
        if(h.y<=0.) continue;
        vec2 n = vec2(mod(h.w,4.),floor(h.w/4.)), pitch = (h.yz-.045)/n;
        vec2 at = vec2(across-(bay+.5-.5*bays[w].x)*width,q.y-h.x)+.5*n*pitch;
        vec2 off = abs(at-(clamp(floor(at/pitch),vec2(0.),n-1.)+.5)*pitch)-.5*(pitch-.055);
        float soft = max(.001,cell*far/away);
        open += edge(off.x,soft)*edge(off.y,soft);
      }
      return open;
    }
    // What the sampled point sends along -L, before anything blocks it.
    float sent(vec3 P, vec3 L, float cl, float d2){
      if(kind==4) return glazed(P,L,sqrt(d2));
      vec2 slope = vec2(dot(-L,lr),dot(-L,lu))/cl;
      float e = distribution(cl,-L.y,cone,kind)*louver(slope,grid) / max(d2,${minDistanceSq});
      if(gobo>0 && e>0.) e *= cookie(gobo, (slope+projectionShift)*goboScale);
      return e;
    }
    // Light from the sampled point that reaches a surface, per unit intensity.
    float arrive(vec3 P, vec3 N){
      vec3 L = lp-P;
      float d2 = dot(L,L);
      L /= max(sqrt(d2),.0001);
      float nl = dot(N,L), cl = dot(-L,lf);
      if(cl<=0. || nl<=0.) return 0.;
      float e = sent(P,L,cl,d2);
      if(e<=0.) return 0.;
      // Blend over the edge of the face map so the change in shadow
      // resolution never draws a line across the model's neck.
      float slope = sqrt(max(0.,1.-nl*nl)), visible = 0., coverage = 0.;
      if(useA==1){
        vec3 Q = P+N*(.001+.0015*slope);
        if(cell>0.) visible = seen(mapA,mA,lp,Q,N,.0018,coverage)*coverage;
        else if(depthGap(mapA,mA,lp,Q,coverage)<=.0018) visible = coverage;
      }
      if(coverage<1.){
        // At the far side of a room one window-map texel can span
        // several inches. Scale the normal bias with its footprint.
        float bias = .003 + .65*slope*sqrt(d2)*cl*texelAngle;
        float unused;
        if(cell>0.) visible += (1.-coverage)*seen(mapB,mB,lp,P+N*bias,N,.006,unused);
        else if(depthGap(mapB,mB,lp,P+N*bias,unused)<=.006) visible += 1.-coverage;
      }
      return e*visible*nl;
    }
    // Skin hands on part of the light that lands a few millimetres away, red
    // the farthest. Each pass picks such points from Burley's diffusion
    // profile, so an edge of shadow turns soft and warm instead of grey.
    // The lengths are in feet: 1.6, 0.65 and 0.42 mm.
    vec3 scatter(vec3 P, vec3 N, float here){
      const vec3 len = vec3(.00525,.00213,.00138);
      // Rotate one even sequence by a random amount per pixel (PCG2D).
      // A glide frame has softer shadows to start with, and skips the grain.
      uvec2 h = cell>0. ? uvec2(0u) : uvec2(gl_FragCoord.xy)*1664525u+1013904223u;
      h.x += h.y*1664525u; h.y += h.x*1664525u; h ^= h>>16u;
      h.x += h.y*1664525u; h.y += h.x*1664525u; h ^= h>>16u;
      vec3 t, b, sum = vec3(0.), whole = vec3(0.);
      frame(N,t,b);
      // One point at the reach of each colour, weighted for all three.
      for(int j=0; j<3; j++){
        vec2 u = fract(turn+vec2(h)/4294967296.+float(j)*vec2(.6287067,.3333333));
        float d = len[j];
        float r = u.x<.25 ? -d*log(1.-u.x*3.996) : -3.*d*log(1.-(u.x-.25)*1.332);
        r = min(r,.06);
        vec3 pdf = (exp(-r/len)+exp(-r/(3.*len)))/len;
        vec3 weight = pdf/(pdf.r+pdf.g+pdf.b);
        float a = u.y*6.2831853;
        vec3 Q = P+r*(cos(a)*t+sin(a)*b);
        vec4 q = clip*vec4(Q,1.);
        vec2 uv = q.xy/q.w*.5+.5;
        vec4 S = texture(gPos,uv);
        bool off = any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)));
        whole += weight;
        sum += weight*(off || S.w!=${MAT.skin}. || distance(S.xyz,Q)>.6*r+.004
          ? here : arrive(S.xyz,texture(gNor,uv).xyz));
      }
      // Too few points would tint the skin. Balance the colours in a glide frame.
      return cell>0. ? sum/whole : sum;
    }
    // The room's bounce samples are too far apart to resolve the sockets.
    // Use the same source and shadow maps to light the cheek and nose.
    vec3 eyeBounce(vec3 P, vec3 N, vec3 V, vec3 albedo, bool ocular){
      int i = distance(P,eyes[0]) < distance(P,eyes[1]) ? 0 : 1;
      float span = distance(eyes[0],eyes[1]);
      vec3 d = (P-eyes[i])/span;
      float weight = ocular ? 1. : .55*(1.-smoothstep(.12,.38,length(d-.25*eyeForward)));
      if(weight<=0.) return vec3(0.);
      vec3 bounce = vec3(0.);
      for(int j=0;j<2;j++){
        int k = 2*i+j;
        float e = arrive(patchPos[k],patchNor[k]);
        if(e<=0.) continue;
        vec3 ray = normalize(patchPos[k]-P);
        // The broad diffuse return wraps around the eye. Only the tear
        // film reflects a distinct image of the two patches.
        float wrap = .71+.68*dot(N,ray);
        float shine = ocular ? .025*pow(max(0.,dot(reflect(-V,N),ray)),12.) : 0.;
        float area = j==0 ? .33 : .13;
        bounce += e*(albedo*wrap*area+shine);
      }
      return weight*bounce*(.60*skinTone+.13)/PI;
    }
    void main(){
      vec4 p = texture(gPos,uv0);
      if(p.w < .5) discard;
      vec4 nr = texture(gNor,uv0), al = texture(gAlb,uv0);
      if(al.a < 0.) discard;
      // A bounce point is drawn from just above its surface. Its light leaves the
      // surface itself, which matters in a gap as narrow as an armpit.
      vec3 P = p.xyz, N = nr.xyz, L = (kind==3 ? lp-lift*bounceNormal : lp)-P;
      float d2 = dot(L,L);
      L /= max(sqrt(d2),.0001);
      float nl = dot(N,L), cl = dot(-L,lf), wide = cell/sqrt(max(d2,.01));
      bool skin = p.w == ${MAT.skin}.;
      bool ocular = p.w == ${MAT.eye}.;
      if(cl<=0. || (nl<=0. && ((!skin && !ocular) || kind==3))) discard;
      vec3 V = normalize(eye-P);
      float coverage = 0.;
      if(kind == 3){
        if(dot(-L,bounceNormal)<=0.) discard;
        if(depthGap(mapA,mA,origin,gate,coverage)>slack) discard;
        vec3 Q = P+N*.035-lp;
        float dq = length(Q);
        Q /= max(dq,.0001);
        float z = dot(Q,lf);
        if(z <= 0.) discard;
        vec2 c = vec2(dot(Q,lr),dot(Q,lu))/(1.+z)*.5+.5;
        float open = 0.;
        for(int j=0; j<9; j++)
          open += texture(mapB,c+vec2(j%3-1,j/3-1)*soft/float(${BOUNCE_MAP})).r < dq-.045-.01*soft ? 0. : 1.;
        if(open<=0.) discard;
        // A finite patch approaches a disc in the near field.
        float e = open/9.*pow(cl,lobe)*(lobe+1.)*.5 / (d2+radiusSq);
        // Right beside its own source, a point on the skin has no direction to
        // light it from. Leave that out, or a crease shows a bright dot.
        if(lift<.05) e *= smoothstep(.0009,.0036,d2);
        o = vec4(reflectance(N,V,L,nl,al,nr.a,p.w,sqrt(radiusSq/(d2+radiusSq)))*intensity*e*nl,0.);
        return;
      }
      float e = arrive(P,N);
      vec3 light = vec3(0.);
      if(ocular || skin) light = eyeBounce(P,N,V,al.rgb,ocular);
      if(e>0.){
        light += reflectance(N,V,L,nl,al,nr.a,p.w,wide)*e;
        // Scattering replaces the diffuse part, and leaves the shine sharp.
        if(skin) light -= al.rgb*(e*(1.-al.a)/PI);
      }
      if(skin){
        light += al.rgb*((1.-al.a)/PI)*scatter(P,N,e);
        if(nl<0. && useA==1){
          // The entry depth on the light-facing side estimates how far
          // light travelled through thin tissue. Distances are in feet.
          float path = depthGap(mapA,mA,lp,P,coverage);
          if(coverage>0. && path>0. && path<.04){
            float through = sent(P,L,cl,d2);
            vec3 transmission = vec3(.36,.12,.055)*exp(-path*vec3(150.,400.,620.));
            light += al.rgb*transmission*(through*coverage*smoothstep(0.,.2,-nl)*(.18-.82*nl)/PI);
          }
        }
      }
      o = vec4(max(light,vec3(0.))*intensity*outlook(-L.y,kind),0.);
    }`,
});

// Bounced light is soft and dim. Glide frames gather it over many frames. Alpha
// holds the distance to the visible surface so a moving panel cannot leave an
// afterimage on the model. It is negative on the backdrop, which may itself move.
const gatherMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    fresh: { value: null },
    surface: { value: null },
    normals: { value: null },
    albedo: { value: null },
    previous: { value: null },
    radius: { value: 0 },
    eye: { value: new THREE.Vector3() },
    lastEye: { value: new THREE.Vector3() },
    lastClip: { value: new THREE.Matrix4() },
    modelShift: { value: new THREE.Vector3() },
    reproject: { value: false },
    carry: { value: null },
    moveCarry: { value: false },
    weight: { value: 0 },
    shift: { value: 1 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0;
    uniform sampler2D fresh, surface, normals, albedo, previous, carry;
    uniform float radius, weight, shift; uniform bool reproject, moveCarry;
    uniform vec3 eye, lastEye, modelShift; uniform mat4 lastClip;
    // Reject other surfaces and restore the local material, so that detail in
    // the skin and clothing survives the blur.
    vec3 smoothLight(vec4 P){
      vec3 color=texture(fresh,uv0).rgb;
      if(P.a==${MAT.eye}. || P.a==${MAT.hair}. || P.a==0.) return color;
      vec3 N=texture(normals,uv0).xyz;
      vec3 base=max(texture(albedo,uv0).rgb,vec3(.02));
      vec3 accum=1.5*color/base;
      float total=1.5;
      vec2 texel=radius/vec2(textureSize(fresh,0));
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
        accum+=k*texture(fresh,p).rgb/max(texture(albedo,p).rgb,vec3(.02));
        total+=k;
      }
      return base*accum/total;
    }
    void main(){
      vec4 P=texture(surface, uv0);
      float d=P.a>0.?distance(P.xyz,eye):0.;
      bool paper=P.a==${MAT.paper}.;
      o=moveCarry ? vec4(0.) : vec4(smoothLight(P),paper?-d:d);
      if(weight<=0. || d<=0.) return;
      vec3 old=P.xyz;
      vec2 uv=uv0;
      if(reproject){
        bool model=P.a>=${MAT.skin}. && P.a<=${MAT.eye}.;
        // A blurred silhouette extends onto the backdrop. Carrying those
        // pixels with the backdrop leaves an outline of the old pose.
        if(moveCarry && !model) return;
        if(model) old+=modelShift;
        vec4 q=lastClip*vec4(old,1.);
        // The carry can be finer than the preview. Move each pixel by the
        // displacement of its surface and retain the subpixel offset.
        vec2 size=vec2(textureSize(surface,0));
        uv+=q.xy/q.w*.5+.5-(floor(uv0*size)+.5)/size;
        if(q.w<=0. || any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))return;
      }
      vec4 prior=texture(previous,uv);
      float depth=distance(old,lastEye);
      float visible=1.-smoothstep(.009,.035,abs(prior.a-depth)/max(1.,depth*.2));
      if(paper) visible=prior.a<0.?shift:0.;
      if(moveCarry) o.rgb=texture(carry,uv).rgb*visible;
      else o.rgb=mix(o.rgb,prior.rgb,weight*visible);
    }`,
});
// The light is worked out once for each pixel, from the middle of the lens.
// Every point in the lens then sees the same lit surfaces from its own side.
// This finds which pixel each one sees, and stores the step to it in a byte
// each way. The steps stay the same until something in the shot moves.
const LOOKS = 8,
  PAIRS = LOOKS / 2;
const lookMaterial = new THREE.ShaderMaterial({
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
    hit: { value: null },
    surface: { value: null },
    clip: { value: new THREE.Matrix4() },
    eye: { value: new THREE.Vector3() },
    pixel: { value: 0 },
    blur: { value: 0 },
    second: { value: false },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0;
    uniform sampler2D hit, surface;
    uniform mat4 clip; uniform vec3 eye; uniform float pixel, blur; uniform bool second;
    void main(){
      vec4 P = texture(hit,uv0);
      if(P.w<.5) discard;
      vec4 q = clip*vec4(P.xyz,1.);
      vec2 size = vec2(textureSize(surface,0)), at = (q.xy/q.w*.5+.5)*size-.5;
      float foot = pixel*distance(P.xyz,eye), least = 1e9;
      ivec2 here = ivec2(gl_FragCoord.xy), best = here;
      // Prefer the pixel it falls in. At an edge that may be another surface,
      // or the middle of the lens may not see this point at all. Then borrow
      // from the closest part of the same surface.
      for(int j=0; j<25; j++){
        float reach = j<9 ? 1. : (blur+1.5)*float(j-8)/10.;
        vec2 d = j<9 ? vec2(j%3-1,j/3-1) : reach*vec2(cos(float(j)*2.39996),sin(float(j)*2.39996));
        ivec2 t = ivec2(round(at+d));
        if(any(lessThan(t,ivec2(0))) || any(greaterThanEqual(t,ivec2(size)))) continue;
        vec4 S = texelFetch(surface,t,0);
        if(S.w!=P.w) continue;
        float far = distance(S.xyz,P.xyz)/foot+.5*length(vec2(t)-at);
        if(far<least){ least = far; best = t; }
        if(j==8 && least<4.) break;
      }
      vec2 way = (clamp(vec2(best-here),-126.,126.)+128.)/255.;
      o = second ? vec4(0.,0.,way) : vec4(way,0.,0.);
    }`,
});
const lensMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    direct: { value: null },
    bounced: { value: null },
    looks: { value: [] },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; uniform sampler2D direct, bounced, looks[${PAIRS}];
    vec3 sum = vec3(0.);
    void add(vec2 way){
      // Nothing there: the look went past every surface.
      if(way.x<.5) return;
      ivec2 t = ivec2(gl_FragCoord.xy)+ivec2(way)-128;
      sum += texelFetch(direct,t,0).rgb+texelFetch(bounced,t,0).rgb;
    }
    void main(){
      ivec2 at = ivec2(gl_FragCoord.xy); vec4 w;
      ${Array.from({ length: PAIRS }, (_, i) => `w = round(texelFetch(looks[${i}],at,0)*255.); add(w.xy); add(w.zw);`).join("\n      ")}
      o = vec4(sum/${LOOKS}.,0.);
    }`,
});
// What was on screen, less the last glide frame. Adding it to the next one and
// letting it fade hides the change from the finished photograph.
const carryMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    sum: { value: null },
    shot: { value: null },
    carry: { value: null },
    scale: { value: 1 },
    exposure: { value: 1 },
    keep: { value: 0 },
    finish: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D sum, shot, carry; uniform float scale, exposure, keep, finish;
    void main(){
      vec3 e = texture(carry,uv0).rgb*keep;
      if(finish>0.) e = mix(e, texture(sum,uv0).rgb*scale-texture(shot,uv0).rgb*exposure, finish);
      o = vec4(clamp(e,-60000.,60000.),0.);
    }`,
});

const showMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    sum: { value: null },
    scale: { value: 1 },
    shot: { value: null },
    carry: { value: null },
    exposure: { value: 1 },
    keep: { value: 0 },
    finish: { value: 1 },
    balance: { value: null },
    mono: { value: false },
    overlay: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D sum, shot, carry; uniform float scale, exposure, keep, finish; uniform vec3 balance; uniform bool mono; uniform int overlay;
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
    // A camera's standard profile: 18% grey stays at 18%, shadows hold detail
    // for five stops below it, and white clips about 3.6 stops above.
    vec3 curve(vec3 x){ x = pow(max(x,vec3(0.)),vec3(1.25)); return min(1.25*x/(x+.69695),vec3(1.)); }
    vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
    void main(){
      vec3 linear = finish>0. ? texture(sum,uv0).rgb*scale : vec3(0.);
      if(finish<1.) linear = mix(texture(shot,uv0).rgb*exposure+texture(carry,uv0).rgb*keep, linear, finish);
      linear = clamp(linear*balance, vec3(0.), vec3(64.));
      if(mono) linear = vec3(dot(linear,vec3(.2126,.7152,.0722)));
      vec3 c=srgb(curve(linear));
      // Fixed, sub-code-value dither for smooth 8-bit backdrop gradients.
      float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      float luma=dot(c,vec3(.2126,.7152,.0722));
      if(overlay==1) c=falseColor(luma);
      if(overlay==2){
        float stripe=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/14.));
        if(max(c.r,max(c.g,c.b))>.985) c=mix(vec3(.93,.16,.14),vec3(1.),stripe);
        else if(max(c.r,max(c.g,c.b))<.012) c=mix(vec3(.12,.36,.86),vec3(0.),stripe);
      }
      o=vec4(c+noise/255.,1.);
    }`,
});

// Sample the sharp corneal reflection separately from diffuse illumination.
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
    eyes: shared.eyes,
    left: { value: null },
    right: { value: null },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0;
    uniform sampler2D gPos,gNor,gAlb; uniform float passes;
    uniform vec3 eye, eyes[2]; uniform samplerCube left,right;
    void main(){
      vec4 al = texture(gAlb,uv0), p = texture(gPos,uv0);
      if(al.a < 0.) { o = vec4(al.rgb*passes,0.); return; }
      if(p.w != ${MAT.eye}.) discard;
      vec3 n = texture(gNor,uv0).xyz, v = normalize(eye-p.xyz);
      float f = al.a+(1.-al.a)*pow(1.-clamp(dot(n,v),0.,1.),5.);
      vec3 ray = reflect(-v,n);
      vec3 sky = distance(p.xyz,eyes[0]) < distance(p.xyz,eyes[1])
        ? textureLod(left,ray,1.).rgb : textureLod(right,ray,1.).rgb;
      o = vec4(f*sky*passes,0.);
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

const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
const surfaces = (w, h) => new THREE.WebGLRenderTarget(w, h, { ...nearest, type: THREE.FloatType, count: 3 });

// Bound the work per edit without resizing the canvas or changing the lighting.
// Keep the difference from the finished photograph at full resolution.
function previewTargets(view) {
  const scale = Math.min(1, 900 / Math.max(view.w, view.h)),
    w = Math.max(2, Math.round(view.w * scale)),
    h = Math.max(2, Math.round(view.h * scale));
  const target = (type = THREE.HalfFloatType, depthBuffer = false) =>
    new THREE.WebGLRenderTarget(w, h, { ...nearest, type, depthBuffer });
  const full = () =>
    new THREE.WebGLRenderTarget(view.w, view.h, { type: THREE.HalfFloatType, depthBuffer: false });
  return {
    surface: scale < 1 ? surfaces(w, h) : null,
    direct: target(),
    fresh: target(),
    bounced: target(),
    previous: target(),
    looks: Array.from({ length: PAIRS }, () => target(THREE.UnsignedByteType)),
    hit: target(THREE.FloatType, true),
    shot: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }),
    carry: full(),
    spare: full(),
  };
}

export class View {
  constructor(camera, layers = [LAYER.view]) {
    this.camera = camera;
    this.layers = layers;
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
    this.count = 0;
    this.on = true;
    this.clearPreview();
  }
  resize(w, h, floatBlend) {
    if (this.g && this.w === w && this.h === h) return;
    this.g?.dispose();
    this.sum?.dispose();
    for (const target of Object.values(this.glide || {}).flat()) target?.dispose();
    this.glide = null;
    this.clearPreview();
    this.w = w;
    this.h = h;
    this.g = surfaces(w, h);
    this.sum = new THREE.WebGLRenderTarget(w, h, {
      ...nearest,
      type: floatBlend ? THREE.FloatType : THREE.HalfFloatType,
      depthBuffer: false,
    });
    this.count = 0;
  }
  // Forget the frames shown so far, for a change that shares nothing with them.
  clearPreview() {
    this.seen = ""; // the shot that the looks through the lens belong to
    this.offset = 0; // where the next glide frame continues in the sequence of bounces
    this.gathered = 0; // how many passes of bounced light the glide frames hold
    this.lit = false; // whether there is a glide frame to show
    this.primed = 0; // how far it has been matched to the finished photograph
    this.keep = 0; // how much of the carry is left
    this.reach = 128; // how many passes of bounced light to hold on to
    this.shift = 0;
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
    this.reflections = [0, 1].map(
      () =>
        new THREE.CubeCamera(
          0.002,
          450,
          new THREE.WebGLCubeRenderTarget(192, {
            type: THREE.HalfFloatType,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
          }),
        ),
    );
    this.lamp = new THREE.PerspectiveCamera();
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lightMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.batch = 8;
    this.sources = [];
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
  add(views, target) {
    this.quad.material = lightMaterial;
    const u = lightMaterial.uniforms,
      r = this.renderer;
    for (const v of views) {
      u.gPos.value = v.g.textures[0];
      u.gNor.value = v.g.textures[1];
      u.gAlb.value = v.g.textures[2];
      u.eye.value.copy(v.eye);
      u.clip.value.copy(v.clip);
      r.setRenderTarget(target || v.sum);
      r.render(this.quadScene, this.quadCam);
    }
  }

  // Move the pinhole across the lens opening and slant the frustum so the plane
  // of focus stays put. Everything nearer or farther spreads into a blur disc.
  aperture(c, index, count, { radius, focus }) {
    const r = radius * Math.sqrt((index + 0.5) / count),
      a = index * 2.39996323,
      x = r * Math.cos(a),
      y = r * Math.sin(a),
      e = c.projectionMatrix.elements;
    c.translateX(x).translateY(y);
    e[8] -= (e[0] * x) / focus;
    e[9] -= (e[5] * y) / focus;
  }
  frame(options) {
    // Fix the pairing of lens, subpixel and lighting samples independently
    // of frame pacing, including when a drag starts partway around the disc.
    let remaining = this.batch;
    while (remaining > 0) {
      const count = this.frameGroup(options, remaining);
      if (!count) break;
      remaining -= count;
    }
    return remaining < this.batch;
  }
  frameGroup({ headCenter, headRadius, soft = 2, env, sampleOffset = 0 }, remaining) {
    lightMaterial.uniforms.soft.value = soft;
    const r = this.renderer,
      active = this.views.filter((v) => v.on && v.count < PASSES);
    if (!active.length) return 0;
    const u = lightMaterial.uniforms,
      first = Math.min(...active.map((v) => v.count)),
      group = env.lens ? 2 : 4,
      start = (first + sampleOffset) % PASSES,
      n = Math.min(group - (start % group), remaining, PASSES - first);
    this.scene.updateMatrixWorld();
    if (first === 0 && this.sources.length) this.captureEyes();
    for (const v of active) {
      // surfaces, shifted under a pixel each time for smooth edges
      const j = Math.floor(start / group) + 1,
        c = v.camera;
      c.layers.mask = 0;
      for (const l of v.layers) c.layers.enable(l);
      c.setViewOffset(v.w, v.h, radical(j, 2) - 0.5, radical(j, 3) - 0.5, v.w, v.h);
      const center = c.position.clone();
      // Shuffle a uniform disc so the first few frames span the aperture.
      if (env.lens) this.aperture(c, ((j - 1) * 37) % (PASSES / 2), PASSES / 2, env.lens);
      v.eye = c.position.clone();
      r.setRenderTarget(v.g);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(this.scene, c);
      v.clip = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      c.position.copy(center);
      c.clearViewOffset();
      c.updateMatrixWorld();
      if (v.count === 0) {
        r.setRenderTarget(v.sum);
        r.clear();
      }
      if (this.sources.length) this.base(v, n);
    }

    for (let k = 0; k < n; k++) {
      // Advance around the same sequence during drags instead of replaying
      // the same two hard shadows on every input event.
      const i = start + k;
      // Keep this sequence apart from the one that picks points on the light.
      u.turn.value.set((i * 0.8566748838545029) % 1, (i * 0.733891856627126) % 1);
      for (const s of this.sources) {
        const q = sampleSource(s, i);
        if (!q) continue;

        this.aim(s, q);
        this.shine(s, q, { headCenter, headRadius });
        this.add(active);
        for (const b of s.bounces[i]) {
          this.reflect(q, b);
          this.add(active);
        }
      }
    }
    for (const v of active) v.count += n;
    return n;
  }

  // Draw what lies in the way of one point on a light.
  aim(s, q) {
    const { mB, texelAngle } = lightMaterial.uniforms,
      { near = 0.08, far = 450 } = s;
    texelAngle.value = (2 * Math.tan(THREE.MathUtils.degToRad(s.spread / 2))) / WIDE_MAP;
    mB.value.copy(this.frustum(q.position, q.position.clone().add(s.forward), s.up, s.spread, near, far));
    this.fill(this.wide, [LAYER.caster, LAYER.fine], this.lamp, distanceMaterial, q.position);
  }
  // Light straight from that point. It stands for a disc of the light with the
  // radius "cell", which softens its shadow. At zero the shadow is hard.
  shine(s, q, { headCenter, headRadius }, share = 1, cell = 0) {
    const u = lightMaterial.uniforms;
    u.kind.value = s.kind;
    u.lp.value.copy(q.position);
    u.lf.value.copy(q.direction || s.forward);
    u.lr.value.copy(s.right);
    u.lu.value.copy(s.up);
    u.gobo.value = s.gobo || 0;
    u.goboScale.value = s.goboScale || 1;
    u.grid.value = s.grid || 0;
    if (s.gobo) {
      // Rays sampled across the lens agree on the pattern at the focus plane.
      const offset = q.position.clone().sub(s.position).divideScalar(s.focus);
      u.projectionShift.value.set(offset.dot(s.right), offset.dot(s.up));
    }
    u.cone.value.set(...(s.cone || [0, 0]));
    if (s.kind === 2) {
      u.gradient.value = s.gradient;
      u.ground.value.copy(s.ground);
    }
    if (s.kind === 4) this.glaze(s.banks);
    u.cell.value = cell;
    u.intensity.value.copy(s.intensity).multiplyScalar(q.weight * share);
    const toHead = headCenter ? headCenter.distanceTo(q.position) : 0;
    u.useA.value = headCenter && toHead > headRadius * 1.2 ? 1 : 0;
    if (u.useA.value) {
      const angle = THREE.MathUtils.radToDeg(2 * Math.asin(headRadius / toHead));
      u.mA.value.copy(this.frustum(q.position, headCenter, s.up, angle, s.near || 0.08, toHead + 3));
      this.fill(this.head, [LAYER.caster, LAYER.fine], this.lamp, distanceMaterial, q.position);
    }
    u.mapA.value = this.head.texture;
    u.mapB.value = this.wide.texture;
  }
  // The windows that the sun can shine through.
  glaze(banks) {
    const u = lightMaterial.uniforms;
    for (const bays of u.bays.value) bays.set(0, 0);
    for (const w of u.windows.value) w.set(0, 0, 0, 0);
    for (const [i, { wall }] of banks.entries()) {
      u.wallAt.value[i].copy(wall.center).addScaledVector(wall.forward, GLASS);
      u.wallIn.value[i].copy(wall.forward);
      u.wallRight.value[i].copy(wall.right);
      u.bays.value[i].set(wall.bays, wall.width);
      for (const { kind, bay, y, width, height } of wall.holes) {
        if (kind === "door") continue;
        const [nx, ny] = paneGrid(width, height);
        u.windows.value[i * BAYS + bay].set(y, width, height, nx + 4 * ny);
      }
    }
  }
  // Light that left the point and reached the subject by way of a surface.
  reflect(q, b, share = 1) {
    const u = lightMaterial.uniforms,
      d = domeMaterial.uniforms;
    u.kind.value = 3;
    u.useA.value = 0;
    u.origin.value.copy(q.position);
    u.mapA.value = this.wide.texture;
    u.mA.value.copy(u.mB.value);
    u.gate.value.copy(b.gate);
    // The sun can graze a floor, where one texel of its map spans several
    // inches of depth. On the body that much would light the far side.
    u.slack.value = q.parallel && !b.onBody ? 0.4 : 0.025;
    u.radiusSq.value = b.area / Math.PI;
    u.lift.value = b.body ? SKIN_LIFT : LIFT;
    u.bounceNormal.value.copy(b.normal);
    u.lp.value.copy(b.p);
    u.lf.value.copy(b.n);
    u.lr.value.copy(b.r);
    u.lu.value.copy(b.u);
    u.lobe.value = b.lobe || 1;
    u.intensity.value.copy(b.power).multiplyScalar(share);
    d.right.value.copy(b.r);
    d.up.value.copy(b.u);
    d.axis.value.copy(b.n);
    // The dome shader projects an entire hemisphere. Cull against
    // that hemisphere, independent of the last direct light's beam.
    this.frustum(b.p, b.p.clone().add(b.n), b.u, 179.9, 0.001, 450);
    this.fill(this.dome, [LAYER.caster, LAYER.coarse, LAYER.fixture], this.lamp, domeMaterial, b.p);
    u.mapB.value = this.dome.texture;
  }

  // Draw one frame of something in motion. The photograph adds up 128 random
  // looks at the scene, and any few of them make the edges and shadows shake.
  // Here every frame uses the same points on the light and in the lens, so the
  // picture depends only on the setup. Only the bounced light carries over from
  // the frames before. The photograph itself never uses any of this.
  glideFrame(view, options, { bounces = 2, relight = true } = {}) {
    const r = this.renderer,
      { env } = options,
      c = view.camera,
      centre = c.position.clone();
    // The photograph fills the canvas, whose shape can differ from the sensor.
    c.aspect = view.w / view.h;
    c.updateProjectionMatrix();
    const g = (view.glide ||= previewTargets(view));
    const blank = (t) => {
      r.setRenderTarget(t);
      r.setClearColor(0x000000, 0);
      r.clear();
    };
    const pass = (material, t) => {
      this.quad.material = material;
      r.setRenderTarget(t);
      r.render(this.quadScene, this.quadCam);
    };
    lightMaterial.uniforms.soft.value = 2;
    this.scene.updateMatrixWorld();
    if (relight && this.sources.length) this.captureEyes(1);
    c.layers.mask = 0;
    for (const l of view.layers) c.layers.enable(l);
    c.updateMatrixWorld();
    const frame = {
      g: g.surface || view.g,
      eye: centre,
      clip: new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
    };
    blank(frame.g);
    r.render(this.scene, c);

    // Bounced light: a few more paths in each frame.
    blank(g.fresh);
    for (let k = 0; k < bounces; k++) {
      const i = (view.offset + k) % PASSES;
      for (const s of this.sources) {
        const q = s.bounces[i].length && sampleSource(s, i);
        if (!q) continue;
        this.aim(s, q);
        for (const b of s.bounces[i]) {
          this.reflect(q, b, 1 / bounces);
          this.add([frame], g.fresh);
        }
      }
    }
    view.offset = (view.offset + bounces) % PASSES;
    const { headCenter } = options;
    const travel = view.gathered ? headCenter.distanceTo(view.lastHead) : 0;
    const held = Math.min(view.gathered, view.reach, 6 / (0.05 + 3 * travel)),
      u = gatherMaterial.uniforms;
    u.fresh.value = g.fresh.texture;
    u.surface.value = frame.g.textures[0];
    u.normals.value = frame.g.textures[1];
    u.albedo.value = frame.g.textures[2];
    u.previous.value = held ? g.bounced.texture : null;
    u.radius.value = Math.min(14, frame.g.height * 0.012);
    u.weight.value = held / (held + bounces);
    u.shift.value = Math.exp(-0.2 * view.shift * bounces);
    u.eye.value.copy(centre);
    if (held) {
      u.lastEye.value.copy(view.lastEye);
      u.lastClip.value.copy(view.lastClip);
      u.modelShift.value.subVectors(view.lastHead, headCenter);
      u.reproject.value = travel > 0 || !frame.clip.equals(view.lastClip);
      // Fade the difference from the finished photograph on the surfaces
      // it belongs to. Discard it where the camera uncovers a new surface.
      if (u.reproject.value && view.keep > 0) {
        u.carry.value = g.carry.texture;
        u.moveCarry.value = true;
        pass(gatherMaterial, g.spare);
        u.moveCarry.value = false;
        u.carry.value = null;
        [g.carry, g.spare] = [g.spare, g.carry];
      }
    }
    pass(gatherMaterial, g.previous);
    [g.bounced, g.previous] = [g.previous, g.bounced];
    view.gathered = held + bounces;
    view.lastEye = centre;
    view.lastClip = frame.clip;
    view.lastHead = headCenter.clone();
    if (relight) blank(g.direct);
    const points = this.sources.length === 1 ? 8 : 4;
    for (const s of relight ? this.sources : []) {
      // A gobo throws a sharp pattern, which needs more points to blur.
      const n = s.gobo ? 2 * points : points,
        // A full share would blur past the rim. Neighbours still overlap.
        cell = 0.6 * Math.sqrt(s.area / (Math.PI * n));
      for (const [k, q] of spots(s, n).entries()) {
        // Spread the scattering evenly too. Seven has no factor in common with n.
        lightMaterial.uniforms.turn.value.set((((k * 7) % n) + 0.5) / n, (k * 0.6180339887) % 1);
        this.aim(s, q);
        this.shine(s, q, options, 1, cell);
        this.add([frame], g.direct);
      }
    }
    if (relight && this.sources.length) this.base(frame, 1, g.direct, 1);

    this.look(view, frame, env.lens, blank);
    const l = lensMaterial.uniforms;
    l.direct.value = g.direct.texture;
    l.bounced.value = g.bounced.texture;
    l.looks.value = g.looks.map((t) => t.texture);
    pass(lensMaterial, g.shot);
    view.lit = true;
  }
  // Find what each point in the lens sees, unless it is known.
  look(view, frame, lens, blank) {
    const c = view.camera,
      key = this.shot(view, frame.clip, lens);
    if (key === view.seen) return;
    view.seen = key;
    const r = this.renderer,
      { looks, hit } = view.glide,
      { width, height } = hit,
      centre = frame.eye,
      u = lookMaterial.uniforms;
    u.hit.value = hit.texture;
    u.surface.value = frame.g.textures[0];
    u.clip.value.copy(frame.clip);
    u.eye.value.copy(centre);
    u.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2))) / height;
    u.blur.value = lens ? (lens.spread * height) / view.h : 0;
    for (const t of looks) blank(t);
    for (let k = 0; k < LOOKS; k++) {
      c.setViewOffset(
        view.w,
        view.h,
        (((k + 0.5) / LOOKS - 0.5) * view.w) / width,
        ((radical(k, 2) + 0.5 / LOOKS - 0.5) * view.h) / height,
        view.w,
        view.h,
      );
      if (lens) this.aperture(c, (k * 7) % LOOKS, LOOKS, lens);
      c.updateMatrixWorld();
      shared.trace.value = true;
      blank(hit);
      r.render(this.scene, c);
      shared.trace.value = false;
      u.second.value = k % 2 === 1;
      this.quad.material = lookMaterial;
      r.setRenderTarget(looks[k >> 1]);
      r.render(this.quadScene, this.quadCam);
      c.position.copy(centre);
      c.clearViewOffset();
    }
    c.updateMatrixWorld();
  }
  // Everything that decides where the surfaces in the shot lie. A light outside
  // the frame does not count.
  shot(view, clip, lens) {
    const parts = [view.w, view.h, lens?.radius, lens?.focus, ...clip.elements];
    const frustum = new THREE.Frustum().setFromProjectionMatrix(clip),
      box = new THREE.Box3();
    this.scene.traverseVisible((m) => {
      if (!m.isMesh || !m.layers.test(view.camera.layers) || !frustum.intersectsObject(m)) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (frustum.intersectsBox(box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)))
        parts.push(m.geometry.id, m.geometry.attributes.position.version, ...m.matrixWorld.elements);
    });
    return parts.join();
  }
  // Something changed. Measure how far the picture on screen is from the glide
  // frame it is about to go back to, so the difference can fade out unseen.
  hold(view, env) {
    if (!view.lit || !view.count || !this.finish(view)) return;
    const g = view.glide,
      u = carryMaterial.uniforms;
    u.sum.value = view.sum.texture;
    u.shot.value = g.shot.texture;
    u.carry.value = g.carry.texture;
    u.scale.value = env.exposure / view.count;
    u.exposure.value = env.exposure;
    u.finish.value = this.finish(view);
    u.keep.value = view.keep;
    this.quad.material = carryMaterial;
    this.renderer.setRenderTarget(g.spare);
    this.renderer.render(this.quadScene, this.quadCam);
    [g.carry, g.spare] = [g.spare, g.carry];
    view.keep = 1;
  }
  // How much of the picture on screen is the photograph.
  finish(view) {
    return view.lit ? THREE.MathUtils.smoothstep(view.count, 24, 112) : 1;
  }
  show(view, env) {
    const r = this.renderer,
      { x, y, w, h } = view.rect,
      u = showMaterial.uniforms;
    r.setRenderTarget(null);
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.setScissorTest(true);
    u.sum.value = view.sum.texture;
    u.scale.value = env.exposure / Math.max(view.count, 1);
    u.finish.value = this.finish(view);
    u.shot.value = view.glide?.shot.texture || null;
    u.carry.value = view.glide?.carry.texture || null;
    u.exposure.value = env.exposure;
    u.keep.value = view.keep;
    u.balance.value = env.balance;
    u.mono.value = !!env.mono;
    u.overlay.value = view.overlay || 0;
    this.quad.material = showMaterial;
    r.render(this.quadScene, this.quadCam);
    r.setScissorTest(false);
  }
  captureEyes(count = 2) {
    const r = this.renderer;
    const eyes = shared.eyes.value;
    const radius = 0.265 * eyes[0].distanceTo(eyes[1]);
    r.setClearColor(0, 0);
    r.autoClear = true;
    shared.reflection.value = true;
    try {
      this.reflections.slice(0, count).forEach((camera, i) => {
        camera.position.copy(eyes[i]).addScaledVector(shared.eyeForward.value, radius);
        camera.update(r, this.scene);
      });
    } finally {
      r.autoClear = false;
      shared.reflection.value = false;
    }
  }
  base(view, passes, target = view.sum, eyes = 2) {
    const r = this.renderer,
      u = baseMaterial.uniforms;
    u.gPos.value = view.g.textures[0];
    u.gNor.value = view.g.textures[1];
    u.gAlb.value = view.g.textures[2];
    u.left.value = this.reflections[0].renderTarget.texture;
    u.right.value = this.reflections[eyes - 1].renderTarget.texture;
    u.eye.value = view.eye;
    u.passes.value = passes;
    this.quad.material = baseMaterial;
    r.setRenderTarget(target);
    r.render(this.quadScene, this.quadCam);
  }
  setFigure({ eyes: [a, b], forward, skin, patchPos, patchNor }) {
    shared.eyes.value[0].copy(a);
    shared.eyes.value[1].copy(b);
    shared.eyeForward.value.copy(forward);
    const u = lightMaterial.uniforms;
    u.skinTone.value = skin;
    u.patchPos.value = patchPos;
    u.patchNor.value = patchNor;
  }
}
