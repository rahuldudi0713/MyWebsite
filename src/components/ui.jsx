import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Star, Minus, Plus, Loader2, X } from "lucide-react";
import { inr } from "../lib/format";
import { useReveal } from "../lib/hooks";

export const Spinner = ({ size = 20, className = "" }) => <Loader2 size={size} className={`animate-spin ${className}`} />;

export const PageLoader = () => (
  <div className="min-h-[50vh] grid place-items-center text-berry"><Spinner size={30} /></div>
);

export function Rating({ value, count, size = 13 }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-1 text-xs text-muted">
      <span className="inline-flex items-center gap-0.5 bg-emerald-600 text-white font-semibold rounded px-1.5 py-0.5 text-[10.5px] leading-none">
        {Number(value).toFixed(1)} <Star size={size - 4} className="fill-white" />
      </span>
      {count ? <span className="text-[11px]">({count.toLocaleString("en-IN")})</span> : null}
    </div>
  );
}

export function Stars({ value = 0, size = 16, onChange, className = "" }) {
  return (
    <div className={`inline-flex items-center gap-0.5 ${className}`} role={onChange ? "radiogroup" : undefined} aria-label={onChange ? "Rating" : `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(i => {
        const on = i <= Math.round(value);
        const star = <Star size={size} className={on ? "fill-amber-400 text-amber-400" : "text-gray-300"} />;
        return onChange
          ? <button key={i} type="button" role="radio" aria-checked={i === value} aria-label={`${i} star${i > 1 ? "s" : ""}`} onClick={() => onChange(i)} className="p-0.5 hover:scale-110 transition">{star}</button>
          : <span key={i}>{star}</span>;
      })}
    </div>
  );
}

export function Price({ price, mrp, size = "md" }) {
  const off = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const big = size === "lg";
  const sm = size === "sm";
  return (
    <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5">
      <span className={`font-semibold text-ink ${big ? "text-3xl" : sm ? "text-[13.5px]" : "text-[15px]"}`}>{inr(price)}</span>
      {off > 0 && <span className={`text-muted line-through ${big ? "text-lg" : "text-[11px]"}`}>{inr(mrp)}</span>}
      {off > 0 && <span className={`font-semibold text-success ${big ? "text-base" : "text-[11px]"}`}>{off}% off</span>}
    </div>
  );
}

export function QtyStepper({ value, onChange, max = 20, small = false }) {
  const s = small ? "h-8 w-8" : "h-11 w-11";
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-white">
      <button type="button" aria-label="Decrease quantity" onClick={() => onChange(value - 1)} className={`${s} grid place-items-center text-plum hover:bg-lavender rounded-full`}><Minus size={small ? 14 : 16} /></button>
      <span className={`min-w-8 text-center font-semibold ${small ? "text-sm" : ""}`} aria-live="polite">{value}</span>
      <button type="button" aria-label="Increase quantity" disabled={value >= max} onClick={() => onChange(value + 1)} className={`${s} grid place-items-center text-plum hover:bg-lavender rounded-full disabled:opacity-30`}><Plus size={small ? 14 : 16} /></button>
    </div>
  );
}

export function SectionHeading({ eyebrow, title, subtitle, action, center = false }) {
  return (
    <div className={`flex flex-col gap-3 mb-6 sm:mb-8 ${center ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between"}`}>
      <div className={center ? "max-w-2xl" : ""}>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h2 className="font-serif text-3xl sm:text-4xl font-bold text-plum leading-tight">{title}</h2>
        {subtitle && <p className="text-muted mt-2 text-sm sm:text-base">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, cta, to = "/shop", children }) {
  return (
    <div className="flex flex-col items-center text-center py-16 px-4 animate-fade-up">
      {Icon && <div className="w-20 h-20 rounded-full bg-lavender grid place-items-center text-plum mb-5"><Icon size={34} strokeWidth={1.5} /></div>}
      <h3 className="font-serif text-2xl font-bold text-plum">{title}</h3>
      {text && <p className="text-muted mt-2 max-w-sm">{text}</p>}
      {cta && <Link to={to} className="btn btn-primary mt-6">{cta}</Link>}
      {children}
    </div>
  );
}

export function Badge({ children, className = "" }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${className}`}>{children}</span>;
}

export const ErrorBox = ({ children }) => children ? (
  <div role="alert" className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3 ring-1 ring-rose-200">{children}</div>
) : null;

export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] grid place-items-end sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-plum-dark/50 animate-fade-in" onClick={onClose} />
      <div className={`relative bg-white w-full ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 shadow-2xl animate-fade-up`}>
        <div className="flex justify-between items-center mb-4 gap-4"><h2 className="font-serif text-2xl font-bold text-plum">{title}</h2><button onClick={onClose} aria-label="Close" className="p-1.5 rounded-full hover:bg-lavender"><X size={20} /></button></div>
        {children}
      </div>
    </div>
  );
}

/** Wraps children in a scroll-reveal container */
export function Reveal({ as: Tag = "div", className = "", stagger = false, children, ...rest }) {
  const ref = useReveal();
  return <Tag ref={ref} className={`${stagger ? "reveal-stagger" : "reveal"} ${className}`} {...rest}>{children}</Tag>;
}
