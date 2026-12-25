import { useEffect, useRef, useState } from 'react'
import { Moon, Palette, Sun } from 'lucide-react'
import './ThemeCustomizer.css'

export const DEFAULT_THEME_ID = 'obsidian-blue'
const THEME_STORAGE_KEY = 'focuslearn-theme-palette'

export const THEME_PALETTES = [
  {
    id: 'obsidian-blue',
    name: 'Obsidian Blue',
    mode: 'dark',
    description: 'Deep sapphire blue with cyan neon accents',
    swatches: ['#030712', '#091326', '#06B6D4'],
    variables: {
      '--bg-main': '#030712',
      '--bg-card': '#091326',
      '--bg-board': '#060D1F',
      '--bg-gradient': 'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.22), transparent 50%), radial-gradient(circle at 80% 10%, rgba(6, 182, 212, 0.18), transparent 45%)',
      '--accent-primary': '#06B6D4',
      '--accent-glow': 'rgba(6, 182, 212, 0.15)',
      '--text-primary': '#E7F2FF',
      '--text-muted': '#8EA4BD',
      '--border-glass': 'rgba(56, 189, 248, 0.18)',
    },
  },
  {
    id: 'midnight-violet',
    name: 'Midnight Violet',
    mode: 'dark',
    description: 'Royal indigo with electric purple accents',
    swatches: ['#090514', '#130D26', '#8B5CF6'],
    variables: {
      '--bg-main': '#090514',
      '--bg-card': '#130D26',
      '--bg-board': '#0D081B',
      '--bg-gradient': 'radial-gradient(circle at 20% 20%, rgba(139, 92, 246, 0.2), transparent 50%), radial-gradient(circle at 80% 10%, rgba(99, 102, 241, 0.16), transparent 45%)',
      '--accent-primary': '#8B5CF6',
      '--accent-glow': 'rgba(139, 92, 246, 0.17)',
      '--text-primary': '#F3EDFF',
      '--text-muted': '#AAA0C4',
      '--border-glass': 'rgba(196, 181, 253, 0.13)',
    },
  },
  {
    id: 'emerald-matrix',
    name: 'Emerald Dark',
    mode: 'dark',
    description: 'Forest slate with emerald accents',
    swatches: ['#030F0C', '#081F1A', '#10B981'],
    variables: {
      '--bg-main': '#030F0C',
      '--bg-card': '#081F1A',
      '--bg-board': '#041711',
      '--bg-gradient': 'radial-gradient(circle at 20% 20%, rgba(16, 185, 129, 0.2), transparent 50%), radial-gradient(circle at 80% 10%, rgba(20, 184, 166, 0.15), transparent 45%)',
      '--accent-primary': '#10B981',
      '--accent-glow': 'rgba(16, 185, 129, 0.16)',
      '--text-primary': '#E5FFF3',
      '--text-muted': '#9DB8AC',
      '--border-glass': 'rgba(110, 231, 183, 0.13)',
    },
  },
  {
    id: 'crisp-daylight',
    name: 'Crisp Bright',
    mode: 'light',
    description: 'Soft white with indigo-blue accents',
    swatches: ['#F8FAFC', '#FFFFFF', '#2563EB'],
    variables: {
      '--bg-main': '#F8FAFC',
      '--bg-card': '#FFFFFF',
      '--bg-board': '#F1F5F9',
      '--bg-gradient': 'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.09), transparent 50%), radial-gradient(circle at 80% 10%, rgba(6, 182, 212, 0.07), transparent 45%)',
      '--accent-primary': '#2563EB',
      '--accent-glow': 'rgba(37, 99, 235, 0.12)',
      '--text-primary': '#0F172A',
      '--text-muted': '#64748B',
      '--border-glass': 'rgba(15, 23, 42, 0.11)',
    },
  },
]

export function getInitialThemeId() {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID

  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (savedTheme === 'obsidian-cyan') return DEFAULT_THEME_ID
  if (THEME_PALETTES.some((theme) => theme.id === savedTheme)) return savedTheme

  return window.localStorage.getItem('focuslearn-theme') === 'light'
    ? 'crisp-daylight'
    : DEFAULT_THEME_ID
}

export function applyThemeVariables(themeId) {
  const theme = THEME_PALETTES.find((palette) => palette.id === themeId) || THEME_PALETTES[0]
  const root = document.documentElement

  Object.entries(theme.variables).forEach(([name, value]) => {
    root.style.setProperty(name, value)
  })

  root.dataset.focuslearnTheme = theme.id
  root.dataset.themeMode = theme.mode
}

export default function ThemeCustomizer({ themeId, onThemeChange, compact = false }) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef(null)
  const activeTheme = THEME_PALETTES.find((theme) => theme.id === themeId) || THEME_PALETTES[0]
  const isBright = activeTheme.mode === 'light'

  useEffect(() => {
    if (!isOpen) return undefined

    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setIsOpen(false)
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const toggleBrightness = () => {
    onThemeChange(isBright ? DEFAULT_THEME_ID : 'crisp-daylight')
  }

  return (
    <div
      className={`theme-customizer${compact ? ' theme-customizer-compact' : ''}`}
      ref={containerRef}
    >
      <button
        className="theme-control-button"
        type="button"
        onClick={toggleBrightness}
        aria-label={`Switch to ${isBright ? 'dark' : 'bright'} mode`}
        title={`Switch to ${isBright ? 'dark' : 'bright'} mode`}
      >
        {isBright ? <Moon size={16} /> : <Sun size={16} />}
      </button>
      <button
        className={`theme-control-button palette-control${isOpen ? ' is-open' : ''}`}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label="Choose a theme color palette"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title="Choose a theme color palette"
      >
        <Palette size={16} />
      </button>
      {isOpen && (
        <div className="theme-palette-popover" role="dialog" aria-label="Theme & Background Customizer">
          <div className="theme-palette-heading">
            <strong>Theme &amp; Background</strong>
            <span>Choose your learning space</span>
          </div>
          <div className="theme-palette-options">
            {THEME_PALETTES.map((theme) => (
              <button
                key={theme.id}
                className={`theme-palette-option${theme.id === activeTheme.id ? ' is-selected' : ''}`}
                type="button"
                onClick={() => {
                  onThemeChange(theme.id)
                  setIsOpen(false)
                }}
                aria-label={`Apply ${theme.name} theme`}
                aria-pressed={theme.id === activeTheme.id}
              >
                <span className="theme-palette-swatches" aria-hidden="true">
                  {theme.swatches.map((color) => (
                    <i key={color} style={{ backgroundColor: color }} />
                  ))}
                </span>
                <span className="theme-palette-copy">
                  <strong>{theme.name}</strong>
                  <small>{theme.description}</small>
                </span>
                {theme.id === activeTheme.id && <span className="theme-selected-indicator" aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
