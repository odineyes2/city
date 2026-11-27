// 주민 초상화(SVG): 건물 안 인물과 같은 외모 규칙(피부·머리색·머리 모양)에
// 역할 복장(경비 철모·기술자 모자·농부 두건·수색 고글)과 상태 표정(사기·부상)을 더한다.
import type { Gender, ResidentLookChoice, Role } from "../../model";
import { css, residentLook, seedOf } from "./residentLook";

export const BACKDROP: Record<Role, [string, string]> = {
  farmer: ["#3d5236", "#22301f"],
  engineer: ["#54492e", "#2c271a"],
  scavenger: ["#344a4a", "#1d2a2a"],
  guard: ["#3b4639", "#1e251d"],
};
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16),
    f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)} ${f((n >> 8) & 255)} ${f(n & 255)})`;
};

export default function ResidentPortrait({
  id,
  name,
  gender,
  role,
  morale,
  injured,
  size = 96,
  bare = false,
  look: choice = null,
}: {
  id: string;
  name: string;
  gender: Gender;
  role: Role;
  morale: number;
  injured: boolean;
  size?: number;
  /** 배경 사각형 없이(카드 위쪽 배경 위에 얹을 때) */
  bare?: boolean;
  /** 직접 고른 외모 */
  look?: ResidentLookChoice | null;
}) {
  const look = residentLook(id, gender, role, choice),
    seed = seedOf(id),
    skin = css(look.skin),
    hair = css(look.hair),
    shirt = css(look.shirt),
    female = gender === "female",
    [bgA, bgB] = BACKDROP[role],
    mood = injured ? "hurt" : morale >= 65 ? "happy" : morale >= 40 ? "calm" : "low",
    gid = `pg-${id}`;
  return (
    <svg
      className={`resident-portrait ${bare ? "bare" : ""}`}
      viewBox="0 0 120 136"
      width={size}
      height={(size * 136) / 120}
      role="img"
      aria-label={`${name} 초상화`}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={bgA} />
          <stop offset="1" stopColor={bgB} />
        </linearGradient>
      </defs>
      {!bare && <rect width="120" height="136" rx="8" fill={`url(#${gid})`} />}
      {/* 뒷머리 */}
      {look.style === "long" && <path d="M30 52 Q28 96 40 108 L80 108 Q92 96 90 52 Z" fill={hair} />}
      {look.style === "bob" && <path d="M31 50 Q29 82 38 88 L82 88 Q91 82 89 50 Z" fill={hair} />}
      {look.style === "ponytail" && <path d="M84 48 Q104 58 96 92 Q92 98 88 90 Q94 66 80 56 Z" fill={hair} />}
      {/* 어깨·옷 */}
      <path d={female ? "M16 136 Q20 104 46 98 L74 98 Q100 104 104 136 Z" : "M10 136 Q14 102 44 96 L76 96 Q106 102 110 136 Z"} fill={shirt} />
      <path d="M46 98 L60 112 L74 98" fill="none" stroke={shade(shirt, 0.7)} strokeWidth="3" />
      {/* 목 */}
      <rect x="51" y="82" width="18" height="18" rx="4" fill={shade(skin, 0.9)} />
      {/* 역할 소품: 농부 두건(목), 수색 멜빵 */}
      {role === "farmer" && <path d="M44 98 Q60 108 76 98 L72 106 Q60 112 48 106 Z" fill="#6f8f4f" />}
      {role === "scavenger" && <path d="M40 104 L58 136 M80 104 L66 136" stroke="#4c3e2c" strokeWidth="5" />}
      {/* 얼굴 */}
      <ellipse cx="33" cy="64" rx="4.5" ry="6.5" fill={shade(skin, 0.92)} />
      <ellipse cx="87" cy="64" rx="4.5" ry="6.5" fill={shade(skin, 0.92)} />
      <rect x="34" y="34" width="52" height="56" rx={female ? 24 : 20} fill={injured ? shade(skin, 0.93) : skin} />
      {/* 눈썹·눈 */}
      <path d={female ? "M41 56 Q47 52 53 55 M67 55 Q73 52 79 56" : "M40 55 L53 53 M67 53 L80 55"} stroke={hair} strokeWidth={female ? 2.2 : 3.2} fill="none" strokeLinecap="round" />
      <ellipse cx="47" cy="63" rx="3.2" ry={mood === "hurt" ? 1.2 : 3.6} fill="#2a2a24" />
      <ellipse cx="73" cy="63" rx="3.2" ry={mood === "hurt" ? 1.2 : 3.6} fill="#2a2a24" />
      {mood !== "hurt" && (
        <>
          <circle cx="48.2" cy="61.8" r="1" fill="#fff" />
          <circle cx="74.2" cy="61.8" r="1" fill="#fff" />
        </>
      )}
      {female && <path d="M42 60 l-2 -1.5 M78 60 l2 -1.5" stroke="#2a2a24" strokeWidth="1.3" />}
      {/* 코·입(사기에 따라) */}
      <path d="M60 66 L58 74 L61 74" stroke={shade(skin, 0.75)} strokeWidth="1.6" fill="none" />
      {mood === "happy" && <path d="M51 79 Q60 86 69 79" stroke="#6b3b31" strokeWidth="2.4" fill="none" strokeLinecap="round" />}
      {mood === "calm" && <path d="M52 80 L68 80" stroke="#6b3b31" strokeWidth="2.4" strokeLinecap="round" />}
      {(mood === "low" || mood === "hurt") && <path d="M52 83 Q60 77 68 83" stroke="#6b3b31" strokeWidth="2.4" fill="none" strokeLinecap="round" />}
      {female && <ellipse cx="44" cy="74" rx="4" ry="2.2" fill="#d98a7a" opacity="0.35" />}
      {female && <ellipse cx="76" cy="74" rx="4" ry="2.2" fill="#d98a7a" opacity="0.35" />}
      {!female && seed % 2 === 0 && <rect x="44" y="76" width="32" height="12" rx="6" fill="#3a3a30" opacity="0.18" />}
      {/* 앞머리 */}
      {female ? (
        <path d="M33 54 Q32 30 60 28 Q88 30 87 54 Q80 40 64 42 Q52 44 46 38 Q40 46 33 54 Z" fill={hair} />
      ) : look.style === "crop" ? (
        <path d="M34 46 Q36 30 60 30 Q84 30 86 46 Q74 38 60 38 Q46 38 34 46 Z" fill={hair} />
      ) : look.style === "swept" ? (
        <path d="M33 50 Q32 28 62 27 Q88 29 87 48 Q76 36 58 40 Q44 42 33 50 Z" fill={hair} />
      ) : (
        <path d="M33 48 Q34 29 60 28 Q86 29 87 48 Q80 38 70 41 Q62 36 54 41 Q42 38 33 48 Z" fill={hair} />
      )}
      {/* 역할 모자: 경비 철모, 기술자 작업모, 수색 고글 */}
      {role === "guard" && (
        <>
          <path d="M28 46 Q30 18 60 17 Q90 18 92 46 Z" fill="#4b5a45" />
          <rect x="26" y="43" width="68" height="6" rx="3" fill="#3c4838" />
        </>
      )}
      {role === "engineer" && (
        <>
          <path d="M32 42 Q34 24 60 23 Q86 24 88 42 Z" fill="#c2b47f" />
          <rect x="30" y="39" width="66" height="6" rx="3" fill="#d0bd80" />
        </>
      )}
      {role === "scavenger" && (
        <>
          <rect x="36" y="40" width="48" height="5" fill="#3d3a32" />
          <circle cx="48" cy="43" r="6" fill="#6f8f8c" stroke="#3d3a32" strokeWidth="2.5" />
          <circle cx="72" cy="43" r="6" fill="#6f8f8c" stroke="#3d3a32" strokeWidth="2.5" />
        </>
      )}
      {/* 부상: 이마 붕대 */}
      {injured && (
        <>
          <rect x="34" y="47" width="52" height="7" rx="3" fill="#e9e3d0" transform="rotate(-6 60 50)" />
          <rect x="62" y="46" width="6" height="7" fill="#b3483a" opacity="0.7" transform="rotate(-6 60 50)" />
        </>
      )}
    </svg>
  );
}
