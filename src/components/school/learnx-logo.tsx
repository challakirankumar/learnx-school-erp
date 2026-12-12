"use client";
// LearnX brand logo — official attached logo asset (wordmark + X mark), transparent PNG
export function LearnXLogo({ size = 26, showText = true, className = "" }: { size?: number; showText?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center select-none ${className}`}>
      <img
        src={showText ? "/learnx-logo.png" : "/learnx-mark.png"}
        alt="LearnX"
        height={size}
        style={{ height: size, width: "auto" }}
        className="object-contain"
        draggable={false}
      />
    </span>
  );
}
