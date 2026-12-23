'use client';

import { FILE_TYPES, MAX_FILES, NewFileSchema, type BookingFile, type Upload } from '@gahunda/contract';
import { useId, useRef, useState, useTransition } from 'react';
import { finishUpload, removeFile, startUpload } from './file-actions';

const kb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** XMLHttpRequest, because fetch cannot say how much has left, and on a slow phone that is all people want to know. */
function send({ url, headers }: Upload, file: File, onProgress: (percent: number) => void): Promise<boolean> {
  return new Promise((done) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onloadend = () => done(xhr.status >= 200 && xhr.status < 300);
    xhr.send(file);
  });
}

export function BookingFiles({ business, reference, files, open }: { business: string; reference: string; files: BookingFile[]; open: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const where = { business, reference };

  const add = (file: File) =>
    start(async () => {
      setError(undefined);
      setStatus(undefined);
      // The same rules as the API, so a wrong file is refused before a byte leaves the phone.
      const parsed = NewFileSchema.safeParse({ name: file.name, type: file.type, size: file.size });
      if (!parsed.success) return setError(parsed.error.issues[0]!.message);
      setStatus(`Sending ${parsed.data.name}…`);
      const started = await startUpload(where, parsed.data);
      let problem = started.error;
      if (started.upload) {
        const sent = await send(started.upload, file, (percent) => setStatus(`Sending ${parsed.data.name}: ${percent}%`));
        problem = sent ? (await finishUpload(where, started.upload.id)).error : 'The file did not get through. Check your connection and choose it again.';
        // Its place is free again at once, not in an hour.
        if (!sent) await removeFile(where, started.upload.id);
      }
      setStatus(problem ? undefined : `${parsed.data.name} is added.`);
      setError(problem);
    });
  const remove = (file: BookingFile) =>
    start(async () => {
      setStatus(undefined);
      const { error: problem } = await removeFile(where, file.id);
      setError(problem);
      if (!problem) setStatus(`${file.name} is removed.`);
    });

  return (
    <section aria-labelledby={`${id}-title`} aria-busy={busy} className="grid gap-3 rounded-2xl border border-line bg-card p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        Letters and photos
      </h2>
      {open && <p className="text-quiet">Only the people you visit can open them. They are deleted 30 days after your visit.</p>}
      {files.length > 0 && (
        <ul className="grid gap-2">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 border-t border-line pt-2">
              <span className="min-w-0">
                <span className="block font-medium break-words">{f.name}</span>
                <span className="text-sm text-quiet">{kb(f.size)}</span>
              </span>
              <button type="button" disabled={busy} onClick={() => remove(f)} aria-label={`Remove ${f.name}`} className="min-h-12 shrink-0 rounded-xl border border-line px-4 font-medium hover:border-alert disabled:opacity-60">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && files.length < MAX_FILES && (
        <>
          <input
            ref={input}
            id={id}
            type="file"
            accept={FILE_TYPES.join(',')}
            disabled={busy}
            className="peer sr-only"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              // Emptied, so that choosing the same file again after a failure counts as a change.
              e.currentTarget.value = '';
              if (file) add(file);
            }}
          />
          <label
            htmlFor={id}
            className="inline-flex min-h-12 cursor-pointer items-center justify-self-start rounded-xl border border-brand px-5 font-medium text-brand peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:cursor-default peer-disabled:opacity-60"
          >
            Add a photo or PDF
          </label>
          <p className="text-sm text-quiet">JPEG, PNG, WebP or PDF, up to 10 MB each.</p>
        </>
      )}
      <p role="status" className="text-sm break-words empty:hidden">
        {status}
      </p>
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
    </section>
  );
}
