import type { ReactNode } from "react";
import { useT } from "../i18n";
import { useFfmpeg } from "../lib/Ffmpeg";
import { bytes } from "../lib/format";
import { ACCENTS, ACCENT_SWATCH, useAccent } from "../lib/Accent";
import { useMotion } from "../lib/Motion";
import { useTheme } from "../lib/Theme";
import { AutoResumeControl } from "../lib/AutoResume";
import { SpeedControl } from "../lib/SpeedControl";
import { Badge, Button, Icon, Note, ProgressBar, SettingRow, Spinner } from "../lib/ui";

/*
 * One column of rows: the setting's name and explanation on the left, its
 * control on the right, a hairline between. Appearance comes first because it
 * is the one people open this screen for.
 */
export function Settings() {
  const t = useT();

  return (
    <div className="flex max-w-[60rem] flex-col">
      <AppearanceRows />
      <SettingRow label={t("ffmpeg.title")} hint={t("ffmpeg.hint")}>
        <FfmpegSetting />
      </SettingRow>
      <SettingRow label={t("speed.label")} hint={t("speed.hint")}>
        <SpeedControl />
      </SettingRow>
      <SettingRow label={t("queue.autoResume")} hint={t("queue.autoResume.hint")}>
        <AutoResumeControl />
      </SettingRow>
    </div>
  );
}

function AppearanceRows() {
  const t = useT();
  const { preference, setTheme } = useTheme();
  const { accent, setAccent } = useAccent();
  const { motion, setMotion } = useMotion();

  return (
    <>
      <SettingRow label={t("appearance.accent")}>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("appearance.accent")}>
          {ACCENTS.map((id) => {
            const on = accent === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setAccent(id)}
                className={
                  "flex h-8 items-center gap-2 rounded-md border px-2.5 text-body transition-[color,background-color,border-color,transform] duration-90 active:scale-[0.97] " +
                  (on ? "border-kick bg-raised text-body" : "border-line text-muted hover:border-faint hover:text-body")
                }
              >
                <span
                  className="grid size-4 place-items-center rounded-full"
                  style={{ background: ACCENT_SWATCH[id] }}
                >
                  {on ? <Icon name="check" className="size-3 text-[#0c110f]" /> : null}
                </span>
                {t(`appearance.accent.${id}`)}
              </button>
            );
          })}
        </div>
      </SettingRow>

        <ChoiceRow label={t("appearance.base")}>
          {(["dark", "light", "system"] as const).map((id) => (
            <Button
              key={id}
              kind={preference === id ? "primary" : "quiet"}
              size="small"
              aria-pressed={preference === id}
              onClick={() => setTheme(id)}
            >
              {t(`appearance.base.${id}`)}
            </Button>
          ))}
        </ChoiceRow>
        <ChoiceRow label={t("appearance.motion")}>
          {([false, true] as const).map((reduced) => (
            <Button
              key={String(reduced)}
              kind={motion === !reduced ? "primary" : "quiet"}
              size="small"
              aria-pressed={motion === !reduced}
              onClick={() => setMotion(!reduced)}
            >
              {t(reduced ? "appearance.motion.reduced" : "appearance.motion.standard")}
            </Button>
          ))}
        </ChoiceRow>
    </>
  );
}

function ChoiceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <SettingRow label={label}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
        {children}
      </div>
    </SettingRow>
  );
}

function FfmpegSetting() {
  const t = useT();
  const { status, progress, error, install } = useFfmpeg();

  if (progress) {
    // `total` is 0 only until the first progress event arrives. After that it
    // is the whole install rather than the archive in hand, and it keeps its
    // value through verifying and unpacking - on a platform that fetches two
    // archives the bar would otherwise go indeterminate and back twice, which
    // reads as the install restarting.
    const fraction = progress.total > 0 ? progress.received / progress.total : null;
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-body">{t(`ffmpeg.installing.${progress.stage}`)}</span>
          {fraction !== null ? (
            <span className="font-mono text-small text-muted">
              {bytes(progress.received)} / {bytes(progress.total)}
            </span>
          ) : null}
        </div>
        <ProgressBar value={fraction} />
        <p className="text-small text-muted">{t("ffmpeg.oneTime")}</p>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="flex items-center gap-2.5">
        <Spinner className="size-4 text-muted" />
        <span className="text-small text-muted">{t("ffmpeg.checking")}</span>
      </div>
    );
  }

  const missing = status.source === "missing";
  const size = bytes(status.downloadBytes);

  return (
    <div className="flex flex-col items-start gap-3">
      <Badge kind={missing ? "warn" : "ok"}>{t(`ffmpeg.${status.source}`)}</Badge>

      {status.version ? (
        <p className="truncate font-mono text-small text-muted" title={status.path ?? undefined}>
          {status.version}
        </p>
      ) : (
        <p className="text-small text-muted">{t("ffmpeg.blocked")}</p>
      )}

      <Button
        kind={missing ? "primary" : "quiet"}
        icon="download"
        onClick={() => void install()}
      >
        {missing ? t("ffmpeg.install", { size }) : t("ffmpeg.reinstall", { size })}
      </Button>

      {error ? <Note kind="error">{error}</Note> : null}

    </div>
  );
}
