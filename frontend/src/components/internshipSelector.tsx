"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useInternship } from "@/context/InternshipContext";

export default function InternshipSelector() {
  const router = useRouter();
  const [isStartingSecond, setIsStartingSecond] = useState(false);
  const {
    internships,
    activeInternshipId,
    setActiveInternshipId,
    scope,
    targetHours,
    loggedHours,
    isPlanSubmitted,
    startSecondInternship,
  } = useInternship();

  // If student hasn't submitted/confirmed their plan yet, do not display premature period switcher
  if (!isPlanSubmitted || internships.length === 0) {
    return null;
  }

  const isCombined =
    scope === "combined" ||
    (internships.length === 1 &&
      (internships[0].scope === "combined" || internships[0].credits === 30));

  if (isCombined) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-3 sm:px-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-ink text-xs font-bold">
            30
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">
              Koko harjoittelu · 30 op
            </p>
            <p className="meta text-xs text-ink-muted">
              Yhdistetty harjoittelujakso ({loggedHours} / {targetHours} h)
            </p>
          </div>
        </div>
        <span className="pill-brand text-xs">Yhdistetty jakso</span>
      </div>
    );
  }

  const canStartSecond = !isCombined && internships.length === 1;

  const handleStartSecond = async () => {
    if (isStartingSecond) return;
    setIsStartingSecond(true);
    try {
      const ok = await startSecondInternship();
      if (ok) {
        router.push("/planning");
      }
    } finally {
      setIsStartingSecond(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="label text-xs">Valitse harjoittelujakso</span>
        <span className="meta text-xs">Tutkintovaatimus: 2 × 15 op (800 h)</span>
      </div>

      <div
        role="tablist"
        aria-label="Harjoittelujaksot"
        className={`grid gap-2 sm:gap-3 ${
          internships.length === 1 && !canStartSecond ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
        }`}
      >
        {internships.map((internship) => {
          const isActive = internship.id === activeInternshipId;
          const isDone = internship.status === "completed";
          const isLocked = Boolean(internship.isLocked);

          if (isLocked) {
            return (
              <div
                key={internship.id}
                role="tab"
                aria-selected={false}
                aria-disabled="true"
                className="flex flex-col text-left rounded-card border border-dashed border-border bg-surface-muted/40 p-3 opacity-60 cursor-not-allowed select-none"
                title="Avautuu Harjoittelu 1:n suorittamisen jälkeen"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-muted">
                    {internship.title}
                  </span>
                  <span className="pill-neutral text-[11px] py-0.5 px-1.5 flex items-center gap-1">
                    Lukittu
                  </span>
                </div>
                <p className="meta mt-1 text-xs text-ink-muted line-clamp-1">
                  Avautuu Harjoittelu 1:n jälkeen · {internship.credits} op ({internship.targetHours} h)
                </p>
              </div>
            );
          }

          const isOngoing = internship.status === "ongoing";

          let statusBadge = "Ei aloitettu";
          let statusClass = "pill-neutral text-[11px] py-0.5 px-1.5";

          if (isDone) {
            statusBadge = "Valmis ✓";
            statusClass = "pill-success text-[11px] py-0.5 px-1.5";
          } else if (isOngoing) {
            statusBadge = isActive ? "Aktiivinen" : "Käynnissä";
            statusClass = isActive
              ? "pill-brand text-[11px] py-0.5 px-1.5"
              : "pill-info text-[11px] py-0.5 px-1.5";
          } else {
            statusBadge = isActive ? "Aktiivinen" : "Ei aloitettu";
            statusClass = isActive
              ? "pill-brand text-[11px] py-0.5 px-1.5"
              : "pill-neutral text-[11px] py-0.5 px-1.5";
          }

          return (
            <button
              key={internship.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => setActiveInternshipId(internship.id)}
              className={`flex flex-col text-left rounded-card border p-3 transition-all cursor-pointer ${
                isActive
                  ? "border-brand bg-brand-soft/30 ring-2 ring-brand-soft"
                  : "border-border bg-surface hover:bg-surface-muted/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-semibold ${
                    isActive ? "text-brand-ink" : "text-ink"
                  }`}
                >
                  {internship.title}
                </span>
                <span className={statusClass}>
                  {statusBadge}
                </span>
              </div>
              <p className="meta mt-1 text-xs text-ink-muted line-clamp-1">
                {internship.company || "Työpaikka ei määritelty"} · {internship.credits} op ({internship.targetHours} h)
                {isOngoing && internship.currentStepNumber ? ` · Vaihe ${internship.currentStepNumber}/6` : ""}
              </p>
            </button>
          );
        })}

        {canStartSecond && (
          <button
            type="button"
            onClick={handleStartSecond}
            disabled={isStartingSecond}
            className="flex flex-col text-left rounded-card border border-dashed border-border bg-surface hover:border-brand hover:bg-brand-soft/20 p-3 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink">
                Harjoittelu 2
              </span>
              <span className="pill-brand text-[11px] py-0.5 px-1.5">
                {isStartingSecond ? "Luodaan..." : "+ Aloita"}
              </span>
            </div>
            <p className="meta mt-1 text-xs text-ink-muted line-clamp-1">
              15 op · 400 h · Aloita toinen harjoittelujakso
            </p>
          </button>
        )}
      </div>
    </div>
  );
}
