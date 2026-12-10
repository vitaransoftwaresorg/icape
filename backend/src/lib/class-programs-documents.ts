import { existsSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { Response } from "express";
import { OLYMPIAD_YEAR_LABEL } from "./student-list-documents";

export type ClassProgramGradeRow = {
  grade: number;
  studentCount: number;
  imoCount: number;
  isoCount: number;
  ieoCount: number;
};

export type ClassProgramSchoolRow = {
  schoolCode: string;
  schoolName: string;
  city: string;
  state: string;
  grades: ClassProgramGradeRow[];
};

export type ClassProgramsFilterMeta = {
  olympiad?: string;
  grade?: number;
  schoolCode?: string;
  schoolName?: string;
  q?: string;
};

function resolveLogoPath() {
  const candidates = [
    path.join(process.cwd(), "assets/icape-logo.png"),
    path.join(__dirname, "../../assets/icape-logo.png"),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

function filterSummary(meta?: ClassProgramsFilterMeta) {
  const parts: string[] = [];
  if (meta?.olympiad) parts.push(`Olympiad: ${meta.olympiad}`);
  if (meta?.grade != null) parts.push(`Class: ${meta.grade}`);
  if (meta?.q?.trim()) parts.push(`Search: ${meta.q.trim()}`);
  return parts.length > 0 ? parts.join("  ·  ") : "All classes · All olympiads";
}

function schoolTotals(grades: ClassProgramGradeRow[]) {
  return grades.reduce(
    (acc, row) => {
      acc.studentCount += row.studentCount;
      acc.imoCount += row.imoCount;
      acc.isoCount += row.isoCount;
      acc.ieoCount += row.ieoCount;
      return acc;
    },
    { studentCount: 0, imoCount: 0, isoCount: 0, ieoCount: 0 },
  );
}

function filenameSlug(value: string) {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function classProgramsFilename(
  schools: ClassProgramSchoolRow[],
  filters?: ClassProgramsFilterMeta,
) {
  const singleSchool = schools.length === 1 ? schools[0] : null;
  const schoolLabel =
    singleSchool?.schoolName?.trim() ||
    filters?.schoolName?.trim() ||
    (schools.length === 1
      ? singleSchool?.schoolCode || filters?.schoolCode
      : undefined);
  const year = filenameSlug(OLYMPIAD_YEAR_LABEL);

  // Single school: SchoolName-2026-2027-class-programs.pdf
  if (schoolLabel) {
    return `${filenameSlug(schoolLabel)}-${year}-class-programs.pdf`;
  }

  // All schools
  return `i-cape-class-programs-${year}.pdf`;
}

export function buildClassProgramsPdfBuffer(
  schools: ClassProgramSchoolRow[],
  filters?: ClassProgramsFilterMeta,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "portrait",
      margin: 32,
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const NAVY = "#0D173B";
    const GOLD = "#D4AF37";
    const MUTED = "#5B6785";
    const INK = "#0F172A";
    const SOFT = "#F4F7FB";
    const BORDER = "#D5DCE8";
    const WHITE = "#FFFFFF";
    const BANNER = "#E8EEF8";

    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const margin = 32;
    const width = pageW - margin * 2;
    const logoPath = resolveLogoPath();
    const generatedAt = new Date().toLocaleString("en-IN");

    const cols = [
      { key: "class", label: "Class", w: 68 },
      { key: "imo", label: "IMO", w: 68 },
      { key: "iso", label: "ISO", w: 68 },
      { key: "ieo", label: "IEO", w: 68 },
      { key: "entries", label: "Total entries", w: 100 },
      { key: "students", label: "Students", w: 0 },
    ];
    {
      const fixed = cols.reduce((sum, col) => sum + col.w, 0);
      cols[5].w = Math.max(72, width - fixed);
    }

    const rowH = 20;
    const headerH = 22;
    const bannerH = 42;
    const schoolGap = 28;
    let y = margin;

    const xFor = (index: number) => {
      let x = margin;
      for (let i = 0; i < index; i++) x += cols[i].w;
      return x;
    };

    const estimateSchoolHeight = (school: ClassProgramSchoolRow) => {
      const gradeRows = Math.max(1, school.grades.length);
      return bannerH + 10 + headerH + (gradeRows + 1) * rowH;
    };

    const drawPageChrome = () => {
      y = margin;
      if (logoPath) {
        try {
          doc.image(logoPath, margin, y, { height: 32, fit: [100, 32] });
        } catch {
          /* logo optional */
        }
      }
      doc
        .fillColor(NAVY)
        .font("Helvetica-Bold")
        .fontSize(13)
        .text("Class programs", margin, y + 1, { align: "right", width });
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(8)
        .text(
          `i-CAPE Olympiad ${OLYMPIAD_YEAR_LABEL}  ·  IMO / ISO / IEO by class`,
          margin,
          y + 18,
          { align: "right", width },
        );
      y += 40;
      doc
        .moveTo(margin, y)
        .lineTo(margin + width, y)
        .lineWidth(1.5)
        .strokeColor(GOLD)
        .stroke();
      y += 10;
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(8)
        .text(
          `${schools.length} school${schools.length === 1 ? "" : "s"}  ·  ${filterSummary(filters)}  ·  Generated ${generatedAt}`,
          margin,
          y,
          { width },
        );
      y += 14;
    };

    const ensureSpace = (needed: number) => {
      if (y + needed <= pageH - margin) return false;
      doc.addPage();
      drawPageChrome();
      return true;
    };

    const drawTableHeader = () => {
      doc.rect(margin, y, width, headerH).fill(NAVY);
      doc.fillColor(WHITE).font("Helvetica-Bold").fontSize(8);
      cols.forEach((col, i) => {
        doc.text(col.label, xFor(i) + 5, y + 7, {
          width: col.w - 10,
          align: i === 0 ? "left" : "center",
        });
      });
      y += headerH;
    };

    const drawDataRow = (
      cells: string[],
      opts?: { alt?: boolean; total?: boolean },
    ) => {
      ensureSpace(rowH + 2);
      if (opts?.total) {
        doc.rect(margin, y, width, rowH).fill(NAVY);
        doc.fillColor(WHITE);
      } else if (opts?.alt) {
        doc.rect(margin, y, width, rowH).fill(SOFT);
        doc.fillColor(INK);
      } else {
        doc.fillColor(INK);
      }
      doc.font(opts?.total ? "Helvetica-Bold" : "Helvetica").fontSize(8);
      cells.forEach((text, i) => {
        doc.text(text, xFor(i) + 5, y + 6, {
          width: cols[i].w - 10,
          align: i === 0 ? "left" : "center",
          lineBreak: false,
          ellipsis: true,
        });
      });
      doc
        .lineWidth(0.5)
        .strokeColor(BORDER)
        .rect(margin, y, width, rowH)
        .stroke();
      y += rowH;
    };

    const drawSchoolBlock = (
      school: ClassProgramSchoolRow,
      schoolIndex: number,
    ) => {
      const location = [school.city, school.state].filter(Boolean).join(", ");
      doc.roundedRect(margin, y, width, bannerH, 5).fill(BANNER);
      doc.save().rect(margin, y, 4, bannerH).fill(NAVY).restore();

      doc
        .fillColor(NAVY)
        .font("Helvetica-Bold")
        .fontSize(12)
        .text(school.schoolName || school.schoolCode, margin + 12, y + 8, {
          width: width - 24,
          ellipsis: true,
          lineBreak: false,
        });
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(8)
        .text(
          `School ${schoolIndex + 1} of ${schools.length}  ·  Code: ${school.schoolCode}${location ? `  ·  ${location}` : ""}`,
          margin + 12,
          y + 26,
          { width: width - 24, ellipsis: true, lineBreak: false },
        );
      y += bannerH + 8;

      drawTableHeader();

      if (school.grades.length === 0) {
        drawDataRow(["No classes", "0", "0", "0", "0", "0"]);
      } else {
        school.grades.forEach((gradeRow, idx) => {
          const entries =
            gradeRow.imoCount + gradeRow.isoCount + gradeRow.ieoCount;
          drawDataRow(
            [
              `Class ${gradeRow.grade}`,
              String(gradeRow.imoCount),
              String(gradeRow.isoCount),
              String(gradeRow.ieoCount),
              String(entries),
              String(gradeRow.studentCount),
            ],
            { alt: idx % 2 === 1 },
          );
        });
      }

      const totals = schoolTotals(school.grades);
      const totalEntries = totals.imoCount + totals.isoCount + totals.ieoCount;
      drawDataRow(
        [
          "School total",
          String(totals.imoCount),
          String(totals.isoCount),
          String(totals.ieoCount),
          String(totalEntries),
          String(totals.studentCount),
        ],
        { total: true },
      );
    };

    if (schools.length === 0) {
      drawPageChrome();
      doc
        .fillColor(MUTED)
        .font("Helvetica")
        .fontSize(11)
        .text("No class program data for the selected filters.", margin, y);
      doc.end();
      return;
    }

    drawPageChrome();
    let schoolsOnPage = 0;

    schools.forEach((school, schoolIndex) => {
      const needed =
        estimateSchoolHeight(school) + (schoolsOnPage > 0 ? schoolGap : 0);

      // Keep packing schools with a clear gap; new page only when the next block won't fit.
      if (schoolsOnPage > 0 && y + needed > pageH - margin) {
        doc.addPage();
        drawPageChrome();
        schoolsOnPage = 0;
      } else if (schoolsOnPage > 0) {
        y += schoolGap / 2;
        doc
          .moveTo(margin + 8, y)
          .lineTo(margin + width - 8, y)
          .lineWidth(0.8)
          .strokeColor(BORDER)
          .stroke();
        y += schoolGap / 2;
      }

      drawSchoolBlock(school, schoolIndex);
      schoolsOnPage += 1;
    });

    doc.end();
  });
}

export async function writeClassProgramsPdf(
  res: Response,
  schools: ClassProgramSchoolRow[],
  filters?: ClassProgramsFilterMeta,
) {
  const filename = classProgramsFilename(schools, filters);
  const buffer = await buildClassProgramsPdfBuffer(schools, filters);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", String(buffer.length));
  res.status(200).send(buffer);
}
