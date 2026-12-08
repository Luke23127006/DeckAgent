import { Info } from 'lucide-react'

/** A short help text as a tooltip next to a title, so the page shows few words. A keyboard can focus it. */
export function InfoTip(props: { readonly text: string }) {
  return (
    <span
      role="img"
      tabIndex={0}
      aria-label={props.text}
      title={props.text}
      className="grid size-5 shrink-0 cursor-help place-items-center rounded-full text-(--mut) focus-visible:outline-2 focus-visible:outline-(--ring)"
    >
      <Info size={14} strokeWidth={1.75} aria-hidden />
    </span>
  )
}
