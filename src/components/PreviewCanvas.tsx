"use client";

import { useEffect, useRef } from "react";
import { Preview, type PreviewTarget } from "@/game/client/preview";

export default function PreviewCanvas({ target, className = "" }: { target: PreviewTarget; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<Preview | null>(null);
  const key = JSON.stringify(target);

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.className = "w-full h-full cursor-grab touch-none";
    host.current!.appendChild(canvas);
    const p = new Preview(canvas);
    preview.current = p;
    return () => { p.dispose(); preview.current = null; canvas.remove(); };
  }, []);

  useEffect(() => { void preview.current?.show(JSON.parse(key) as PreviewTarget); }, [key]);

  return <div ref={host} className={className} />;
}
