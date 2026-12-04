#include <metal_stdlib>
using namespace metal;

// xyz are the two frame indices and their blend. w is the inverse tile width.
struct Waves {
    float4 swell, chop, ripple;
    float4 ranges; // slope ranges and swell height range
    float drift;
    uint vertices;
};
constexpr sampler tiled(coord::normalized, address::repeat, filter::linear);

float4 sampleBand(texture2d_array<float> field, float2 xz, float4 band) {
    float2 uv = xz * band.w;
    return mix(field.sample(tiled, uv, uint(band.x)), field.sample(tiled, uv, uint(band.y)), band.z);
}

kernel void shadeLake(texture2d_array<float> swell [[texture(0)]],
                      texture2d_array<float> chop [[texture(1)]],
                      texture2d_array<float> ripple [[texture(2)]],
                      texture2d<float> foam [[texture(3)]],
                      texture2d<float> depthColor [[texture(4)]],
                      texture2d<float, access::write> body [[texture(5)]],
                      texture2d<float, access::write> normal [[texture(6)]],
                      constant Waves &w [[buffer(0)]], constant bool &pond [[buffer(1)]],
                      uint2 gid [[thread_position_in_grid]]) {
    if (gid.x >= body.get_width() || gid.y >= body.get_height()) return;
    float2 uv = (float2(gid) + 0.5f) / float2(body.get_width(), body.get_height());
    float2 xz = (uv - 0.5f) * 1.4f;
    float exposure = pond ? (xz.x < 0 ? 0.27f : 0.38f) : 1.0f;
    xz *= mix(2.9f, 1.0f, exposure);
    float4 a = sampleBand(swell, xz, w.swell), b = sampleBand(chop, xz, w.chop);
    float2 c = sampleBand(ripple, xz, w.ripple).rg;
    float2 slope = exposure * ((a.rg*2-1)*w.ranges.x + (b.rg*2-1)*w.ranges.y + (c*2-1)*w.ranges.z);
    slope *= rsqrt(1.0f + 1.15f*dot(slope,slope));
    float3 n = normalize(float3(-slope.x, slope.y, 1.0f));
    float2 foamUV = float2(dot(xz,float2(.8,-.6))/.025f-w.drift, dot(xz,float2(.6,.8))/.071f);
    float lace = foam.sample(tiled, foamUV + .18f*a.rg + .064f*b.rg).r;
    float cover = smoothstep(.07f,.85f,a.a+.65f*b.a) * (.035f+.80f*lace) * exposure;
    float3 base = pond ? (xz.x < 0 ? float3(.089,.309,.266) : float3(.10,.34,.40)) : depthColor.sample(tiled, uv).rgb;
    float3 blue = float3(.93f*base.r,.76f*base.g+.12f*base.b,1.06f*base.b+.22f*base.g);
    float facing = smoothstep(-.16f,.28f,dot(slope,float2(.52,-.56)));
    blue *= mix(1.0f,.80f+.22f*facing+.14f*(2*a.b-1),exposure);
    // RealityKit interprets a base-color texture as sRGB. The writable
    // UNorm atlas stores encoded colour while its normal map stays linear.
    float3 linear = mix(blue,float3(.70,.83,.87),cover);
    float3 srgb = select(1.055f*pow(linear, float3(1.0f/2.4f))-.055f, 12.92f*linear, linear <= .0031308f);
    body.write(float4(srgb,1),gid);
    normal.write(float4(n*.5f+.5f,1),gid);
}

kernel void liftLake(device const packed_float3 *positions [[buffer(0)]],
                     device const float *shore [[buffer(1)]],
                     device packed_float3 *out [[buffer(2)]],
                     constant Waves &w [[buffer(3)]], texture2d_array<float> swell [[texture(0)]],
                     uint i [[thread_position_in_grid]]) {
    if (i >= w.vertices) return;
    float3 p = positions[i];
    float h = (2 * sampleBand(swell,p.xz,w.swell).b - 1) * w.ranges.w;
    p.y += shore[i] * .00125f * tanh(h / .0027f);
    out[i] = p;
}
