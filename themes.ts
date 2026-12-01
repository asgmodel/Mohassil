export type ColorTheme = 'emerald' | 'ocean' | 'sand' | 'plum' | 'graphite';

export interface ThemeOption {
  id: ColorTheme;
  ar: string;
  en: string;
  /** اللون الأساسي للثيم (درجة 600) لعرضه في عيّنة الاختيار */
  swatch: string;
}

export const COLOR_THEMES: ThemeOption[] = [
  { id: 'emerald', ar: 'زمردي', en: 'Emerald', swatch: '#157A5F' },
  { id: 'ocean', ar: 'بحري', en: 'Ocean', swatch: '#1F5199' },
  { id: 'sand', ar: 'رملي', en: 'Sand', swatch: '#94672A' },
  { id: 'plum', ar: 'برقوقي', en: 'Plum', swatch: '#733B76' },
  { id: 'graphite', ar: 'فحمي', en: 'Graphite', swatch: '#374151' },
];

export const DEFAULT_COLOR_THEME: ColorTheme = 'emerald';

export const isColorTheme = (value: unknown): value is ColorTheme =>
  typeof value === 'string' && COLOR_THEMES.some((t) => t.id === value);

/** يطبّق الثيم على الصفحة ويحدّث لون شريط المتصفح */
export const applyColorTheme = (theme: ColorTheme, isDark: boolean) => {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const swatch = COLOR_THEMES.find((t) => t.id === theme)?.swatch || '#157A5F';
    meta.setAttribute('content', isDark ? '#0E1312' : '#FFFFFF');
    root.style.setProperty('--theme-swatch', swatch);
  }
};

/** لون أساسي من الثيم الحالي، للاستخدام في الرسم على Canvas */
export const brandRgba = (alpha = 1, step: number = 500): string => {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(`--b-${step}`).trim();
    if (v) return `rgba(${v.split(/\s+/).join(', ')}, ${alpha})`;
  } catch {}
  return `rgba(31, 148, 115, ${alpha})`;
};
