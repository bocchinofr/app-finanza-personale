'use client'
// components/ui/TabelleMobile.tsx
// Per le tabelle con classe "m-cards": copia l'intestazione su ogni cella (data-label),
// così su smartphone le righe diventano mini box (stile in globals.css).
import { useEffect } from 'react'

export default function TabelleMobile() {
  useEffect(() => {
    let frame = 0
    const etichetta = () => {
      frame = 0
      document.querySelectorAll<HTMLTableElement>('table.m-cards').forEach(t => {
        const righe = t.tHead?.rows
        const titoli = righe?.length ? Array.from(righe[righe.length - 1].cells, c => c.textContent?.trim() ?? '') : []
        Array.from(t.tBodies).concat(t.tFoot ? [t.tFoot] : []).forEach(corpo => {
          Array.from(corpo.rows).forEach(r => {
            let col = 0
            Array.from(r.cells).forEach(c => {
              const nome = col > 0 && c.colSpan === 1 ? titoli[col] ?? '' : ''
              if (c.getAttribute('data-label') !== nome) c.setAttribute('data-label', nome)
              col += c.colSpan
            })
          })
        })
      })
    }
    const pianifica = () => { if (!frame) frame = requestAnimationFrame(etichetta) }
    pianifica()
    const mo = new MutationObserver(pianifica)
    mo.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => { mo.disconnect(); cancelAnimationFrame(frame) }
  }, [])
  return null
}
