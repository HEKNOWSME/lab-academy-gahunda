'use client';

import type { AssistantEvent, Offer, Problem } from '@gahunda/contract';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { rateAnswer } from './actions';

interface Question {
  role: 'user';
  text: string;
}
interface Answer {
  role: 'assistant';
  text: string;
  offers: { offer: Offer; href: string }[];
  /** Undefined while it is being written. */
  end?: 'model' | 'rules' | 'stopped' | 'failed';
  problem?: string;
  id?: string | null;
}
type Message = Question | Answer;

const when = ({ day, time }: Offer) => `${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${day}T00:00:00Z`))}, ${time}`;

/** What goes along with the next question. A failed answer says nothing, and the buttons are part of what was said. */
const said = (m: Message) => (m.role === 'user' ? m.text : [m.text.trim(), ...(m.offers.length ? [`(Buttons shown: ${m.offers.map(({ offer }) => `${offer.service.name} ${offer.day} ${offer.time}`).join(', ')})`] : [])].join('\n').trim()).slice(0, 2_000);

/** Reads the answer line by line. A chunk of the network can end in the middle of a line, or of a letter. */
async function* linesOf(body: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<string> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split('\n');
    rest = lines.pop() ?? '';
    yield* lines;
  }
  if (rest) yield rest;
}

export function Receptionist({ business, examples }: { business: string; examples: { lang: string; text: string }[] }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const running = useRef<AbortController>(null);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const last = messages.at(-1);
  const busy = last?.role === 'assistant' && !last.end;

  const change = (update: (a: Answer) => Answer) => setMessages((all) => all.map((m, i) => (i === all.length - 1 && m.role === 'assistant' ? update(m) : m)));

  async function ask(text: string) {
    const question: Question = { role: 'user', text: text.trim() };
    if (!question.text || busy) return;
    setMessages((all) => [...all, question, { role: 'assistant', text: '', offers: [] }]);
    setDraft('');
    const stop = new AbortController();
    running.current = stop;
    try {
      // Only somebody who asks downloads the part that checks the answers.
      const { AssistantEventSchema, MAX_MESSAGES, offerPath, ProblemSchema } = await import('@gahunda/contract');
      const history = [...messages, question].map((m) => ({ role: m.role, text: said(m) })).filter((m) => m.text);
      const res = await fetch(`/${business}/assistant`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-MAX_MESSAGES) }),
        signal: stop.signal,
      });
      if (!res.ok || !res.body) {
        const problem: Problem | undefined = ProblemSchema.safeParse(await res.json().catch(() => null)).data;
        change((a) => ({ ...a, end: 'failed', problem: problem?.errors?.[0]?.message ?? (problem ? `${problem.title}. ${problem.detail ?? ''}` : 'Please try again in a minute.') }));
        return;
      }
      for await (const line of linesOf(res.body)) {
        const event: AssistantEvent = AssistantEventSchema.parse(JSON.parse(line));
        change((a) => {
          if (event.type === 'text') return { ...a, text: a.text + event.text };
          if (event.type === 'offer') return { ...a, offers: [...a.offers, { offer: event.offer, href: offerPath(business, event.offer) }] };
          return event.type === 'done' ? { ...a, end: event.by, id: event.answerId } : { ...a, end: 'failed', problem: event.message };
        });
      }
      // A line that breaks off without saying that it is done is not an answer.
      change((a) => (a.end ? a : { ...a, end: 'failed', problem: 'The answer stopped halfway. Please ask again.' }));
    } catch {
      change((a) => (stop.signal.aborted ? { ...a, end: 'stopped' } : { ...a, end: 'failed', problem: 'We cannot reach the receptionist. Check your connection and ask again.' }));
    }
    form.current?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <details className="group rounded-2xl border border-line bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="grid">
          <span className="font-semibold">Ask the receptionist</span>
          <span className="text-sm text-quiet">English, Français, Ikinyarwanda</span>
        </span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0 fill-none stroke-current stroke-2 text-quiet transition-transform group-open:rotate-180 motion-reduce:transition-none">
          <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="grid gap-4 border-t border-line p-4">
        <p className="text-sm text-quiet">
          This is a computer, and your question may go to an AI service (Google or Groq). It finds a free time, and you book it yourself. Leave out names, phone numbers and health details. In an emergency call{' '}
          <a href="tel:912" className="-my-3 inline-block py-3 font-semibold text-alert underline">
            912
          </a>
          .
        </p>
        {messages.length > 0 && (
          <ol role="log" aria-label="Conversation" aria-busy={busy} className="grid gap-3">
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <li key={i} className="max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-brand px-4 py-2 wrap-anywhere text-on-brand">
                  <span className="sr-only">You: </span>
                  {m.text}
                </li>
              ) : (
                <li key={i} className="grid max-w-full justify-items-start gap-2 justify-self-start">
                  <span className="sr-only">Receptionist: </span>
                  {m.text ? <p className="max-w-prose rounded-2xl rounded-bl-sm border border-line bg-page px-4 py-2 wrap-anywhere whitespace-pre-line">{m.text}</p> : !m.end && <p className="text-quiet">Looking…</p>}
                  {m.offers.length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {m.offers.map(({ offer, href }) => (
                        <li key={href}>
                          {/* The API builds the same address for other people's agents, so it is a plain string to the typed router. */}
                          <Link href={href as '/'} className="inline-grid min-h-12 content-center rounded-xl border border-brand px-4 py-1 font-medium text-brand hover:bg-brand hover:text-on-brand">
                            <span className="tabular-nums">{when(offer)}</span>
                            <span className="text-xs">{offer.service.name}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.problem && <p className="rounded-xl border border-alert px-4 py-2 text-alert">{m.problem}</p>}
                  {m.end === 'stopped' && <p className="text-sm text-quiet">Stopped.</p>}
                  {(m.end === 'model' || m.end === 'rules') && <p className="text-xs text-quiet">{m.end === 'model' ? 'Written by AI, which can be wrong. The times on the buttons are checked.' : 'Answered without AI.'}</p>}
                  {i === messages.length - 1 && m.id && <Rating key={m.id} business={business} answer={m.id} question={messages[i - 1]?.text ?? ''} />}
                </li>
              ),
            )}
          </ol>
        )}
        {!messages.length && (
          <ul aria-label="Examples" className="flex flex-wrap gap-2">
            {examples.map((e) => (
              <li key={e.text}>
                <button type="button" lang={e.lang} onClick={() => ask(e.text)} className="min-h-12 rounded-xl border border-line px-4 text-left text-sm hover:border-brand">
                  {e.text}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          ref={form}
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
          className="grid gap-1"
        >
          <label htmlFor={id} className="text-sm font-medium">
            Your question
          </label>
          <div className="flex gap-2">
            <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} autoComplete="off" enterKeyHint="send" className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-page px-3 text-base" />
            {busy ? (
              <button key="stop" type="button" onClick={() => running.current?.abort()} className="min-h-12 rounded-xl border border-line px-5 font-semibold hover:border-brand">
                Stop
              </button>
            ) : (
              <button key="send" type="submit" disabled={!draft.trim()} className="min-h-12 rounded-xl bg-brand px-5 font-semibold text-on-brand disabled:opacity-60">
                Ask
              </button>
            )}
          </div>
        </form>
      </div>
    </details>
  );
}

function Rating({ business, answer, question }: { business: string; answer: string; question: string }) {
  const [thanks, setThanks] = useState(false);
  const rate = (helpful: boolean) => {
    setThanks(true);
    void rateAnswer(business, answer, helpful ? { helpful } : { helpful, question }).catch(() => undefined);
  };
  if (thanks) return <p className="text-sm text-quiet">Thank you.</p>;
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => rate(true)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:border-brand">
          This helped
        </button>
        <button type="button" onClick={() => rate(false)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:border-brand">
          This did not help
        </button>
      </div>
      <p className="text-xs text-quiet">If it did not help, we keep your question for 90 days to do better, without phone numbers and emails.</p>
    </div>
  );
}
