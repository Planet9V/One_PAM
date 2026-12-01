"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Columns3,
  Download,
  GitBranch,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { CardStatusBadge, PolicyBadge } from "@/components/shared/StatusBadges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/context/LanguageContext";
import {
  AIRLOCK_QUERY_KEYS,
  useDeleteBoardCardMutation,
  useResetBoardMutation,
  useUpsertBoardCardMutation,
} from "@/hooks/useAirlockQueries";
import {
  BoardBlueprint,
  BoardCard,
  CardStatus,
  ClientBlueprintBundle,
  ColumnId,
  createGuestShare,
  exportClientBlueprint,
  GuestShareStatus,
  importClientBlueprint,
  SentinelPolicy,
} from "@/lib/api";

interface OnboardingKanbanBoardProps {
  blueprint: BoardBlueprint | null;
  selectedGraphNodeId: string | null;
  onSelectGraphNode: (nodeId: string | null) => void;
}

export function OnboardingKanbanBoard({
  blueprint,
  selectedGraphNodeId,
  onSelectGraphNode,
}: OnboardingKanbanBoardProps) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [collapsedCols, setCollapsedCols] = useState<Record<string, boolean>>({});
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<BoardCard | null>(null);
  const [isNewCard, setIsNewCard] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [vendorPassCard, setVendorPassCard] = useState<BoardCard | null>(null);
  const [vendorEmail, setVendorEmail] = useState("");
  const [vendorTtl, setVendorTtl] = useState("3600");
  const [issuedVendorPass, setIssuedVendorPass] = useState<GuestShareStatus | null>(null);
  const [vendorPassError, setVendorPassError] = useState<string | null>(null);
  const [vendorPassCopied, setVendorPassCopied] = useState(false);

  const upsertCard = useUpsertBoardCardMutation();
  const deleteCard = useDeleteBoardCardMutation();
  const resetBoard = useResetBoardMutation();

  const columns = useMemo(() => blueprint?.columns ?? [], [blueprint]);

  const cardMap = useMemo(() => {
    const map = new Map<string, BoardCard>();
    for (const col of columns) {
      for (const card of col.cards) {
        map.set(card.id, card);
      }
    }
    return map;
  }, [columns]);

  const selectedCard = selectedCardId ? cardMap.get(selectedCardId) || null : null;

  const connectedCardIds = useMemo(() => {
    if (!selectedCard) return null;
    const set = new Set<string>([selectedCard.id, ...selectedCard.linked_ids]);
    if (blueprint) {
      for (const link of blueprint.links) {
        if (link.source_card_id === selectedCard.id) set.add(link.target_card_id);
        if (link.target_card_id === selectedCard.id) set.add(link.source_card_id);
      }
    }
    return set;
  }, [selectedCard, blueprint]);

  const activeLinks = useMemo(() => {
    if (!blueprint || !selectedCard) return [];
    return blueprint.links.filter(
      (link) =>
        link.source_card_id === selectedCard.id || link.target_card_id === selectedCard.id
    );
  }, [blueprint, selectedCard]);

  const handleCardClick = (card: BoardCard) => {
    const next = selectedCardId === card.id ? null : card.id;
    setSelectedCardId(next);
    if (next && card.graph_node_id) {
      onSelectGraphNode(card.graph_node_id);
    } else if (!next) {
      onSelectGraphNode(null);
    }
  };

  const openNewCardModal = (column: ColumnId) => {
    setIsNewCard(true);
    setEditingCard({
      id: `custom-${Date.now()}`,
      column,
      title: "",
      subtitle: "",
      zone: "eu-prod",
      protocol: "SSH/SFTP",
      auth_mode: "Single-Use Token",
      sentinel_policy: "STEP_UP",
      status: "onboarding",
      tags: ["Client"],
      linked_ids: [],
      graph_node_id: null,
      notes: "",
    });
  };

  const openEditCardModal = (card: BoardCard) => {
    setIsNewCard(false);
    setEditingCard({ ...card });
  };

  const saveCard = () => {
    if (!editingCard || !editingCard.title.trim()) return;
    upsertCard.mutate(editingCard, {
      onSuccess: () => setEditingCard(null),
    });
  };

  const handleReset = () => {
    resetBoard.mutate(undefined, {
      onSuccess: () => {
        setSelectedCardId(null);
        onSelectGraphNode(null);
      },
    });
  };

  const handleExportBlueprint = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const bundle = await exportClientBlueprint();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "eigenia-airlock-blueprint.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to export blueprint");
    } finally {
      setExporting(false);
    }
  };

  const handleImportBlueprint = async () => {
    setImporting(true);
    setImportError(null);
    try {
      const parsed = JSON.parse(importJson) as ClientBlueprintBundle;
      await importClientBlueprint(parsed);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.board }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.workflows }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.assets }),
        queryClient.invalidateQueries({ queryKey: AIRLOCK_QUERY_KEYS.auditVerify }),
      ]);
      setImportOpen(false);
      setImportJson("");
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Invalid blueprint JSON");
    } finally {
      setImporting(false);
    }
  };

  const toolbarExtra = (
    <>
      {selectedCard && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setSelectedCardId(null);
            onSelectGraphNode(null);
          }}
        >
          <X className="size-3.5" data-icon="inline-start" />
          {t("clearSelection")}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={exporting}
        onClick={() => void handleExportBlueprint()}
      >
        <Download className="size-3.5" data-icon="inline-start" />
        {t("exportBlueprint")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setImportOpen(true)}
      >
        <Upload className="size-3.5" data-icon="inline-start" />
        {t("importBlueprint")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={resetBoard.isPending}
        onClick={handleReset}
      >
        <RotateCcw className="size-3.5" data-icon="inline-start" />
        {t("resetBoard")}
      </Button>
    </>
  );

  return (
    <AirlockPanel
      icon={<Columns3 className="size-4 text-dutchOrange" />}
      title={t("boardTitle")}
      description={t("boardSubtitle")}
      badges={
        <Badge variant="success">
          {blueprint?.editable_mode === "persisted" ? "PG18 Persisted" : t("draftBadge")}
        </Badge>
      }
      toolbarExtra={toolbarExtra}
    >
      {(exportError || upsertCard.error || deleteCard.error || resetBoard.error) && (
        <Alert variant="destructive">
          <AlertDescription>
            {exportError ||
              (upsertCard.error instanceof Error ? upsertCard.error.message : null) ||
              (deleteCard.error instanceof Error ? deleteCard.error.message : null) ||
              (resetBoard.error instanceof Error ? resetBoard.error.message : null) ||
              "Kanban operation failed."}
          </AlertDescription>
        </Alert>
      )}
      {selectedCard && activeLinks.length > 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-dutchOrange/40 bg-subtle p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <GitBranch className="size-3.5 text-dutchOrange" />
            {t("connectedLinks")}: {selectedCard.title}
          </div>
          <div className="flex flex-wrap gap-2">
            {activeLinks.map((link) => {
              const src = cardMap.get(link.source_card_id)?.title || link.source_card_id;
              const dst = cardMap.get(link.target_card_id)?.title || link.target_card_id;
              return (
                <div
                  key={`${link.source_card_id}->${link.target_card_id}`}
                  className="flex items-center gap-1.5 rounded border border-hairline bg-surface px-2.5 py-1 text-[11px] text-secondary"
                >
                  <span className="font-medium text-primary">{src}</span>
                  <ArrowRight className="size-3 text-dutchOrange" />
                  <span className="font-mono text-[10px] text-dutchOrange">{link.label}</span>
                  <ArrowRight className="size-3 text-dutchOrange" />
                  <span className="font-medium text-primary">{dst}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {columns.map((col) => {
          const isCollapsed = Boolean(collapsedCols[col.id]);
          return (
            <div
              key={col.id}
              className="flex flex-col gap-2.5 rounded-lg border border-hairline bg-subtle p-2.5"
            >
              <div className="flex items-start justify-between gap-2 border-b border-hairline pb-2">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-semibold text-primary">{t(col.title_key)}</h4>
                    <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      {col.cards.length}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted">{t(col.description_key)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openNewCardModal(col.id)}
                    title={t("addCard")}
                    className="rounded p-1 text-secondary hover:bg-surface hover:text-primary"
                  >
                    <Plus className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedCols((prev) => ({ ...prev, [col.id]: !prev[col.id] }))
                    }
                    title={isCollapsed ? t("expand") : t("minimize")}
                    className="rounded p-1 text-secondary hover:bg-surface hover:text-primary"
                  >
                    {isCollapsed ? (
                      <ChevronDown className="size-3.5" />
                    ) : (
                      <ChevronUp className="size-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="flex flex-col gap-2.5">
                  {col.cards.map((card) => {
                    const isSelected = selectedCardId === card.id;
                    const isLinked = connectedCardIds ? connectedCardIds.has(card.id) : false;
                    const matchesGraph =
                      selectedGraphNodeId && card.graph_node_id === selectedGraphNodeId;
                    const isDimmed =
                      connectedCardIds && !isLinked && !matchesGraph ? true : false;

                    return (
                      <div
                        key={card.id}
                        className={`flex flex-col gap-2 rounded-md border bg-surface p-3 transition-all ${
                          isSelected || matchesGraph
                            ? "border-dutchOrange shadow-card ring-1 ring-dutchOrange/60"
                            : isLinked
                            ? "border-dutchOrange/50"
                            : "border-hairline hover:border-dutchOrange/40"
                        } ${isDimmed ? "opacity-40" : "opacity-100"}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleCardClick(card)}
                            className="flex flex-1 flex-col gap-1.5 text-left"
                          >
                            <span className="text-xs font-semibold leading-snug text-primary">
                              {card.title}
                            </span>
                            <span className="text-[11px] leading-snug text-secondary">
                              {card.subtitle}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCardModal(card)}
                            aria-label={t("editCard")}
                            className="rounded p-1 text-muted hover:bg-subtle hover:text-primary"
                          >
                            <Pencil className="size-3" />
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          <CardStatusBadge status={card.status} />
                          {card.sentinel_policy !== "OBSERVE" && (
                            <PolicyBadge policy={card.sentinel_policy} />
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-hairline pt-2 font-mono text-[10px] text-muted">
                          <span>{card.zone}</span>
                          <span>{card.protocol}</span>
                        </div>

                        {col.id === "assets" &&
                          (card.status === "active" || card.status === "configured") && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 justify-center text-[11px]"
                              onClick={() => {
                                setVendorPassCard(card);
                                setIssuedVendorPass(null);
                                setVendorPassError(null);
                                setVendorPassCopied(false);
                              }}
                            >
                              <KeyRound className="size-3" data-icon="inline-start" />
                              Vendor Pass
                            </Button>
                          )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Dialog
        open={Boolean(editingCard)}
        onOpenChange={(open) => {
          if (!open) setEditingCard(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isNewCard ? t("addCard") : t("editCard")}</DialogTitle>
            <DialogDescription>{t("boardSubtitle")}</DialogDescription>
          </DialogHeader>

          {editingCard && (
            <FieldGroup>
              <Field>
                <FieldLabel>{t("cardTitle")}</FieldLabel>
                <Input
                  value={editingCard.title}
                  onChange={(e) => setEditingCard({ ...editingCard, title: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>{t("cardSubtitle")}</FieldLabel>
                <Input
                  value={editingCard.subtitle}
                  onChange={(e) => setEditingCard({ ...editingCard, subtitle: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel>{t("cardZone")}</FieldLabel>
                  <Input
                    value={editingCard.zone}
                    onChange={(e) => setEditingCard({ ...editingCard, zone: e.target.value })}
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("cardProtocol")}</FieldLabel>
                  <Input
                    value={editingCard.protocol}
                    onChange={(e) => setEditingCard({ ...editingCard, protocol: e.target.value })}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel>{t("cardPolicy")}</FieldLabel>
                  <Select
                    value={editingCard.sentinel_policy}
                    onValueChange={(value) =>
                      setEditingCard({
                        ...editingCard,
                        sentinel_policy: value as SentinelPolicy,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="OBSERVE">OBSERVE</SelectItem>
                      <SelectItem value="WARN">WARN</SelectItem>
                      <SelectItem value="STEP_UP">STEP_UP</SelectItem>
                      <SelectItem value="AUTO_KILL">AUTO_KILL</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>{t("cardStatus")}</FieldLabel>
                  <Select
                    value={editingCard.status}
                    onValueChange={(value) =>
                      setEditingCard({
                        ...editingCard,
                        status: value as CardStatus,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">active</SelectItem>
                      <SelectItem value="configured">configured</SelectItem>
                      <SelectItem value="onboarding">onboarding</SelectItem>
                      <SelectItem value="planned">planned</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field>
                <FieldLabel>{t("cardAuthMode")}</FieldLabel>
                <Input
                  value={editingCard.auth_mode}
                  onChange={(e) => setEditingCard({ ...editingCard, auth_mode: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>{t("cardNotes")}</FieldLabel>
                <Textarea
                  rows={3}
                  value={editingCard.notes}
                  onChange={(e) => setEditingCard({ ...editingCard, notes: e.target.value })}
                />
              </Field>

              <DialogFooter>
                {!isNewCard && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={deleteCard.isPending}
                    onClick={() =>
                      deleteCard.mutate(editingCard.id, {
                        onSuccess: () => setEditingCard(null),
                      })
                    }
                  >
                    <Trash2 className="size-3.5" data-icon="inline-start" />
                    Delete
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => setEditingCard(null)}>
                  {t("cancel")}
                </Button>
                <Button type="button" disabled={upsertCard.isPending} onClick={saveCard}>
                  {t("saveCard")}
                </Button>
              </DialogFooter>
            </FieldGroup>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("importBlueprintTitle")}</DialogTitle>
            <DialogDescription>{t("importBlueprintDesc")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {importError && (
              <Alert variant="destructive">
                <AlertDescription>{importError}</AlertDescription>
              </Alert>
            )}
            <Textarea
              rows={8}
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              placeholder='{"schema_version": "1.0", "organization": "...", ...}'
              className="font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              disabled={importing || !importJson.trim()}
              onClick={() => void handleImportBlueprint()}
            >
              {t("applyBlueprint")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(vendorPassCard)}
        onOpenChange={(open) => {
          if (!open) setVendorPassCard(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue 1-Use Vendor Pass</DialogTitle>
            <DialogDescription>
              {vendorPassCard ? `${vendorPassCard.title} · ${vendorPassCard.zone}` : ""}
            </DialogDescription>
          </DialogHeader>
          {vendorPassCard && (
            <div className="flex flex-col gap-3">
              <Field>
                <FieldLabel>Vendor Email</FieldLabel>
                <Input
                  value={vendorEmail}
                  onChange={(e) => setVendorEmail(e.target.value)}
                  placeholder="technician@oem-vendor.com"
                />
              </Field>
              <Field>
                <FieldLabel>Access Window</FieldLabel>
                <Select value={vendorTtl} onValueChange={setVendorTtl}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1800">30 minutes</SelectItem>
                    <SelectItem value="3600">60 minutes</SelectItem>
                    <SelectItem value="7200">2 hours</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {vendorPassError && (
                <Alert variant="destructive">
                  <AlertDescription>{vendorPassError}</AlertDescription>
                </Alert>
              )}
              {issuedVendorPass && (
                <div className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-dutchOrange">
                      /share/{issuedVendorPass.share_id}
                    </span>
                    <Badge variant="success">PIN: {issuedVendorPass.verification_code}</Badge>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const shareUrl = `${window.location.origin}/share/${issuedVendorPass.share_id}`;
                      void navigator.clipboard?.writeText(
                        `Eigenia Airlock Vendor Pass\nAsset: ${vendorPassCard.title}\nURL: ${shareUrl}\n6-Digit PIN: ${issuedVendorPass.verification_code}`
                      );
                      setVendorPassCopied(true);
                    }}
                  >
                    {vendorPassCopied ? "Copied Invite" : "Copy Invite"}
                  </Button>
                </div>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setVendorPassCard(null)}>
                  {t("cancel")}
                </Button>
                <Button
                  type="button"
                  disabled={!vendorEmail.trim()}
                  onClick={() => {
                    setVendorPassError(null);
                    setVendorPassCopied(false);
                    void createGuestShare({
                      session_id: vendorPassCard.graph_node_id || vendorPassCard.id,
                      vendor_email: vendorEmail.trim(),
                      ttl_seconds: Number(vendorTtl) || 3600,
                    })
                      .then((res) => setIssuedVendorPass(res))
                      .catch((err) =>
                        setVendorPassError(
                          err instanceof Error ? err.message : "Sign in required to issue vendor passes"
                        )
                      );
                  }}
                >
                  Generate 6-Digit PIN
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AirlockPanel>
  );
}
