import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useApp } from './context'
import { ActionError, Icon } from './primitives'

export function FullScreen({ title, close, children, wide = false }: {
  title: string; close?: () => void; children: ReactNode; wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const headingId = useId()
  const { error, clearError } = useApp()

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => element.close()
  }, [])

  function back() {
    clearError()
    close?.()
  }

  return <dialog className={'full-screen' + (wide ? ' wide' : '')} ref={dialog} aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); if (close) back() }}>
    <header className="full-screen-header">
      <div className="full-screen-inner">
        {close && <button className="icon-btn full-screen-back" type="button" onClick={back} aria-label="Retour"><Icon name="back" /></button>}
        <h2 className="title" id={headingId} ref={heading} tabIndex={-1}>{title}</h2>
      </div>
    </header>
    <div className="full-screen-inner full-screen-content">
      {children}
      {error && <ActionError>{error}</ActionError>}
    </div>
  </dialog>
}
