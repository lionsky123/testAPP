import { ShaderMaterial } from './vendor/three-r187.js';

export function makeLakeWaterMaterial(shore, span, { coordinateScale = 1, masked = false, previewDirection } = {}) {
  const defines = {};
  if (masked) defines.WATER_MASK = 1;
  if (previewDirection) defines.WATER_PREVIEW = 1;
  return new ShaderMaterial({
    defines,
    transparent: Boolean(previewDirection),
    uniforms: {
      seconds: { value: 0 },
      shore: { value: shore },
      span: { value: span },
      coordinateScale: { value: coordinateScale },
      previewDirection: { value: previewDirection },
    },
    vertexShader: `
      uniform sampler2D shore;
      uniform float seconds, span, coordinateScale;
      attribute float exposure, lotusTint;
      varying vec2 lakeXZ;
      varying vec3 worldPosition;
      varying float waveExposure, gardenTint;
      float swell(vec2 p,float t) {
        return sin(dot(p,vec2(35.0,-26.0))-t*1.70)
             + 0.58*sin(dot(p,vec2(58.0,-34.0))-t*2.22)
             + 0.30*sin(dot(p,vec2(84.0,-46.0))-t*2.9);
      }
      void main() {
        vec3 p = position;
        lakeXZ = p.xz * coordinateScale;
        #ifdef WATER_MASK
          waveExposure = texture2D(shore,lakeXZ/span+0.5).b;
        #else
          waveExposure = exposure;
        #endif
        gardenTint = lotusTint;
        float depth = texture2D(shore,lakeXZ/span+0.5).r;
        p.y += 0.00094*swell(lakeXZ,seconds)*smoothstep(0.027,0.18,depth)*waveExposure/coordinateScale;
        worldPosition = (modelMatrix*vec4(p,1.0)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(worldPosition,1.0);
      }`,
    fragmentShader: `
      uniform sampler2D shore;
      uniform float seconds,span;
      #ifdef WATER_PREVIEW
        uniform vec3 previewDirection;
      #endif
      varying vec2 lakeXZ;
      varying vec3 worldPosition;
      varying float waveExposure, gardenTint;

      float hash(vec2 p) {
        vec3 q = fract(p.xyx*0.1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
      }
      // x/y: local slopes, z: slowly varying crest envelope.
      vec3 band(vec2 p, vec2 flow, float speed, float height, float t, float phase) {
        float p0 = dot(p,flow)-t*speed+phase;
        return vec3(flow*height*cos(p0),sin(p0)*height);
      }
      void main() {
        vec2 p = lakeXZ;
        vec4 shoreSample = texture2D(shore,p/span+0.5);
        float depth = shoreSample.r;
        float exposure = waveExposure;
        float opacity = 1.0;
        #ifdef WATER_MASK
          exposure = shoreSample.b;
          #ifdef WATER_PREVIEW
            opacity = shoreSample.g * 0.86;
            if (opacity < 0.01) discard;
          #else
            if (shoreSample.g < 0.5) discard;
          #endif
        #endif
        float t = seconds;
        float open = smoothstep(0.015,0.20,depth)*exposure;
        float footprint = max(length(dFdx(p)),length(dFdy(p)));
        float fine = 1.0-smoothstep(0.0014,0.005,footprint);
        float medium = 1.0-smoothstep(0.003,0.012,footprint);
        vec2 wind = vec2(dot(p,vec2(0.80,-0.60)),dot(p,vec2(0.60,0.80)));
        float bend = (noise(wind*vec2(11,24)-vec2(.13*t,0))-0.5)*1.85;
        float shatter = (noise(wind*vec2(25,67)-vec2(.27*t,.048*t))-0.5)*3.6;
        float eddy = (noise(wind*vec2(61,143)+vec2(-.61*t,.04*t))-0.5)*4.5;
        vec3 swell = band(p,vec2(35,-26),1.70,0.0057,t,bend)
                   + band(p,vec2(58,-34),2.22,0.0024,t,bend*0.74)
                   + band(p,vec2(84,-46),2.90,0.0015,t,-bend*0.55);
        vec3 chop = band(p,vec2(141,-54),4.6,0.00082,t,bend*1.7+shatter)
                  + band(p,vec2(92,157),3.7,0.00043,t,-bend-shatter*.65)
                  + band(p,vec2(228,-119),7.1,0.00031,t,bend*2.7+shatter*.55);
        vec3 ripple = band(p,vec2(411,-270),9.2,0.00020,t,bend*3.3+eddy)
                    + band(p,vec2(591,122),12.2,0.00014,t,bend*2.4-eddy*.8);
        vec2 slope = (swell.xy+medium*chop.xy+fine*ripple.xy)*mix(.25*sqrt(exposure),1.0,open);
        vec3 n = normalize(vec3(-slope.x,1.0,-slope.y));
        #ifdef WATER_PREVIEW
          vec3 v = previewDirection;
        #else
          vec3 v = normalize(cameraPosition-worldPosition);
        #endif
        vec3 refl = reflect(-v,n);
        float sun = pow(max(dot(refl,normalize(vec3(-0.56,0.67,0.49))),0.0),mix(15.0,44.0,fine));
        float windward = smoothstep(-.16,.21,dot(slope,vec2(.66,-.54)));
        float bay = noise(p*5.1+vec2(2.0,0.4));
        vec3 deep = mix(vec3(.013,.070,.100),vec3(.024,.102,.135),bay);
        vec3 shallow = mix(vec3(.057,.141,.175),vec3(.072,.148,.154),smoothstep(.25,.75,exposure));
        vec3 body = mix(shallow,deep,smoothstep(.008,.37,depth));
        body = mix(body,mix(vec3(.165,.315,.240),vec3(.116,.248,.197),smoothstep(.02,.23,depth)),gardenTint);
        body *= mix(.75,1.15,windward) + .11*swell.z/.0096*exposure;
        float sky = smoothstep(0.10,0.92,refl.y);
        vec3 reflection = mix(vec3(.28,.40,.42),vec3(.095,.198,.244),sky);
        float fresnel = 0.035+0.43*pow(1.0-clamp(dot(n,v),0.0,1.0),4.0);
        body = mix(body,reflection,fresnel) + sun*vec3(.075,.089,.084) * mix(.25,1.0,open);
        // The breaker envelope lags the crest. Stretch flecks along the crest
        // and advect them slowly in XZ, so both eyes see the same pattern.
        float crest = (swell.z + .42*chop.z) / .0096;
        float crestWake = smoothstep(.33,.82,crest) * smoothstep(.26,.63,noise(wind*vec2(12,41)+vec2(-.34*t,0)));
        vec2 drift = wind-vec2(.010*t,.0018*t);
        float lace = noise(drift*vec2(255,123))*0.60+noise(drift*vec2(550,350))*0.40;
        float foam = crestWake * mix(.25,smoothstep(.40,.76,lace),fine) * open;
        body = mix(body,vec3(.58,.70,.70),foam*.19);
        gl_FragColor = vec4(body,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
