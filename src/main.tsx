import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'
import './interaction.css'
import './ui/boardThemes.css'
import './ui/fullScreen.css'
import './ui/shop.css'
import './ui/boardTiles.css'
import './ui/clandestine.css'
import './ui/play.css'
import './ui/desktop.css'

document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
createRoot(document.getElementById('app')!).render(<App />)
