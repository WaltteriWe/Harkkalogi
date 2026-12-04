"use client";

import React, { type ReactNode } from "react";
import { ReportProvider } from "../context/ReportContext";
import { PlanProvider } from "../context/PlanContext";
import { EvaluationProvider } from "../context/EvaluationContext";
import { InternshipProvider } from "../context/InternshipContext";
import { AuthProvider } from "../context/AuthContext";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <InternshipProvider>
        <ReportProvider>
          <PlanProvider>
            <EvaluationProvider>{children}</EvaluationProvider>
          </PlanProvider>
        </ReportProvider>
      </InternshipProvider>
    </AuthProvider>
  );
}

