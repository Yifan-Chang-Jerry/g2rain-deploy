import {
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import { CheckCircle2, CircleAlert, X, LoaderCircle, Menu } from 'lucide-react'

export const NavContext = createContext<{ open: () => void; embedded: boolean }>({
  open: () => {},
  embedded: false,
})
export const ToastContext = createContext<(text: string, error?: boolean) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, set] = useState<{ text: string; error?: boolean }>()
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => set(undefined), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  return (
    <ToastContext.Provider value={(text, error) => set({ text, error })}>
      {children}
      {notice && (
        <div role="status" className={'toast' + (notice.error ? ' error' : '')}>
          {notice.error ? <CircleAlert /> : <CheckCircle2 />}
          {notice.text}
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function TopBar({
  title,
  info,
  children,
}: {
  title: ReactNode
  info?: ReactNode
  children: ReactNode
}) {
  const nav = useContext(NavContext)
  return (
    <header className="topbar">
      {!nav.embedded && (
        <IconButton className="mobile-menu" label="打开菜单" onClick={nav.open}>
          <Menu />
        </IconButton>
      )}
      <div className="page-heading">
        <h1>{title}</h1>
        {info}
      </div>
      <div className="topbar-actions">{children}</div>
    </header>
  )
}

export function IconButton({
  label,
  className = '',
  ...props
}: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={'icon-btn ' + className}
      {...props}
    />
  )
}

export function Close({ onClick, label = '关闭' }: { onClick: () => void; label?: string }) {
  return (
    <IconButton label={label} onClick={onClick}>
      <X />
    </IconButton>
  )
}

export function Loader() {
  return <LoaderCircle className="spin" aria-label="处理中" />
}

export function Dialog({
  title,
  children,
  footer,
  onClose,
  width = 510,
}: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  width?: number
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const current = dialog.current!
    current.showModal()
    current.querySelector<HTMLElement>('input:not([type=checkbox],[readonly]), textarea')?.focus()
    return () => current.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      style={{ width }}
      aria-label={typeof title === 'string' ? title : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="dialog-inner">
        <div className="panel-title">
          <h2>{title}</h2>
          <Close onClick={onClose} />
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-footer">{footer}</div>}
      </div>
    </dialog>
  )
}

export function Popover({
  label,
  trigger,
  children,
  align = 'right',
  className = 'btn',
}: {
  label: string
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="popover" ref={ref}>
      <button
        aria-label={label}
        title={label}
        type="button"
        aria-expanded={open}
        className={className}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && <div className={'menu-popup ' + align}>{children(() => setOpen(false))}</div>}
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

export function Segments<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: ReadonlyArray<readonly [T, ReactNode]>
  value: T
  onChange: (key: T) => void
  label: string
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {items.map(([key, text]) => (
        <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  label,
  onChange,
  disabled,
}: {
  checked: boolean
  label: string
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span />
    </button>
  )
}

export function download(filename: string, content: string, mime = 'text/plain') {
  downloadBlob(filename, new Blob([content], { type: mime + ';charset=utf-8' }))
}

export function downloadBlob(filename: string, blob: Blob) {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = filename
  link.href = href
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function downloadJson(filename: string, data: unknown) {
  download(filename + '.json', JSON.stringify(data, null, 2), 'application/json')
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const input = document.createElement('textarea')
    input.value = value
    input.style.cssText = 'position:fixed;left:-9999px;top:0'
    document.querySelector('dialog[open],body dialog[open]')?.append(input)
    if (!input.isConnected) document.body.append(input)
    input.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      input.remove()
    }
  }
}
