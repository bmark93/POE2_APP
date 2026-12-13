import html
import re
from typing import Any

def clean_cargo_text(raw: str | None) -> str:
    """Clean raw text from Cargo records."""
    if not raw:
        return ""
    # html unescape
    text = html.unescape(raw)
    # convert <br>, <br/>, <br /> to \n
    text = re.sub(r'<br\s*/?>', '\n', text, flags=re.IGNORECASE)
    # strip span, em, and other inline HTML tags while keeping inner text
    text = re.sub(r'</?(?:span|em|b|i|strong|u|s|strike|code|span\b[^>]*)>', '', text, flags=re.IGNORECASE)
    # strip general html tags if any remain
    text = re.sub(r'<(?![!/])[^>]+>', '', text)
    # convert [[Target|Label]] -> Label and [[Target]] -> Target
    text = re.sub(r'\[\[(?:[^|\]]+\|)?([^\]]+)\]\]', r'\1', text)
    # strip bold/italic wiki ticks
    text = text.replace("'''", "").replace("''", "")
    # normalize whitespace
    text = re.sub(r'[ \t]+', ' ', text)
    return text.strip()

def is_redirect_wikitext(wikitext: str) -> str | None:
    """Detect #REDIRECT [[Target]] (case-insensitive, ignoring anchor or keeping clean page title)."""
    if not wikitext:
        return None
    match = re.match(r'^\s*#\s*redirect\s*\[\[([^\]#|]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]', wikitext, flags=re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return None

def clean_wikitext_to_markdown(title: str, wikitext: str) -> str:
    """Convert MediaWiki wikitext to clean Markdown."""
    if not wikitext:
        return f"# {title}\n\n"

    # Strip comments, noinclude, refs
    text = html.unescape(wikitext)
    text = re.sub(r'<!--.*?-->', '', text, flags=re.DOTALL)
    text = re.sub(r'<noinclude>.*?</noinclude>', '', text, flags=re.DOTALL)
    text = re.sub(r'<ref\b[^/>]*/>', '', text, flags=re.IGNORECASE)
    text = re.sub(r'<ref\b[^>]*>.*?</ref>', '', text, flags=re.DOTALL | re.IGNORECASE)

    # Extract top-level key-value lines from important templates before removing them
    infobox_lines = []
    template_pat = re.compile(r'\{\{\s*(Item|Skill|Passive skill|Gem|Infobox|Monster|Area)\b([^}]*)\}\}', flags=re.IGNORECASE | re.DOTALL)
    
    def extract_infobox(match):
        content = match.group(2)
        parts = content.split('|')
        for part in parts:
            if '=' in part:
                kv = part.split('=', 1)
                k = kv[0].strip()
                v = kv[1].strip()
                if v and not v.startswith('{{') and len(v) < 200:
                    cleaned_v = clean_cargo_text(v)
                    if cleaned_v:
                        infobox_lines.append(f"- **{k}**: {cleaned_v}")
        return match.group(0)

    text = template_pat.sub(extract_infobox, text)

    # Remove remaining {{...}} templates cleanly (iterative non-nested regex loop up to 8 passes)
    for _ in range(8):
        new_text = re.sub(r'\{\{[^{}]*\}\}', '', text)
        if new_text == text:
            break
        text = new_text

    # Convert MediaWiki tables {| ... |} into clean pipe Markdown tables or readable lines
    def clean_table(match):
        table_content = match.group(1)
        lines = table_content.split('\n')
        md_lines = []
        for line in lines:
            line_str = line.strip()
            if line_str.startswith('|-') or line_str.startswith('|}') or line_str.startswith('{|'):
                continue
            if line_str.startswith('!'):
                headers = [clean_cargo_text(h.strip()) for h in line_str[1:].split('!!')]
                md_lines.append('| ' + ' | '.join(headers) + ' |')
                md_lines.append('| ' + ' | '.join(['---'] * len(headers)) + ' |')
            elif line_str.startswith('|'):
                cells = [clean_cargo_text(c.strip()) for c in line_str[1:].split('||')]
                md_lines.append('| ' + ' | '.join(cells) + ' |')
        return '\n'.join(md_lines) + '\n' if md_lines else ''

    text = re.sub(r'\{\|(.*?)\|\}', clean_table, text, flags=re.DOTALL)

    # Remove File / Image links
    text = re.sub(r'\[\[(?:File|Image):[^\]]+\]\]', '', text, flags=re.IGNORECASE)

    # Collect Category:X into categories list
    categories = []
    def collect_category(match):
        categories.append(match.group(1).strip())
        return ''
    text = re.sub(r'\[\[\s*Category\s*:\s*([^\]|]+)(?:\|[^\]]+)?\]\]', collect_category, text, flags=re.IGNORECASE)

    # Convert [[Target|Label]] -> Label and [[Target]] -> Target
    text = re.sub(r'\[\[(?:[^|\]]+\|)?([^\]]+)\]\]', r'\1', text)

    # Convert [https://url Label] -> Label
    text = re.sub(r'\[https?://[^\s]+\s+([^\]]+)\]', r'\1', text)
    text = re.sub(r'\[https?://[^\s]+\]', '', text)

    # Convert headings
    text = re.sub(r'^====\s*([^=]+)\s*====', r'#### \1', text, flags=re.MULTILINE)
    text = re.sub(r'^===\s*([^=]+)\s*===', r'### \1', text, flags=re.MULTILINE)
    text = re.sub(r'^==\s*([^=]+)\s*==', r'## \1', text, flags=re.MULTILINE)

    # Bold and italic
    text = re.sub(r"'''(.*?)'''", r'**\1**', text)
    text = re.sub(r"''(.*?)''", r'*\1*', text)

    # Bullet lists
    text = re.sub(r'^\*\s+', '- ', text, flags=re.MULTILINE)

    # Inline & residual HTML tags cleanup
    text = re.sub(r'</?[A-Za-z][^>]*>', '', text)
    text = html.unescape(text)
    text = re.sub(r'</?[A-Za-z][^>]*>', '', text)

    # Build final markdown
    result_parts = [f"# {title}"]
    
    if infobox_lines:
        seen = set()
        unique_infobox = []
        for line in infobox_lines:
            if line not in seen:
                seen.add(line)
                unique_infobox.append(line)
        result_parts.append("## Infobox Properties\n" + "\n".join(unique_infobox))

    if text.strip():
        result_parts.append(text.strip())

    if categories:
        result_parts.append("Categories: " + ", ".join(sorted(set(categories))))

    final_md = "\n\n".join(result_parts)
    final_md = re.sub(r'\n{3,}', '\n\n', final_md)
    return final_md.strip() + "\n"

def chunk_markdown(
    title: str,
    url: str,
    doc_type: str,
    markdown: str,
    max_chars: int = 1600,
    overlap_chars: int = 200,
) -> list[dict[str, Any]]:
    """Split markdown into chunks by heading and paragraph boundaries."""
    if not markdown:
        return []

    heading_pattern = re.compile(r'^(#{2,3})\s+(.+)$', flags=re.MULTILINE)
    splits = list(heading_pattern.finditer(markdown))

    sections = []
    
    if splits:
        intro_text = markdown[:splits[0].start()].strip()
        if intro_text:
            sections.append(("", intro_text))
        for i, match in enumerate(splits):
            sec_title = match.group(2).strip()
            start_pos = match.start()
            end_pos = splits[i + 1].start() if i + 1 < len(splits) else len(markdown)
            sec_content = markdown[start_pos:end_pos].strip()
            sections.append((sec_title, sec_content))
    else:
        sections.append(("", markdown.strip()))

    chunks = []
    chunk_index = 0

    for sec_title, sec_content in sections:
        prefix = f"[PoE 2 | {doc_type} | {title}" + (f" > {sec_title}]\n" if sec_title else "]\n")
        
        effective_max = max_chars - len(prefix)
        if effective_max < 200:
            effective_max = max_chars

        if len(sec_content) <= effective_max:
            chunks.append({
                "chunk_index": chunk_index,
                "section": sec_title,
                "content": prefix + sec_content,
                "metadata": {"section": sec_title}
            })
            chunk_index += 1
        else:
            raw_paragraphs = sec_content.split('\n\n')
            # Break any single huge paragraph (> effective_max) on line/char boundaries so chunks never exceed BGE 512-token context
            paragraphs = []
            step = max(200, effective_max - overlap_chars)
            for p in raw_paragraphs:
                if len(p) <= effective_max:
                    paragraphs.append(p)
                else:
                    for start_idx in range(0, len(p), step):
                        paragraphs.append(p[start_idx : start_idx + effective_max])

            current_chunk_paras = []
            current_len = 0

            for para in paragraphs:
                para_len = len(para)
                if current_len + para_len + 2 > effective_max and current_chunk_paras:
                    chunk_text = "\n\n".join(current_chunk_paras)
                    chunks.append({
                        "chunk_index": chunk_index,
                        "section": sec_title,
                        "content": prefix + chunk_text,
                        "metadata": {"section": sec_title}
                    })
                    chunk_index += 1
                    overlap_text = chunk_text[-overlap_chars:] if len(chunk_text) > overlap_chars else chunk_text
                    current_chunk_paras = [overlap_text, para]
                    current_len = len(overlap_text) + para_len + 2
                else:
                    current_chunk_paras.append(para)
                    current_len += para_len + 2

            if current_chunk_paras:
                chunk_text = "\n\n".join(current_chunk_paras)
                chunks.append({
                    "chunk_index": chunk_index,
                    "section": sec_title,
                    "content": prefix + chunk_text,
                    "metadata": {"section": sec_title}
                })
                chunk_index += 1

    return chunks
