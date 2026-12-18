import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useLocale, useT } from "../i18n";
import type { Vod } from "../lib/api";
import { channelVods, resolveVod } from "../lib/kickApi";
import { cleanError } from "../lib/errors";
import { compactCount, shortDate, timecode } from "../lib/format";
import { useSelection } from "../lib/Selection";
import {
  Badge,
  Button,
  Columns,
  EmptyState,
  Input,
  Note,
  Skeleton,
} from "../lib/ui";
import type { IconName } from "../lib/ui";

/*
 * Two ways in, on purpose. The channel box covers the normal case and removes
 * the DevTools step the old script needed; the link box covers the case the
 * channel box cannot, because Kick's videos endpoint is not paginated and only
 * returns the most recent broadcasts.
 */

/*
 * How often a listed channel is asked again.
 *
 * Kick publishes a broadcast as a VOD a little after the stream ends, so a list
 * fetched while someone was still live goes stale the moment they stop. Waiting
 * for that used to mean clearing the box and searching again to find out
 * whether it had landed yet. A minute is well inside the delay Kick itself
 * takes, and the request is one small JSON document.
 */
const REFRESH_MS = 60_000;
export function Library() {
  const t = useT();
  const { locale } = useLocale();
  const { vod: selected, select } = useSelection();

  const [channel, setChannel] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<null | "channel" | "link">(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<{ channel: string; vods: Vod[] } | null>(null);
  // The slug the list on screen came from, so a refresh re-asks the same
  // question. A pasted link has nothing to re-ask, so it clears this.
  const [watching, setWatching] = useState<string | null>(null);

  async function listChannel(e: FormEvent) {
    e.preventDefault();
    if (!channel.trim() || busy) return;
    setBusy("channel");
    setError(null);
    try {
      const vods = await channelVods(channel);
      setResults({ channel: vods[0]?.channel || channel.trim(), vods });
      setWatching(channel.trim());
    } catch (err) {
      setError(cleanError(err));
      setResults(null);
      setWatching(null);
    } finally {
      setBusy(null);
    }
  }

  /*
   * Keep the listed channel current on its own.
   *
   * The list is replaced only when the answer actually differs, so a refresh
   * that finds nothing new causes no re-render and cannot disturb a selection
   * or the scroll position. A failed refresh is swallowed: it is a background
   * courtesy, and putting an error on screen over a list the user is reading -
   * for a request they did not make - would be worse than being a minute out
   * of date.
   */
  const refresh = useCallback(async () => {
    if (!watching || document.hidden) return;
    try {
      const vods = await channelVods(watching);
      setResults((current) => {
        if (!current) return current;
        const unchanged =
          current.vods.length === vods.length &&
          current.vods.every((v, i) => v.uuid === vods[i].uuid);
        return unchanged ? current : { channel: vods[0]?.channel || current.channel, vods };
      });
    } catch {
      /* stale for another minute is better than an error nobody asked for */
    }
  }, [watching]);

  useEffect(() => {
    if (!watching) return;
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    // Coming back to the window is the moment someone is most likely to be
    // checking whether the broadcast has landed, so it is worth an extra ask.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [watching, refresh]);

  async function openLink(e: FormEvent) {
    e.preventDefault();
    if (!link.trim() || busy) return;
    setBusy("link");
    setError(null);
    try {
      const one = await resolveVod(link);
      setResults({ channel: one.channel, vods: [one] });
      setWatching(null);
      select(one);
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/*
        Both entry points get the identical three-row shape - label, control
        row, hint - so their baselines line up whatever the copy length or the
        interface scale. Anything that gives one form a row the other lacks
        pulls the two out of alignment.
      */}
      <div className="grid grid-cols-12 items-start gap-x-8 gap-y-6">
        <SearchRow
          label={t("library.channel.label")}
          hint={t("library.channel.hint")}
          value={channel}
          onValue={setChannel}
          placeholder={t("library.channel.placeholder")}
          onSubmit={listChannel}
          submitLabel={busy === "channel" ? t("common.loading") : t("library.channel.submit")}
          submitKind={results ? "quiet" : "primary"}
          submitIcon="search"
          busy={busy !== null}
          loading={busy === "channel"}
          span="col-span-7"
          autoFocus
        />
        <SearchRow
          label={t("library.link.label")}
          hint={t("library.link.hint")}
          value={link}
          onValue={setLink}
          placeholder={t("library.link.placeholder")}
          onSubmit={openLink}
          submitLabel={busy === "link" ? t("common.loading") : t("library.link.submit")}
          submitKind="quiet"
          submitIcon="download"
          busy={busy !== null}
          loading={busy === "link"}
          span="col-span-5"
        />
      </div>

      {error ? <Note kind="error">{error}</Note> : null}

      {busy === "channel" ? (
        <Columns>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="aspect-video w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          ))}
        </Columns>
      ) : null}

      {!busy && !results ? <EmptyState icon="search">{t("empty.library")}</EmptyState> : null}

      {!busy && results ? (
        <div className="flex flex-col gap-4">
          <p className="label">
            {t("library.results", { count: results.vods.length, channel: results.channel })}
          </p>
          <Columns>
            {results.vods.map((v, i) => (
              <VodCard
                key={v.uuid}
                index={i}
                vod={v}
                locale={locale}
                active={selected?.uuid === v.uuid}
                onSelect={() => select(v)}
                selectLabel={t("library.select")}
                selectedLabel={t("library.selected")}
                viewsLabel={t("library.views", { count: compactCount(v.views, locale) })}
              />
            ))}
          </Columns>
        </div>
      ) : null}
    </div>
  );
}

function VodCard({
  vod,
  index,
  locale,
  active,
  onSelect,
  selectLabel,
  selectedLabel,
  viewsLabel,
}: {
  vod: Vod;
  index: number;
  locale: string;
  active: boolean;
  onSelect: () => void;
  selectLabel: string;
  selectedLabel: string;
  viewsLabel: string;
}) {
  return (
    <div
      style={{ "--i": index } as CSSProperties}
    >
      <div className="stagger group flex flex-col gap-3">
        <div
          className={
            "relative aspect-video overflow-hidden rounded-md bg-raised outline-offset-0 transition-[outline-color] duration-90 " +
            (active ? "outline-1 outline-kick/60" : "outline-1 outline-line group-hover:outline-faint")
          }
        >
          {vod.thumbnail ? (
            <img
              src={vod.thumbnail}
              alt=""
              loading="lazy"
              className="size-full object-cover"
              // A pruned VOD keeps its record but loses its thumbnail; an
              // alt-text placeholder box looks broken, an empty frame does not.
              onError={(e) => {
                e.currentTarget.style.visibility = "hidden";
              }}
            />
          ) : null}
          <span className="absolute right-2 bottom-2 rounded-sm bg-ink/85 px-1.5 py-px font-mono text-mini text-body">
            {timecode(vod.durationMs / 1000)}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-1">
          <h3 className="line-clamp-2 text-body font-medium text-body" title={vod.title}>
            {vod.title}
          </h3>
          <div className="flex items-center gap-2 font-mono text-mini text-faint">
            <span>{shortDate(vod.startedAt, locale)}</span>
            <span aria-hidden="true">·</span>
            <span>{viewsLabel}</span>
          </div>
        </div>
        <div className="-mt-1 flex h-8 items-center justify-between gap-2">
          {active ? <Badge kind="ok">{selectedLabel}</Badge> : <span />}
          <Button kind={active ? "ghost" : "quiet"} size="small" onClick={onSelect}>
            {selectLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/*
 * One entry point: a label, an input paired with its submit button, and a hint.
 * Both forms on this screen render through it, which is what keeps them
 * symmetric - the shape cannot drift between them because there is only one.
 */
function SearchRow({
  label,
  hint,
  value,
  onValue,
  placeholder,
  onSubmit,
  submitLabel,
  submitKind,
  submitIcon,
  busy,
  loading,
  span,
  autoFocus,
}: {
  label: string;
  hint: string;
  value: string;
  onValue: (v: string) => void;
  placeholder: string;
  onSubmit: (e: FormEvent) => void;
  submitLabel: string;
  submitKind: "primary" | "quiet";
  submitIcon: IconName;
  busy: boolean;
  loading?: boolean;
  span: string;
  autoFocus?: boolean;
}) {
  const id = "field-" + label.replace(/W+/g, "-").toLowerCase();
  return (
    <form onSubmit={onSubmit} className={span + " flex flex-col gap-2"}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onValue(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          autoFocus={autoFocus}
          className="min-w-0 flex-1"
        />
        <Button type="submit" kind={submitKind} icon={submitIcon} loading={loading} disabled={!value.trim() || busy}>
          {submitLabel}
        </Button>
      </div>
      <span className="text-small text-faint">{hint}</span>
    </form>
  );
}
