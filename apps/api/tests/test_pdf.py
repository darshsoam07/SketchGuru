import pytest

from app.services.syllabus_parser import SyllabusParseError, parse_syllabus
from tests.conftest import register
from tests.pdf_factory import blank_pdf, text_pdf


def sample_pdf() -> bytes:
    return text_pdf([
        "Operating Systems (CS-501)",
        "Unit 1: Process Synchronization and Deadlocks",
        "1.1 Coffman Conditions, Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait",
        "1.2 Banker's Algorithm, Safe Sequence, Need Matrix",
        "Unit 2: Memory Management",
        "2.1 Paging and Address Translation, Page Table, TLB, Page Fault",
        "2.2 Page Replacement Algorithms, FIFO, LRU, Optimal",
    ])


def test_pdf_magic_text_extraction_structuring_and_hash():
    parsed = parse_syllabus(sample_pdf())
    assert parsed.syllabus.course_title == "Operating Systems (CS-501)"
    assert len(parsed.syllabus.units) == 2
    first = parsed.syllabus.units[0].topics[0]
    assert first.title == "Coffman Conditions"
    assert "Mutual Exclusion" in first.subtopics
    assert parsed.excerpts[1]
    assert len(parsed.sha256) == 64


def test_rejects_non_pdf_page_overflow_and_scanned_documents():
    with pytest.raises(SyllabusParseError, match="signature"):
        parse_syllabus(b"not-a-pdf" * 20)
    with pytest.raises(SyllabusParseError, match="page limit"):
        parse_syllabus(blank_pdf(41))
    with pytest.raises(SyllabusParseError, match="No usable text"):
        parse_syllabus(blank_pdf(1))


async def test_upload_deduplicates_and_never_persists_raw_bytes(client):
    http, database = client
    await register(http)
    data = sample_pdf()
    response = await http.post("/api/v1/syllabi/upload", files={"file": ("os.pdf", data, "application/pdf")}, headers={"X-Requested-With": "SketchGuru"})
    assert response.status_code == 200, response.text
    assert response.json()["duplicate"] is False
    duplicate = await http.post("/api/v1/syllabi/upload", files={"file": ("renamed.pdf", data, "application/octet-stream")}, headers={"X-Requested-With": "SketchGuru"})
    assert duplicate.json()["duplicate"] is True
    assert duplicate.json()["syllabus_id"] == response.json()["syllabus_id"]
    stored = await database.syllabi.find_one({})
    assert "raw_bytes" not in stored and "data" not in stored
    assert stored["file_sha256"]


async def test_upload_rejects_fake_pdf_and_oversize_file(client):
    http, _ = client
    await register(http)
    fake = await http.post("/api/v1/syllabi/upload", files={"file": ("fake.pdf", b"not a pdf" * 20, "application/pdf")}, headers={"X-Requested-With": "SketchGuru"})
    assert fake.status_code == 422
    huge = await http.post("/api/v1/syllabi/upload", files={"file": ("huge.pdf", b"%PDF-" + b"0" * (10 * 1024 * 1024), "application/pdf")}, headers={"X-Requested-With": "SketchGuru"})
    assert huge.status_code == 413
