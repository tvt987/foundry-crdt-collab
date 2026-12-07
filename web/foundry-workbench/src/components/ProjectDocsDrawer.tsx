import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Locale } from '../i18n/translations';
import type { StudioLightingTheme } from '../graphics/proceduralPmrem';
import {
  MarkdownBlock,
  PROJECT_DOCS_CATALOG,
  extractTocHeadings,
  parseInlineTokens,
  parseMarkdownBlocks,
} from '../docs/projectDocsCatalog';

export interface ProjectDocsDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly locale: Locale;
  readonly lightingTheme: StudioLightingTheme;
  readonly initialTab?: 0 | 1 | 2 | 3;
}

function renderInlineNodes(text: string, keyPrefix: string, depth = 0): React.ReactNode[] {
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (tok.type) {
      case 'code':
        return (
          <code key={key} className="docs-inline-code">
            {tok.value}
          </code>
        );
      case 'strong':
        return (
          <strong key={key}>
            {depth < 1 && tok.value.includes('`')
              ? renderInlineNodes(tok.value, `${key}-s`, depth + 1)
              : tok.value}
          </strong>
        );
      case 'em':
        return (
          <em key={key}>
            {depth < 1 && tok.value.includes('`')
              ? renderInlineNodes(tok.value, `${key}-e`, depth + 1)
              : tok.value}
          </em>
        );
      case 'link':
        return (
          <a
            key={key}
            className="docs-inline-link"
            href={tok.href}
            target={tok.external ? '_blank' : undefined}
            rel={tok.external ? 'noopener noreferrer' : undefined}
          >
            {tok.label}
          </a>
        );
      case 'text':
      default:
        return <React.Fragment key={key}>{tok.value}</React.Fragment>;
    }
  });
}

function renderMarkdownBlock(block: MarkdownBlock, idx: number): React.ReactNode {
  const key = `blk-${idx}`;
  switch (block.type) {
    case 'heading': {
      const children = renderInlineNodes(block.text, `${key}-h`);
      if (block.level === 1) {
        return (
          <h1 key={key} id={block.id} className="docs-md-h1">
            {children}
          </h1>
        );
      }
      if (block.level === 2) {
        return (
          <h2 key={key} id={block.id} className="docs-md-h2">
            {children}
          </h2>
        );
      }
      if (block.level === 3) {
        return (
          <h3 key={key} id={block.id} className="docs-md-h3">
            {children}
          </h3>
        );
      }
      return (
        <h4 key={key} id={block.id} className="docs-md-h4">
          {children}
        </h4>
      );
    }
    case 'paragraph':
      return (
        <p key={key} className="docs-md-p">
          {renderInlineNodes(block.text, `${key}-p`)}
        </p>
      );
    case 'blockquote':
      return (
        <blockquote key={key} className="docs-md-quote">
          {block.lines.map((line, lIdx) => (
            <p key={`${key}-q-${lIdx}`} className="docs-md-quote-line">
              {renderInlineNodes(line, `${key}-ql-${lIdx}`)}
            </p>
          ))}
        </blockquote>
      );
    case 'code':
      return (
        <div key={key} className="docs-md-code-wrap">
          <div className="docs-md-code-lang">{block.language.toUpperCase()}</div>
          <pre className="docs-md-pre">
            <code>{block.content}</code>
          </pre>
        </div>
      );
    case 'list':
      return block.ordered ? (
        <ol key={key} className="docs-md-list docs-md-ol">
          {block.items.map((item, iIdx) => (
            <li key={`${key}-li-${iIdx}`}>{renderInlineNodes(item, `${key}-oli-${iIdx}`)}</li>
          ))}
        </ol>
      ) : (
        <ul key={key} className="docs-md-list docs-md-ul">
          {block.items.map((item, iIdx) => (
            <li key={`${key}-li-${iIdx}`}>{renderInlineNodes(item, `${key}-uli-${iIdx}`)}</li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <div key={key} className="docs-table-wrap">
          <table className="docs-md-table">
            <thead>
              <tr>
                {block.headers.map((head, hIdx) => (
                  <th key={`${key}-th-${hIdx}`}>{renderInlineNodes(head, `${key}-thc-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={`${key}-tr-${rIdx}`}>
                  {block.headers.map((_, cIdx) => (
                    <td key={`${key}-td-${rIdx}-${cIdx}`}>
                      {renderInlineNodes(row[cIdx] ?? '', `${key}-tdc-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'hr':
      return <hr key={key} className="docs-md-hr" />;
    default:
      return null;
  }
}

export const ProjectDocsDrawer: React.FC<ProjectDocsDrawerProps> = ({
  isOpen,
  onClose,
  locale,
  lightingTheme,
  initialTab = 0,
}) => {
  const [activeTab, setActiveTab] = useState<number>(initialTab);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);

  // Dispatch WebGL background pause so background 3D uses 0% GPU while reading
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: isOpen } }),
    );
    return () => {
      if (isOpen) {
        window.dispatchEvent(
          new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
        );
      }
    };
  }, [isOpen]);

  // Escape key close + body scroll lock while open
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || typeof document === 'undefined') return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, onClose]);

  const activeDoc = PROJECT_DOCS_CATALOG[activeTab] ?? PROJECT_DOCS_CATALOG[0];

  const blocks = useMemo(() => parseMarkdownBlocks(activeDoc.markdown), [activeDoc.markdown]);
  const tocHeadings = useMemo(() => extractTocHeadings(blocks), [blocks]);

  const handleSelectTab = (idx: number) => {
    setActiveTab(idx);
    setCopyState('idle');
    if (scrollPaneRef.current) {
      scrollPaneRef.current.scrollTop = 0;
    }
  };

  const handleJumpToSection = (headingId: string) => {
    const container = scrollPaneRef.current;
    if (!container || typeof document === 'undefined') return;
    const target = container.querySelector<HTMLElement>(`#${headingId}`);
    if (target) {
      const containerTop = container.getBoundingClientRect().top;
      const targetTop = target.getBoundingClientRect().top;
      const nextTop = container.scrollTop + (targetTop - containerTop) - 16;
      container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
    }
  };

  const handleCopyMarkdown = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      setCopyState('error');
      return;
    }
    try {
      await navigator.clipboard.writeText(activeDoc.markdown);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2200);
    } catch {
      setCopyState('error');
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const themeClass = lightingTheme === 'obsidian' ? 'theme-obsidian' : 'theme-daylight';

  const modalNode = (
    <div
      className={`project-docs-backdrop ${themeClass}`}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="project-docs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-docs-modal-title"
        data-testid="project-docs-drawer"
      >
        <header className="docs-modal-header">
          <div className="docs-modal-brand">
            <span className="brand-mark" aria-hidden="true" />
            <div>
              <h2 id="project-docs-modal-title" className="docs-modal-title">
                {locale === 'VI'
                  ? 'HỒ SƠ KỸ THUẬT // FOUNDRY CRDT COLLAB'
                  : 'ENGINEERING DOSSIER // FOUNDRY CRDT COLLAB'}
              </h2>
              <div className="docs-modal-filepath">
                {activeDoc.filePath} · {locale === 'VI' ? 'WebGL nền đang tạm nghỉ 0% GPU' : 'Background WebGL paused (0% GPU)'}
              </div>
            </div>
          </div>

          <div className="docs-modal-actions">
            <button
              type="button"
              className={`btn btn-sm ${copyState === 'copied' ? 'btn-forest' : ''}`}
              onClick={handleCopyMarkdown}
            >
              {copyState === 'copied'
                ? locale === 'VI'
                  ? 'ĐÃ SAO CHÉP MD'
                  : 'COPIED MD'
                : copyState === 'error'
                  ? locale === 'VI'
                    ? 'LỖI CLIPBOARD'
                    : 'CLIPBOARD BLOCKED'
                  : locale === 'VI'
                    ? 'SAO CHÉP MARKDOWN'
                    : 'COPY MARKDOWN'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-indigo"
              onClick={onClose}
              aria-label={locale === 'VI' ? 'Đóng tài liệu dự án' : 'Close project documentation'}
            >
              {locale === 'VI' ? 'ĐÓNG (ESC)' : 'CLOSE (ESC)'}
            </button>
          </div>
        </header>

        <nav
          className="docs-tab-strip"
          role="tablist"
          aria-label={locale === 'VI' ? 'Danh mục 4 tài liệu dự án' : '4 Project Documentation Sections'}
        >
          {PROJECT_DOCS_CATALOG.map((doc) => {
            const isSelected = activeTab === doc.index;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`project-docs-tab-${doc.index}`}
                className={`docs-tab-btn ${isSelected ? 'active' : ''}`}
                onClick={() => handleSelectTab(doc.index)}
              >
                <span className="docs-tab-code">{doc.tabCode}</span>
                <span className="docs-tab-labels">
                  <span className="docs-tab-primary">{doc.tabLabelVi}</span>
                  <span className="docs-tab-secondary">{doc.tabLabelEn}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="docs-modal-body">
          <aside
            className="docs-toc-rail"
            aria-label={locale === 'VI' ? 'Mục lục chuyển nhanh' : 'Quick Section Jump'}
          >
            <div className="docs-toc-head">
              {locale === 'VI' ? 'CHUYỂN NHANH MỤC' : 'QUICK SECTION JUMP'}
            </div>
            <div className="docs-toc-list">
              {tocHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`docs-toc-item ${h.level === 3 ? 'sub' : ''}`}
                  onClick={() => handleJumpToSection(h.id)}
                >
                  {h.text}
                </button>
              ))}
            </div>
          </aside>

          <article
            ref={scrollPaneRef}
            className="docs-reader-content"
            tabIndex={0}
            aria-label={locale === 'VI' ? activeDoc.titleVi : activeDoc.titleEn}
          >
            <div className="docs-article-inner">
              {blocks.map((block, idx) => renderMarkdownBlock(block, idx))}
            </div>
          </article>
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
};
