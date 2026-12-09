"use client";

import React, { useState } from "react";
import { Pencil, Plus, RotateCcw, Trash2, Users } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCreateUserMutation,
  useDeleteUserMutation,
  useResetUserMfaMutation,
  useUpdateUserMutation,
  useUsersQuery,
} from "@/hooks/useAirlockQueries";
import type { UserItem } from "@/lib/api";
import { PERSONA_WORKSPACES } from "@/lib/workflowStudio";

const AIRLOCK_ROLES = [
  "SystemAdmin",
  "Approver",
  "Operator",
  "Dispatcher",
  "TechSupport",
  "Executive",
  "SecurityAuditor",
  "ReadOnly",
] as const;

export function AdminUsersPanel() {
  const usersQuery = useUsersQuery();
  const createUser = useCreateUserMutation();
  const updateUser = useUpdateUserMutation();
  const deleteUser = useDeleteUserMutation();
  const resetMfa = useResetUserMfaMutation();

  const [editingUsername, setEditingUsername] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [persona, setPersona] = useState("controls_engineer");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("Operator");
  const [zonesText, setZonesText] = useState("ot-scada, eu-prod");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const users = usersQuery.data ?? [];

  const resetForm = () => {
    setEditingUsername(null);
    setUsername("");
    setDisplayName("");
    setEmail("");
    setPersona("controls_engineer");
    setPassword("");
    setRole("Operator");
    setZonesText("ot-scada, eu-prod");
  };

  const handleEdit = (u: UserItem) => {
    setEditingUsername(u.username);
    setUsername(u.username);
    setDisplayName(u.display_name ?? "");
    setEmail(u.email ?? "");
    setPersona(u.persona || "controls_engineer");
    setPassword("");
    setRole(u.role);
    setZonesText(u.zones.join(", "));
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);

    const parsedZones = zonesText
      .split(",")
      .map((z) => z.trim())
      .filter(Boolean);
    const zones = parsedZones.length > 0 ? parsedZones : ["*"];

    try {
      if (editingUsername) {
        await updateUser.mutateAsync({
          username: editingUsername,
          payload: {
            display_name: displayName.trim() || undefined,
            role,
            zones,
            email: email.trim(),
            persona: persona || undefined,
            ...(password.trim() ? { password } : {}),
          },
        });
        setNotice(`Updated operator ${editingUsername} (${role}).`);
      } else {
        if (!username.trim() || password.length < 12) {
          setErrorMsg("Username and a password of at least 12 characters are required.");
          return;
        }
        await createUser.mutateAsync({
          username: username.trim(),
          display_name: displayName.trim() || username.trim(),
          password,
          role,
          zones,
          email: email.trim() || undefined,
          persona: persona || undefined,
        });
        setNotice(`Created user ${username.trim()} with role ${role}.`);
      }
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "User save failed.");
    }
  };

  const handleResetMfa = async (target: string) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      await resetMfa.mutateAsync(target);
      setNotice(`Cleared TOTP enrollment and recovery codes for ${target}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reset MFA.");
    }
  };

  const handleDelete = async (target: string) => {
    setNotice(null);
    setErrorMsg(null);
    try {
      await deleteUser.mutateAsync(target);
      if (editingUsername === target) resetForm();
      setNotice(`Deleted user ${target}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete user.");
    }
  };

  return (
    <AirlockPanel
      icon={<Users className="size-4 text-dutchOrange" />}
      title="Users, RBAC Roles & MFA Lifecycle"
      description="Create local operator accounts, assign least-privilege single-tenant RBAC roles and Purdue zone scopes, or reset TOTP tokens."
      badges={<Badge variant="accent">{users.length} Local Accounts</Badge>}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">
                {editingUsername ? `Edit User: ${editingUsername}` : "Create Operator Account"}
              </CardTitle>
              {editingUsername && (
                <Button type="button" size="sm" variant="outline" onClick={resetForm}>
                  Cancel Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="gap-4">
            <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-4">
              <Field>
                <FieldLabel>Username</FieldLabel>
                <Input
                  placeholder="operator.jane"
                  value={username}
                  disabled={Boolean(editingUsername)}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>
                  {editingUsername ? "Reset Password (optional)" : "Password"}
                </FieldLabel>
                <Input
                  type="password"
                  placeholder="StrongPass!2026"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Notification Email</FieldLabel>
                <Input
                  type="email"
                  placeholder="elena@plant.example"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Workspace Persona</FieldLabel>
                <Select value={persona} onValueChange={setPersona}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PERSONA_WORKSPACES.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>RBAC Role</FieldLabel>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AIRLOCK_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Allowed Zones (comma-separated)</FieldLabel>
                <Input
                  placeholder="ot-scada, eu-prod"
                  value={zonesText}
                  onChange={(e) => setZonesText(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Display Name</FieldLabel>
                <Input
                  placeholder="Jane Doe (OT Lead)"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </Field>
              <div className="flex flex-col justify-end gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={createUser.isPending || updateUser.isPending}
                >
                  <Plus className="size-3.5" data-icon="inline-start" />
                  {editingUsername ? "Save User" : "Create User"}
                </Button>
              </div>
            </form>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
            )}
            {notice && (
              <Alert variant="info">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <DataState
          isLoading={usersQuery.isLoading}
          error={usersQuery.error}
          isEmpty={users.length === 0}
          emptyLabel="No local users found."
          onRetry={() => usersQuery.refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {users.map((u) => (
              <div
                key={u.username}
                className="flex flex-col gap-2 rounded-md border border-hairline bg-subtle p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-primary">
                      {u.username}
                      {u.display_name ? ` — ${u.display_name}` : ""}
                    </span>
                    <span className="text-[11px] text-secondary">
                      {u.email ? `${u.email} · ` : ""}Zones: {u.zones.join(", ")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="accent">{u.role}</Badge>
                    <Badge variant={u.totp_enabled ? "success" : "warning"}>
                      {u.totp_enabled ? "TOTP Active" : "TOTP Unenrolled"}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={resetMfa.isPending}
                    onClick={() => void handleResetMfa(u.username)}
                  >
                    <RotateCcw className="size-3.5" data-icon="inline-start" />
                    Reset MFA
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleEdit(u)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteUser.isPending}
                    onClick={() => void handleDelete(u.username)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DataState>
      </div>
    </AirlockPanel>
  );
}
