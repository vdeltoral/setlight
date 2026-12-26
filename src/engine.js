// Progressive light simulation. Each pass picks one point on the light and up
// to four bounce points, draws a hard shadow map from each, and adds the result.
// Successive passes average into true soft shadows and bounced light.
import * as THREE from "three";
import { emissionGLSL, minDistanceSq, sampleSource, PASSES } from "./emitters.js";
export { PASSES };

export const LAYER = { view: 0, caster: 1, fixture: 2, fine: 3, coarse: 4, set: 5 }; // set: seen only in the room view
export const MAT = { plain: 1, skin: 2, suit: 3, hair: 4, eye: 5, paper: 6, floor: 7 };
const HEAD_MAP = 768,
  WIDE_MAP = 1280,
  BOUNCE_MAP = 384;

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
      uniform bool emitting, reflection; uniform int kind, gobo;
      uniform vec2 cone, extent; uniform float goboScale, focus, level, grid; uniform vec4 bright;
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
        vec3 n = normalize(wn); if(!gl_FrontFacing) n = -n;
        vec3 c = color; float r = rough, s = spec, materialId = id;
        if(emitting && gl_FrontFacing){
          vec3 dir = normalize(viewLocal);
          float k = distribution(dir.z, dir.y, cone, kind) / max(dir.z, .0001);
          k *= level*brightness(bright, local.xy/extent)*louver(dir.xy/max(dir.z,.0001), grid);
          if(gobo > 0 && k > 0.) k *= cookie(gobo, (dir.xy/dir.z + local.xy/focus)*goboScale);
          c = glow*k; s = -1.;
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
            float socket=exp(-pow(abs(x-.10)/.071,2.)-pow(abs(y-.008)/.038,2.));
            c*=mix(vec3(1.),vec3(.72,.54,.48),socket);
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
          vec3 iris = mix(vec3(.18,.087,.038),vec3(.025,.014,.009),smoothstep(16.,26.,a));
          iris *= .72+.56*hash(vec2(floor(az*41.),1.));
          c = mix(mix(vec3(.004),iris,smoothstep(9.,11.,a)), vec3(.56,.53,.50), smoothstep(26.,29.,a));
          n = normalize(d-eyeForward*(.34*(1.-smoothstep(25.,48.,a))));
          r = .21; s = .025;
        }
        oPos = vec4(wp, materialId); oNor = vec4(n, r); oAlb = vec4(c, s);
      }`,
  });
}
const shared = {
  reflection: { value: false },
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
    texelAngle: { value: 0 },
    soft: { value: 2 },
    cone: { value: new THREE.Vector2() },
    gobo: { value: 0 },
    goboScale: { value: 1 },
    grid: { value: 0 },
    projectionShift: { value: new THREE.Vector2() },
    eye: { value: new THREE.Vector3() },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D gPos,gNor,gAlb,mapA,mapB; uniform mat4 mA,mB,clip; uniform int kind, gobo, useA;
    uniform vec3 lp,lf,lr,lu,intensity,eye;
    uniform vec2 cone,projectionShift,turn;
    uniform float lobe, soft, goboScale, grid;
    uniform vec3 origin, gate, bounceNormal; uniform float radiusSq, texelAngle;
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
    vec3 strands(vec3 n, vec3 v, vec3 l, vec4 al, float r){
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
      vec3 shine = vec3(f*around*.14*lobeAt(along-.06,.13)) + pigment*.05*around*lobeAt(along+.1,.26);
      return al.rgb*(.85/PI) + shine/max(cd*cd,.2);
    }
    vec3 reflectance(vec3 n, vec3 v, vec3 l, float nl, vec4 al, float r, float id){
      if(id == ${MAT.hair}.) return strands(n,v,l,al,r);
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
    // What the sampled point sends along -L, before anything blocks it.
    float sent(vec3 L, float cl, float d2){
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
      float e = sent(L,cl,d2);
      if(e<=0.) return 0.;
      // Blend over the edge of the face map so the change in shadow
      // resolution never draws a line across the model's neck.
      float slope = sqrt(max(0.,1.-nl*nl)), visible = 0., coverage = 0.;
      if(useA==1){
        float gap = depthGap(mapA,mA,lp,P+N*(.001+.0015*slope),coverage);
        if(gap<=.0018) visible = coverage;
      }
      if(coverage<1.){
        // At the far side of a room one window-map texel can span
        // several inches. Scale the normal bias with its footprint.
        float bias = .003 + .65*slope*sqrt(d2)*cl*texelAngle;
        float unused;
        if(depthGap(mapB,mB,lp,P+N*bias,unused)<=.006) visible += 1.-coverage;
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
      uvec2 h = uvec2(gl_FragCoord.xy)*1664525u+1013904223u;
      h.x += h.y*1664525u; h.y += h.x*1664525u; h ^= h>>16u;
      h.x += h.y*1664525u; h.y += h.x*1664525u; h ^= h>>16u;
      vec3 t, b, sum = vec3(0.);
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
        sum += weight*(off || S.w!=${MAT.skin}. || distance(S.xyz,Q)>.6*r+.004
          ? here : arrive(S.xyz,texture(gNor,uv).xyz));
      }
      return sum;
    }
    void main(){
      vec4 p = texture(gPos,uv0);
      if(p.w < .5) discard;
      vec4 nr = texture(gNor,uv0), al = texture(gAlb,uv0);
      if(al.a < 0.) discard;
      vec3 P = p.xyz, N = nr.xyz, L = lp-P;
      float d2 = dot(L,L);
      L /= max(sqrt(d2),.0001);
      float nl = dot(N,L), cl = dot(-L,lf);
      bool skin = p.w == ${MAT.skin}.;
      if(cl<=0. || (nl<=0. && (!skin || kind==3))) discard;
      vec3 V = normalize(eye-P);
      float coverage = 0.;
      if(kind == 3){
        if(dot(-L,bounceNormal)<=0.) discard;
        if(depthGap(mapA,mA,origin,gate,coverage)>.025) discard;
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
        o = vec4(reflectance(N,V,L,nl,al,nr.a,p.w)*intensity*e*nl,0.);
        return;
      }
      float e = arrive(P,N);
      vec3 light = vec3(0.);
      if(e>0.){
        light = reflectance(N,V,L,nl,al,nr.a,p.w)*e;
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
            float through = sent(L,cl,d2);
            vec3 transmission = vec3(.36,.12,.055)*exp(-path*vec3(150.,400.,620.));
            light += al.rgb*transmission*(through*coverage*smoothstep(0.,.2,-nl)*(.18-.82*nl)/PI);
          }
        }
      }
      o = vec4(max(light,vec3(0.))*intensity,0.);
    }`,
});

// The preview carries linear light between edits. Alpha holds the distance to
// the visible surface so a moving panel cannot leave an afterimage on the model.
// The distance is negative on the backdrop, which may itself move.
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
    shift: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0;
    uniform sampler2D sum, surface, previous, normals, albedo;
    uniform float radius;
    uniform float scale, weight, shift; uniform bool reproject;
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
      bool paper=P.a==${MAT.paper}.;
      o=vec4(smoothLight(P,texture(sum,uv0).rgb)*scale,paper?-d:d);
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
      if(paper) visible=prior.a<0.?shift:0.;
      o.rgb=mix(o.rgb,prior.rgb,weight*visible);
    }`,
});

const showMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: {
    sum: { value: null },
    scale: { value: 1 },
    balance: { value: null },
    mono: { value: false },
    overlay: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: `
    out vec4 o; in vec2 uv0; uniform sampler2D sum; uniform float scale; uniform vec3 balance; uniform bool mono; uniform int overlay;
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
      vec3 linear = min(texture(sum,uv0).rgb * scale * balance, vec3(64.));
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
  add(views) {
    this.quad.material = lightMaterial;
    const u = lightMaterial.uniforms,
      r = this.renderer;
    for (const v of views) {
      u.gPos.value = v.g.textures[0];
      u.gNor.value = v.g.textures[1];
      u.gAlb.value = v.g.textures[2];
      u.eye.value.copy(v.eye);
      u.clip.value.copy(v.clip);
      r.setRenderTarget(v.sum);
      r.render(this.quadScene, this.quadCam);
    }
  }

  // Move the pinhole across the lens opening and slant the frustum so the plane
  // of focus stays put. Everything nearer or farther spreads into a blur disc.
  aperture(c, j, { radius, focus }) {
    // Shuffle a uniform disc so the first few frames span the aperture.
    const index = ((j - 1) * 37) % (PASSES / 2),
      r = radius * Math.sqrt((index + 0.5) / (PASSES / 2)),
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
      if (env.lens) this.aperture(c, j, env.lens);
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
        u.texelAngle.value = (2 * Math.tan(THREE.MathUtils.degToRad(s.spread / 2))) / WIDE_MAP;
        u.intensity.value.copy(s.intensity).multiplyScalar(q.weight);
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
            450,
          ),
        );
        this.fill(this.wide, [LAYER.caster, LAYER.fine], this.lamp, distanceMaterial, q.position);
        u.mapA.value = this.head.texture;
        u.mapB.value = this.wide.texture;
        this.add(active);
        for (const b of s.bounces[i]) {
          u.kind.value = 3;
          u.useA.value = 0;
          u.origin.value.copy(q.position);
          u.mapA.value = this.wide.texture;
          u.mA.value.copy(u.mB.value);
          u.gate.value.copy(b.gate);
          u.radiusSq.value = b.radiusSq;
          u.bounceNormal.value.copy(b.normal);
          u.lp.value.copy(b.p);
          u.lf.value.copy(b.n);
          u.lr.value.copy(b.r);
          u.lu.value.copy(b.u);
          u.lobe.value = b.lobe || 1;
          u.intensity.value.copy(b.power);
          const d = domeMaterial.uniforms;
          d.right.value.copy(b.r);
          d.up.value.copy(b.u);
          d.axis.value.copy(b.n);
          // The dome shader projects an entire hemisphere. Cull against
          // that hemisphere, independent of the last direct light's beam.
          this.frustum(b.p, b.p.clone().add(b.n), b.u, 179.9, 0.001, 450);
          this.fill(this.dome, [LAYER.caster, LAYER.coarse, LAYER.fixture], this.lamp, domeMaterial, b.p);
          u.mapB.value = this.dome.texture;
          this.add(active);
        }
      }
    }
    for (const v of active) v.count += n;
    return n;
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
    u.shift.value = Math.exp(-0.2 * view.shift * view.count);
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
    u.balance.value = env.balance;
    u.mono.value = !!env.mono;
    u.overlay.value = view.overlay || 0;
    this.quad.material = showMaterial;
    r.render(this.quadScene, this.quadCam);
    r.setScissorTest(false);
  }
  captureEyes() {
    const r = this.renderer;
    const eyes = shared.eyes.value;
    const radius = 0.265 * eyes[0].distanceTo(eyes[1]);
    r.setClearColor(0, 0);
    r.autoClear = true;
    shared.reflection.value = true;
    try {
      this.reflections.forEach((camera, i) => {
        camera.position.copy(eyes[i]).addScaledVector(shared.eyeForward.value, radius);
        camera.update(r, this.scene);
      });
    } finally {
      r.autoClear = false;
      shared.reflection.value = false;
    }
  }
  base(view, passes) {
    const r = this.renderer,
      u = baseMaterial.uniforms;
    u.gPos.value = view.g.textures[0];
    u.gNor.value = view.g.textures[1];
    u.gAlb.value = view.g.textures[2];
    u.left.value = this.reflections[0].renderTarget.texture;
    u.right.value = this.reflections[1].renderTarget.texture;
    u.eye.value = view.eye;
    u.passes.value = passes;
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
