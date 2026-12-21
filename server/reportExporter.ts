import fs from 'fs';
import PDFDocument from 'pdfkit';
import {
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import * as XLSX from 'xlsx';
import type { StudioReport } from '../src/types/lifemaster.ts';

const FONT_REGULAR = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf';
const FONT_BOLD = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';
const FONT_ITALIC = '/usr/share/fonts/truetype/noto/NotoSans-Italic.ttf';

function sanitizeDownloadName(title: string, ext: string): string {
  const clean = (title || 'bao-cao-lifemaster')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return `${clean || 'bao-cao'}.${ext}`;
}

export function getExportFileName(title: string, format: 'pdf' | 'docx' | 'xlsx' | 'csv'): string {
  return sanitizeDownloadName(title, format);
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportReportToPdf(report: StudioReport): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 56, bottom: 56, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: report.title,
        Author: report.authorName || 'LIFEMASTER ULTRA 4.0',
        Subject: report.summary || report.reportType,
      },
    });

    const hasNotoRegular = fs.existsSync(FONT_REGULAR);
    const hasNotoBold = fs.existsSync(FONT_BOLD);
    const hasNotoItalic = fs.existsSync(FONT_ITALIC);

    const fRegular = hasNotoRegular ? 'NotoRegular' : 'Helvetica';
    const fBold = hasNotoBold ? 'NotoBold' : 'Helvetica-Bold';
    const fItalic = hasNotoItalic ? 'NotoItalic' : 'Helvetica-Oblique';

    if (hasNotoRegular) doc.registerFont('NotoRegular', FONT_REGULAR);
    if (hasNotoBold) doc.registerFont('NotoBold', FONT_BOLD);
    if (hasNotoItalic) doc.registerFont('NotoItalic', FONT_ITALIC);

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const usableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const todayVN = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'medium',
    }).format(new Date());

    // Optional Cover Page
    if (report.includeCoverPage) {
      doc.rect(0, 0, doc.page.width, 16).fill('#0F766E');
      doc.moveDown(7);
      doc.font(fBold).fontSize(11).fillColor('#0F766E').text(
        (report.headerText || 'LIFEMASTER ULTRA 4.0 — INTELLIGENT ECOSYSTEM').toUpperCase(),
        { align: 'center' },
      );
      doc.moveDown(1.5);
      doc.font(fBold).fontSize(26).fillColor('#0F172A').text(report.title, { align: 'center', lineGap: 6 });
      if (report.summary) {
        doc.moveDown(1.2);
        doc.font(fItalic).fontSize(12).fillColor('#475569').text(report.summary, { align: 'center', lineGap: 4 });
      }
      doc.moveDown(6);
      doc.font(fRegular).fontSize(10.5).fillColor('#334155').text(
        `Người lập báo cáo: ${report.authorName || 'Người dùng LIFE MASTER'}`,
        { align: 'center' },
      );
      doc.font(fRegular).fontSize(10).fillColor('#64748B').text(
        `Ngày xuất: ${todayVN}  •  Múi giờ Asia/Ho_Chi_Minh`,
        { align: 'center' },
      );
      doc.addPage();
    }

    // Header band
    doc.rect(doc.page.margins.left, 40, usableWidth, 4).fill('#0F766E');
    doc.moveDown(0.8);

    doc.font(fBold).fontSize(9).fillColor('#0F766E')
      .text((report.headerText || 'LIFEMASTER ULTRA 4.0 — LUMI AI REPORT STUDIO').toUpperCase(), {
        align: 'left',
      });
    doc.moveDown(0.4);

    doc.font(fBold).fontSize(20).fillColor('#0F172A').text(report.title, { lineGap: 4 });
    doc.moveDown(0.3);

    doc.font(fRegular).fontSize(9.5).fillColor('#475569').text(
      `Tác giả: ${report.authorName || 'Người dùng LIFE MASTER'}  •  Ngày xuất: ${todayVN}  •  Phân loại: ${report.reportType}`,
    );

    if (report.summary) {
      doc.moveDown(0.7);
      const boxY = doc.y;
      doc.font(fItalic).fontSize(10).fillColor('#1E293B');
      const sumHeight = doc.heightOfString(report.summary, { width: usableWidth - 24, lineGap: 3 });
      doc.rect(doc.page.margins.left, boxY, usableWidth, sumHeight + 18).fill('#F0FDFA');
      doc.rect(doc.page.margins.left, boxY, 3, sumHeight + 18).fill('#0F766E');
      doc.fillColor('#134E4A').text(report.summary, doc.page.margins.left + 12, boxY + 9, {
        width: usableWidth - 24,
        lineGap: 3,
      });
      doc.y = boxY + sumHeight + 28;
    } else {
      doc.moveDown(0.8);
    }

    // Table of Contents
    const contentSections = report.sections.filter((s) => s.sectionType !== 'page_break');
    if (report.includeToc && contentSections.length > 0) {
      doc.font(fBold).fontSize(12).fillColor('#0F172A').text('Mục lục');
      doc.moveDown(0.25);
      contentSections.forEach((sec, idx) => {
        doc.font(fRegular).fontSize(9.5).fillColor('#334155').text(`${idx + 1}. ${sec.title}`, {
          indent: 10,
          lineGap: 2,
        });
      });
      doc.moveDown(0.8);
    }

    // Sections
    let displayIndex = 0;
    report.sections.forEach((sec) => {
      if (sec.sectionType === 'page_break') {
        doc.addPage();
        return;
      }
      displayIndex += 1;
      if (doc.y > doc.page.height - 130) {
        doc.addPage();
      }
      doc.font(fBold).fontSize(13).fillColor('#0F172A').text(`${displayIndex}. ${sec.title}`);
      doc.moveTo(doc.page.margins.left, doc.y + 2)
        .lineTo(doc.page.margins.left + usableWidth, doc.y + 2)
        .strokeColor('#E2E8F0')
        .lineWidth(0.75)
        .stroke();
      doc.moveDown(0.45);

      if (sec.content) {
        doc.font(fRegular).fontSize(10).fillColor('#1E293B').text(sec.content, { lineGap: 3.5 });
        doc.moveDown(0.4);
      }

      if (sec.bullets && sec.bullets.length > 0) {
        sec.bullets.forEach((b, bi) => {
          const prefix = sec.sectionType === 'numbered' ? `${bi + 1}.  ` : '•  ';
          doc.font(fRegular).fontSize(9.8).fillColor('#334155').text(`${prefix}${b}`, {
            indent: 10,
            lineGap: 2.5,
          });
        });
        doc.moveDown(0.4);
      }

      if (sec.metrics && sec.metrics.length > 0) {
        const cols = Math.min(3, sec.metrics.length);
        const colW = (usableWidth - (cols - 1) * 10) / cols;
        const startY = doc.y;
        sec.metrics.forEach((m, mi) => {
          const r = Math.floor(mi / cols);
          const c = mi % cols;
          const x = doc.page.margins.left + c * (colW + 10);
          const y = startY + r * 52;
          doc.rect(x, y, colW, 44).fillAndStroke('#F8FAFC', '#E2E8F0');
          doc.font(fRegular).fontSize(8).fillColor('#64748B').text(m.label, x + 8, y + 7, { width: colW - 16, ellipsis: true });
          doc.font(fBold).fontSize(11).fillColor('#0F766E').text(m.value, x + 8, y + 21, { width: colW - 16, ellipsis: true });
        });
        doc.y = startY + Math.ceil(sec.metrics.length / cols) * 52 + 8;
      }

      // Vector Bar Chart for chart sections
      if (sec.chartData && sec.chartData.length > 0) {
        if (doc.y > doc.page.height - 170) doc.addPage();
        if (sec.chartTitle) {
          doc.font(fBold).fontSize(9.5).fillColor('#334155').text(sec.chartTitle);
          doc.moveDown(0.25);
        }
        const maxVal = Math.max(1, ...sec.chartData.map((d) => Number(d.value) || 0));
        const labelW = 135;
        const valueW = 75;
        const barMaxW = usableWidth - labelW - valueW - 12;
        sec.chartData.slice(0, 10).forEach((d) => {
          const y = doc.y;
          const v = Math.max(0, Number(d.value) || 0);
          const barW = Math.max(2, (v / maxVal) * barMaxW);
          doc.font(fRegular).fontSize(8.5).fillColor('#334155').text(d.label, doc.page.margins.left, y + 2, { width: labelW, ellipsis: true });
          doc.rect(doc.page.margins.left + labelW + 6, y + 3, barMaxW, 10).fill('#F1F5F9');
          doc.rect(doc.page.margins.left + labelW + 6, y + 3, barW, 10).fill('#0F766E');
          doc.font(fRegular).fontSize(8.5).fillColor('#0F766E').text(
            `${v.toLocaleString('vi-VN')}${sec.chartUnit ? ` ${sec.chartUnit}` : ''}`,
            doc.page.margins.left + labelW + barMaxW + 12,
            y + 2,
            { width: valueW, align: 'right' },
          );
          doc.y = y + 18;
        });
        doc.moveDown(0.4);
      }

      if (sec.tableHeaders && sec.tableHeaders.length > 0) {
        const headers = sec.tableHeaders;
        const rows = sec.tableRows || [];
        const colW = usableWidth / headers.length;
        const drawRow = (cells: string[], isHeader: boolean) => {
          const rowHeight = 22;
          if (doc.y + rowHeight > doc.page.height - 65) {
            doc.addPage();
          }
          const y = doc.y;
          doc.rect(doc.page.margins.left, y, usableWidth, rowHeight).fill(isHeader ? '#0F766E' : '#FFFFFF');
          cells.forEach((cell, ci) => {
            const x = doc.page.margins.left + ci * colW;
            doc.rect(x, y, colW, rowHeight).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
            doc.font(isHeader ? fBold : fRegular)
              .fontSize(8.5)
              .fillColor(isHeader ? '#FFFFFF' : '#1E293B')
              .text(String(cell ?? ''), x + 5, y + 6, { width: colW - 10, height: 14, ellipsis: true });
          });
          doc.y = y + rowHeight;
        };
        drawRow(headers, true);
        rows.slice(0, 60).forEach((row) => {
          drawRow(headers.map((_, i) => String(row[i] ?? '')), false);
        });
        doc.moveDown(0.6);
      }

      if (sec.footnote) {
        doc.font(fItalic).fontSize(8).fillColor('#64748B').text(`Chú thích: ${sec.footnote}`);
        doc.moveDown(0.3);
      }

      doc.moveDown(0.5);
    });

    // Optional Signature block
    if (report.signatureText) {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(1.2);
      const sigX = doc.page.margins.left + usableWidth * 0.55;
      doc.font(fItalic).fontSize(9.5).fillColor('#475569').text(`Ngày lập: ${todayVN}`, sigX, doc.y, {
        width: usableWidth * 0.45,
        align: 'center',
      });
      doc.moveDown(0.3);
      doc.font(fBold).fontSize(10).fillColor('#0F172A').text('Người lập báo cáo', sigX, doc.y, {
        width: usableWidth * 0.45,
        align: 'center',
      });
      doc.moveDown(2.2);
      doc.font(fBold).fontSize(10.5).fillColor('#0F766E').text(report.signatureText, sigX, doc.y, {
        width: usableWidth * 0.45,
        align: 'center',
      });
    }

    // Footer with page numbers (lineBreak: false prevents spurious trailing blank pages)
    const pageRange = doc.bufferedPageRange();
    const savedBottomMargin = doc.page.margins.bottom;
    for (let i = pageRange.start; i < pageRange.start + pageRange.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      const footerY = doc.page.height - 32;
      doc.font(fRegular).fontSize(8).fillColor('#64748B').text(
        report.footerText || 'LIFEMASTER ULTRA 4.0 — Tài liệu được xuất bảo mật',
        doc.page.margins.left,
        footerY,
        { width: usableWidth * 0.7, align: 'left', lineBreak: false },
      );
      doc.font(fRegular).fontSize(8).fillColor('#64748B').text(
        `Trang ${i + 1} / ${pageRange.count}`,
        doc.page.margins.left + usableWidth * 0.7,
        footerY,
        { width: usableWidth * 0.3, align: 'right', lineBreak: false },
      );
      doc.page.margins.bottom = savedBottomMargin;
    }

    doc.end();
  });
}

export async function exportReportToDocx(report: StudioReport): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [];
  const todayVN = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
  }).format(new Date());

  children.push(
    new Paragraph({
      text: report.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
  );

  children.push(
    new Paragraph({
      children: [
        new TextRun({ text: `Tác giả: ${report.authorName || 'Người dùng LIFE MASTER'}`, italics: true }),
        new TextRun({ text: `  •  Ngày xuất: ${todayVN}  •  Phân loại: ${report.reportType}`, italics: true }),
      ],
      spacing: { after: 200 },
    }),
  );

  if (report.summary) {
    children.push(
      new Paragraph({
        text: 'Tóm tắt điều hành',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 120, after: 80 },
      }),
    );
    children.push(
      new Paragraph({
        text: report.summary,
        spacing: { after: 200 },
      }),
    );
  }

  if (report.includeToc && report.sections.length > 0) {
    children.push(
      new Paragraph({
        text: 'Mục lục',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 120, after: 80 },
      }),
    );
    report.sections.forEach((sec, idx) => {
      children.push(
        new Paragraph({
          text: `${idx + 1}. ${sec.title}`,
          spacing: { after: 60 },
        }),
      );
    });
  }

  report.sections.forEach((sec, idx) => {
    children.push(
      new Paragraph({
        text: `${idx + 1}. ${sec.title}`,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 200, after: 100 },
      }),
    );

    if (sec.content) {
      sec.content.split(/\n+/).forEach((line) => {
        children.push(
          new Paragraph({
            text: line,
            spacing: { after: 80 },
          }),
        );
      });
    }

    if (sec.bullets && sec.bullets.length > 0) {
      sec.bullets.forEach((b) => {
        children.push(
          new Paragraph({
            text: b,
            bullet: { level: 0 },
            spacing: { after: 40 },
          }),
        );
      });
    }

    if (sec.metrics && sec.metrics.length > 0) {
      const tableRows = [
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Chỉ số', bold: true })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Giá trị', bold: true })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Ghi chú', bold: true })] })] }),
          ],
        }),
        ...sec.metrics.map(
          (m) =>
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph(m.label)] }),
                new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: m.value, bold: true })] })] }),
                new TableCell({ children: [new Paragraph(m.note || '')] }),
              ],
            }),
        ),
      ];
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        }),
      );
    }

    if (sec.tableHeaders && sec.tableHeaders.length > 0) {
      const headers = sec.tableHeaders;
      const rows = sec.tableRows || [];
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: headers.map(
                (h) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })] }),
              ),
            }),
            ...rows.map(
              (r) =>
                new TableRow({
                  children: headers.map((_, ci) => new TableCell({ children: [new Paragraph(String(r[ci] ?? ''))] })),
                }),
            ),
          ],
        }),
      );
    }
  });

  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [new TextRun({ text: report.headerText || 'LIFEMASTER ULTRA 4.0 — Report Studio', size: 18, color: '64748B' })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: `${report.footerText || 'LIFEMASTER ULTRA 4.0'}   •   Trang `, size: 18, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export function exportReportToXlsx(report: StudioReport): Buffer {
  const wb = XLSX.utils.book_new();

  const summaryRows: Array<Array<string | number>> = [
    ['Báo cáo', report.title],
    ['Tác giả', report.authorName || 'LIFEMASTER ULTRA 4.0'],
    ['Loại báo cáo', report.reportType],
    ['Ngày xuất', new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })],
    ['Tóm tắt', report.summary || ''],
    [],
    ['STT', 'Mục', 'Loại', 'Nội dung chính'],
  ];

  report.sections.forEach((sec, idx) => {
    summaryRows.push([
      idx + 1,
      sec.title,
      sec.sectionType,
      sec.content || (sec.bullets ? sec.bullets.join('; ') : ''),
    ]);
  });

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tong quan');

  let tableCount = 0;
  for (const sec of report.sections) {
    if (sec.tableHeaders && sec.tableHeaders.length > 0) {
      tableCount += 1;
      const rows = [sec.tableHeaders, ...(sec.tableRows || [])];
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const sheetName = (sec.title || `Bang ${tableCount}`).replace(/[\\/?*[\]:]/g, '').slice(0, 28) || `Bang ${tableCount}`;
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    } else if (sec.metrics && sec.metrics.length > 0) {
      tableCount += 1;
      const rows = [['Chỉ số', 'Giá trị', 'Ghi chú'], ...sec.metrics.map((m) => [m.label, m.value, m.note || ''])];
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const sheetName = (sec.title || `Chi so ${tableCount}`).replace(/[\\/?*[\]:]/g, '').slice(0, 28) || `Chi so ${tableCount}`;
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    }
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function exportReportToCsv(report: StudioReport): Buffer {
  const rows: string[][] = [
    ['Tiêu đề', 'Tác giả', 'Phân loại', 'Tóm tắt'],
    [report.title, report.authorName || 'LIFEMASTER ULTRA 4.0', report.reportType, report.summary || ''],
    [],
    ['Mục', 'Nội dung / Chỉ số', 'Chi tiết'],
  ];

  for (const sec of report.sections) {
    if (sec.content) {
      rows.push([sec.title, sec.content, '']);
    }
    if (sec.bullets) {
      for (const b of sec.bullets) rows.push([sec.title, b, 'Ý chính']);
    }
    if (sec.metrics) {
      for (const m of sec.metrics) rows.push([sec.title, `${m.label}: ${m.value}`, m.note || '']);
    }
    if (sec.tableHeaders) {
      rows.push(sec.tableHeaders);
      for (const tr of sec.tableRows || []) {
        rows.push(tr.map((c) => String(c ?? '')));
      }
    }
  }

  const csvBody = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return Buffer.from(`\uFEFF${csvBody}`, 'utf-8');
}
