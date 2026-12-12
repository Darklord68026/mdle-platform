import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Vote, Pin, Trash2, Plus, CheckCircle2, Lock } from 'lucide-react';
import { apiFetch } from '../api';
import type { AnnouncementItem, PollItem, UserProfile } from '../types';

interface CommunityPanelProps {
  token: string;
  user: UserProfile;
}

const TAGS = ['Info', 'Tournoi', 'Événement', 'Urgent'];

function formatDate(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}

export function CommunityPanel({ token, user }: CommunityPanelProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [showNewAnn, setShowNewAnn] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annTag, setAnnTag] = useState('Info');
  const [annPinned, setAnnPinned] = useState(false);

  const [showNewPoll, setShowNewPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState(
    'EA Sports FC\nMario Kart 8\nSuper Smash Bros',
  );

  const isBureau = user.role === 'staff' || user.role === 'admin';
  const canVote = user.is_adherent || isBureau;

  const loadAll = useCallback(() => {
    apiFetch<AnnouncementItem[]>('/community/announcements', {}, token)
      .then(setAnnouncements)
      .catch(() => {});
    apiFetch<PollItem[]>('/community/polls', {}, token)
      .then(setPolls)
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setError(null);
    try {
      await apiFetch(
        '/community/announcements',
        {
          method: 'POST',
          body: JSON.stringify({
            title: annTitle.trim(),
            body: annBody.trim(),
            tag: annTag,
            is_pinned: annPinned,
          }),
        },
        token,
      );
      setAnnTitle('');
      setAnnBody('');
      setAnnPinned(false);
      setShowNewAnn(false);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur publication annonce');
    }
  }

  async function handleTogglePin(id: string) {
    await apiFetch(
      '/community/announcements/pin',
      {
        method: 'POST',
        body: JSON.stringify({ announcement_id: id }),
      },
      token,
    ).catch(() => {});
    loadAll();
  }

  async function handleDeleteAnnouncement(id: string) {
    await apiFetch(
      '/community/announcements/delete',
      {
        method: 'POST',
        body: JSON.stringify({ announcement_id: id }),
      },
      token,
    ).catch(() => {});
    loadAll();
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    const options = pollOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQuestion.trim() || options.length < 2) {
      setError('Saisissez une question et au moins 2 choix (un par ligne).');
      return;
    }
    setError(null);
    try {
      await apiFetch(
        '/community/polls',
        {
          method: 'POST',
          body: JSON.stringify({
            question: pollQuestion.trim(),
            options,
          }),
        },
        token,
      );
      setPollQuestion('');
      setShowNewPoll(false);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création sondage');
    }
  }

  async function handleVote(pollId: string, optionId: string) {
    setError(null);
    try {
      await apiFetch(
        '/community/polls/vote',
        {
          method: 'POST',
          body: JSON.stringify({ poll_id: pollId, option_id: optionId }),
        },
        token,
      );
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer votre vote');
    }
  }

  async function handleTogglePoll(pollId: string) {
    await apiFetch(
      '/community/polls/toggle',
      {
        method: 'POST',
        body: JSON.stringify({ poll_id: pollId }),
      },
      token,
    ).catch(() => {});
    loadAll();
  }

  async function handleDeletePoll(pollId: string) {
    await apiFetch(
      '/community/polls/delete',
      {
        method: 'POST',
        body: JSON.stringify({ poll_id: pollId }),
      },
      token,
    ).catch(() => {});
    loadAll();
  }

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Vote className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Sondages des Adhérents</h2>
              <p className="text-xs text-slate-500">
                Choix des jeux et animations de la MDLE
              </p>
            </div>
          </div>

          {isBureau && (
            <button
              type="button"
              onClick={() => setShowNewPoll((p) => !p)}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> Nouveau sondage
            </button>
          )}
        </div>

        {isBureau && showNewPoll && (
          <form
            onSubmit={handleCreatePoll}
            className="mb-4 space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs"
          >
            <input
              type="text"
              required
              placeholder="Question du sondage (ex: Quel jeu acheter pour le foyer ?)"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <textarea
              rows={3}
              placeholder="Un choix par ligne (2 à 6 choix)"
              value={pollOptionsText}
              onChange={(e) => setPollOptionsText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Publier le sondage
            </button>
          </form>
        )}

        {polls.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            Aucun sondage actif pour le moment.
          </p>
        ) : (
          <div className="space-y-4">
            {polls.map((poll) => (
              <div
                key={poll.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs"
              >
                <div className="mb-2.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{poll.question}</p>
                    <p className="text-[11px] text-slate-500">
                      {poll.total_votes} {poll.total_votes > 1 ? 'votes' : 'vote'} •{' '}
                      {poll.is_open ? 'Ouvert' : 'Clôturé'}
                    </p>
                  </div>
                  {isBureau && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleTogglePoll(poll.id)}
                        className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-100"
                      >
                        {poll.is_open ? 'Clôturer' : 'Rouvrir'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePoll(poll.id)}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const pct =
                      poll.total_votes > 0 ? Math.round((opt.votes / poll.total_votes) * 100) : 0;
                    const isSelected = poll.my_option_id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!poll.is_open || !canVote}
                        onClick={() => handleVote(poll.id, opt.id)}
                        className={`relative w-full overflow-hidden rounded-xl border p-2.5 text-left transition ${
                          isSelected
                            ? 'border-indigo-600 bg-white ring-1 ring-indigo-600'
                            : 'border-slate-200 bg-white hover:border-indigo-300 disabled:cursor-default'
                        }`}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 transition-all ${
                            isSelected ? 'bg-indigo-100/80' : 'bg-slate-100'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative flex items-center justify-between gap-2 font-semibold">
                          <span className="flex items-center gap-1.5 text-slate-800">
                            {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" />}
                            {opt.label}
                          </span>
                          <span className="text-slate-600">
                            {pct}% ({opt.votes})
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!canVote && poll.is_open && (
                  <p className="mt-2 flex items-center gap-1 text-[11px] text-amber-700">
                    <Lock className="h-3 w-3" /> Cotisation à jour requise pour voter.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Megaphone className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Actualités & Tournois</h2>
              <p className="text-xs text-slate-500">Annonces officielles du bureau MDLE</p>
            </div>
          </div>

          {isBureau && (
            <button
              type="button"
              onClick={() => setShowNewAnn((p) => !p)}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Publier une actu
            </button>
          )}
        </div>

        {isBureau && showNewAnn && (
          <form
            onSubmit={handleCreateAnnouncement}
            className="mb-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
          >
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                placeholder="Titre de l'annonce"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2"
              />
              <select
                value={annTag}
                onChange={(e) => setAnnTag(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              required
              placeholder="Contenu du message..."
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="accent-indigo-600"
                />
                Épingler en haut du fil
              </label>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-bold text-white hover:bg-indigo-700"
              >
                Publier
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {announcements.map((ann) => (
            <article
              key={ann.id}
              className={`rounded-xl border p-4 text-xs ${
                ann.is_pinned
                  ? 'border-indigo-200 bg-indigo-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="mb-1.5 flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      ann.tag === 'Urgent'
                        ? 'bg-rose-100 text-rose-800'
                        : ann.tag === 'Tournoi'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {ann.tag}
                  </span>
                  {ann.is_pinned && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700">
                      <Pin className="h-3 w-3" /> Épinglé
                    </span>
                  )}
                  <h3 className="text-sm font-bold text-slate-900">{ann.title}</h3>
                </div>

                {isBureau && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(ann.id)}
                      title="Épingler / Désépingler"
                      className="rounded p-1 text-slate-500 hover:bg-slate-100"
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      title="Supprimer"
                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <p className="whitespace-pre-line text-slate-700">{ann.body}</p>
              <p className="mt-2 text-[11px] text-slate-400">
                Publié par {ann.author_name} • {formatDate(ann.created_at)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}