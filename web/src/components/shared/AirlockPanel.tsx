"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Maximize2 } from "lucide-react";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/context/LanguageContext";

interface AirlockPanelProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  badges?: React.ReactNode;
  toolbarExtra?: React.ReactNode;
  minimizedPreview?: React.ReactNode;
  fullscreenContent?: React.ReactNode;
  defaultMinimized?: boolean;
  children: React.ReactNode;
}

export function AirlockPanel({
  icon,
  title,
  description,
  badges,
  toolbarExtra,
  minimizedPreview,
  fullscreenContent,
  defaultMinimized = false,
  children,
}: AirlockPanelProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(!defaultMinimized);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  return (
    <ErrorBoundary fallbackTitle={title}>
      <Card className="w-full">
        <Collapsible open={open} onOpenChange={setOpen}>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2">
                  {icon}
                  <span>{title}</span>
                </CardTitle>
                {badges}
              </div>
              <CardDescription>{description}</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {toolbarExtra}
              <CollapsibleTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  {open ? (
                    <>
                      <ChevronUp className="size-3.5" data-icon="inline-start" />
                      {t("minimize")}
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-3.5" data-icon="inline-start" />
                      {t("expand")}
                    </>
                  )}
                </Button>
              </CollapsibleTrigger>
              {fullscreenContent && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFullscreenOpen(true)}
                >
                  <Maximize2 className="size-3.5" data-icon="inline-start" />
                  {t("fullscreen")}
                </Button>
              )}
            </div>
          </CardHeader>

          {!open && minimizedPreview && (
            <CardContent className="pt-0">{minimizedPreview}</CardContent>
          )}

          <CollapsibleContent>
            <CardContent>{children}</CardContent>
          </CollapsibleContent>
        </Collapsible>

        {fullscreenContent && (
          <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
            <DialogContent className="h-[88vh] max-w-[95vw]">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {icon}
                  <span>{title}</span>
                </DialogTitle>
                <DialogDescription>{description}</DialogDescription>
              </DialogHeader>
              {fullscreenContent}
            </DialogContent>
          </Dialog>
        )}
      </Card>
    </ErrorBoundary>
  );
}
