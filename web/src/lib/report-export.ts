import { Buffer } from "node:buffer";

import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";

function markdownLineToParagraph(line: string) {
  const trimmed = line.trimEnd();

  if (!trimmed) {
    return new Paragraph({ text: "" });
  }

  if (trimmed.startsWith("# ")) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun(trimmed.slice(2).trim())],
    });
  }

  if (trimmed.startsWith("## ")) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_2,
      children: [new TextRun(trimmed.slice(3).trim())],
    });
  }

  if (trimmed.startsWith("### ")) {
    return new Paragraph({
      heading: HeadingLevel.HEADING_3,
      children: [new TextRun(trimmed.slice(4).trim())],
    });
  }

  if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
    return new Paragraph({
      bullet: { level: 0 },
      children: [new TextRun(trimmed.slice(2).trim())],
    });
  }

  if (/^\d+\.\s/.test(trimmed)) {
    return new Paragraph({
      children: [new TextRun(trimmed)],
    });
  }

  if (trimmed.startsWith("> ")) {
    return new Paragraph({
      indent: { left: 480 },
      children: [new TextRun({ text: trimmed.slice(2).trim(), italics: true })],
    });
  }

  return new Paragraph({
    children: [new TextRun(trimmed)],
  });
}

export async function markdownToDocxBuffer(title: string, markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            children: [new TextRun(title)],
          }),
          ...lines.map(markdownLineToParagraph),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return Buffer.from(buffer);
}
