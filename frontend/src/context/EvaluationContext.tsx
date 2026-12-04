"use client";

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "./AuthContext";
import { useInternship } from "./InternshipContext";
import {
  useAutoSave,
  formatCurrentTime,
  type SaveStatus,
} from "@/hooks/useAutoSave";
import { registerDraftFlusher } from "@/lib/draft-registry";

export const DEFAULT_EVALUATION_RATINGS: Record<string, number> = {
  tyopaikkaohjaus: 0,
  tehtavat_vastaavuus: 0,
  tyoyhteiso: 0,
  oppilaitos_ohjaus: 0,
  kokonaisarvio: 0,
};

export interface EvaluationState {
  internshipId: number;
  checklist: string[];
  ratings: Record<string, number>;
  status: "DRAFT" | "SUBMITTED";
  submittedAt: string | null;
  lastSavedAt: string;
}

export const EMPTY_EVALUATION: EvaluationState = {
  internshipId: 1,
  checklist: [],
  ratings: { ...DEFAULT_EVALUATION_RATINGS },
  status: "DRAFT",
  submittedAt: null,
  lastSavedAt: "",
};

export function buildGuidanceEvaluationPayload(
  checklist: string[],
  ratings: Record<string, number>,
  status: "DRAFT" | "SUBMITTED"
) {
  return {
    checklist,
    ratings,
    status,
  };
}

export function formatSavedTimeFromIso(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export interface EvaluationContextType {
  evaluation: EvaluationState;
  targetInternshipId: number;
  setTargetInternshipId: (id: number | null) => void;
  loadEvaluation: (internshipId: number, teacherFallbackRatings?: Record<string, number>) => Promise<void>;
  setChecklist: (checklist: string[]) => void;
  updateRating: (subjectId: string, rating: number) => void;
  submitEvaluation: (options: {
    isWorkplaceComplete: boolean;
    isInstitutionComplete: boolean;
  }) => Promise<{ success: boolean; message?: string }>;
  isLoading: boolean;
  isSubmitting: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  retryAutoSave: () => Promise<boolean>;
}

const EvaluationContext = createContext<EvaluationContextType | undefined>(undefined);

export function EvaluationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const {
    internships,
    activeInternship,
    isEvaluationLocked,
    refreshInternships,
  } = useInternship();

  const isTeacher = user?.role === "teacher" || (user?.role as string) === "TEACHER";

  const [overrideInternshipId, setOverrideInternshipId] = useState<number | null>(null);
  const activeResolvedId =
    activeInternship?.backendId || (activeInternship?.id === "internship-2" ? 2 : 1);
  const targetInternshipId = overrideInternshipId ?? activeResolvedId;

  const matchedInternship = useMemo(
    () =>
      internships.find(
        (i) => (i.backendId || (i.id === "internship-2" ? 2 : 1)) === targetInternshipId
      ) ?? (overrideInternshipId === null ? activeInternship : undefined),
    [internships, targetInternshipId, overrideInternshipId, activeInternship]
  );

  const isTargetLocked = isTeacher
    ? false
    : matchedInternship?.isEvaluationLocked ??
      (matchedInternship ? !matchedInternship.isReportApproved : isEvaluationLocked);

  const [evaluation, setEvaluation] = useState<EvaluationState>({
    ...EMPTY_EVALUATION,
    internshipId: targetInternshipId,
  });
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const currentEvalInternshipRef = useRef<number>(targetInternshipId);
  const isDirtyRef = useRef<boolean>(false);
  const flushRef = useRef<(isBackground?: boolean, isUnmounting?: boolean) => Promise<boolean>>(
    () => Promise.resolve(true)
  );

  const handleAutoSave = useCallback(
    async (ev: EvaluationState, isBackground = false, isUnmounting = false) => {
      if (!isAuthenticated || isTeacher || ev.status !== "DRAFT") return;

      await apiFetch(`/internships/${ev.internshipId}/guidance-evaluation`, {
        method: "POST",
        body: JSON.stringify(
          buildGuidanceEvaluationPayload(ev.checklist, ev.ratings, "DRAFT")
        ),
        keepalive: isBackground || isUnmounting,
      });
    },
    [isAuthenticated, isTeacher]
  );

  const isAutoSaveEnabled =
    isAuthenticated &&
    !isTeacher &&
    !isTargetLocked &&
    evaluation.status === "DRAFT" &&
    !isLoading;

  const {
    status: saveStatus,
    isDirty,
    lastSavedAt,
    setStatus: setSaveStatus,
    setLastSavedAt,
    notifyChange,
    flush,
    retry: retryAutoSave,
  } = useAutoSave<EvaluationState>({
    data: evaluation,
    onSave: handleAutoSave,
    debounceMs: 2000,
    enabled: isAutoSaveEnabled,
  });

  isDirtyRef.current = isDirty;
  flushRef.current = flush;

  // Sync evaluation state from matchedInternship when internship or auth changes
  useEffect(() => {
    let isCancelled = false;

    const syncFromInternship = async () => {
      if (!isAuthenticated) {
        setEvaluation({ ...EMPTY_EVALUATION, internshipId: targetInternshipId });
        setSaveStatus("saved");
        setLastSavedAt(null);
        return;
      }

      const prevInternshipId = currentEvalInternshipRef.current;

      if (prevInternshipId !== targetInternshipId && isDirtyRef.current) {
        try {
          await flushRef.current(true, false);
        } catch (err) {
          console.error("Failed to flush evaluation draft before switching internship:", err);
        }
      }

      if (isCancelled) return;

      currentEvalInternshipRef.current = targetInternshipId;

      if (prevInternshipId === targetInternshipId && isDirtyRef.current) {
        return;
      }

      const evalData = matchedInternship?.evaluation;
      if (evalData) {
        const st = (evalData.status || "DRAFT").toUpperCase();
        setEvaluation({
          internshipId: targetInternshipId,
          checklist: Array.isArray(evalData.checklist) ? evalData.checklist : [],
          ratings: {
            ...DEFAULT_EVALUATION_RATINGS,
            ...(evalData.ratings && typeof evalData.ratings === "object"
              ? evalData.ratings
              : {}),
          },
          status: st === "SUBMITTED" ? "SUBMITTED" : "DRAFT",
          submittedAt: evalData.submittedAt || null,
          lastSavedAt: "",
        });
      } else {
        setEvaluation({
          ...EMPTY_EVALUATION,
          internshipId: targetInternshipId,
          ratings: { ...DEFAULT_EVALUATION_RATINGS },
        });
      }

      if (prevInternshipId !== targetInternshipId) {
        setSaveStatus("saved");
        setLastSavedAt(null);
      }
    };

    syncFromInternship();

    return () => {
      isCancelled = true;
    };
  }, [isAuthenticated, targetInternshipId, matchedInternship, setSaveStatus, setLastSavedAt]);

  // Register flusher for pre-logout draft sync
  useEffect(() => {
    if (!isAuthenticated || isTeacher) return;
    return registerDraftFlusher("guidance-evaluation", async (): Promise<boolean> => {
      if (evaluation.status !== "DRAFT") {
        return true;
      }
      if (saveStatus === "saved" && !isDirtyRef.current) {
        return true;
      }
      try {
        const success = await flushRef.current(true, true);
        return success === true;
      } catch {
        return false;
      }
    });
  }, [isAuthenticated, isTeacher, evaluation.status, saveStatus]);

  const loadEvaluation = useCallback(
    async (internshipId: number, teacherFallbackRatings?: Record<string, number>) => {
      if (!isAuthenticated) return;

      if (currentEvalInternshipRef.current !== internshipId && isDirtyRef.current) {
        try {
          await flushRef.current(true, false);
        } catch (err) {
          console.error("Failed to flush evaluation draft before loading:", err);
        }
      }

      currentEvalInternshipRef.current = internshipId;
      setIsLoading(true);
      setLoadError(null);

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = await apiFetch<{ evaluation: any }>(
          `/internships/${internshipId}/guidance-evaluation`
        );

        if (isDirtyRef.current && currentEvalInternshipRef.current === internshipId) {
          return;
        }

        if (data?.evaluation) {
          const st = (data.evaluation.status || "DRAFT").toUpperCase();
          const savedTime = formatSavedTimeFromIso(data.evaluation.updatedAt);
          setEvaluation({
            internshipId,
            checklist: Array.isArray(data.evaluation.checklist)
              ? data.evaluation.checklist
              : [],
            ratings: {
              ...DEFAULT_EVALUATION_RATINGS,
              ...(data.evaluation.ratings && typeof data.evaluation.ratings === "object"
                ? data.evaluation.ratings
                : {}),
            },
            status: st === "SUBMITTED" ? "SUBMITTED" : "DRAFT",
            submittedAt: data.evaluation.submittedAt || null,
            lastSavedAt: savedTime || "",
          });
          setSaveStatus("saved");
          if (savedTime) {
            setLastSavedAt(savedTime);
          }
        } else {
          setEvaluation({
            ...EMPTY_EVALUATION,
            internshipId,
            ratings:
              isTeacher && teacherFallbackRatings
                ? { ...teacherFallbackRatings }
                : { ...DEFAULT_EVALUATION_RATINGS },
          });
          setSaveStatus("saved");
          setLastSavedAt(null);
        }
      } catch (err: unknown) {
        if (isDirtyRef.current && currentEvalInternshipRef.current === internshipId) {
          return;
        }
        const statusCode = (err as { status?: number })?.status;
        if (statusCode === 404) {
          setEvaluation((prev) => ({
            ...EMPTY_EVALUATION,
            internshipId,
            ratings:
              isTeacher && teacherFallbackRatings
                ? { ...teacherFallbackRatings }
                : prev.internshipId === internshipId
                  ? prev.ratings
                  : { ...DEFAULT_EVALUATION_RATINGS },
          }));
        } else if (!matchedInternship?.evaluation) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load evaluation."
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated, isTeacher, matchedInternship?.evaluation, setSaveStatus, setLastSavedAt]
  );

  const setChecklist = useCallback(
    (checklist: string[]) => {
      setEvaluation((prev) => ({
        ...prev,
        checklist,
      }));
      notifyChange();
    },
    [notifyChange]
  );

  const updateRating = useCallback(
    (subjectId: string, rating: number) => {
      setEvaluation((prev) => ({
        ...prev,
        ratings: {
          ...prev.ratings,
          [subjectId]: rating,
        },
      }));
      notifyChange();
    },
    [notifyChange]
  );

  const submitEvaluation = useCallback(
    async ({
      isWorkplaceComplete,
      isInstitutionComplete,
    }: {
      isWorkplaceComplete: boolean;
      isInstitutionComplete: boolean;
    }): Promise<{ success: boolean; message?: string }> => {
      if (isTeacher || isTargetLocked || evaluation.status === "SUBMITTED" || isLoading) {
        return { success: false, message: "Lomake on lukittu." };
      }

      if (!isWorkplaceComplete || !isInstitutionComplete) {
        return {
          success: false,
          message: "Arvioi kaikki 5 kohtaa tähdillä ennen lähettämistä.",
        };
      }

      if (evaluation.checklist.length === 0) {
        return {
          success: false,
          message: "Valitse vähintään yksi kehityskohde ennen lähettämistä.",
        };
      }

      // Drain pending autosave debounce timer and in-flight draft first
      try {
        await flush();
      } catch (e) {
        console.warn("Autosave flush before submit encountered error:", e);
      }

      setIsSubmitting(true);
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res = await apiFetch<{ evaluation: any }>(
          `/internships/${targetInternshipId}/guidance-evaluation`,
          {
            method: "POST",
            body: JSON.stringify(
              buildGuidanceEvaluationPayload(
                evaluation.checklist,
                evaluation.ratings,
                "SUBMITTED"
              )
            ),
          }
        );

        const time = formatCurrentTime();
        const submittedDate = res.evaluation?.submittedAt || new Date().toISOString();

        setEvaluation((prev) => ({
          ...prev,
          status: "SUBMITTED",
          submittedAt: submittedDate,
          lastSavedAt: time,
        }));
        setSaveStatus("saved");
        setLastSavedAt(time);
        await refreshInternships();
        return { success: true };
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Arvioinnin lähetys epäonnistui.";
        return { success: false, message: msg };
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isTeacher,
      isTargetLocked,
      evaluation.status,
      evaluation.checklist,
      evaluation.ratings,
      isLoading,
      flush,
      targetInternshipId,
      setSaveStatus,
      setLastSavedAt,
      refreshInternships,
    ]
  );

  const value = useMemo(
    () => ({
      evaluation,
      targetInternshipId,
      setTargetInternshipId: setOverrideInternshipId,
      loadEvaluation,
      setChecklist,
      updateRating,
      submitEvaluation,
      isLoading,
      isSubmitting,
      loadError,
      saveStatus,
      lastSavedAt: lastSavedAt || evaluation.lastSavedAt || null,
      retryAutoSave,
    }),
    [
      evaluation,
      targetInternshipId,
      loadEvaluation,
      setChecklist,
      updateRating,
      submitEvaluation,
      isLoading,
      isSubmitting,
      loadError,
      saveStatus,
      lastSavedAt,
      retryAutoSave,
    ]
  );

  return (
    <EvaluationContext.Provider value={value}>{children}</EvaluationContext.Provider>
  );
}

export function useEvaluation(): EvaluationContextType {
  const context = useContext(EvaluationContext);
  if (!context) {
    throw new Error("useEvaluation must be used within an EvaluationProvider");
  }
  return context;
}
