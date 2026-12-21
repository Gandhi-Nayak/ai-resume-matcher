"""Recover visually ordered resume text from selectable PDF text."""
import re
from dataclasses import dataclass

import pymupdf


BULLET = re.compile(r"^(?:[•▪●◦‣\uf0b7]\s*|[■□](?:\s+|$))")
SKILLS_HEADING = r"(?:(?:technical |core )?skills(?: summary)?|summary of (?:technical )?skills)"
SECTION = re.compile(
    r"^(?:professional summary|summary|profile|(?:work |professional )?experience|"
    rf"{SKILLS_HEADING}|(?:programming )?languages|(?:selected )?projects|education|"
    r"(?:achievements|education|awards)\s*(?:&|and)\s*certifications|certifications|"
    r"achievements|awards|publications|volunteering|proposed portfolio projects):?$", re.I
)


@dataclass
class TextLine:
    text: str
    x: float
    right: float
    baseline: float
    size: float
    block: int
    body_x: float


def page_lines(page) -> list[TextLine]:
    fragments = []
    flags = pymupdf.TEXTFLAGS_DICT & ~(
        pymupdf.TEXT_PRESERVE_IMAGES | pymupdf.TEXT_USE_CID_FOR_UNKNOWN_UNICODE
    )
    for block_index, block in enumerate(page.get_text("dict", flags=flags)["blocks"]):
        for line in block.get("lines", []):
            spans = [span for span in line["spans"] if span["text"].strip()]
            if not spans:
                continue
            first = spans[0]
            text = first["text"]
            for before, after in zip(spans, spans[1:]):
                if after["bbox"][0] - before["bbox"][2] > first["size"] * .16 and not text.endswith(" "):
                    text += " "
                text += after["text"]
            body_x = spans[1]["bbox"][0] if len(spans) > 1 and BULLET.fullmatch(first["text"].strip()) else first["bbox"][0]
            fragments.append(TextLine(text.strip(), first["bbox"][0], line["bbox"][2],
                                      first["origin"][1], first["size"], block_index, body_x))

    fragments.sort(key=lambda line: (line.baseline, line.x))
    rows: list[list[TextLine]] = []
    for fragment in fragments:
        if rows and abs(rows[-1][0].baseline - fragment.baseline) <= min(3, fragment.size * .3):
            rows[-1].append(fragment)
        else:
            rows.append([fragment])

    result = []
    for row in rows:
        row.sort(key=lambda line: line.x)
        first = row[0]
        text = " ".join(fragment.text for fragment in row)
        body_x = row[1].x if len(row) > 1 and BULLET.fullmatch(first.text) else first.body_x
        result.append(TextLine(text, first.x, max(fragment.right for fragment in row),
                               first.baseline, first.size, first.block, body_x))
    return result


def read_pdf_text(document) -> str:
    output = []
    previous = None
    bullet_x = None
    bullet_indent_unknown = False
    page_bottom = None
    for page in document:
        lines = page_lines(page)
        right_edge = max((line.right for line in lines if len(line.text) >= 35), default=page.rect.width)
        pending_bullet = False
        for index, line in enumerate(lines):
            text = BULLET.sub("• ", line.text, count=1).strip()
            if text == "•":
                pending_bullet = True
                continue
            if pending_bullet and not SECTION.fullmatch(text) and not text.startswith("• "):
                text = "• " + text
            pending_bullet = False
            is_bullet = text.startswith("• ")
            same_page = index > 0
            spaced_like_wrap = previous is not None and (
                0 < line.baseline - previous.baseline <= previous.size * 1.55 if same_page else
                page_bottom is not None and page_bottom - previous.baseline < 90
                and line.baseline < 90 and bullet_x is not None
                and (previous.text.endswith((",", ";", "(")) or text[:1].islower())
            )
            continuation = (
                spaced_like_wrap and not is_bullet and not SECTION.fullmatch(text)
                and not SECTION.fullmatch(previous.text)
                and abs(line.size - previous.size) <= 1.5
                and (abs(line.x - (bullet_x if bullet_x is not None else previous.x)) <= 4
                     or (bullet_indent_unknown and 0 < line.x - bullet_x <= previous.size * 2))
                and ((same_page and line.block == previous.block) or bullet_x is not None)
                and (previous.right >= right_edge - previous.size * 3
                     or previous.text.endswith((",", "(", ";", "/"))
                     or text[:1].islower())
            )
            if continuation:
                output[-1] += " " + text
            else:
                output.append(text)
                bullet_x = line.body_x if is_bullet else None
                bullet_indent_unknown = is_bullet and line.body_x == line.x
            previous = line
        page_bottom = page.rect.height
    return "\n".join(output)
