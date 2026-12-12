"use client";
// Live Classroom — the join page a link points at: /live/<CODE>.
// Outside the ERP shell by design (a classroom is an immersive full-screen
// experience, like Meet/Teams); guests with just the link get in through the
// waiting room, staff/students are recognised by their LearnX session.

import * as React from "react";
import { use } from "react";
import { LiveClassroom } from "@/components/school/live/classroom";

export default function LiveRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <LiveClassroom code={String(code || "").toUpperCase()} />;
}
