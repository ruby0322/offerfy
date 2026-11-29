"""The upload gate and the text it hands the model, per file type.

The mistake this file exists to catch is a type that passes `allowed_upload`
but extracts to nothing: the router accepts the file, the import runs, and the
model is told "the upload had no extractable text" -- a silent, confusing
failure rather than a 400. So every suffix in `ALLOWED_SUFFIXES` is asserted
here against the extractor, not just the ones that were easy to add.
"""

from __future__ import annotations

from app.services.attachment import IMAGE_SUFFIXES
from app.services.extract import (
    ALLOWED_SUFFIXES,
    TEXT_SUFFIXES,
    allowed_upload,
    extract_upload_text,
)


LATEX_RESUME = rb"""\documentclass{article}
\begin{document}
\section{Experience}
\textbf{Staff Engineer}, Acme --- 2021--2026
\end{document}
"""

TYPST_RESUME = b"""#set text(font: "Inter")
= Experience
*Staff Engineer*, Acme --- 2021--2026
"""


def test_latex_and_typst_sources_are_allowed_uploads():
    for name in (
        "resume.tex",
        "resume.latex",
        "resume.ltx",
        "resume.typ",
        "RESUME.TEX",
    ):
        assert allowed_upload(name), name


def test_an_unsupported_type_is_still_rejected():
    # The gate is a list, not "anything texty" -- .docx and .rtf have no
    # extractor, so they must not get through.
    assert not allowed_upload("resume.docx")
    assert not allowed_upload("resume.rtf")
    assert not allowed_upload("resume")


def test_latex_source_reaches_the_model_as_its_own_markup():
    text = extract_upload_text("resume.tex", LATEX_RESUME)
    assert text is not None
    # Not flattened: the structure the model reads the document by survives.
    assert r"\section{Experience}" in text
    assert "Staff Engineer" in text


def test_typst_source_reaches_the_model_as_its_own_markup():
    text = extract_upload_text("resume.typ", TYPST_RESUME)
    assert text is not None
    assert "= Experience" in text
    assert "Staff Engineer" in text


def test_undecodable_bytes_do_not_raise():
    # A .tex file saved as latin-1 is common enough; a mangled character is a
    # far better outcome than a 500 on the import.
    text = extract_upload_text("resume.tex", b"\\section{Caf\xe9}")
    assert text is not None
    assert "section" in text


def test_every_text_suffix_extracts_and_every_allowed_suffix_is_handled():
    for suffix in TEXT_SUFFIXES:
        assert suffix in ALLOWED_SUFFIXES, suffix
        assert extract_upload_text(f"resume{suffix}", b"hello") == "hello"
    # Nothing may be accepted that no path downstream can read: an allowed
    # suffix is either text (decoded above), a PDF (parsed), or an image the
    # model is shown directly by `llm_content_for_upload`. A new suffix added
    # to the gate alone fails here.
    assert ALLOWED_SUFFIXES == TEXT_SUFFIXES | {".pdf"} | IMAGE_SUFFIXES
