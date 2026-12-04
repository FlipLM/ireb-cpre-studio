'use client';

import React from 'react';
import { AlertTriangle, Info, Lightbulb, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }

    if (match[2] && match[3]) {
      tokens.push(
        <a
          key={`${keyPrefix}-a-${idx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 underline decoration-indigo-300 hover:text-indigo-800 break-all"
        >
          {match[2]}
        </a>
      );
    } else if (match[4]) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200 text-zinc-900 font-mono text-[12px]"
        >
          {match[4]}
        </code>
      );
    } else if (match[5]) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-zinc-900">
          {match[5]}
        </strong>
      );
    } else if (match[6]) {
      tokens.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic text-zinc-700">
          {match[6]}
        </em>
      );
    }

    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

export function MarkdownStudyView({ markdown }: { markdown: string }) {
  if (!markdown.trim()) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-500 text-center">
        Nenhuma explicação escrita para este card ainda. Você pode adicionar conteúdo na aba{' '}
        <strong>Editar Card</strong>.
      </div>
    );
  }

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed === '---') {
      blocks.push(<hr key={`hr-${blockKey++}`} className="my-4 border-zinc-200" />);
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `h-${blockKey}`);
      if (level === 1) {
        blocks.push(
          <h2 key={`h-${blockKey++}`} className="text-lg font-bold text-zinc-900 mt-4 mb-2">
            {content}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={`h-${blockKey++}`}
            className="text-base font-bold text-indigo-950 border-b border-indigo-100 pb-1 mt-5 mb-2.5"
          >
            {content}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={`h-${blockKey++}`} className="text-sm font-semibold text-zinc-900 mt-3.5 mb-1.5">
            {content}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Markdown Table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:\-|]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(
          lines[i]
            .trim()
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim())
        );
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-3 overflow-x-auto rounded-xl border border-zinc-200 shadow-2xs"
        >
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-indigo-950 text-white">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInline(h, `th-${blockKey}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 border-t border-zinc-200 align-top text-zinc-700">
                      {renderInline(cell, `td-${blockKey}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Callout or Blockquote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const first = qLines[0] ?? '';
      const calloutMatch = first.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (calloutMatch) {
        const kind = calloutMatch[1].toUpperCase();
        const title = calloutMatch[2] || kind;
        const bodyLines = qLines.slice(1).filter((l) => l.trim().length > 0);
        const styles =
          kind === 'WARNING'
            ? 'border-amber-400 bg-amber-50/80 text-amber-950'
            : kind === 'CAUTION'
            ? 'border-rose-400 bg-rose-50/80 text-rose-950'
            : kind === 'TIP'
            ? 'border-emerald-400 bg-emerald-50/80 text-emerald-950'
            : kind === 'IMPORTANT'
            ? 'border-violet-400 bg-violet-50/80 text-violet-950'
            : 'border-indigo-400 bg-indigo-50/80 text-indigo-950';

        const Icon =
          kind === 'WARNING'
            ? AlertTriangle
            : kind === 'CAUTION'
            ? ShieldAlert
            : kind === 'TIP'
            ? Lightbulb
            : Info;

        blocks.push(
          <div
            key={`co-${blockKey++}`}
            className={cn('my-3 rounded-xl border-l-4 px-3.5 py-2.5 text-sm', styles)}
          >
            <div className="flex items-center gap-1.5 font-semibold mb-1">
              <Icon className="w-4 h-4 shrink-0" />
              <span>{title}</span>
            </div>
            <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
              {bodyLines.map((bl, bIdx) => (
                <p key={bIdx}>{renderInline(bl, `co-${blockKey}-${bIdx}`)}</p>
              ))}
            </div>
          </div>
        );
      } else {
        blocks.push(
          <blockquote
            key={`bq-${blockKey++}`}
            className="my-3 rounded-r-xl border-l-4 border-indigo-500 bg-indigo-50/60 px-3.5 py-2.5 text-sm text-zinc-800 space-y-1"
          >
            {qLines.map((ql, qIdx) => (
              <p key={qIdx}>{renderInline(ql, `bq-${blockKey}-${qIdx}`)}</p>
            ))}
          </blockquote>
        );
      }
      continue;
    }

    // Unordered List
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="my-2 list-disc pl-5 space-y-1.5 text-sm text-zinc-700">
          {items.map((it, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(it, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered List
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="my-2 list-decimal pl-5 space-y-1.5 text-sm text-zinc-700">
          {items.map((it, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(it, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const para: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const nxt = lines[i].trim();
      if (
        !nxt ||
        nxt === '---' ||
        /^#{1,4}\s+/.test(nxt) ||
        nxt.startsWith('>') ||
        nxt.startsWith('|') ||
        /^([-*]|\d+\.)\s+/.test(nxt)
      ) {
        break;
      }
      para.push(nxt);
      i += 1;
    }
    blocks.push(
      <p key={`p-${blockKey++}`} className="my-2 text-sm leading-relaxed text-zinc-700">
        {renderInline(para.join(' '), `p-${blockKey}`)}
      </p>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}
