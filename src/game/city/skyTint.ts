// 방향이 있는 연무: 쿼터뷰라 하늘이 보이지 않으므로, 먼 땅과 안개 색을 해가 있는 쪽은 노을빛,
// 반대쪽은 푸른 그늘로 물들여 "해가 저쪽에 있다"를 보여 준다.
// three의 안개 셰이더 조각을 고쳐 모든 재질의 안개에 적용하고, 값은 CitySky가 매 프레임 넣는다.
import { Material, ShaderChunk, Vector3 } from "three";

/** 모든 재질이 함께 쓰는 값(색은 출력 sRGB 0–1, 안개 색과 같은 공간) */
export const skyUniforms = {
  skySunDir: { value: new Vector3(1, 0, 0) },
  skySunColor: { value: new Vector3(1, 0.7, 0.5) },
  skyShadeColor: { value: new Vector3(0.3, 0.35, 0.5) },
  skySunAmount: { value: 0 },
};

/** base 색을 월드 위치의 방향(도시 중심 기준)과 거리에 따라 물들인다 */
export const SKY_TINT_GLSL = /* glsl */ `
uniform vec3 skySunDir;
uniform vec3 skySunColor;
uniform vec3 skyShadeColor;
uniform float skySunAmount;
vec3 skyTint(vec3 base, vec3 world) {
  vec2 d = world.xz;
  float r = length(d);
  float far = smoothstep(10.0, 150.0, r);
  float toward = dot(d / max(r, 1e-3), normalize(skySunDir.xz + vec2(1e-5)));
  float halo = max(toward, 0.0);
  float core = halo * halo * halo;
  vec3 c = mix(base, skyShadeColor, skySunAmount * far * smoothstep(0.15, -0.95, toward) * 0.6);
  return mix(c, skySunColor, skySunAmount * far * (0.35 * halo + 0.75 * core));
}
`;

let patched = false;
export function installSkyTint() {
  if (patched) return;
  patched = true;
  ShaderChunk.fog_pars_vertex += "\n#ifdef USE_FOG\nvarying vec3 vFogView;\n#endif\n";
  ShaderChunk.fog_vertex += "\n#ifdef USE_FOG\nvFogView = mvPosition.xyz;\n#endif\n";
  ShaderChunk.fog_pars_fragment +=
    "\n#ifdef USE_FOG\nvarying vec3 vFogView;\n" + SKY_TINT_GLSL + "\n#endif\n";
  ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace(
    "mix( gl_FragColor.rgb, fogColor, fogFactor )",
    "mix( gl_FragColor.rgb, skyTint( fogColor, transpose( mat3( viewMatrix ) ) * ( vFogView - viewMatrix[ 3 ].xyz ) ), fogFactor )",
  );
  // 따로 onBeforeCompile을 쓰지 않는 재질은 여기서 값을 받는다(따로 쓰는 재질은 직접 넣는다).
  // 값을 받지 못한 재질은 세기 0이라 예전 안개 그대로다.
  Material.prototype.onBeforeCompile = function (shader) {
    Object.assign(shader.uniforms, skyUniforms);
  } as Material["onBeforeCompile"];
}
installSkyTint();
