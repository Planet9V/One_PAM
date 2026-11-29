import React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface DataStateProps {
  isLoading?: boolean;
  error?: unknown;
  isEmpty?: boolean;
  emptyLabel?: string;
  onRetry?: () => void;
  children: React.ReactNode;
}

export function DataState({
  isLoading = false,
  error,
  isEmpty = false,
  emptyLabel = "No records found.",
  onRetry,
  children,
}: DataStateProps) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }

  if (error) {
    const message = error instanceof Error ? error.message : "Failed to load data.";
    return (
      <Alert variant="destructive">
        <AlertTitle>Backend request failed</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
        {onRetry && (
          <div className="pt-1">
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          </div>
        )}
      </Alert>
    );
  }

  if (isEmpty) {
    return (
      <div className="rounded-md border border-dashed border-hairline bg-subtle p-6 text-center text-xs text-muted">
        {emptyLabel}
      </div>
    );
  }

  return <>{children}</>;
}
