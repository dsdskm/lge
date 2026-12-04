"use client";

import { useState } from "react";
import type { BoardAttachment } from "@workflow/shared";

function MediaItem({ attachment }: { attachment: BoardAttachment }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="min-w-0 overflow-hidden rounded-lg border border-line bg-slate-50 p-3">
      {attachment.mediaType.startsWith("image/")
        ? <img src={attachment.url} alt={attachment.name} loading="lazy"
            className="mx-auto max-h-96 max-w-full rounded object-contain" onError={() => setFailed(true)} />
        : <video src={attachment.url} controls playsInline preload="metadata"
            aria-label={attachment.name} className="max-h-[480px] w-full rounded" onError={() => setFailed(true)} />}
      {failed && <p className="mt-2 text-xs text-red-700" role="alert">미디어를 표시하지 못했습니다. 접근 권한 또는 브라우저 지원 형식을 확인하거나 파일을 다운로드하세요.</p>}
      <figcaption className="mt-2 break-words text-xs text-muted">
        <a href={attachment.url} download={attachment.name} className="text-primary underline">{attachment.name}</a>
        {" · "}{(attachment.size / 1024 / 1024).toFixed(1)} MB
      </figcaption>
    </figure>
  );
}

export function BoardMedia({ attachments }: { attachments: BoardAttachment[] }) {
  return <div className="grid gap-3">{attachments.map((attachment) => <MediaItem key={attachment.id} attachment={attachment} />)}</div>;
}
