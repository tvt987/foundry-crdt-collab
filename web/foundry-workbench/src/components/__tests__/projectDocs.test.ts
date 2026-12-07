import { describe, expect, it } from 'vitest';
import {
  PROJECT_DOCS_CATALOG,
  extractTocHeadings,
  parseInlineTokens,
  parseMarkdownBlocks,
  sanitizeDocUrl,
} from '../../docs/projectDocsCatalog';

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;
const FORBIDDEN_HTML_INJECTION =
  /<script\b|<iframe\b|<object\b|<embed\b|on(?:error|load|click)\s*=|javascript:/i;

describe('Wave 18 Standalone Project Documentation Dossier (4 Separate Markdown Files)', () => {
  it('loads all 4 standalone markdown docs non-empty with distinct content and ordered indices', () => {
    expect(PROJECT_DOCS_CATALOG).toHaveLength(4);

    const seenHashes = new Set<string>();
    PROJECT_DOCS_CATALOG.forEach((doc, idx) => {
      expect(doc.index).toBe(idx);
      expect(doc.markdown.trim().length).toBeGreaterThan(3000);
      expect(doc.filePath).toMatch(/^docs\/0[1-4]-[a-z-]+\.md$/);
      expect(seenHashes.has(doc.markdown)).toBe(false);
      seenHashes.add(doc.markdown);
    });
  });

  it('contains zero UI emojis, zero dingbats, and zero HTML injection payloads across all 4 docs and metadata', () => {
    for (const doc of PROJECT_DOCS_CATALOG) {
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.tabLabelVi)).toBe(false);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.tabLabelEn)).toBe(false);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.titleVi)).toBe(false);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.titleEn)).toBe(false);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.markdown)).toBe(false);
      expect(FORBIDDEN_HTML_INJECTION.test(doc.markdown)).toBe(false);
    }
  });

  it('grounds all 4 docs in real foundry-crdt-collab engines, horological automata, shaders, stack versions, and zero cartoon humans', () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS_CATALOG.map((d) => d.markdown);

    // Zero human-avatar remnants across all 4 standalone markdown docs
    const forbiddenHumanDocRe =
      /Architect Minh|Lead Elena|livingCollabActors|hai kỹ sư 3D|bàn kính nổi/i;
    for (const doc of PROJECT_DOCS_CATALOG) {
      expect(forbiddenHumanDocRe.test(doc.markdown), `Legacy human reference in ${doc.filePath}`).toBe(
        false,
      );
    }

    // 01 Project Overview
    expect(overview).toContain('YATA/RGA');
    expect(overview).toContain('LWW-Element-Set');
    expect(overview).toContain('Kleppmann');
    expect(overview).toContain('Replica-A');
    expect(overview).toContain('Replica-B');
    expect(overview).toContain('Air-Gap Isolation Gate');
    expect(overview).toContain('Vector-Clock Pendulum Arms');
    expect(overview).toContain('Identical SHA-256 Seal');
    expect(overview).toContain('ROI');

    // 02 User Guide
    expect(guide).toContain('LOOM HERO');
    expect(guide).toContain('CUTAWAY VAULT');
    expect(guide).toContain('01 Loom Weaving');
    expect(guide).toContain('02 Blast-Door Split');
    expect(guide).toContain('03 CRDT Merge');
    expect(guide).toContain('04 SHA-256 Lock');
    expect(guide).toContain('Ctrl');

    // 03 Tech Stack & Architecture
    expect(arch).toContain('18.3.1');
    expect(arch).toContain('0.172.0');
    expect(arch).toContain('.NET 10');
    expect(arch).toContain('horologicalLoomAutomata');
    expect(arch).toContain('clockworkGears');
    expect(arch).toContain('AirlockGateShockwaveGLSL');
    expect(arch).toContain('SectionCutawayGLSL');
    expect(arch).toContain('0 PointLights');
    expect(arch).toContain('SwiftShader');
    expect(arch).toContain('tvt:pause-bg-webgl');
    expect(arch).toContain('Content Security Policy');

    // 04 Engineering Skills Matrix
    expect(skills).toContain('Solution Architect');
    expect(skills).toContain('golden_vectors.json');
    expect(skills).toContain('InstancedMesh');
    expect(skills).toContain('Playwright');
  });

  it('parses every standalone markdown file into structured headings, tables, lists, and TOC entries', () => {
    for (const doc of PROJECT_DOCS_CATALOG) {
      const blocks = parseMarkdownBlocks(doc.markdown);
      expect(blocks.length).toBeGreaterThan(10);

      const h1Count = blocks.filter((b) => b.type === 'heading' && b.level === 1).length;
      const tableCount = blocks.filter((b) => b.type === 'table').length;
      const toc = extractTocHeadings(blocks);

      expect(h1Count).toBe(1);
      expect(tableCount).toBeGreaterThanOrEqual(1);
      expect(toc.length).toBeGreaterThanOrEqual(4);
      for (const item of toc) {
        expect(item.text).not.toContain('`');
        expect(item.text).not.toContain('**');
      }
    }
  });

  it('sanitizes markdown links strictly against script/data URI injection and parses inline tokens', () => {
    expect(sanitizeDocUrl('https://github.com/tvt987')).toEqual({
      href: 'https://github.com/tvt987',
      external: true,
    });
    expect(sanitizeDocUrl('#section-1')).toEqual({
      href: '#section-1',
      external: false,
    });
    expect(sanitizeDocUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeDocUrl('DATA:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeDocUrl('vbscript:msgbox(1)')).toBeNull();

    const tokens = parseInlineTokens('Use **CRDT** with `SHA-256` and [safe](https://example.com) or [bad](javascript:void(0))');
    expect(tokens.some((t) => t.type === 'strong' && t.value === 'CRDT')).toBe(true);
    expect(tokens.some((t) => t.type === 'code' && t.value === 'SHA-256')).toBe(true);
    expect(tokens.some((t) => t.type === 'link' && t.href === 'https://example.com')).toBe(true);
    expect(tokens.some((t) => t.type === 'link' && t.href.includes('javascript'))).toBe(false);
  });
});
