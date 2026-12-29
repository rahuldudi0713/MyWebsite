import { useEffect, useRef, useState } from "react";
import { Upload, Video } from "lucide-react";
import { api, img, getToken, API_BASE } from "../lib/api";
import { Spinner } from "../components/ui";
import { useToast } from "../context/ToastContext";

export { Modal } from "../components/ui";

export const AdminTitle = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
    <div><h1 className="text-2xl font-bold text-ink">{title}</h1>{subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}</div>
    {action}
  </div>
);

export const Card = ({ children, className = "" }) => <div className={`bg-white rounded-2xl ring-1 ring-black/5 shadow-sm ${className}`}>{children}</div>;

export const Toggle = ({ on, onClick, label }) => (
  <button type="button" onClick={onClick} className={`relative w-10 h-6 rounded-full transition shrink-0 ${on ? "bg-success" : "bg-gray-300"}`} aria-label={label} aria-pressed={!!on}>
    <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${on ? "left-5" : "left-1"}`} />
  </button>
);

export async function uploadFiles(files, kind = "image") {
  const fd = new FormData();
  [...files].forEach(f => fd.append("files", f));
  const r = await api(kind === "video" ? "/admin/upload-video" : "/admin/upload", { method: "POST", body: fd });
  return r.urls;
}

/** Image/video picker: upload a file or paste an https link */
export function MediaField({ label, value, onChange, kind = "image", round = false, hint }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const up = async (file) => {
    if (!file) return;
    setBusy(true);
    try { onChange((await uploadFiles([file], kind))[0]); } catch (e) { toast(e.message, "error"); }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  return (
    <div>
      {label && <label className="label">{label}</label>}
      <div className="flex gap-3 items-center">
        <div className={`w-16 h-16 bg-blush overflow-hidden ring-1 ring-line shrink-0 grid place-items-center ${round ? "rounded-full" : "rounded-xl"}`}>
          {value ? (kind === "video" ? <Video size={22} className="text-plum" /> : <img src={img(value)} alt="" className="w-full h-full object-cover" />) : null}
        </div>
        <input className="input !py-2 text-xs" value={value || ""} onChange={e => onChange(e.target.value)} placeholder={kind === "video" ? "Upload or paste https:// video link" : "Upload or paste https:// image link"} />
        <button type="button" onClick={() => ref.current?.click()} className="btn btn-sm bg-white ring-1 ring-line shrink-0" aria-label={`Upload ${kind}`}>{busy ? <Spinner size={14} /> : <Upload size={14} />}</button>
        <input ref={ref} type="file" accept={kind === "video" ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp"} hidden onChange={e => up(e.target.files?.[0])} />
      </div>
      {hint && <p className="text-[11px] text-muted mt-1">{hint}</p>}
    </div>
  );
}

/** Loads a private, admin-only file (e.g. return photos) with the login token and shows it */
export function PrivateImage({ path, className = "" }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let url = "";
    fetch(`${API_BASE}/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then(r => r.ok ? r.blob() : null).then(b => { if (b) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => {});
    return () => url && URL.revokeObjectURL(url);
  }, [path]);
  return src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="Return photo" className={className} /></a> : <div className={`${className} skeleton`} />;
}
