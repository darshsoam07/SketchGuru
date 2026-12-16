import hashlib
import re
from dataclasses import dataclass
from io import BytesIO

from pypdf import PdfReader

from app.schemas.api import SyllabusResponse, Topic, Unit

UNIT_RE = re.compile(r"^\s*(?:unit|module|block)\s*[-–:]?\s*(\d{1,2}|[IVX]{1,5})\b[\s:–-]*(.*)", re.I)
TOPIC_RE = re.compile(r"^\s*(?:(?:\d+(?:\.\d+){0,3})|[-•*▪]|[a-z][)])\s*[.:)-]?\s+(.+)", re.I)
CODE_RE = re.compile(r"\b[A-Z]{2,5}[- ]?\d{3,4}\b")
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}


class SyllabusParseError(ValueError):
    pass


@dataclass
class ParsedPDF:
    sha256: str
    syllabus: SyllabusResponse
    excerpts: dict[int, str]


def clean_line(value: str, limit: int = 240) -> str:
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value)
    return " ".join(value.split())[:limit].strip(" -–:;")


def exam_weight(text: str) -> str:
    lowered = text.lower()
    if any(word in lowered for word in ("important", "deadlock", "normalization", "algorithm", "theorem")):
        return "high"
    if any(word in lowered for word in ("introduction", "overview", "history", "basics")):
        return "low"
    return "medium"


def split_subtopics(title: str) -> tuple[str, list[str]]:
    parts = [clean_line(item, 90) for item in re.split(r"[,;•]", title) if clean_line(item, 90)]
    if len(parts) > 1:
        return parts[0], parts[1:9]
    return clean_line(title), []


def parse_syllabus(data: bytes, max_pages: int = 40, excerpt_limit: int = 12_000) -> ParsedPDF:
    if not data.startswith(b"%PDF-"):
        raise SyllabusParseError("File does not begin with the required %PDF- signature")
    try:
        reader = PdfReader(BytesIO(data), strict=False)
        if len(reader.pages) > max_pages:
            raise SyllabusParseError(f"PDF exceeds the {max_pages}-page limit")
        pages = [(page.extract_text() or "") for page in reader.pages]
    except SyllabusParseError:
        raise
    except Exception as exc:
        raise SyllabusParseError("PDF is encrypted, damaged, or unsupported") from exc
    text = "\n".join(pages)
    if len(text.strip()) < 80:
        raise SyllabusParseError("No usable text found; scanned PDFs need OCR before upload")
    lines = [clean_line(line) for line in text.splitlines() if clean_line(line)]
    course_title = next(
        (line for line in lines[:25] if CODE_RE.search(line) and len(line) > 8),
        next((line for line in lines[:12] if len(line) > 12), "Uploaded syllabus"),
    )

    raw_units: list[tuple[int, str, list[str]]] = []
    current: tuple[int, str, list[str]] | None = None
    for line in lines:
        match = UNIT_RE.match(line)
        if match:
            number = int(match.group(1)) if match.group(1).isdigit() else ROMAN.get(match.group(1).upper(), len(raw_units) + 1)
            current = (number, match.group(2) or f"Unit {number}", [])
            raw_units.append(current)
        elif current is not None:
            current[2].append(line)
    if not raw_units:
        raw_units = [(1, course_title, lines)]

    units: list[Unit] = []
    excerpts: dict[int, str] = {}
    for number, unit_title, unit_lines in raw_units[:30]:
        candidates = [m.group(1) for line in unit_lines if (m := TOPIC_RE.match(line))]
        if not candidates:
            candidates = [line for line in unit_lines if 18 <= len(line) <= 240]
        topics: list[Topic] = []
        seen: set[str] = set()
        for candidate in candidates:
            title, subtopics = split_subtopics(candidate)
            key = title.casefold()
            if len(title) < 4 or key in seen or UNIT_RE.match(title):
                continue
            seen.add(key)
            topics.append(
                Topic(
                    topic_id=f"u{number}_t{len(topics) + 1}",
                    title=title,
                    subtopics=subtopics,
                    exam_weight=exam_weight(candidate),
                )
            )
            if len(topics) == 12:
                break
        if not topics:
            fallback = clean_line(unit_title) or f"Unit {number} concepts"
            topics = [Topic(topic_id=f"u{number}_t1", title=fallback, exam_weight="medium")]
        units.append(Unit(unit_number=number, title=clean_line(unit_title), topics=topics))
        excerpts[number] = "\n".join(unit_lines)[:excerpt_limit]

    return ParsedPDF(
        sha256=hashlib.sha256(data).hexdigest(),
        syllabus=SyllabusResponse(syllabus_id="", course_title=clean_line(course_title), units=units),
        excerpts=excerpts,
    )
