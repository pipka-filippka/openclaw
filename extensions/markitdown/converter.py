#!/usr/bin/env python3
"""Convert Office documents to Markdown using mammoth, python-pptx, or openpyxl."""
import sys
import io


def convert_docx(data: bytes) -> str:
    import mammoth
    result = mammoth.convert_to_markdown(io.BytesIO(data))
    return result.value.strip()


def convert_pptx(data: bytes) -> str:
    from pptx import Presentation
    prs = Presentation(io.BytesIO(data))
    lines = []
    for i, slide in enumerate(prs.slides, 1):
        lines.append(f"## Slide {i}")
        for shape in slide.shapes:
            if not shape.has_text_frame:
                continue
            for para in shape.text_frame.paragraphs:
                text = para.text.strip()
                if text:
                    lines.append(text)
        lines.append("")
    return "\n".join(lines).strip()


def convert_xlsx(data: bytes) -> str:
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    lines = []
    for sheet in wb.worksheets:
        lines.append(f"## {sheet.title}")
        rows = list(sheet.iter_rows(values_only=True))
        if not rows:
            continue
        header = [str(c) if c is not None else "" for c in rows[0]]
        lines.append("| " + " | ".join(header) + " |")
        lines.append("| " + " | ".join("---" for _ in header) + " |")
        for row in rows[1:]:
            cells = [str(c) if c is not None else "" for c in row]
            lines.append("| " + " | ".join(cells) + " |")
        lines.append("")
    return "\n".join(lines).strip()


def main() -> int:
    if len(sys.argv) < 3:
        print("Usage: converter.py <mime_type> <file_path>", file=sys.stderr)
        return 1

    mime_type = sys.argv[1]
    file_path = sys.argv[2]

    try:
        with open(file_path, "rb") as f:
            data = f.read()
    except OSError as e:
        print(f"Failed to read file: {e}", file=sys.stderr)
        return 1

    if "wordprocessingml" in mime_type:
        print(convert_docx(data))
    elif "presentationml" in mime_type:
        print(convert_pptx(data))
    elif "spreadsheetml" in mime_type:
        print(convert_xlsx(data))
    else:
        print(f"Unsupported MIME type: {mime_type}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
