import React from 'react';
import { COLOR_THEMES, ColorTheme } from '../themes';

interface ThemePickerProps {
  value: ColorTheme;
  onChange: (theme: ColorTheme) => void;
  isDark: boolean;
  onToggleDark?: () => void;
  language: 'ar' | 'en' | string;
  /** compact: عيّنات فقط بدون أسماء */
  compact?: boolean;
}

const ThemePicker: React.FC<ThemePickerProps> = ({ value, onChange, isDark, onToggleDark, language, compact }) => {
  const isAr = language === 'ar';

  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={isAr ? 'الثيم' : 'Theme'} className={compact ? 'flex items-center gap-2' : 'grid grid-cols-5 gap-2'}>
        {COLOR_THEMES.map((theme) => {
          const selected = theme.id === value;
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={isAr ? theme.ar : theme.en}
              title={isAr ? theme.ar : theme.en}
              onClick={() => onChange(theme.id)}
              className={
                compact
                  ? `w-7 h-7 rounded-full flex items-center justify-center ring-offset-2 ring-offset-white dark:ring-offset-zinc-950 ${selected ? 'ring-2 ring-zinc-900 dark:ring-white' : 'hover:scale-110'}`
                  : `flex flex-col items-center gap-2 py-3 rounded-2xl border text-xs font-bold ${selected ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-zinc-900 dark:text-white' : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-zinc-300 dark:hover:border-zinc-700'}`
              }
              style={compact ? { backgroundColor: theme.swatch } : undefined}
            >
              {compact ? (
                selected && <i className="fas fa-check text-white text-[10px]"></i>
              ) : (
                <>
                  <span className="w-7 h-7 rounded-full flex items-center justify-center" style={{ backgroundColor: theme.swatch }}>
                    {selected && <i className="fas fa-check text-white text-[10px]"></i>}
                  </span>
                  <span>{isAr ? theme.ar : theme.en}</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {onToggleDark && !compact && (
        <div className="flex p-1 bg-zinc-100 dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800">
          {[
            { dark: false, icon: 'fa-sun', ar: 'نهاري', en: 'Light' },
            { dark: true, icon: 'fa-moon', ar: 'ليلي', en: 'Dark' },
          ].map((mode) => (
            <button
              key={mode.icon}
              type="button"
              aria-pressed={isDark === mode.dark}
              onClick={() => { if (isDark !== mode.dark) onToggleDark(); }}
              className={`flex-1 h-10 flex items-center justify-center gap-2 rounded-xl text-sm font-bold ${isDark === mode.dark ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'}`}
            >
              <i className={`fas ${mode.icon} text-xs`}></i>
              {isAr ? mode.ar : mode.en}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ThemePicker;
