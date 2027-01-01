import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { UserRound, Camera, ImagePlus, Trash2, Upload } from '../../shared/ui/solidGlyphs';
import { fileToPhoto, shrinkToDataUrl, type PhotoProblem } from './memberPhoto';

// MEM-ADD-004: choose the member photo from a file (click or drag and drop) or take it with the camera.
// The picture is shrunk in the browser before it reaches the form.

type Props = {
  isArabic: boolean;
  value: string;
  onChange: (photo: string) => void;
  required?: boolean;
  busy?: boolean;
  // Shown under the buttons, for example "the photo is not kept in drafts".
  hint?: string;
  // Replaces the default note under the picture (HR-STAFF-02 uses the picker for staff photos).
  note?: string;
  // Whose photo it is, when it is not a member's.
  title?: string;
  // MEM-ADD-005: the owner can hide the camera button on the add-member screen.
  camera?: boolean;
};

export default function MemberPhotoPicker({ isArabic, value, onChange, required = false, busy = false, hint, note, title, camera = true }: Props) {
  const t = photoText(isArabic);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraFallback = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
    return () => { stream?.getTracks().forEach((track) => track.stop()); };
  }, [stream]);

  async function takeFile(file: File | undefined) {
    if (!file) return;
    setWorking(true);
    setProblem(null);
    try {
      onChange(await fileToPhoto(file));
    } catch (error) {
      const code = (error instanceof Error ? error.message : 'unreadable') as PhotoProblem;
      setProblem(t.problems[code] ?? t.problems.unreadable);
    } finally {
      setWorking(false);
    }
  }

  async function openCamera() {
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFallback.current?.click();
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }));
    } catch {
      // No camera, or the browser was refused: the phone's own camera screen may still work.
      cameraFallback.current?.click();
    }
  }

  function closeCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }

  function capture() {
    const el = video.current;
    if (!el || !el.videoWidth) return;
    const photo = shrinkToDataUrl(el, el.videoWidth, el.videoHeight);
    if (photo) onChange(photo);
    else setProblem(t.problems.unreadable);
    closeCamera();
  }

  const disabled = busy || working;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-50">
          {value ? <img alt={title ?? t.preview} className="h-full w-full object-cover" src={value} /> : <UserRound className="h-9 w-9 text-slate-300" />}
        </div>
        <div className="min-w-0 space-y-1">
          <p className="font-bold text-slate-800">{title ?? t.title}{required ? ' *' : ''}</p>
          <p className="text-xs text-slate-500">{note ?? (required ? t.requiredNote : t.optionalNote)}</p>
        </div>
      </div>

      {stream ? (
        <div className="space-y-2 rounded-2xl border border-slate-200 p-3">
          <video autoPlay className="mx-auto max-h-64 rounded-xl bg-black" muted playsInline ref={video} />
          <div className="flex flex-wrap justify-center gap-2">
            <button className="primary-button" onClick={capture} type="button"><Camera className="me-1 h-4 w-4" />{t.capture}</button>
            <button className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" onClick={closeCamera} type="button"><X className="me-1 h-4 w-4" />{t.cancel}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={disabled} onClick={() => fileInput.current?.click()} type="button"><Upload className="me-1 h-4 w-4" />{t.upload}</button>
            {camera && <button className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={disabled} onClick={() => void openCamera()} type="button"><Camera className="me-1 h-4 w-4" />{t.camera}</button>}
            {value && <button className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-rose-700 hover:bg-slate-50 disabled:opacity-50" disabled={disabled} onClick={() => onChange('')} type="button"><Trash2 className="me-1 h-4 w-4" />{t.remove}</button>}
          </div>
          <button
            className={`flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed p-5 text-sm ${dragging ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-slate-50'} text-slate-500`}
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
            onDragLeave={() => setDragging(false)}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void takeFile(e.dataTransfer.files[0]); }}
            type="button"
          >
            {working ? <LoaderCircle className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
            <span>{t.drop}</span>
            <span className="text-xs">{t.types}</span>
          </button>
        </>
      )}
      <input accept="image/*" className="hidden" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ''; }} ref={fileInput} type="file" />
      <input accept="image/*" capture="user" className="hidden" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ''; }} ref={cameraFallback} type="file" />
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {problem && <p className="text-sm text-rose-700" role="alert">{problem}</p>}
    </div>
  );
}

function photoText(ar: boolean) {
  const pick = (a: string, e: string) => (ar ? a : e);
  return {
    title: pick('صورة العميل', 'Member photo'),
    preview: pick('صورة العميل', 'Member photo'),
    requiredNote: pick('الصورة مطلوبة عند إضافة عميل جديد. يمكنك تحميل ملف أو التقاط صورة بالكاميرا.', 'A photo is required for a new member. Upload a file or take one with the camera.'),
    optionalNote: pick('اختيارية. تساعد الاستقبال على التعرف على العضو.', 'Optional. It helps the front desk recognise the member.'),
    upload: pick('رفع ملف', 'Upload file'),
    camera: pick('الكاميرا', 'Camera'),
    capture: pick('التقاط', 'Take photo'),
    cancel: pick('إلغاء', 'Cancel'),
    remove: pick('إزالة', 'Remove'),
    drop: pick('انقر للتحميل أو اسحب وأفلت', 'Click to upload or drag and drop'),
    types: pick('PNG أو JPG أو GIF أو WebP حتى 10 ميجابايت', 'PNG, JPG, GIF or WebP up to 10 MB'),
    problems: {
      notImage: pick('هذا الملف ليس صورة.', 'This file is not a picture.'),
      tooLarge: pick('الصورة أكبر من 10 ميجابايت.', 'The picture is larger than 10 MB.'),
      unreadable: pick('تعذر قراءة الصورة. جرّب صورة أخرى.', 'The picture could not be read. Try another one.'),
    } as Record<PhotoProblem, string>,
  };
}
