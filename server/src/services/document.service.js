import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export function streamPdf(res, filename, builder) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  doc.pipe(res);
  builder(doc);
  doc.end();
}

export function pdfHeading(doc, title, subtitle) {
  doc.fontSize(16).text(title);
  if (subtitle) doc.fontSize(10).fillColor('#555555').text(subtitle);
  doc.fillColor('#000000').moveDown(0.6);
}

export function pdfTable(doc, { headers, rows, widths }) {
  if (!rows.length) {
    doc.fontSize(10).text('No records for the selected filters.');
    return;
  }
  doc.fontSize(9);
  const drawRow = (values, isHeader = false) => {
    let x = doc.page.margins.left;
    const y = doc.y;
    const height = 20;
    values.forEach((value, index) => {
      const width = widths?.[index] || (doc.page.width - doc.page.margins.left * 2) / values.length;
      doc
        .font(isHeader ? 'Helvetica-Bold' : 'Helvetica')
        .text(String(value ?? '—'), x + 2, y + 4, { width: width - 4, height: height - 4, ellipsis: true, lineBreak: false });
      x += width;
    });
    doc.y = y + height;
  };
  drawRow(headers, true);
  doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.left, doc.y).stroke();
  rows.forEach((row) => {
    if (doc.y > doc.page.height - 70) doc.addPage();
    drawRow(row);
  });
}

export async function streamExcel(res, filename, builder) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Madrasa Management System';
  workbook.created = new Date();
  await builder(workbook);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
  res.end();
}
