import { Sun, Moon, Monitor, Check } from 'lucide-react';
import { useTheme } from '../theme.js';

const options = [
  { value: 'light', label: 'Light', detail: 'Bright and open', Icon: Sun },
  { value: 'dark', label: 'Dark', detail: 'A softer glow', Icon: Moon },
  { value: 'system', label: 'System', detail: 'Follow your device', Icon: Monitor },
];

export default function AppearanceSettings() {
  const [theme, setTheme] = useTheme();
  return (
    <section className="settings-card" id="appearance">
      <div className="settings-section-head"><span><Sun size={19}/></span><div>
        <h2 className="settings-card-title">Appearance</h2>
        <p>Set the mood for your workspace. Your choice applies across Lexivia.</p>
      </div></div>
      <fieldset className="theme-choices">
        <legend className="theme-legend">Choose a theme</legend>
        {options.map(({ value, label, detail, Icon }) => (
          <label className="theme-choice" key={value}>
            <input type="radio" name="appearance" value={value} checked={theme === value} onChange={() => setTheme(value)}/>
            <span className={`theme-swatch theme-swatch--${value}`} aria-hidden="true"><i/><b/><em/><Icon size={19}/></span>
            <span className="theme-choice-label"><Icon size={15}/>{label}<Check size={15} className="theme-check" aria-hidden="true"/></span>
            <span className="theme-choice-detail">{detail}</span>
          </label>
        ))}
      </fieldset>
      <p className="theme-saved" role="status">{options.find(option => option.value === theme).label} theme selected. Saved for this browser.</p>
    </section>
  );
}
