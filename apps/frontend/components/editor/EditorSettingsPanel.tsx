"use client";

import { FormEvent, useState } from "react";
import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import AccessControls from "@/components/editor/AccessControls";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ApiError,
  putResumeSource,
  type ImportStatus,
  type ResumeKind,
  type ResumeSource,
  type ShareState,
} from "@/lib/api";

type Props = {
  resumeId: string;
  title: string;
  createdAt?: string;
  source?: ResumeSource;
  resumeLocale?: string;
  importStatus?: ImportStatus;
  onTitleChange: (title: string) => void;
  /** null while the account is still unknown. */
  signedIn: boolean | null;
  share: ShareState | null;
  shareBusy?: boolean;
  onSetPublic: (isPublic: boolean) => void;
  unpublishedChanges?: boolean;
  publishing?: boolean;
  onPublish?: () => void;
  kind?: ResumeKind;
  tailorCount?: number;
  deleteDisabled?: boolean;
  onRequestDelete: () => void;
};

export default function EditorSettingsPanel({
  resumeId,
  title,
  createdAt,
  source,
  resumeLocale,
  importStatus,
  onTitleChange,
  signedIn,
  share,
  shareBusy,
  onSetPublic,
  unpublishedChanges,
  publishing,
  onPublish,
  kind,
  tailorCount = 0,
  deleteDisabled,
  onRequestDelete,
}: Props) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [name, setName] = useState(title);
  const [prevTitle, setPrevTitle] = useState(title);
  if (title !== prevTitle) {
    setPrevTitle(title);
    setName(title);
  }
  const [saving, setSaving] = useState(false);
  const [nameStatus, setNameStatus] = useState("");

  /**
   * Save the name when the field is left, or on Enter.
   *
   * There was a button, and it said 儲存 a foot from the button that pins a
   * version -- two unrelated things under one word. The field does not need
   * it: the editor already saves the document itself 400ms after a keystroke,
   * so a title that waits for a click is the odd one out. An empty field puts
   * the saved name back rather than erroring, since there is nothing the
   * person could have meant by it.
   */
  async function saveName() {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setName(title);
      setNameStatus("");
      return;
    }
    if (trimmed === title.trim()) {
      setNameStatus("");
      return;
    }
    setSaving(true);
    try {
      const saved = await putResumeSource(resumeId, { title: trimmed });
      const next = saved.title?.trim() || trimmed;
      setName(next);
      onTitleChange(next);
      setNameStatus(t("settingsSaved"));
    } catch (err) {
      setNameStatus(err instanceof ApiError ? err.message : t("settingsNameError"));
    } finally {
      setSaving(false);
    }
  }

  async function onSaveName(event: FormEvent) {
    event.preventDefault();
    await saveName();
  }

  const sourceLabel =
    source === "upload" ? t("settingsSourceUpload") : t("settingsSourceCreate");
  const importLabel =
    importStatus === "pending"
      ? t("settingsImportPending")
      : importStatus === "done"
        ? t("settingsImportDone")
        : importStatus === "failed"
          ? t("settingsImportFailed")
          : t("settingsImportIdle");
  const createdLabel = createdAt
    ? new Date(createdAt).toLocaleString(locale)
    : "—";

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("settingsName")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={onSaveName}>
              <input
                className="rr-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => void saveName()}
                maxLength={255}
                aria-label={t("settingsName")}
              />
              {nameStatus ? (
                <span className="text-xs text-muted-foreground">{nameStatus}</span>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("settingsCreated")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t("settingsCreated")}</dt>
              <dd>{createdLabel}</dd>
              <dt className="text-muted-foreground">{t("settingsSource")}</dt>
              <dd>{sourceLabel}</dd>
              <dt className="text-muted-foreground">{t("settingsLocale")}</dt>
              <dd>{resumeLocale || "—"}</dd>
              <dt className="text-muted-foreground">{t("settingsImport")}</dt>
              <dd>{importLabel}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("settingsShare")}</CardTitle>
            <CardDescription>
              {signedIn ? t("settingsShareHint") : t("settingsSignInHint")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              <AccessControls
                resumeId={resumeId}
                signedIn={signedIn}
                share={share}
                busy={shareBusy}
                onSetPublic={onSetPublic}
              />
              {signedIn ? (
                <>
                    {onPublish ? (
                    <div className="flex flex-col gap-2">
                      {/* This button pins the current draft as a version. On a
                          shared resume that version is also what the link
                          serves, so it is called publishing; on a private one
                          there is nothing to publish to and it is a save. */}
                      <p className="text-xs text-muted-foreground">
                        {share?.public
                          ? t("settingsPublishHint")
                          : t("settingsPublishHintPrivate")}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        disabled={publishing || !unpublishedChanges}
                        onClick={onPublish}
                      >
                        {share?.public
                          ? publishing
                            ? t("publishing")
                            : t("publish")
                          : publishing
                            ? t("publishSaving")
                            : t("publishSave")}
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive">{t("settingsDanger")}</CardTitle>
            <CardDescription>
              {kind === "tailor"
                ? tCommon("deleteTailorHint")
                : tailorCount > 0
                  ? tCommon("deleteMasterWithTailorsHint", { count: tailorCount })
                  : tCommon("deleteMasterHint")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              data-testid="settings-delete"
              disabled={deleteDisabled}
              onClick={onRequestDelete}
            >
              <Trash2 aria-hidden="true" />
              {kind === "tailor" ? t("settingsDeleteTailor") : t("settingsDelete")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
