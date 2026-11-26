import type { ReactNode } from 'react'

function Paint({ id, fill, children }: { id: string; fill: string; children: ReactNode }) {
  return <pattern id={id} width="1" height="1" patternUnits="objectBoundingBox" viewBox="0 0 100 100" preserveAspectRatio="none">
    <rect width="100" height="100" fill={fill} />
    {children}
  </pattern>
}

export function FinishPaint() {
  const grain = 'M-8 29Q20 16 55 25T110 12 M-8 38Q23 27 59 33T110 21 M-8 66Q25 51 57 60T110 54 M-5 77Q25 66 62 70T108 60 M-5 93Q22 88 55 90T110 76'
  const walnut = <>
    <path d={grain} fill="none" stroke="#edb17a" strokeWidth="2.1" opacity=".43" />
    <path d="M-4 61Q35 35 68 45T105 36" fill="none" stroke="#fff2cd" strokeWidth="3" opacity=".21" />
  </>
  const marquetry = <g transform="rotate(-8 50 50)" stroke="#f5deb1" strokeWidth=".8">
    <path d="M50 5 72 27 50 49 28 27ZM50 51 72 73 50 95 28 73Z" fill="#f0c892" opacity=".78" />
    <path d="M25 25 49 50 25 75 1 50ZM75 25 99 50 75 75 51 50Z" fill="#603a26" opacity=".45" />
  </g>
  const glass = <g fill="none" stroke="#f3fdff" strokeLinecap="round">
    <path d="M13 51Q19 29 35 14" strokeWidth="3" opacity=".66" />
    <path d="M25 48Q30 36 43 30M73 72Q82 62 88 48" strokeWidth="1.5" opacity=".4" />
  </g>
  const rust = <g fill="#32170e" opacity=".28">
    <circle cx="16" cy="27" r="3" /><circle cx="29" cy="31" r="1.8" /><circle cx="20" cy="66" r="2.5" />
    <circle cx="73" cy="15" r="2.2" /><circle cx="81" cy="24" r="3.6" /><circle cx="81" cy="78" r="4.4" />
    <circle cx="69" cy="85" r="2" /><circle cx="90" cy="88" r="1.8" /><circle cx="36" cy="91" r="3" />
  </g>
  const patina = <>
    <path d="M-7 59 16 45 33 54 49 47 63 68 51 88 30 83 22 91-4 80ZM62 14 79 8 99 17 105 42 87 38 74 50 61 34Z" fill="#a8bca2" opacity=".27" />
    <path d="M7 76 20 70 39 74 53 65M74 31 89 26 104 33" fill="none" stroke="#d9e5ba" strokeWidth="1.2" opacity=".42" />
  </>
  const iridescence = <>
    <path d="M-8 71Q41 64 103 1M-8 77Q41 70 103 7" fill="none" stroke="#f8d9ff" strokeWidth="2.8" opacity=".62" />
    <path d="M8 86Q53 76 105 18" fill="none" stroke="#c2fbed" strokeWidth="3.2" opacity=".55" />
    {glass}
  </>
  const silver = <path d="M-10 47 110 13 M-10 51 110 17 M-10 58 110 24 M-10 71 110 37 M-10 75 110 41"
    fill="none" stroke="#fff" strokeWidth=".85" opacity=".29" />
  const gold = <g fill="#fff0bc">
    <path d="M-10 81 71 0H83L-10 94Z" opacity=".18" />
    <path d="M73 13 75 21 83 23 75 25 73 33 71 25 63 23 71 21Z" opacity=".66" />
  </g>
  const facets = <>
    <path d="M0 0H51L36 35 0 22ZM36 35 83 29 60 69ZM21 100 60 69 91 100Z" fill="#f0fbff" opacity=".67" />
    <path d="M51 0 83 29 100 0ZM0 22 36 35 18 78 0 69ZM60 69 100 49 100 81Z" fill="#284c6b" opacity=".42" />
    <path d="M0 22 36 35 51 0 83 29 100 49 60 69 18 78 21 100M36 35 60 69 91 100M18 78 36 35 83 29"
      fill="none" stroke="#effaff" strokeWidth="1.05" opacity=".53" />
    <path d="M73 13 75 20 82 22 75 24 73 31 71 24 64 22 71 20Z" fill="#fff" opacity=".9" />
  </>
  const polished = <>
    <g opacity=".34">{facets}</g>
    <path d="M-6 88Q53 64 92 0L100 0Q55 76-6 96Z" fill="#f7fcff" opacity=".39" />
    <path d="M70 20 72 29 81 31 72 33 70 42 68 33 59 31 68 29Z" fill="#fff" opacity=".86" />
  </>
  return <>
    <linearGradient id="g-irise" x1="0" y1="1" x2="1" y2="0">
      <stop stopColor="#71c2ba" stopOpacity=".79" /><stop offset=".46" stopColor="#b2a5e6" stopOpacity=".53" />
      <stop offset=".76" stopColor="#d9afd6" stopOpacity=".72" /><stop offset="1" stopColor="#9ccee0" stopOpacity=".83" />
    </linearGradient>
    <linearGradient id="g-irise-dark" x1="0" y1="1" x2="1" y2="0">
      <stop stopColor="#326d6e" stopOpacity=".9" /><stop offset=".48" stopColor="#575581" stopOpacity=".70" />
      <stop offset=".78" stopColor="#91698c" stopOpacity=".8" /><stop offset="1" stopColor="#488ca1" stopOpacity=".91" />
    </linearGradient>
    <linearGradient id="g-poli" x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="#a2cfea" /><stop offset=".43" stopColor="#e1f4ff" /><stop offset=".70" stopColor="#7cb5d8" /><stop offset="1" stopColor="#c9e5f8" />
    </linearGradient>
    <linearGradient id="g-poli-dark" x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="#3e658b" /><stop offset=".43" stopColor="#83bad8" /><stop offset=".70" stopColor="#376387" /><stop offset="1" stopColor="#6798bb" />
    </linearGradient>
    <Paint id="paint-wood" fill="#fdfbf6"><path d={grain} stroke="#aa7f51" strokeWidth="1.5" fill="none" opacity=".16" /></Paint>
    <Paint id="paint-wood-dark" fill="#17150f"><path d={grain} stroke="#d7ac79" strokeWidth="1.3" fill="none" opacity=".14" /></Paint>
    <Paint id="paint-walnut" fill="#bd8559">{walnut}</Paint>
    <Paint id="paint-walnut-dark" fill="#533627">{walnut}</Paint>
    <Paint id="paint-marquetry" fill="#d7ae7d">{marquetry}</Paint>
    <Paint id="paint-marquetry-dark" fill="#694b32">{marquetry}</Paint>
    <Paint id="paint-glass" fill="url(#g-ve)">{glass}</Paint>
    <Paint id="paint-glass-dark" fill="url(#g-ve-d)">{glass}</Paint>
    <Paint id="paint-iridescent" fill="url(#g-irise)">{iridescence}</Paint>
    <Paint id="paint-iridescent-dark" fill="url(#g-irise-dark)">{iridescence}</Paint>
    <Paint id="paint-rust" fill="url(#g-ro)">{rust}</Paint>
    <Paint id="paint-rust-dark" fill="url(#g-ro-d)">{rust}</Paint>
    <Paint id="paint-patina" fill="#789388">{patina}</Paint>
    <Paint id="paint-patina-dark" fill="#38564f">{patina}</Paint>
    <Paint id="paint-silver" fill="url(#g-ar)">{silver}</Paint>
    <Paint id="paint-silver-dark" fill="url(#g-ar-d)">{silver}</Paint>
    <Paint id="paint-gold" fill="url(#g-or)">{gold}</Paint>
    <Paint id="paint-gold-dark" fill="url(#g-or-d)">{gold}</Paint>
    <Paint id="paint-diamond" fill="#bedce8">{facets}</Paint>
    <Paint id="paint-diamond-dark" fill="#51758b">{facets}</Paint>
    <Paint id="paint-polished" fill="url(#g-poli)">{polished}</Paint>
    <Paint id="paint-polished-dark" fill="url(#g-poli-dark)">{polished}</Paint>
  </>
}
