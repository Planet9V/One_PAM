"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Columns3,
  GitBranch,
  Pencil,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/context/LanguageContext";
import {
  BoardBlueprint,
  BoardCard,
  BoardColumn,
  CardStatus,
  ColumnId,
  SentinelPolicy,
} from "@/lib/api";

interface OnboardingKanbanBoardProps {
  blueprint: BoardBlueprint | null;
  selectedGraphNodeId: string | null;
  onSelectGraphNode: (nodeId: string | null) => void;
}

const STATUS_BADGE: Record<CardStatus, "success" | "info" | "warning" | "default"> = {
  active: "success",
  configured: "info",
  onboarding: "warning",
  planned: "default",
};

const POLICY_BADGE: Record<SentinelPolicy, "success" | "warning" | "accent" | "danger"> = {
  OBSERVE: "success",
  WARN: "warning",
  STEP_UP: "accent",
  AUTO_KILL: "danger",
};

export function OnboardingKanbanBoard({
  blueprint,
  selectedGraphNodeId,
  onSelectGraphNode,
}: OnboardingKanbanBoardProps) {
  const { t } = useLanguage();
  const [columns, setColumns] = useState<BoardColumn[]>([]);
  const [collapsedCols, setCollapsedCols] = useState<Record<string, boolean>>({});
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [panelMinimized, setPanelMinimized] = useState(false);

  const [editingCard, setEditingCard] = useState<BoardCard | null>(null);
  const [isNewCard, setIsNewCard] = useState(false);

  useEffect(() => {
    if (blueprint) {
      setColumns(blueprint.columns);
    }
  }, [blueprint]);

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
    setColumns((prev) =>
      prev.map((col) => {
        if (col.id !== editingCard.column) return col;
        if (isNewCard) {
          return { ...col, cards: [...col.cards, editingCard] };
        }
        return {
          ...col,
          cards: col.cards.map((c) => (c.id === editingCard.id ? editingCard : c)),
        };
      })
    );
    setEditingCard(null);
  };

  const resetDefaults = () => {
    if (blueprint) {
      setColumns(blueprint.columns);
      setSelectedCardId(null);
      onSelectGraphNode(null);
    }
  };

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <Columns3 className="h-4 w-4 text-dutchOrange" />
              {t("boardTitle")}
            </CardTitle>
            <Badge variant="accent">{t("draftBadge")}</Badge>
          </div>
          <CardDescription className="mt-1">{t("boardSubtitle")}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              <X className="h-3.5 w-3.5" />
              {t("clearSelection")}
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={resetDefaults}>
            <RotateCcw className="h-3.5 w-3.5" />
            {t("resetBoard")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPanelMinimized((prev) => !prev)}
          >
            {panelMinimized ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                {t("expand")}
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                {t("minimize")}
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      {!panelMinimized && (
        <div className="space-y-4">
          {selectedCard && activeLinks.length > 0 && (
            <div className="rounded-md border border-dutchOrange/40 bg-subtle p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
                <GitBranch className="h-3.5 w-3.5 text-dutchOrange" />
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
                      <ArrowRight className="h-3 w-3 text-dutchOrange" />
                      <span className="font-mono text-[10px] text-dutchOrange">{link.label}</span>
                      <ArrowRight className="h-3 w-3 text-dutchOrange" />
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
                  className="flex flex-col rounded-lg border border-hairline bg-subtle p-2.5"
                >
                  <div className="mb-2.5 flex items-start justify-between gap-2 border-b border-hairline pb-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-semibold text-primary">{t(col.title_key)}</h4>
                        <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                          {col.cards.length}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-muted">{t(col.description_key)}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openNewCardModal(col.id)}
                        title={t("addCard")}
                        className="rounded p-1 text-secondary hover:bg-surface hover:text-primary"
                      >
                        <Plus className="h-3.5 w-3.5" />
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
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronUp className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="space-y-2.5">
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
                            onClick={() => handleCardClick(card)}
                            className={`cursor-pointer rounded-md border bg-surface p-3 transition-all ${
                              isSelected || matchesGraph
                                ? "border-dutchOrange ring-1 ring-dutchOrange/60 shadow-card"
                                : isLinked
                                ? "border-dutchOrange/50"
                                : "border-hairline hover:border-dutchOrange/40"
                            } ${isDimmed ? "opacity-40" : "opacity-100"}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold leading-snug text-primary">
                                {card.title}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditCardModal(card);
                                }}
                                aria-label={t("editCard")}
                                className="rounded p-1 text-muted hover:bg-subtle hover:text-primary"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </div>

                            <p className="mt-1 text-[11px] leading-snug text-secondary">
                              {card.subtitle}
                            </p>

                            <div className="mt-2.5 flex flex-wrap gap-1">
                              <Badge variant={STATUS_BADGE[card.status]}>{card.status}</Badge>
                              <Badge variant={POLICY_BADGE[card.sentinel_policy]}>
                                {card.sentinel_policy}
                              </Badge>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-hairline pt-2 font-mono text-[10px] text-muted">
                              <span>{card.zone}</span>
                              <span>{card.protocol}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Dialog.Root
        open={Boolean(editingCard)}
        onOpenChange={(open) => {
          if (!open) setEditingCard(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg border border-hairline bg-surface p-5 shadow-plate">
            <div className="mb-4 flex items-center justify-between">
              <Dialog.Title className="text-base font-semibold text-primary">
                {isNewCard ? t("addCard") : t("editCard")}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="rounded p-1 text-muted hover:text-primary">
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {editingCard && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-secondary">{t("cardTitle")}</label>
                  <Input
                    value={editingCard.title}
                    onChange={(e) => setEditingCard({ ...editingCard, title: e.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-secondary">
                    {t("cardSubtitle")}
                  </label>
                  <Input
                    value={editingCard.subtitle}
                    onChange={(e) =>
                      setEditingCard({ ...editingCard, subtitle: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-secondary">
                      {t("cardZone")}
                    </label>
                    <Input
                      value={editingCard.zone}
                      onChange={(e) => setEditingCard({ ...editingCard, zone: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-secondary">
                      {t("cardProtocol")}
                    </label>
                    <Input
                      value={editingCard.protocol}
                      onChange={(e) =>
                        setEditingCard({ ...editingCard, protocol: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-secondary">
                      {t("cardPolicy")}
                    </label>
                    <select
                      value={editingCard.sentinel_policy}
                      onChange={(e) =>
                        setEditingCard({
                          ...editingCard,
                          sentinel_policy: e.target.value as SentinelPolicy,
                        })
                      }
                      className="h-9 w-full rounded-md border border-hairline bg-input px-2.5 text-xs text-primary"
                    >
                      <option value="OBSERVE">OBSERVE</option>
                      <option value="WARN">WARN</option>
                      <option value="STEP_UP">STEP_UP</option>
                      <option value="AUTO_KILL">AUTO_KILL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-secondary">
                      {t("cardStatus")}
                    </label>
                    <select
                      value={editingCard.status}
                      onChange={(e) =>
                        setEditingCard({
                          ...editingCard,
                          status: e.target.value as CardStatus,
                        })
                      }
                      className="h-9 w-full rounded-md border border-hairline bg-input px-2.5 text-xs text-primary"
                    >
                      <option value="active">active</option>
                      <option value="configured">configured</option>
                      <option value="onboarding">onboarding</option>
                      <option value="planned">planned</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-secondary">
                    {t("cardAuthMode")}
                  </label>
                  <Input
                    value={editingCard.auth_mode}
                    onChange={(e) =>
                      setEditingCard({ ...editingCard, auth_mode: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-secondary">{t("cardNotes")}</label>
                  <textarea
                    rows={3}
                    value={editingCard.notes}
                    onChange={(e) => setEditingCard({ ...editingCard, notes: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-input p-2.5 text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingCard(null)}>
                    {t("cancel")}
                  </Button>
                  <Button type="button" onClick={saveCard}>
                    {t("saveCard")}
                  </Button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Card>
  );
}
