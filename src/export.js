import { zipSync, strToU8 } from "fflate";
const escape = (x) =>
  String(x ?? "")
    .replace(/[\x00-\x08\x0b-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function excel(rows) {
  const xml = "http://schemas.openxmlformats.org/";
  const sheet = xml + "spreadsheetml/2006/main",
    rel = xml + "officeDocument/2006/relationships";
  const link = (type, path) =>
    '<Relationships xmlns="' +
    xml +
    'package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    "/" +
    type +
    '" Target="' +
    path +
    '"/></Relationships>';
  const entries = [
    [
      "Name",
      "Mobile number",
      "Email",
      "Category",
      "Meal",
      "Mess card",
      "Amount INR",
      "Payment",
      "UPI reference",
      "Status",
      "Pass emails logged",
      "Used at UTC",
      "Registered UTC",
    ],
    ...rows.map((r) => [
      r.student,
      r.mobile,
      r.email,
      r.category,
      r.meal,
      r.card,
      r.amount_inr,
      r.pay_at_dinner
        ? (r.status === "approved" ? "Collected at dinner" : r.status === "pending" ? "Due at dinner" : "Rejected")
        : r.amount_inr ? "UPI" : "No charge",
      r.reference,
      r.status,
      r.dinner_passes?.dinner_mail_log?.length ?? 0,
      r.dinner_passes?.used_at,
      r.created_at,
    ]),
  ];
  const cells = entries
    .map(
      (row) =>
        "<row>" +
        row
          .map((x) =>
            typeof x === "number"
              ? "<c><v>" + x + "</v></c>"
              : '<c t="inlineStr"><is><t>' + escape(x) + "</t></is></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="' +
        xml +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(link("officeDocument", "xl/workbook.xml")),
    "xl/workbook.xml": strToU8(
      '<workbook xmlns="' +
        sheet +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Dinner" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      link("worksheet", "worksheets/sheet1.xml"),
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      '<worksheet xmlns="' +
        sheet +
        '"><sheetData>' +
        cells +
        "</sheetData></worksheet>",
    ),
  });
}
