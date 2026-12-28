"use client";
// AI Smart Counsellor (AI Center). Students from Grade 5 see their own counsellor; counselling staff see the Counsellor Studio.
import * as React from "react";
import { useApp } from "@/lib/school/store";
import { CounsellorStudio } from "./studio";
import { StudentCounsellor } from "./student";

export function AiCounsellor() {
  const role = useApp((s) => s.user?.role);
  return role === "Student" ? <StudentCounsellor /> : <CounsellorStudio />;
}
export { CounsellorStudio, StudentCounsellor };
