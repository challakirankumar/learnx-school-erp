"use client";
// Stage — the video surface: tiles with live remote streams, avatar fallbacks,
// speaking rings, hand + mute badges, and presentation mode (shared screen on
// the main stage with a filmstrip below — Meet layout).

import * as React from "react";
import {
  MicOff, Hand, Crown, MonitorUp, Radio, Loader2,
} from "lucide-react";
import type { Part } from "./use-live";

const ROLE_TAG: Record<string, string> = {
  host: "Host", teacher: "Teacher", student: "Student", parent: "Parent", guest: "Guest", staff: "Staff",
};

function initials(name: string) {
  const parts = String(name || "?").trim().split(/\s+/).slice(0, 2);
  return parts.map(p => p[0]?.toUpperCase() || "").join("") || "?";
}

const AVATAR_HUES = ["from-[#3048B8] to-[#5EC16A]", "from-[#6D6370] to-[#B78844]", "from-[#273FA8] to-[#C93A32]", "from-[#8A5CF6] to-[#3048B8]", "from-[#0E7490] to-[#22C55E]"];
function hueFor(id: number) { return AVATAR_HUES[id % AVATAR_HUES.length]; }

export function VideoTile({
  part, stream, isLocal, small,
}: { part: Part; stream?: MediaStream | null; isLocal?: boolean; small?: boolean }) {
  const ref = React.useRef<HTMLVideoElement | null>(null);
  // No deps: must also run when the <video> mounts later (showVideo flips after
  // the remote video track joins the stream object) — deps on [stream] would
  // skip exactly that mount and leave the element without a srcObject.
  React.useEffect(() => {
    const el = ref.current;
    if (el && stream && el.srcObject !== stream) el.srcObject = stream;
    if (el && el.paused) el.play().catch(() => { /* autoplay guard — user gesture follows */ });
  });

  const showVideo = !!(part.video_on || part.presenting) && !!stream && (isLocal ? true : !!stream.getVideoTracks().length);
  const speaking = !!part.speaking && !part.muted;

  return (
    <div className={`group relative overflow-hidden rounded-2xl bg-[#101A33] ring-1 ${speaking ? "ring-2 ring-[#5EC16A]" : "ring-white/10"} ${small ? "" : "shadow-[0_10px_36px_rgba(0,0,0,0.35)]"}`}>
      <div className={`relative w-full ${small ? "h-full" : "aspect-video"} ${small ? "" : "min-h-[120px]"}`}>
        {showVideo ? (
          <video ref={ref} autoPlay playsInline muted={isLocal ? true : false}
            className={`h-full w-full ${part.presenting && !isLocal ? "" : "object-cover"} ${isLocal ? "scale-x-[-1]" : ""} ${showVideo ? "" : "hidden"}`} />
        ) : null}
        {!showVideo && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2">
            <div className={`flex items-center justify-center rounded-full bg-gradient-to-br ${hueFor(part.id)} text-white ${small ? "h-8 w-8 text-[12px]" : "h-16 w-16 text-xl font-semibold"}`}>
              {initials(part.name)}
            </div>
            {!small && <span className="text-[11px] text-slate-400">{part.video_on ? "Camera off" : "Camera off"}</span>}
          </div>
        )}
        {/* badges */}
        <div className="absolute bottom-1.5 left-1.5 flex max-w-[85%] items-center gap-1.5 rounded-full bg-black/55 px-2 py-1 backdrop-blur-sm">
          {part.muted && <MicOff className="h-3 w-3 shrink-0 text-[#FF8A80]" />}
          {part.hand && <Hand className="h-3 w-3 shrink-0 text-[#FFC857]" />}
          <span className={`truncate ${small ? "text-[10px]" : "text-[12px]"} font-medium text-white`}>{part.name}{isLocal ? " (you)" : ""}</span>
          {part.role === "host" && <Crown className="h-3 w-3 shrink-0 text-[#FFC857]" />}
        </div>
        {part.presenting && (
          <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-full bg-[#3048B8] px-2 py-0.5 text-[10px] font-semibold text-white">
            <MonitorUp className="h-3 w-3" /> Presenting
          </div>
        )}
        {speaking && (
          <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-full bg-[#5EC16A]/90 px-2 py-0.5 text-[10px] font-semibold text-[#0B2E13]">
            Speaking
          </div>
        )}
      </div>
    </div>
  );
}

export function Stage({
  parts, me, streams, localStream, screenStream, presenting, peerStates,
}: {
  parts: Part[];
  me: { id: number; name: string; role: string; muted: boolean; video_on: boolean; hand: boolean; host: boolean } | null;
  streams: Record<number, MediaStream>;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  presenting: boolean;
  peerStates: Record<number, string>;
}) {
  const mePart: Part | null = me ? { id: me.id, name: me.name, role: me.role, muted: me.muted, video_on: me.video_on, hand: me.hand, presenting } : null;
  const hostPart = parts.find(p => p.role === "host") || null;

  // Presentation: the host's shared screen owns the main stage; local host sees
  // its own screen preview; remote participants see the host's incoming stream
  // (the host's video sender is carrying the screen track).
  if (presenting) {
    const others = parts.filter(p => p.id !== me?.id);
    const presenterScreen = me?.host ? screenStream : (hostPart ? streams[hostPart.id] : null);
    return (
      <div className="flex h-full flex-col gap-2">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-[#0B1226] ring-1 ring-white/10">
          {presenterScreen ? (
            <ScreenView stream={me?.host ? screenStream : presenterScreen} label={`${hostPart?.name || "Host"} is presenting`} />
          ) : (
            <div className="flex h-full items-center justify-center text-[13px] text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Waiting for the host&apos;s screen…
            </div>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {mePart && <div className="h-[84px] w-[132px] shrink-0"><VideoTile small part={{ ...mePart, presenting: !!me?.host }} stream={presenting && me?.host ? screenStream : localStream} isLocal /></div>}
          {others.map(p => (
            <div key={p.id} className="h-[84px] w-[132px] shrink-0">
              <VideoTile small part={p} stream={streams[p.id]} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Standard grid — everyone side by side; host tile first (server orders it).
  const all: { p: Part; stream: MediaStream | null; local: boolean }[] = [
    ...(mePart ? [{ p: mePart, stream: localStream, local: true }] : []),
    ...parts.filter(p => p.id !== me?.id).map(p => ({ p, stream: streams[p.id] ?? null, local: false })),
  ];
  const connecting = parts.filter(p => p.id !== me?.id && peerStates[p.id] !== "connected").length;

  return (
    <div className="flex h-full flex-col">
      <div className={`grid min-h-0 flex-1 gap-3 overflow-y-auto ${all.length <= 1 ? "sm:grid-cols-1 max-w-[720px] w-full mx-auto" : all.length === 2 ? "sm:grid-cols-2" : all.length <= 4 ? "sm:grid-cols-2" : all.length <= 9 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {all.map(({ p, stream, local }) => (
          <VideoTile key={p.id} part={p} stream={stream} isLocal={local} />
        ))}
      </div>
      {connecting > 0 && (
        <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-slate-400">
          <Radio className="h-3.5 w-3.5 animate-pulse text-[#5EC16A]" />
          Connecting {connecting} peer{connecting > 1 ? "s" : ""} — audio/video is peer-to-peer…
        </div>
      )}
    </div>
  );
}

function ScreenView({ stream, label }: { stream: MediaStream | null; label: string }) {
  const ref = React.useRef<HTMLVideoElement | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (el && stream && el.srcObject !== stream) el.srcObject = stream;
    if (el && el.paused) el.play().catch(() => { /* autoplay guard */ });
  });
  return (
    <div className="h-full w-full">
      <video ref={ref} autoPlay playsInline className="h-full w-full bg-[#0B1226] object-contain" />
      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
        <MonitorUp className="h-3.5 w-3.5 text-[#8AB4FF]" /> {label}
      </div>
    </div>
  );
}
