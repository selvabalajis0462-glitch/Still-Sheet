import type { ReadingFilter } from '../types/viewer';

export interface FloatingGlassTheme {
  surface: string;
  dockSurface: string;
  subSurface: string;
  text: string;
  mutedText: string;
  divider: string;
  iconBtnHover: string;
  chipBg: string;
  chipActive: string;
  primaryBtn: string;
  input: string;
}

export function getFloatingGlassClasses(
  readingFilter: ReadingFilter = 'original',
  isDark = false
): FloatingGlassTheme {
  if (readingFilter === 'night') {
    return {
      surface:
        'border border-[#f2f0eb]/[0.14] bg-[#16181a]/82 text-[#f7f6f2] shadow-[0_14px_38px_rgba(0,0,0,0.58),0_2px_10px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl backdrop-saturate-[180%]',
      dockSurface:
        'border-t border-[#f2f0eb]/[0.12] bg-[#151719]/82 text-[#f7f6f2] shadow-[0_-10px_28px_-10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl backdrop-saturate-[180%]',
      subSurface:
        'border border-[#f2f0eb]/[0.14] bg-[#181b1e]/94 text-[#f7f6f2] shadow-[0_16px_42px_rgba(0,0,0,0.64),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl',
      text: 'text-[#f7f6f2]',
      mutedText: 'text-[#c2c0b7]',
      divider: 'bg-[#f2f0eb]/[0.16]',
      iconBtnHover:
        'text-[#eceae2] hover:bg-[#f2f0eb]/[0.12] hover:text-white focus-visible:ring-[#7ee7df]/45',
      chipBg: 'bg-[#f2f0eb]/[0.09] text-[#f2f0eb] hover:bg-[#f2f0eb]/[0.15]',
      chipActive: 'bg-[#f2f0eb]/[0.2] text-white',
      primaryBtn:
        'bg-[#7ee7df] text-[#06181a] hover:bg-[#95ede7] focus-visible:ring-[#7ee7df]/45',
      input:
        'bg-[#f2f0eb]/[0.09] text-[#f7f6f2] placeholder:text-[#b4b2a9]/75 focus-visible:bg-[#f2f0eb]/[0.14] focus-visible:ring-[#7ee7df]/40',
    };
  }

  if (readingFilter === 'sepia') {
    return {
      surface:
        'border border-[#6e5534]/[0.2] bg-[#f4ead5]/86 text-[#24190c] shadow-[0_14px_34px_rgba(61,47,28,0.18),0_2px_10px_rgba(61,47,28,0.08),inset_0_1px_0_rgba(255,252,244,0.82)] backdrop-blur-2xl backdrop-saturate-[175%]',
      dockSurface:
        'border-t border-[#6e5534]/[0.18] bg-[#efe3c8]/84 text-[#24190c] shadow-[0_-10px_26px_-10px_rgba(61,47,28,0.15),inset_0_1px_0_rgba(255,252,244,0.68)] backdrop-blur-2xl backdrop-saturate-[175%]',
      subSurface:
        'border border-[#6e5534]/[0.22] bg-[#f8f0df]/96 text-[#24190c] shadow-[0_16px_38px_rgba(61,47,28,0.22),inset_0_1px_0_rgba(255,252,244,0.88)] backdrop-blur-2xl',
      text: 'text-[#24190c]',
      mutedText: 'text-[#5c462b]',
      divider: 'bg-[#5e4426]/[0.2]',
      iconBtnHover:
        'text-[#382917] hover:bg-[#3d2f1c]/[0.1] hover:text-[#1e1409] focus-visible:ring-[#5e4426]/35',
      chipBg: 'bg-[#3d2f1c]/[0.08] text-[#2d2011] hover:bg-[#3d2f1c]/[0.14]',
      chipActive: 'bg-[#3d2f1c]/[0.18] text-[#1a1208]',
      primaryBtn:
        'bg-[#382917] text-[#fcf7eb] hover:bg-[#4b3720] focus-visible:ring-[#5e4426]/35',
      input:
        'bg-[#3d2f1c]/[0.07] text-[#24190c] placeholder:text-[#6e5534]/75 focus-visible:bg-[#fcf7eb]/90 focus-visible:ring-[#5e4426]/30',
    };
  }

  if (isDark) {
    return {
      surface:
        'border border-[#f2f0eb]/[0.13] bg-[#1a1a17]/82 text-[#f2f0eb] shadow-[0_14px_38px_rgba(0,0,0,0.58),0_2px_10px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl backdrop-saturate-[180%]',
      dockSurface:
        'border-t border-[#f2f0eb]/[0.11] bg-[#161614]/82 text-[#f2f0eb] shadow-[0_-10px_28px_-10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl backdrop-saturate-[180%]',
      subSurface:
        'border border-[#f2f0eb]/[0.14] bg-[#1e1e1b]/95 text-[#f2f0eb] shadow-[0_16px_42px_rgba(0,0,0,0.64),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl',
      text: 'text-[#f2f0eb]',
      mutedText: 'text-[#a3a199]',
      divider: 'bg-[#f2f0eb]/[0.14]',
      iconBtnHover:
        'text-[#eae8e1] hover:bg-[#f2f0eb]/[0.12] hover:text-white focus-visible:ring-[#7ee7df]/40',
      chipBg: 'bg-[#f2f0eb]/[0.09] text-[#f2f0eb] hover:bg-[#f2f0eb]/[0.15]',
      chipActive: 'bg-[#f2f0eb]/[0.2] text-white',
      primaryBtn:
        'bg-[#f2f0eb] text-[#141412] hover:bg-white focus-visible:ring-[#f2f0eb]/30',
      input:
        'bg-[#f2f0eb]/[0.08] text-[#f2f0eb] placeholder:text-[#a3a199]/75 focus-visible:bg-[#242421] focus-visible:ring-[#f2f0eb]/25',
    };
  }

  return {
    surface:
      'border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/82 text-[#1a1a18] shadow-[0_14px_34px_rgba(26,26,24,0.14),0_2px_10px_rgba(26,26,24,0.06),inset_0_1px_0_rgba(255,255,255,0.88)] backdrop-blur-2xl backdrop-saturate-[180%]',
    dockSurface:
      'border-t border-[#1a1a18]/[0.09] bg-[#f8f6f2]/82 text-[#1a1a18] shadow-[0_-10px_26px_-10px_rgba(26,26,24,0.1),inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-2xl backdrop-saturate-[180%]',
    subSurface:
      'border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 text-[#1a1a18] shadow-[0_16px_38px_rgba(26,26,24,0.18),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-2xl',
    text: 'text-[#1a1a18]',
    mutedText: 'text-[#5c5c56]',
    divider: 'bg-[#1a1a18]/[0.12]',
    iconBtnHover:
      'text-[#242421] hover:bg-[#1a1a18]/[0.07] hover:text-[#0e0e0d] focus-visible:ring-[#1a1a18]/25',
    chipBg: 'bg-[#1a1a18]/[0.06] text-[#1a1a18] hover:bg-[#1a1a18]/[0.11]',
    chipActive: 'bg-[#1a1a18]/[0.14] text-[#0e0e0d]',
    primaryBtn:
      'bg-[#1a1a18] text-[#f7f6f2] hover:opacity-90 focus-visible:ring-[#1a1a18]/30',
    input:
      'bg-[#1a1a18]/[0.055] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:bg-white focus-visible:ring-[#1a1a18]/20',
  };
}
