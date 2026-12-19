import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { PDFParse } from 'pdf-parse';
import type { DocumentCitation, DocumentTablePreview } from '../src/types/lifemaster.ts';

export interface ParsedDocumentOutput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  extractedText: string;
  summary: string;
  citations: DocumentCitation[];
  tables: DocumentTablePreview[];
  warnings: string[];
}

const MAX_EXTRACTED_CHARS = 70000;

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'tai-lieu.txt';
  return base.replace(/[\r\n\t\x00-\x1f\x7f<>:"|?*]/g, '_').slice(0, 180) || 'tai-lieu.txt';
}

function summarizeTextLocally(fileName: string, text: string, pageCount: number, tablesCount: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return `Tệp "${fileName}" đã được tiếp nhận (${pageCount} phần), nhưng không trích xuất được văn bản đọc trực tiếp.`;
  }
  const snippet = clean.slice(0, 320);
  const words = clean.split(' ').filter(Boolean).length;
  const tableNote = tablesCount > 0 ? ` • ${tablesCount} bảng dữ liệu` : '';
  return `Tệp "${fileName}" gồm khoảng ${words.toLocaleString('vi-VN')} từ (${pageCount} trang/mục${tableNote}). Trích đoạn mở đầu: "${snippet}${clean.length > 320 ? '…' : ''}"`;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTextFromSlideXml(xml: string): string {
  const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [];
  return matches
    .map((tag) => decodeXmlEntities(tag.replace(/<[^>]+>/g, '')))
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export async function parseUploadedDocument(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<ParsedDocumentOutput> {
  const safeName = sanitizeFileName(params.fileName);
  const lowerName = safeName.toLowerCase();
  const mime = (params.mimeType || 'application/octet-stream').toLowerCase();
  const sizeBytes = params.buffer.byteLength;
  const warnings: string[] = [];
  const citations: DocumentCitation[] = [];
  const tables: DocumentTablePreview[] = [];
  let pageCount = 1;
  let extractedText = '';

  try {
    // PDF parsing (pdf-parse v2)
    if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      const parser = new PDFParse({ data: params.buffer });
      try {
        const result = await parser.getText();
        pageCount = result.total || result.pages?.length || 1;
        if (Array.isArray(result.pages) && result.pages.length > 0) {
          for (const p of result.pages.slice(0, 30)) {
            const pageText = (p.text || '').trim();
            if (pageText) {
              citations.push({
                label: `Trang ${p.num}`,
                excerpt: pageText.slice(0, 220),
              });
            }
          }
        }
        extractedText = (result.text || '').trim();
        if (!extractedText) {
          warnings.push('Tệp PDF có thể là bản quét hình ảnh (cần OCR nâng cao để đọc chữ).');
        }
      } finally {
        await parser.destroy().catch(() => {});
      }
    }
    // DOCX parsing
    else if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lowerName.endsWith('.docx')
    ) {
      const result = await mammoth.extractRawText({ buffer: params.buffer });
      extractedText = (result.value || '').trim();
      if (result.messages?.length) {
        warnings.push(...result.messages.slice(0, 3).map((m) => m.message));
      }
      const paragraphs = extractedText.split(/\n{2,}/).filter((p) => p.trim().length > 20);
      pageCount = Math.max(1, Math.ceil(paragraphs.length / 6));
      paragraphs.slice(0, 10).forEach((para, idx) => {
        citations.push({
          label: `Đoạn ${idx + 1}`,
          excerpt: para.trim().slice(0, 220),
        });
      });
    }
    // XLSX / XLS / CSV parsing
    else if (
      mime.includes('spreadsheet') ||
      mime.includes('excel') ||
      mime === 'text/csv' ||
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xls') ||
      lowerName.endsWith('.csv')
    ) {
      const workbook = XLSX.read(params.buffer, { type: 'buffer' });
      pageCount = workbook.SheetNames.length || 1;
      const sheetTexts: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 10)) {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' });
        if (rows.length === 0) continue;
        const headers = (rows[0] || []).map((c) => String(c ?? '').trim());
        const dataRows = rows.slice(1, 31).map((r) =>
          headers.map((_, idx) => String(r[idx] ?? '').trim()),
        );
        tables.push({
          name: sheetName,
          headers: headers.slice(0, 12),
          rows: dataRows.map((r) => r.slice(0, 12)),
        });
        const textBlock = [
          `[Sheet: ${sheetName}]`,
          headers.join(' | '),
          ...dataRows.slice(0, 25).map((r) => r.join(' | ')),
        ].join('\n');
        sheetTexts.push(textBlock);
        citations.push({
          label: `Sheet: ${sheetName}`,
          excerpt: `${rows.length} dòng × ${headers.length} cột — Cột chính: ${headers.slice(0, 6).join(', ')}`,
        });
      }
      extractedText = sheetTexts.join('\n\n');
    }
    // PPTX parsing via JSZip
    else if (
      mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      lowerName.endsWith('.pptx')
    ) {
      const zip = await JSZip.loadAsync(params.buffer);
      const slideFiles = Object.keys(zip.files)
        .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
          const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
          return na - nb;
        });
      pageCount = slideFiles.length || 1;
      const slideTexts: string[] = [];
      for (let i = 0; i < Math.min(slideFiles.length, 60); i++) {
        const xml = await zip.files[slideFiles[i]].async('string');
        const txt = extractTextFromSlideXml(xml);
        if (txt) {
          slideTexts.push(`[Slide ${i + 1}] ${txt}`);
          if (citations.length < 20) {
            citations.push({
              label: `Slide ${i + 1}`,
              excerpt: txt.slice(0, 220),
            });
          }
        }
      }
      extractedText = slideTexts.join('\n\n');
      if (!extractedText) {
        warnings.push('Bản trình chiếu không có văn bản trong slide (có thể chủ yếu là hình ảnh).');
      }
    }
    // Plain text / Markdown / JSON
    else if (
      mime.startsWith('text/') ||
      mime === 'application/json' ||
      /\.(txt|md|json|log)$/i.test(lowerName)
    ) {
      extractedText = params.buffer.toString('utf-8').trim();
      const lines = extractedText.split(/\r?\n/).filter(Boolean);
      pageCount = Math.max(1, Math.ceil(lines.length / 45));
      for (let i = 0; i < Math.min(lines.length, 8); i += 2) {
        citations.push({
          label: `Dòng ${i + 1}`,
          excerpt: lines[i].slice(0, 220),
        });
      }
    }
    // Images
    else if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lowerName)) {
      pageCount = 1;
      extractedText = `[Tệp hình ảnh: ${safeName}, dung lượng ${(sizeBytes / 1024).toFixed(1)} KB]`;
      citations.push({
        label: 'Hình ảnh',
        excerpt: `Ảnh đính kèm "${safeName}" (${(sizeBytes / 1024).toFixed(1)} KB).`,
      });
      warnings.push('Tệp hình ảnh không chứa lớp văn bản trực tiếp; hãy gửi kèm LUMI AI nếu cần phân tích chi tiết.');
    } else {
      warnings.push('Định dạng tệp chưa hỗ trợ trích xuất tự động; chỉ lưu trữ thông tin mô tả.');
      extractedText = `[Tệp: ${safeName}]`;
    }
  } catch (err) {
    warnings.push(`Không thể trích xuất đầy đủ nội dung: ${err instanceof Error ? err.message : 'lỗi đọc tệp'}`);
  }

  const boundedText = extractedText.slice(0, MAX_EXTRACTED_CHARS);
  if (extractedText.length > MAX_EXTRACTED_CHARS) {
    warnings.push(`Nội dung quá dài đã được cắt an toàn ở ${MAX_EXTRACTED_CHARS.toLocaleString('vi-VN')} ký tự.`);
  }

  return {
    fileName: safeName,
    mimeType: params.mimeType || 'application/octet-stream',
    sizeBytes,
    pageCount,
    extractedText: boundedText,
    summary: summarizeTextLocally(safeName, boundedText, pageCount, tables.length),
    citations,
    tables,
    warnings,
  };
}
