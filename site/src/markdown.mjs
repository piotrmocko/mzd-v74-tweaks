import { icon, stripEmojis, detectIconFromText } from './icons.mjs';

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function slugifyHeading(text) {
  return stripEmojis(String(text))
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// The id GitHub gives a heading: its text in lower case with everything but letters, combining marks,
// digits, "_", "-" and spaces dropped, then every space as "-". An emoji goes but the space after it
// stays, hence "-settings"; the variation selector of an emoji such as "⚙️" is a mark, so it stays too.
// Of a link or an image only the label counts. Backticks and "*" need no rule, they are dropped like
// any punctuation. Emphasis written as _text_ is not handled, the wiki has no such heading.
export function githubHeadingId(text) {
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{Nd}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-');
}

// The first heading with an id keeps it; the next ones get "-1", "-2", as on GitHub.
function numberedId(counts, id) {
  const count = counts.get(id) || 0;
  counts.set(id, count + 1);
  return count === 0 ? id : `${id}-${count}`;
}

const ALERT_META = {
  NOTE: { cls: 'alert-note', label: 'Note', ic: 'info' },
  TIP: { cls: 'alert-tip', label: 'Tip', ic: 'check-circle' },
  IMPORTANT: { cls: 'alert-important', label: 'Important', ic: 'info' },
  WARNING: { cls: 'alert-warning', label: 'Warning', ic: 'alert-triangle' },
  CAUTION: { cls: 'alert-caution', label: 'Caution', ic: 'alert-triangle' }
};

// Section links in wiki/*.md carry the id GitHub gives the heading, so they work on the GitHub wiki.
// The site's headings have shorter ids: swap one for the other. A fragment that matches no heading
// of the page is kept as written and listed in ctx.unknownFragments.
function siteFragment(pageSlug, fragment, ctx) {
  if (!fragment) return '';
  const anchors = ctx.anchors && ctx.anchors.get(pageSlug);
  if (!anchors) return `#${fragment}`;
  let githubId = fragment;
  try {
    githubId = decodeURIComponent(fragment);
  } catch (_) {
    // Not percent-encoded: compare it as written
  }
  if (anchors.has(githubId)) return `#${anchors.get(githubId)}`;
  // renderInline has already stripped a variation selector typed in the link, so match without it too
  for (const [id, siteId] of anchors) {
    if (id.replace(/\uFE0F/g, '') === githubId) return `#${siteId}`;
  }
  if (ctx.unknownFragments) ctx.unknownFragments.push(`${ctx.slug} -> ${pageSlug}#${fragment}`);
  return `#${fragment}`;
}

function resolveWikiHref(rawHref, ctx) {
  const href = rawHref.trim();
  if (href.startsWith('#')) {
    return siteFragment(ctx.slug, href.slice(1), ctx) || href;
  }
  if (/^(https?:|mailto:)/i.test(href)) {
    // Rewrite internal GitHub wiki URLs pointing to this repo into local /wiki/ links
    const ghWikiMatch = href.match(/^https:\/\/github\.com\/piotrmocko\/mzd-v74-tweaks\/wiki(?:\/([^#?]*))?(#.*)?$/i);
    if (ghWikiMatch) {
      const slug = ghWikiMatch[1] ? ghWikiMatch[1].replace(/\/$/, '') : 'Home';
      const hash = ghWikiMatch[2] || '';
      if (!slug || ctx.wikiSlugs.has(slug)) {
        return `${ctx.base}/wiki/${slug || 'Home'}/${siteFragment(slug || 'Home', hash.slice(1), ctx)}`;
      }
    }
    return href;
  }

  // Image or asset link
  if (/^images\//i.test(href)) {
    return `${ctx.base}/wiki/${href}`;
  }

  // Relative wiki page link: Page-Name or Page-Name#anchor or Page-Name.md
  const [pagePart, hashPart] = href.split('#');
  const cleanPage = pagePart.replace(/\.md$/i, '').replace(/^\.\//, '').replace(/\/$/, '');
  const hash = hashPart ? `#${hashPart}` : '';

  if (cleanPage && ctx.wikiSlugs.has(cleanPage)) {
    return `${ctx.base}/wiki/${cleanPage}/${siteFragment(cleanPage, hashPart, ctx)}`;
  }

  // Repo file links (e.g. LICENSE, CONTRIBUTING.md, development/README.md)
  if (cleanPage) {
    return `https://github.com/piotrmocko/mzd-v74-tweaks/blob/main/${pagePart}${hash}`;
  }
  return href;
}

function resolveImgSrc(rawSrc, ctx) {
  const src = rawSrc.trim();
  if (/^https?:\/\//i.test(src)) return src;
  if (/^wiki\/images\//i.test(src)) return `${ctx.base}/${src}`;
  if (/^images\//i.test(src)) return `${ctx.base}/wiki/${src}`;
  return `${ctx.base}/${src.replace(/^\//, '')}`;
}

export function renderInline(text, ctx) {
  // Strip colorful UTF emojis for clean monochrome visual consistency on the website
  const cleaned = stripEmojis(text);
  const tokens = [];
  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000T${idx}\u0000`;
  };

  let s = cleaned;

  // 1. Inline code spans
  s = s.replace(/`([^`\n]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));

  // 2. Linked images: [![alt](img)](href)
  s = s.replace(/\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)/g, (_, alt, imgSrc, href) => {
    const url = resolveWikiHref(href, ctx);
    const src = resolveImgSrc(imgSrc, ctx);
    const ext = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
    return stash(`<a href="${escapeHtml(url)}"${ext}><img src="${escapeHtml(src)}" alt="${escapeHtml(stripEmojis(alt))}" loading="lazy"></a>`);
  });

  // 3. Images: ![alt](src)
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, imgSrc) => {
    const src = resolveImgSrc(imgSrc, ctx);
    const cleanAlt = stripEmojis(alt);
    return stash(`<figure class="md-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(cleanAlt)}" loading="lazy" data-lightbox="true">${cleanAlt ? `<figcaption>${escapeHtml(cleanAlt)}</figcaption>` : ''}</figure>`);
  });

  // 4. Links: [label](href)
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const url = resolveWikiHref(href, ctx);
    const ext = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
    const inner = renderInlineFormatting(label, tokens);
    return stash(`<a href="${escapeHtml(url)}"${ext}>${inner}</a>`);
  });

  // 5. Escape remaining HTML and apply bold / italic / strikethrough
  s = renderInlineFormatting(s, tokens);

  // Restore stashed tokens
  return s.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
}

function renderInlineFormatting(str, tokens) {
  let out = escapeHtml(str);
  // Restore any stashed code spans inside links without double-escaping
  out = out.replace(/\u0000T(\d+)\u0000/g, (_, idx) => `\u0000T${idx}\u0000`);
  // Bold + italic
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Strikethrough
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // Italic (*text* or _text_ at word boundaries)
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return out;
}

function parseTableCells(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode && trimmed[i - 1] !== '\\') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

// `page` is shared with the quotes, alerts and list items of the same page, so that heading ids stay
// unique across them. Its `anchors` map each heading's GitHub id to the id used on the site.
export function renderMarkdown(mdText, ctx, page = { ids: new Map(), githubIds: new Map(), anchors: new Map() }) {
  const lines = String(mdText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const headings = [];

  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^(\s*)```(\S*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[2] || '';
      const codeLines = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
      out.push(`<pre class="md-code"${langAttr}><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // ATX Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2];
      const detectedIcon = detectIconFromText(rawText);
      const id = numberedId(page.ids, slugifyHeading(rawText) || 'section');
      page.anchors.set(numberedId(page.githubIds, githubHeadingId(rawText)), id);
      const cleanPlain = stripEmojis(rawText).replace(/[`*_~]/g, '');
      if (level >= 2 && level <= 3) {
        headings.push({ level, id, text: cleanPlain });
      }
      const iconHtml = detectedIcon ? `<span class="md-h-ic">${icon(detectedIcon, 'ic ic-h')}</span>` : '';
      out.push(`<h${level} id="${escapeHtml(id)}">${iconHtml}${renderInline(rawText, ctx)}<a class="h-anchor" href="#${escapeHtml(id)}" aria-label="Link to ${escapeHtml(cleanPlain)}">#</a></h${level}>`);
      i++;
      continue;
    }

    // Blockquote or GitHub Alert
    if (/^\s*>/.test(line)) {
      const bqLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        bqLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const firstLine = bqLines[0] || '';
      const alertMatch = firstLine.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
      if (alertMatch) {
        const key = alertMatch[1].toUpperCase();
        const meta = ALERT_META[key] || ALERT_META.NOTE;
        const innerMd = bqLines.slice(1).join('\n');
        const innerHtml = renderMarkdown(innerMd, ctx, page).html;
        out.push(`<div class="md-alert ${meta.cls}"><div class="md-alert-title">${icon(meta.ic, 'ic')}<span>${meta.label}</span></div><div class="md-alert-body">${innerHtml}</div></div>`);
      } else {
        const innerHtml = renderMarkdown(bqLines.join('\n'), ctx, page).html;
        out.push(`<blockquote>${innerHtml}</blockquote>`);
      }
      continue;
    }

    // Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h, ctx)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c, ctx)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered or ordered list
    const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (listMatch) {
      const { html, nextIndex } = renderList(lines, i, ctx, page);
      out.push(html);
      i = nextIndex;
      continue;
    }

    // Paragraph (collect contiguous plain lines)
    const paraLines = [];
    while (
      i < lines.length &&
      !/^\s*$/.test(lines[i]) &&
      !/^\s*```/.test(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i]) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const joined = paraLines.join('\n').trim();
    const rendered = renderInline(joined, ctx);
    // Avoid wrapping standalone <figure> in <p>
    if (/^<figure\b[\s\S]*<\/figure>$/.test(rendered)) {
      out.push(rendered);
    } else {
      out.push(`<p>${rendered.replace(/\n/g, '<br>')}</p>`);
    }
  }

  return { html: out.join('\n'), headings, anchors: page.anchors };
}

function renderList(lines, startIndex, ctx, page) {
  const firstMatch = lines[startIndex].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
  const baseIndent = firstMatch[1].length;
  const ordered = /^\d+\./.test(firstMatch[2]);
  const tag = ordered ? 'ol' : 'ul';
  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      // Peek ahead: if next non-empty line is another list item at same indent, continue list
      let j = i + 1;
      while (j < lines.length && /^\s*$/.test(lines[j])) j++;
      if (j < lines.length) {
        const nextM = lines[j].match(/^(\s*)([-*+]|\d+\.)\s+/);
        if (nextM && nextM[1].length === baseIndent && (/^\d+\./.test(nextM[2]) === ordered)) {
          i = j;
          continue;
        }
      }
      break;
    }

    const m = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (!m || m[1].length < baseIndent) break;
    if (m[1].length === baseIndent && (/^\d+\./.test(m[2]) !== ordered)) break;

    if (m[1].length === baseIndent) {
      const contentLines = [m[3]];
      i++;
      // Collect continuation lines (indented text, nested lists, code blocks, or alerts)
      while (i < lines.length) {
        const sub = lines[i];
        if (/^\s*$/.test(sub)) {
          // Check if next non-empty line is deeply indented continuation
          let j = i + 1;
          while (j < lines.length && /^\s*$/.test(lines[j])) j++;
          if (j < lines.length) {
            const subIndent = (lines[j].match(/^(\s*)/) || ['', ''])[1].length;
            if (subIndent > baseIndent) {
              contentLines.push('');
              i++;
              continue;
            }
          }
          break;
        }
        const sameLevelItem = sub.match(/^(\s*)([-*+]|\d+\.)\s+/);
        if (sameLevelItem && sameLevelItem[1].length <= baseIndent) break;
        const subIndent = (sub.match(/^(\s*)/) || ['', ''])[1].length;
        if (subIndent <= baseIndent) break;
        contentLines.push(sub.slice(Math.min(subIndent, baseIndent + 2)));
        i++;
      }

      // Check if item contains block constructs (nested list, alert, code fence)
      const joined = contentLines.join('\n');
      if (contentLines.length > 1 || /^\s*>/.test(joined)) {
        const inner = renderMarkdown(joined, ctx, page).html;
        // Strip single wrapping <p> for clean list item
        const unwrapped = inner.replace(/^<p>([\s\S]*?)<\/p>\n?/, '$1');
        items.push(`<li>${unwrapped}</li>`);
      } else {
        items.push(`<li>${renderInline(joined, ctx)}</li>`);
      }
    } else {
      break;
    }
  }

  return { html: `<${tag}>${items.join('\n')}</${tag}>`, nextIndex: i };
}
