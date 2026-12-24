import { useState, type DragEvent, type ReactNode } from "react";
import { FileUp } from "./solidGlyphs";

export type FileDropProps = {
  /** The button that opens the device's own file picker. It stays the main way in; dropping is the extra one. */
  children: ReactNode;
  /** One line under the button, such as "or drop the file here". Shown only where there is a mouse to drag with. */
  hint: string;
  disabled?: boolean;
  onFile: (file: File) => void;
};

/** APPLE-08: a place for a file. It lights up while a file is held over it, and takes the first file that is dropped. */
export function FileDrop({
  children,
  hint,
  disabled = false,
  onFile,
}: FileDropProps) {
  const [over, setOver] = useState(false);

  function hold(event: DragEvent) {
    // Without this the browser opens a dropped file in place of the app, and what was typed is lost.
    event.preventDefault();
    if (!disabled) setOver(true);
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file && !disabled) onFile(file);
  }

  return (
    <div
      className="file-drop"
      data-over={over ? "true" : undefined}
      onDragLeave={() => setOver(false)}
      onDragOver={hold}
      onDrop={drop}
    >
      <span aria-hidden="true" className="file-drop-symbol">
        <FileUp className="h-6 w-6" />
      </span>
      {children}
      <span className="file-drop-hint">{hint}</span>
    </div>
  );
}

export default FileDrop;
