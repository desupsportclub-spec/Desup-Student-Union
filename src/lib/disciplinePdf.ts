/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DisciplineSettings, LateRecord } from '../types';
import {
  formatClassThai,
  formatCutoffTimeThai,
  formatFullName,
  formatThaiShortDate,
  thaiMonthFull,
  toThaiDigits,
} from './disciplineUtils';

export type DisciplineReportMode = 'standard' | 'detailed';

export interface DisciplinePdfOptions {
  settings: DisciplineSettings;
  academicYearTH: number;
  month: number;
  yearTH: number;
  records: LateRecord[];
  mode: DisciplineReportMode;
  showSignatureBlock?: boolean;
}

/**
 * สร้างข้อความหัวรายงานบรรทัดแรกให้ตรงตามตัวอย่างโรงเรียน
 * เช่น "รายชื่อนักเรียนเข้าแถวสายหลังเวลา ๐๗.๕๐ น."
 */
export function buildReportHeadingLine(settings: DisciplineSettings): string {
  const baseTitle = (settings.reportTitle || 'รายชื่อนักเรียนเข้าแถวสายหลังเวลา').trim();
  const cutoffThai = formatCutoffTimeThai(settings.cutoffTime);
  if (baseTitle.includes('น.')) {
    return baseTitle;
  }
  if (baseTitle.includes('หลังเวลา')) {
    return `${baseTitle} ${cutoffThai}`;
  }
  return `${baseTitle}หลังเวลา ${cutoffThai}`;
}

interface PdfMakeRuntime {
  addVirtualFileSystem: (vfs: Record<string, string>) => void;
  setFonts: (fonts: Record<string, Record<string, string>>) => void;
  createPdf: (docDef: unknown) => {
    getBlob: (cb?: (blob: Blob) => void) => Promise<Blob> | void;
  };
}

let cachedFontVfs: Record<string, string> | null = null;
let initializedPdfMake: PdfMakeRuntime | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function loadThSarabunPskVfs(): Promise<Record<string, string>> {
  if (cachedFontVfs) return cachedFontVfs;

  const [regRes, boldRes] = await Promise.all([
    fetch('/fonts/THSarabunPSK.ttf'),
    fetch('/fonts/THSarabunPSK-Bold.ttf'),
  ]);

  if (!regRes.ok || !boldRes.ok) {
    throw new Error('ไม่พบไฟล์ฟอนต์ TH Sarabun PSK (/fonts/THSarabunPSK.ttf)');
  }

  const [regBuf, boldBuf] = await Promise.all([
    regRes.arrayBuffer(),
    boldRes.arrayBuffer(),
  ]);

  cachedFontVfs = {
    'THSarabunPSK.ttf': arrayBufferToBase64(regBuf),
    'THSarabunPSK-Bold.ttf': arrayBufferToBase64(boldBuf),
  };
  return cachedFontVfs;
}

async function getPdfMake(): Promise<PdfMakeRuntime> {
  if (initializedPdfMake) return initializedPdfMake;

  const [pdfMakeMod, vfs] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    loadThSarabunPskVfs(),
  ]);

  const instance = ((pdfMakeMod as { default?: PdfMakeRuntime }).default ||
    (pdfMakeMod as unknown as PdfMakeRuntime)) as PdfMakeRuntime;

  instance.addVirtualFileSystem(vfs);
  instance.setFonts({
    THSarabunPSK: {
      normal: 'THSarabunPSK.ttf',
      bold: 'THSarabunPSK-Bold.ttf',
      italics: 'THSarabunPSK.ttf',
      bolditalics: 'THSarabunPSK-Bold.ttf',
    },
  });

  initializedPdfMake = instance;
  return instance;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * สร้างและดาวน์โหลดไฟล์ PDF รายงานรายเดือนด้วยฟอนต์ TH Sarabun PSK แท้ (ฝังฟอนต์ใน PDF)
 * - ใช้ pdfmake (fontkit OpenType shaping) จึงไม่มีปัญหาวรรณยุกต์/สระไทยลอยหรือซ้อนทับ
 * - รองรับทั้งแบบมาตรฐาน (3 คอลัมน์ตามเอกสารตัวอย่างโรงเรียน) และแบบละเอียด (6 คอลัมน์)
 */
export async function downloadDisciplineReportPdf(
  options: DisciplinePdfOptions
): Promise<string> {
  const {
    settings,
    academicYearTH,
    month,
    yearTH,
    records,
    mode,
    showSignatureBlock = false,
  } = options;

  const pdfMake = await getPdfMake();
  const monthTitle = thaiMonthFull(month);
  const headingLine1 = buildReportHeadingLine(settings);
  const headingLine2 = `ประจำเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`;

  const uniqueStudentsCount = new Set(records.map((r) => r.studentId)).size;
  const distinctDaysCount = new Set(records.map((r) => r.date)).size;

  const content: unknown[] = [];

  if (mode === 'standard') {
    // 1:1 ตามเอกสารตัวอย่างโรงเรียน (หัวข้อ 18pt ตัวหนา 2 บรรทัด · ตาราง 3 คอลัมน์ พื้นขาว เส้นดำคมชัด 16pt)
    content.push(
      {
        text: headingLine1,
        fontSize: 18,
        bold: true,
        alignment: 'center',
        lineHeight: 1.12,
        margin: [0, 0, 0, 1],
      },
      {
        text: headingLine2,
        fontSize: 18,
        bold: true,
        alignment: 'center',
        lineHeight: 1.12,
        margin: [0, 0, 0, 10],
      }
    );

    const bodyRows: unknown[][] = [
      [
        { text: 'วันที่', bold: true, alignment: 'center' },
        { text: 'ชื่อ - สกุล', bold: true, alignment: 'center' },
        { text: 'ระดับชั้น', bold: true, alignment: 'center' },
      ],
    ];

    if (records.length === 0) {
      bodyRows.push([
        {
          text: `ไม่มีรายการนักเรียนเข้าแถวสายในเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`,
          colSpan: 3,
          alignment: 'center',
          margin: [0, 14, 0, 14],
        },
        {},
        {},
      ]);
    } else {
      records.forEach((rec, idx) => {
        const prevDate = idx > 0 ? records[idx - 1].date : null;
        const isFirstOfDate = rec.date !== prevDate;
        const s = rec.studentSnapshot;

        bodyRows.push([
          {
            text: isFirstOfDate ? formatThaiShortDate(rec.date) : '',
            alignment: 'center',
            noWrap: true,
          },
          {
            text: formatFullName(s.prefix, s.firstName, s.lastName),
            alignment: 'left',
          },
          {
            text: formatClassThai(s.level, s.room),
            alignment: 'left',
          },
        ]);
      });
    }

    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['18%', '48%', '34%'],
        body: bodyRows,
      },
      layout: {
        hLineWidth: () => 0.65,
        vLineWidth: () => 0.65,
        hLineColor: () => '#000000',
        vLineColor: () => '#000000',
        paddingLeft: () => 6,
        paddingRight: () => 6,
        paddingTop: () => 1.5,
        paddingBottom: () => 1.5,
      },
    });
  } else {
    // แบบละเอียด (6 คอลัมน์: วัน/เดือน/ปี | ที่ | ชื่อ - สกุล | ระดับชั้น | ครั้งที่ | หมายเหตุ + สรุปท้ายตาราง)
    content.push(
      {
        text: headingLine1,
        fontSize: 18,
        bold: true,
        alignment: 'center',
        lineHeight: 1.12,
        margin: [0, 0, 0, 1],
      },
      {
        text: headingLine2,
        fontSize: 16,
        bold: true,
        alignment: 'center',
        lineHeight: 1.12,
        margin: [0, 0, 0, 1],
      },
      {
        text: `ปีการศึกษา ${toThaiDigits(academicYearTH)} · โรงเรียนสาธิตมหาวิทยาลัยพะเยา · ฝ่ายวินัยนักเรียน องค์การนักเรียน`,
        fontSize: 14,
        alignment: 'center',
        margin: [0, 0, 0, 9],
      }
    );

    const bodyRows: unknown[][] = [
      [
        { text: 'วัน/เดือน/ปี', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
        { text: 'ที่', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
        { text: 'ชื่อ - สกุล', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
        { text: 'ระดับชั้น', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
        { text: 'ครั้งที่', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
        { text: 'หมายเหตุ', bold: true, alignment: 'center', fillColor: '#f3f3f3' },
      ],
    ];

    if (records.length === 0) {
      bodyRows.push([
        {
          text: `ไม่มีรายการนักเรียนเข้าแถวสายในเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`,
          colSpan: 6,
          alignment: 'center',
          margin: [0, 14, 0, 14],
        },
        {},
        {},
        {},
        {},
        {},
      ]);
    } else {
      records.forEach((rec, idx) => {
        const prevDate = idx > 0 ? records[idx - 1].date : null;
        const nextDate = idx < records.length - 1 ? records[idx + 1].date : null;
        const isFirstOfDate = rec.date !== prevDate;
        const hasNextSameDate = rec.date === nextDate;
        const s = rec.studentSnapshot;

        bodyRows.push([
          {
            text: isFirstOfDate ? formatThaiShortDate(rec.date) : '',
            alignment: 'center',
            noWrap: true,
            border: [true, isFirstOfDate, true, !hasNextSameDate],
          },
          { text: toThaiDigits(idx + 1), alignment: 'center' },
          {
            text: formatFullName(s.prefix, s.firstName, s.lastName),
            alignment: 'left',
          },
          {
            text: formatClassThai(s.level, s.room),
            alignment: 'left',
          },
          { text: toThaiDigits(rec.seq), alignment: 'center' },
          { text: rec.note || '', alignment: 'left' },
        ]);
      });
    }

    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['15%', '6%', '34%', '25%', '7%', '13%'],
        body: bodyRows,
      },
      layout: {
        hLineWidth: () => 0.65,
        vLineWidth: () => 0.65,
        hLineColor: () => '#000000',
        vLineColor: () => '#000000',
        paddingLeft: () => 4.5,
        paddingRight: () => 4.5,
        paddingTop: () => 1.5,
        paddingBottom: () => 1.5,
      },
    });

    content.push({
      margin: [0, 8, 0, 0],
      text: [
        { text: `สรุปประจำเดือน${monthTitle}: `, bold: true },
        `รวมทั้งหมด ${toThaiDigits(records.length)} รายการ · นักเรียน ${toThaiDigits(uniqueStudentsCount)} คน · จำนวน ${toThaiDigits(distinctDaysCount)} วันที่มีการบันทึก  `,
        {
          text: `(ความผิดขั้นเบา ข้อ ๒๐.๑ · สะสมทั้งปีการศึกษา ${toThaiDigits(academicYearTH)})`,
          fontSize: 13,
        },
      ],
    });
  }

  if (showSignatureBlock) {
    content.push({
      margin: [0, 26, 0, 0],
      unbreakable: true,
      columns: [
        {
          width: '*',
          alignment: 'center',
          stack: [
            'ลงชื่อ....................................................ผู้บันทึก',
            '(....................................................)',
            'ฝ่ายวินัยนักเรียน องค์การนักเรียน',
          ],
        },
        {
          width: '*',
          alignment: 'center',
          stack: [
            'ลงชื่อ....................................................ผู้รับรอง',
            '(....................................................)',
            'ครูที่ปรึกษาองค์การนักเรียน / งานกิจการนักเรียน',
          ],
        },
      ],
    });
  }

  const docDefinition = {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    // ขอบกระดาษมาตรฐานราชการไทย: บน 2.5 ซม., ซ้าย 3 ซม., ล่าง 2 ซม., ขวา 2 ซม.
    // pdfmake order = [left, top, right, bottom] (1 cm = 28.3465 pt)
    pageMargins: [85.04, 70.87, 56.69, 56.69],
    defaultStyle: {
      font: 'THSarabunPSK',
      fontSize: 16,
      lineHeight: 1.08,
      color: '#000000',
    },
    info: {
      title: `${headingLine1} ${headingLine2}`,
      author: 'ฝ่ายวินัยนักเรียน องค์การนักเรียน โรงเรียนสาธิตมหาวิทยาลัยพะเยา',
    },
    content,
  };

  const pdfDoc = pdfMake.createPdf(docDefinition);
  const blob: Blob = await new Promise<Blob>((resolve, reject) => {
    try {
      const maybePromise = pdfDoc.getBlob((result: Blob) => resolve(result));
      if (maybePromise && typeof (maybePromise as Promise<Blob>).then === 'function') {
        (maybePromise as Promise<Blob>).then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });

  const suffix = mode === 'detailed' ? '-แบบละเอียด' : '';
  const filename = `รายชื่อนักเรียนเข้าแถวสาย-${monthTitle}-${yearTH}${suffix}.pdf`;
  triggerBlobDownload(blob, filename);
  return filename;
}
