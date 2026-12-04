/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DisciplineSettings, LateRecord } from '../types';
import {
  formatClassThai,
  formatFullName,
  formatThaiShortDate,
  getAcademicYearMonths,
  thaiMonthFull,
  toThaiDigits,
} from './disciplineUtils';
import {
  buildReportHeadingLine,
  DisciplineReportMode,
} from './disciplinePdf';

export interface DisciplineWordMonthOptions {
  settings: DisciplineSettings;
  academicYearTH: number;
  month: number;
  yearTH: number;
  records: LateRecord[];
  mode: DisciplineReportMode;
  showSignatureBlock?: boolean;
}

export interface DisciplineWordYearOptions {
  settings: DisciplineSettings;
  academicYearTH: number;
  records: LateRecord[];
  mode: DisciplineReportMode;
  showSignatureBlock?: boolean;
}

const TH_SARABUN_FONT = {
  ascii: 'TH Sarabun PSK',
  hAnsi: 'TH Sarabun PSK',
  cs: 'TH Sarabun PSK',
  eastAsia: 'TH Sarabun PSK',
};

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

async function buildMonthSectionChildren(
  docx: typeof import('docx'),
  params: {
    settings: DisciplineSettings;
    academicYearTH: number;
    month: number;
    yearTH: number;
    records: LateRecord[];
    mode: DisciplineReportMode;
    showSignatureBlock: boolean;
  }
) {
  const {
    AlignmentType,
    BorderStyle,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableLayoutType,
    TableRow,
    TextRun,
    VerticalAlign,
    WidthType,
  } = docx;

  const { settings, academicYearTH, month, yearTH, records, mode, showSignatureBlock } = params;
  const monthTitle = thaiMonthFull(month);
  const headingLine1 = buildReportHeadingLine(settings);
  const headingLine2 = `ประจำเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`;

  // Printable width for A4 (210mm) minus left 30mm and right 20mm = 160mm = 9071 twips
  const CONTENT_WIDTH_DXA = 9071;

  const thinBlack = {
    style: BorderStyle.SINGLE,
    size: 6, // 0.75 pt (1/8 pt units)
    color: '000000',
  };
  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'FFFFFF',
  };
  const cellMarginsStandard = { top: 35, bottom: 35, left: 100, right: 100 };
  const cellMarginsDetailed = { top: 35, bottom: 35, left: 75, right: 75 };

  const makeRun = (text: string, opts?: { bold?: boolean; sizePt?: number }) =>
    new TextRun({
      text,
      font: TH_SARABUN_FONT,
      size: (opts?.sizePt ?? 16) * 2, // Word half-points
      bold: opts?.bold ?? false,
      color: '000000',
    });

  const makeCellPara = (
    text: string,
    align: (typeof AlignmentType)[keyof typeof AlignmentType],
    opts?: { bold?: boolean; sizePt?: number }
  ) =>
    new Paragraph({
      alignment: align,
      spacing: { before: 0, after: 0, line: 240 },
      children: [makeRun(text, opts)],
    });

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  if (mode === 'standard') {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20, line: 250 },
        children: [makeRun(headingLine1, { bold: true, sizePt: 18 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 180, line: 250 },
        children: [makeRun(headingLine2, { bold: true, sizePt: 18 })],
      })
    );

    const colWidths = [1633, 4354, 3084]; // 18%, 48%, 34% summing to 9071 dxa
    const rows: Array<InstanceType<typeof TableRow>> = [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: colWidths[0], type: WidthType.DXA },
            margins: cellMarginsStandard,
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
            children: [makeCellPara('วันที่', AlignmentType.CENTER, { bold: true })],
          }),
          new TableCell({
            width: { size: colWidths[1], type: WidthType.DXA },
            margins: cellMarginsStandard,
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
            children: [makeCellPara('ชื่อ - สกุล', AlignmentType.CENTER, { bold: true })],
          }),
          new TableCell({
            width: { size: colWidths[2], type: WidthType.DXA },
            margins: cellMarginsStandard,
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
            children: [makeCellPara('ระดับชั้น', AlignmentType.CENTER, { bold: true })],
          }),
        ],
      }),
    ];

    if (records.length === 0) {
      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 3,
              width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
              margins: { top: 240, bottom: 240, left: 100, right: 100 },
              verticalAlign: VerticalAlign.CENTER,
              borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
              children: [
                makeCellPara(
                  `ไม่มีรายการนักเรียนเข้าแถวสายในเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`,
                  AlignmentType.CENTER
                ),
              ],
            }),
          ],
        })
      );
    } else {
      records.forEach((rec, idx) => {
        const prevDate = idx > 0 ? records[idx - 1].date : null;
        const isFirstOfDate = rec.date !== prevDate;
        const s = rec.studentSnapshot;

        rows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: colWidths[0], type: WidthType.DXA },
                margins: cellMarginsStandard,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [
                  makeCellPara(
                    isFirstOfDate ? formatThaiShortDate(rec.date) : '',
                    AlignmentType.CENTER
                  ),
                ],
              }),
              new TableCell({
                width: { size: colWidths[1], type: WidthType.DXA },
                margins: cellMarginsStandard,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [
                  makeCellPara(
                    formatFullName(s.prefix, s.firstName, s.lastName),
                    AlignmentType.LEFT
                  ),
                ],
              }),
              new TableCell({
                width: { size: colWidths[2], type: WidthType.DXA },
                margins: cellMarginsStandard,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [
                  makeCellPara(formatClassThai(s.level, s.room), AlignmentType.LEFT),
                ],
              }),
            ],
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: colWidths,
        rows,
      })
    );
  } else {
    // Detailed 6-column mode
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20, line: 245 },
        children: [makeRun(headingLine1, { bold: true, sizePt: 18 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20, line: 240 },
        children: [makeRun(headingLine2, { bold: true, sizePt: 16 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 160, line: 240 },
        children: [
          makeRun(
            `ปีการศึกษา ${toThaiDigits(academicYearTH)} · โรงเรียนสาธิตมหาวิทยาลัยพะเยา · ฝ่ายวินัยนักเรียน องค์การนักเรียน`,
            { sizePt: 14 }
          ),
        ],
      })
    );

    const colWidths = [1451, 544, 2993, 2268, 635, 1180]; // 16%, 6%, 33%, 25%, 7%, 13% = 9071 dxa
    const headerShading = { fill: 'F3F3F3', type: ShadingType.CLEAR, color: 'auto' };
    const headers = ['วัน/เดือน/ปี', 'ที่', 'ชื่อ - สกุล', 'ระดับชั้น', 'ครั้งที่', 'หมายเหตุ'];

    const rows: Array<InstanceType<typeof TableRow>> = [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: headers.map(
          (title, i) =>
            new TableCell({
              width: { size: colWidths[i], type: WidthType.DXA },
              margins: cellMarginsDetailed,
              verticalAlign: VerticalAlign.CENTER,
              shading: headerShading,
              borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
              children: [makeCellPara(title, AlignmentType.CENTER, { bold: true })],
            })
        ),
      }),
    ];

    if (records.length === 0) {
      rows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 6,
              width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
              margins: { top: 240, bottom: 240, left: 100, right: 100 },
              verticalAlign: VerticalAlign.CENTER,
              borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
              children: [
                makeCellPara(
                  `ไม่มีรายการนักเรียนเข้าแถวสายในเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`,
                  AlignmentType.CENTER
                ),
              ],
            }),
          ],
        })
      );
    } else {
      records.forEach((rec, idx) => {
        const prevDate = idx > 0 ? records[idx - 1].date : null;
        const nextDate = idx < records.length - 1 ? records[idx + 1].date : null;
        const isFirstOfDate = rec.date !== prevDate;
        const hasNextSameDate = rec.date === nextDate;
        const s = rec.studentSnapshot;

        rows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: colWidths[0], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: {
                  top: isFirstOfDate ? thinBlack : noBorder,
                  bottom: hasNextSameDate ? noBorder : thinBlack,
                  left: thinBlack,
                  right: thinBlack,
                },
                children: [
                  makeCellPara(
                    isFirstOfDate ? formatThaiShortDate(rec.date) : '',
                    AlignmentType.CENTER
                  ),
                ],
              }),
              new TableCell({
                width: { size: colWidths[1], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [makeCellPara(toThaiDigits(idx + 1), AlignmentType.CENTER)],
              }),
              new TableCell({
                width: { size: colWidths[2], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [
                  makeCellPara(
                    formatFullName(s.prefix, s.firstName, s.lastName),
                    AlignmentType.LEFT
                  ),
                ],
              }),
              new TableCell({
                width: { size: colWidths[3], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [
                  makeCellPara(formatClassThai(s.level, s.room), AlignmentType.LEFT),
                ],
              }),
              new TableCell({
                width: { size: colWidths[4], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [makeCellPara(toThaiDigits(rec.seq), AlignmentType.CENTER)],
              }),
              new TableCell({
                width: { size: colWidths[5], type: WidthType.DXA },
                margins: cellMarginsDetailed,
                verticalAlign: VerticalAlign.CENTER,
                borders: { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack },
                children: [makeCellPara(rec.note || '', AlignmentType.LEFT)],
              }),
            ],
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: colWidths,
        rows,
      })
    );

    const uniqueStudents = new Set(records.map((r) => r.studentId)).size;
    const distinctDays = new Set(records.map((r) => r.date)).size;

    children.push(
      new Paragraph({
        spacing: { before: 140, after: 0, line: 240 },
        children: [
          makeRun(`สรุปประจำเดือน${monthTitle}: `, { bold: true }),
          makeRun(
            `รวมทั้งหมด ${toThaiDigits(records.length)} รายการ · นักเรียน ${toThaiDigits(
              uniqueStudents
            )} คน · จำนวน ${toThaiDigits(distinctDays)} วันที่มีการบันทึก  `
          ),
          makeRun(
            `(ความผิดขั้นเบา ข้อ ๒๐.๑ · สะสมทั้งปีการศึกษา ${toThaiDigits(academicYearTH)})`,
            { sizePt: 13 }
          ),
        ],
      })
    );
  }

  if (showSignatureBlock) {
    const halfWidth = Math.floor(CONTENT_WIDTH_DXA / 2);
    children.push(
      new Paragraph({ spacing: { before: 340, after: 0 }, children: [] }),
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: [halfWidth, CONTENT_WIDTH_DXA - halfWidth],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: halfWidth, type: WidthType.DXA },
                borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                children: [
                  makeCellPara('ลงชื่อ................................................ผู้บันทึก', AlignmentType.CENTER),
                  makeCellPara('(................................................)', AlignmentType.CENTER),
                  makeCellPara('ฝ่ายวินัยนักเรียน องค์การนักเรียน', AlignmentType.CENTER),
                ],
              }),
              new TableCell({
                width: { size: CONTENT_WIDTH_DXA - halfWidth, type: WidthType.DXA },
                borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                children: [
                  makeCellPara('ลงชื่อ................................................ผู้รับรอง', AlignmentType.CENTER),
                  makeCellPara('(................................................)', AlignmentType.CENTER),
                  makeCellPara('ครูที่ปรึกษาองค์การนักเรียน / งานกิจการนักเรียน', AlignmentType.CENTER),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  return children;
}

function getA4OfficialPageProps(docx: typeof import('docx')) {
  const { convertMillimetersToTwip, PageOrientation } = docx;
  return {
    size: {
      orientation: PageOrientation.PORTRAIT,
      width: convertMillimetersToTwip(210),
      height: convertMillimetersToTwip(297),
    },
    // ขอบกระดาษมาตรฐานราชการไทย: บน 2.5 ซม., ซ้าย 3 ซม., ล่าง 2 ซม., ขวา 2 ซม.
    margin: {
      top: convertMillimetersToTwip(25),
      left: convertMillimetersToTwip(30),
      bottom: convertMillimetersToTwip(20),
      right: convertMillimetersToTwip(20),
    },
  };
}

/**
 * ส่งออกรายงานประจำเดือนเป็นไฟล์ Word (.docx) ฟอนต์ TH Sarabun PSK (18pt/16pt)
 * ขอบกระดาษ บน 2.5 ซม., ซ้าย 3 ซม., ล่าง 2 ซม., ขวา 2 ซม.
 */
export async function downloadDisciplineReportWord(
  options: DisciplineWordMonthOptions
): Promise<string> {
  const docx = await import('docx');
  const { Document, Packer } = docx;

  const children = await buildMonthSectionChildren(docx, {
    ...options,
    showSignatureBlock: Boolean(options.showSignatureBlock),
  });

  const doc = new Document({
    creator: 'ฝ่ายวินัยนักเรียน องค์การนักเรียน โรงเรียนสาธิตมหาวิทยาลัยพะเยา',
    title: `${buildReportHeadingLine(options.settings)} ประจำเดือน${thaiMonthFull(
      options.month
    )} พ.ศ. ${toThaiDigits(options.yearTH)}`,
    styles: {
      default: {
        document: {
          run: {
            font: TH_SARABUN_FONT,
            size: 32, // 16pt
            color: '000000',
          },
        },
      },
    },
    sections: [
      {
        properties: { page: getA4OfficialPageProps(docx) },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const monthTitle = thaiMonthFull(options.month);
  const suffix = options.mode === 'detailed' ? '-แบบละเอียด' : '';
  const filename = `รายชื่อนักเรียนเข้าแถวสาย-${monthTitle}-${options.yearTH}${suffix}.docx`;
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * ส่งออกรายงานทั้งปีการศึกษาเป็นไฟล์ Word (.docx) แยกหน้าตามเดือนที่มีบันทึก
 * ฟอนต์ TH Sarabun PSK (18pt/16pt) ขอบกระดาษ 2.5 / 3 / 2 / 2 ซม.
 */
export async function downloadAcademicYearWord(
  options: DisciplineWordYearOptions
): Promise<string> {
  const docx = await import('docx');
  const { Document, Packer } = docx;

  const { settings, academicYearTH, records, mode, showSignatureBlock = false } = options;

  const byMonthKey = new Map<string, LateRecord[]>();
  for (const rec of records) {
    const arr = byMonthKey.get(rec.monthKey);
    if (arr) arr.push(rec);
    else byMonthKey.set(rec.monthKey, [rec]);
  }

  const orderedMonths = getAcademicYearMonths(academicYearTH, settings.academicYearStart);
  const activeMonths = orderedMonths.filter((m) => (byMonthKey.get(m.monthKey)?.length || 0) > 0);

  const pageProps = getA4OfficialPageProps(docx);
  const sections = [];

  for (const m of activeMonths) {
    const monthRecs = [...(byMonthKey.get(m.monthKey) || [])].sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      const lvlCmp = a.studentSnapshot.level - b.studentSnapshot.level;
      if (lvlCmp !== 0) return lvlCmp;
      const roomCmp = a.studentSnapshot.room - b.studentSnapshot.room;
      if (roomCmp !== 0) return roomCmp;
      const nameCmp = a.studentSnapshot.firstName.localeCompare(
        b.studentSnapshot.firstName,
        'th'
      );
      if (nameCmp !== 0) return nameCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    const children = await buildMonthSectionChildren(docx, {
      settings,
      academicYearTH,
      month: m.month,
      yearTH: m.yearTH,
      records: monthRecs,
      mode,
      showSignatureBlock,
    });

    sections.push({
      properties: { page: pageProps },
      children,
    });
  }

  const doc = new Document({
    creator: 'ฝ่ายวินัยนักเรียน องค์การนักเรียน โรงเรียนสาธิตมหาวิทยาลัยพะเยา',
    title: `รายชื่อนักเรียนเข้าแถวสาย ประจำปีการศึกษา ${toThaiDigits(academicYearTH)}`,
    styles: {
      default: {
        document: {
          run: {
            font: TH_SARABUN_FONT,
            size: 32,
            color: '000000',
          },
        },
      },
    },
    sections,
  });

  const blob = await Packer.toBlob(doc);
  const suffix = mode === 'detailed' ? '-แบบละเอียด' : '';
  const filename = `รายชื่อนักเรียนเข้าแถวสาย-ปีการศึกษา-${academicYearTH}${suffix}.docx`;
  triggerBlobDownload(blob, filename);
  return filename;
}
